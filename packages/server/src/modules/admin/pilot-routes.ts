import { Hono } from 'hono';
import { z } from 'zod';
import { ApiError } from '@wasit/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getContext } from '../../lib/request-context.js';
import { validateBody, getValidatedBody } from '../../middleware/validate.js';
import {
  computeMetrics,
  evidenceSufficiency,
  feasibilityReport,
  pilotGateInput,
  pilotGateSummary,
  IdempotencyConflictError,
  resolvePilotStore,
  isPatchableField,
  transactionFingerprint,
  validateFixedCosts,
  validateTransaction,
  type FixedCostRecord,
  type PilotTransaction,
} from '../../lib/commercial-pilot/index.js';
import { evaluateOne } from '../../lib/market-entry/index.js';
import { resolveBaseCommissionPolicy } from '../market-entry/service.js';

/**
 * The commercial-pilot desk.
 *
 * Staff-only, and deliberately read-mostly: the pilot records measurements, it
 * does not trade. There is no endpoint here that enables a market, charges a
 * card or writes to the ledger.
 */

const pilotRoutes = new Hono();

pilotRoutes.use('*', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'));

const decimal = z.string().regex(/^-?\d+(\.\d{1,6})?$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

const evidenceSchema = z
  .object({
    value: z.union([z.string(), z.null()]),
    evidence: z.enum(['MEASURED', 'VERIFIED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN']),
    source: z.string().max(1000).nullable(),
    measuredAt: z.string().max(40).nullable(),
    currency: z.string().max(3).nullable(),
    unit: z.string().max(40).nullable(),
    enteredBy: z.string().min(2).max(120),
    note: z.string().max(1000).nullable(),
  })
  .strict();

const transactionSchema = z
  .object({
    id: z.string().min(6).max(64),
    occurredAt: isoDate,
    market: z.literal('TN'),
    channel: z.enum(['B2B', 'B2C']),
    scope: z.enum(['DOMESTIC', 'CROSS_BORDER']),
    goodsValue: evidenceSchema,
    currency: z.string().length(3),
    status: z.enum(['COMPLETED', 'CANCELLED', 'REFUNDED', 'PENDING']),
    commission: z
      .object({
        sellerRate: decimal,
        buyerRate: decimal,
        sellerAmount: decimal,
        buyerAmount: decimal,
        totalAmount: decimal,
        taxTreatment: z.enum(['UNKNOWN', 'HT', 'TTC', 'SPLIT']),
        taxRate: evidenceSchema,
      })
      .strict(),
    payment: z
      .object({
        provider: evidenceSchema,
        feeAmount: evidenceSchema,
        refundFee: evidenceSchema,
        settlementFee: evidenceSchema,
        status: z.enum(['PAID', 'FAILED', 'PENDING', 'REFUNDED']),
        reference: z.string().max(120).nullable(),
      })
      .strict(),
    costs: z
      .object({
        acquisition: evidenceSchema,
        operations: evidenceSchema,
        support: evidenceSchema,
        compliance: evidenceSchema,
      })
      .strict(),
    goodsVat: evidenceSchema,
    recordedAt: z.string().max(40),
    recordedBy: z.string().min(2).max(120),
    synthetic: z.boolean(),
    idempotencyKey: z
      .string()
      .regex(/^[A-Za-z0-9_.:-]{8,128}$/, 'must be 8-128 chars of [A-Za-z0-9_.:-]')
      .nullable(),
  })
  .strict();

const fixedCostsSchema = z
  .object({
    operationsMonthly: evidenceSchema,
    complianceMonthly: evidenceSchema,
    otherMonthly: evidenceSchema,
    period: z.string().min(4).max(20),
  })
  .strict();

function problemsToFieldErrors(problems: string[]) {
  return problems.map((message) => {
    const [field, ...rest] = message.split(':');
    return { field: field.trim(), message: (rest.join(':').trim() || message), code: 'EVIDENCE' };
  });
}

function actorOf(ctx: { user: { id: string } | null }): string {
  if (!ctx.user) throw ApiError.unauthorized();
  return ctx.user.id;
}

async function dashboard() {
  const store = resolvePilotStore();
  const transactions = store.listTransactions();
  const metrics = computeMetrics(transactions, store.getFixedCosts());
  const report = feasibilityReport(metrics);
  return {
    metrics,
    report,
    sufficiency: evidenceSufficiency(metrics),
    unknownByRecord: transactions.map((t) => ({ id: t.id, status: t.status, unknown: t.goodsValue.value === null })),
  };
}

pilotRoutes.get('/summary', async (c) => c.json({ success: true, data: await dashboard() }));

pilotRoutes.get('/transactions', async (c) => {
  const store = resolvePilotStore();
  return c.json({ success: true, data: { transactions: store.listTransactions() } });
});

pilotRoutes.post('/transactions', validateBody(transactionSchema), async (c) => {
  const body = getValidatedBody<PilotTransaction>(c);
  const ctx = getContext(c);
  const actor = actorOf(ctx);
  const policy = await resolveBaseCommissionPolicy(ctx.db);
  const store = resolvePilotStore();

  if (store.getTransaction(body.id)) throw ApiError.conflict(`Transaction ${body.id} already recorded`);

  const problems = validateTransaction(body, {
    sellerRate: policy.sellerRate,
    buyerRate: policy.buyerRate,
  });
  if (problems.length > 0) {
    throw ApiError.validation(problemsToFieldErrors(problems), 'The record cannot be admitted without evidence.');
  }

  try {
    const result = store.createTransaction(body, actor);
    // A replay returns the record that already exists: the caller learns it was
    // not counted twice, and no commission or GMV is added.
    return c.json(
      {
        success: true,
        data: {
          id: result.transaction.id,
          deduplicated: result.replayed,
          fingerprint: transactionFingerprint(result.transaction),
        },
      },
      result.replayed ? 200 : 201,
    );
  } catch (err) {
    if (err instanceof IdempotencyConflictError) {
      // Same key, different payload: refuse, and leave a trace of the attempt.
      store.recordConflict({
        recordId: body.id,
        actor,
        key: err.key,
        existingId: err.existingId,
        incomingFingerprint: transactionFingerprint(body),
        existingFingerprint: transactionFingerprint(store.getTransaction(err.existingId)!),
      });
      throw ApiError.conflict(
        `Idempotency key ${err.key} was already used for a different submission (${err.existingId}).`,
      );
    }
    throw err;
  }
});

const evidencePatchSchema = z.object({ patch: z.record(z.string(), z.unknown()), reason: z.string().max(500).nullable() }).strict();

pilotRoutes.patch('/transactions/:id/evidence', validateBody(evidencePatchSchema), async (c) => {
  const id = c.req.param('id')!;
  const body = getValidatedBody<{ patch: Record<string, unknown>; reason: string | null }>(c);
  const ctx = getContext(c);
  const actor = actorOf(ctx);
  const store = resolvePilotStore();
  const current = store.getTransaction(id);
  if (!current) throw ApiError.notFound('Transaction');

  // Update on a copy, validate, then commit — a rejected patch leaves no trace
  // in the record, though the attempt itself is not silently discarded either.
  const candidate = structuredClone(current) as unknown as Record<string, unknown>;
  for (const [path, value] of Object.entries(body.patch)) {
    if (!isPatchableField(path)) {
      throw ApiError.validation([
        { field: path, message: 'Field is immutable or not patchable', code: 'EVIDENCE' },
      ]);
    }
    const segments = path.split('.');
    let node = candidate;
    for (const segment of segments.slice(0, -1)) {
      node = node[segment] as Record<string, unknown>;
      if (!node) throw ApiError.validation([{ field: path, message: 'Unknown field', code: 'EVIDENCE' }]);
    }
    const leaf = segments[segments.length - 1];
    if (!(leaf in node)) {
      throw ApiError.validation([{ field: path, message: 'Unknown field', code: 'EVIDENCE' }]);
    }
    node[leaf] = value;
  }

  const policy = await resolveBaseCommissionPolicy(ctx.db);
  const problems = validateTransaction(candidate as unknown as PilotTransaction, {
    sellerRate: policy.sellerRate,
    buyerRate: policy.buyerRate,
  });
  if (problems.length > 0) {
    throw ApiError.validation(problemsToFieldErrors(problems), 'The update would leave the record inadmissible.');
  }

  const updated = store.updateEvidence(id, body.patch, actor, body.reason);
  return c.json({ success: true, data: updated });
});

pilotRoutes.put('/fixed-costs', validateBody(fixedCostsSchema), async (c) => {
  const body = getValidatedBody<FixedCostRecord>(c);
  const ctx = getContext(c);
  const problems = validateFixedCosts(body);
  if (problems.length > 0) throw ApiError.validation(problemsToFieldErrors(problems), 'Fixed costs need evidence too.');
  resolvePilotStore().setFixedCosts(body, actorOf(ctx));
  return c.json({ success: true, data: { period: body.period } });
});

pilotRoutes.get('/audit', async (c) => {
  const store = resolvePilotStore();
  return c.json({
    success: true,
    data: { entries: store.audit(), integrity: store.verifyAudit() },
  });
});

/** The gate, evaluated on measured data only. */
pilotRoutes.get('/gate', async (c) => {
  const ctx = getContext(c);
  const store = resolvePilotStore();
  const metrics = computeMetrics(store.listTransactions(), store.getFixedCosts());
  const report = feasibilityReport(metrics);
  const policy = await resolveBaseCommissionPolicy(ctx.db);
  const at = new Date().toISOString().slice(0, 10);

  const evaluation = evaluateOne('TN', {
    at,
    commissionPolicy: policy,
    economics: pilotGateSummary(metrics, report),
    input: pilotGateInput(metrics) as never,
  });

  return c.json({
    success: true,
    data: {
      decision: evaluation.decision,
      headline: evaluation.headline,
      blockers: evaluation.blockers,
      sufficiency: evidenceSufficiency(metrics),
      economics: evaluation.economics,
      /** Stated so the UI cannot present a verdict as an activation. */
      activation: 'NONE — the pilot desk never enables a market.',
    },
  });
});

export { pilotRoutes };
