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
import {
  advanceCase,
  attachEvidence,
  closeConditionWithEvidence,
  economicsPanel,
  eventLog,
  listOperations,
  openCase,
  operationsDashboard,
  registerParty,
  reopenConditionRecord,
  reviewEvidence,
  setPartyEligibility,
  type AdvanceInput,
} from '../../lib/commercial-pilot/operations.js';
import { ConditionEvidenceRequired, ProtocolViolation, type ConditionCode } from '../../lib/commercial-pilot/protocol.js';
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

/* ------------------------------------------------------------------------- *
 * Operations centre.
 *
 * Every route below is staff-only (the router-level guard above) and none of
 * them can activate the market, charge a card or write to the ledger. The
 * lifecycle transitions are delegated to protocol.ts: this file validates the
 * payload, picks the step and translates a protocol refusal into a 409.
 * ------------------------------------------------------------------------- */

const CONDITION_CODES = [
  'TAX_COMMISSION_TREATMENT_UNRESOLVED',
  'PAYMENT_PROVIDERS_UNKNOWN',
  'COMPLIANCE_PROGRAMS_UNKNOWN',
  'LEGAL_CONTRACT_REVIEW_PENDING',
  'PLATFORM_OWNER_APPROVAL_MISSING',
] as const;

const conditionCode = z.enum(CONDITION_CODES);

const sha256 = z.string().regex(/^[a-f0-9]{64}$/i, 'must be a SHA-256 hex digest');

const termsSchema = z
  .object({
    deliveryBy: z.enum(['SELLER', 'THIRD_PARTY']),
    custodianOfFunds: z.enum(['SELLER', 'THIRD_PARTY']),
    paymentRoute: z.literal('DIRECT_SELLER'),
    offPlatform: z.boolean(),
    deliveryFeeBy: z.enum(['BUYER', 'SELLER']),
  })
  .strict();

const caseSchema = z
  .object({
    id: z.string().regex(/^SYN-[A-Za-z0-9-]{4,60}$/, 'operations are synthetic only'),
    channel: z.enum(['B2B', 'B2C']),
    scope: z.enum(['DOMESTIC', 'CROSS_BORDER']),
    category: z.string().min(3).max(60),
    goodsValue: decimal,
    sellerId: z.string().regex(/^SYN-[A-Za-z0-9-]{4,60}$/),
    buyerId: z.string().regex(/^SYN-[A-Za-z0-9-]{4,60}$/),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_.:-]{8,128}$/).nullable().optional(),
  })
  .strict();

const paymentSchema = z
  .object({
    status: z.enum(['PAID', 'FAILED', 'PENDING', 'REFUNDED']),
    provider: z.string().min(2).max(60),
    reference: z.string().min(4).max(120),
    feeAmount: decimal.nullable(),
    feeEvidence: z.enum(['MEASURED', 'UNKNOWN']),
    refundFee: decimal.nullable(),
  })
  .strict();

const advanceSchema = z
  .object({
    step: z.enum([
      'register_seller',
      'list_offer',
      'request_purchase',
      'accept',
      'confirm_terms',
      'compute_commission',
      'verify_payment',
      'issue_invoices',
      'close',
      'cancel',
      'refund',
      'record',
    ]),
    terms: termsSchema.optional(),
    treatment: z.enum(['HT', 'TTC', 'SPLIT', 'UNKNOWN']).optional(),
    policy: z.object({ sellerRate: decimal, buyerRate: decimal }).strict().optional(),
    payment: paymentSchema.optional(),
    reason: z.string().max(500).optional(),
    record: z
      .object({
        synthetic: z.boolean(),
        recordedBy: z.string().min(2).max(120),
        recordedAt: z.string().max(40),
        costs: z
          .object({
            acquisition: z.object({ value: decimal, evidence: z.enum(['MEASURED', 'ESTIMATED', 'ASSUMED']) }),
            operations: z.object({ value: decimal, evidence: z.enum(['MEASURED', 'ESTIMATED', 'ASSUMED']) }),
            support: z.object({ value: decimal, evidence: z.enum(['MEASURED', 'ESTIMATED', 'ASSUMED']) }),
            compliance: z.object({ value: decimal, evidence: z.enum(['MEASURED', 'ESTIMATED', 'ASSUMED']) }),
          })
          .strict(),
      })
      .strict()
      .optional(),
  })
  .strict();

const evidenceAttachmentSchema = z
  .object({
    reference: z.string().min(8).max(300),
    documentHash: sha256,
    issuedAt: isoDate,
    note: z.string().max(500).nullable().optional(),
  })
  .strict();

const conditionCloseSchema = z.object({ reason: z.string().min(12).max(500) }).strict();

const partySchema = z
  .object({
    id: z.string().regex(/^SYN-[A-Za-z0-9-]{4,60}$/, 'parties are synthetic only'),
    kind: z.enum(['B2B', 'B2C']),
    role: z.enum(['SELLER', 'BUYER']),
    channel: z.enum(['B2B', 'B2C']),
  })
  .strict();

const eligibilitySchema = z
  .object({ eligible: z.boolean(), reason: z.string().min(8).max(300) })
  .strict();

/** Protocol refusals are conflicts, not server faults. */
function protocolError(err: unknown): never {
  if (err instanceof ConditionEvidenceRequired) {
    throw ApiError.conflict(err.message);
  }
  if (err instanceof ProtocolViolation) {
    if (err.code === 'CASE_NOT_FOUND' || err.code === 'PARTY_NOT_FOUND') throw ApiError.notFound(err.message);
    throw ApiError.conflict(err.message);
  }
  throw err;
}

const today = () => new Date().toISOString();

pilotRoutes.get('/operations/dashboard', (c) => {
  return c.json({ success: true, data: operationsDashboard(resolvePilotStore(), today()) });
});

pilotRoutes.get('/operations', (c) => {
  return c.json({ success: true, data: { operations: listOperations(resolvePilotStore()) } });
});

pilotRoutes.post('/operations', validateBody(caseSchema), (c) => {
  const body = getValidatedBody<z.infer<typeof caseSchema>>(c);
  const ctx = getContext(c);
  try {
    const created = openCase(resolvePilotStore(), body as never, actorOf(ctx), today());
    return c.json({ success: true, data: created }, 201);
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.post('/operations/:id/advance', validateBody(advanceSchema), (c) => {
  const body = getValidatedBody<z.infer<typeof advanceSchema>>(c);
  const ctx = getContext(c);
  const id = c.req.param('id')!;
  try {
    const next = advanceCase(resolvePilotStore(), {
      id,
      actor: actorOf(ctx),
      at: today(),
      ...body,
    } as AdvanceInput);
    return c.json({ success: true, data: next });
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.get('/conditions', (c) => {
  const data = operationsDashboard(resolvePilotStore(), today());
  return c.json({ success: true, data: { conditions: data.conditions, status: data.status } });
});

pilotRoutes.post('/conditions/:code/evidence', validateBody(evidenceAttachmentSchema), (c) => {
  const body = getValidatedBody<z.infer<typeof evidenceAttachmentSchema>>(c);
  const ctx = getContext(c);
  const code = c.req.param('code') as ConditionCode;
  if (!(CONDITION_CODES as readonly string[]).includes(code)) throw ApiError.notFound('Unknown condition');
  try {
    const record = attachEvidence(resolvePilotStore(), {
      code,
      reference: body.reference,
      documentHash: body.documentHash,
      issuedAt: body.issuedAt,
      note: body.note ?? null,
      actor: actorOf(ctx),
      at: today(),
    });
    return c.json({ success: true, data: record }, 201);
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.post('/conditions/:code/close', validateBody(conditionCloseSchema), (c) => {
  const body = getValidatedBody<z.infer<typeof conditionCloseSchema>>(c);
  const ctx = getContext(c);
  const code = c.req.param('code') as ConditionCode;
  if (!(CONDITION_CODES as readonly string[]).includes(code)) throw ApiError.notFound('Unknown condition');
  try {
    const record = closeConditionWithEvidence(resolvePilotStore(), {
      code,
      reason: body.reason,
      actor: actorOf(ctx),
      at: today(),
    });
    return c.json({ success: true, data: record });
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.post('/conditions/:code/reopen', validateBody(conditionCloseSchema), (c) => {
  const body = getValidatedBody<z.infer<typeof conditionCloseSchema>>(c);
  const ctx = getContext(c);
  const code = c.req.param('code') as ConditionCode;
  if (!(CONDITION_CODES as readonly string[]).includes(code)) throw ApiError.notFound('Unknown condition');
  try {
    const record = reopenConditionRecord(resolvePilotStore(), {
      code,
      reason: body.reason,
      actor: actorOf(ctx),
      at: today(),
    });
    return c.json({ success: true, data: record });
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.get('/parties', (c) => {
  const store = resolvePilotStore();
  return c.json({ success: true, data: { parties: store.listParties() } });
});

pilotRoutes.post('/parties', validateBody(partySchema), (c) => {
  const body = getValidatedBody<z.infer<typeof partySchema>>(c);
  const ctx = getContext(c);
  try {
    const party = registerParty(resolvePilotStore(), { ...body, actor: actorOf(ctx), at: today() });
    return c.json({ success: true, data: party }, 201);
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.post('/parties/:id/eligibility', validateBody(eligibilitySchema), (c) => {
  const body = getValidatedBody<z.infer<typeof eligibilitySchema>>(c);
  const ctx = getContext(c);
  try {
    const party = setPartyEligibility(resolvePilotStore(), {
      id: c.req.param('id')!,
      eligible: body.eligible,
      reason: body.reason,
      actor: actorOf(ctx),
      at: today(),
    });
    return c.json({ success: true, data: party });
  } catch (err) {
    return protocolError(err);
  }
});

pilotRoutes.get('/evidence', (c) => {
  return c.json({ success: true, data: reviewEvidence(resolvePilotStore()) });
});

pilotRoutes.get('/economics', (c) => {
  return c.json({ success: true, data: economicsPanel(resolvePilotStore()) });
});

pilotRoutes.get('/events', (c) => {
  return c.json({ success: true, data: eventLog(resolvePilotStore()) });
});

export { pilotRoutes };
