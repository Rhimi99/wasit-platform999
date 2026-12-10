import { Hono } from 'hono';
import { z } from 'zod';
import { PERMISSIONS } from '@wasit/shared';
import { getContext } from '../../lib/request-context.js';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth.js';
import { validateBody, getValidatedBody } from '../../middleware/validate.js';
import {
  evaluateMarketEconomicsWithOverrides,
  getMarketEconomics,
  getMarketEvaluation,
  listDecisionRecords,
  listMarketEconomics,
  listMarketEvaluations,
  recordMarketDecision,
} from './service.js';

/**
 * Market-entry routes.
 *
 * Reading the gate is a policy-desk act (`admin:policies`). Recording a decision
 * is narrower: it needs the owner role on top of that permission, because the
 * decision is the owner's, not the analyst's and never the model's.
 */

const marketEntryRoutes = new Hono();

marketEntryRoutes.use('*', requireAuth, requirePermission(PERMISSIONS.ADMIN_POLICIES));

const sourcedSchema = <T extends z.ZodTypeAny>(inner: T) =>
  z
    .object({
      value: inner.nullable(),
      confidence: z.enum(['OFFICIAL', 'ESTIMATE', 'UNKNOWN']),
      source: z.string().max(1000).nullable(),
      asOf: z.string().max(40).nullable(),
      note: z.string().max(1000).optional(),
    })
    .strict();

const decimal = z.string().regex(/^-?\d+(\.\d{1,6})?$/);

const inputsSchema = z
  .object({
    averageOrderValue: sourcedSchema(decimal),
    monthlyOrders: sourcedSchema(decimal),
    paymentFeeRate: sourcedSchema(decimal),
    paymentFixedFee: sourcedSchema(decimal),
    fxSpreadRate: sourcedSchema(decimal),
    customsDutyRate: sourcedSchema(decimal),
    complianceCostPerOrder: sourcedSchema(decimal),
    complianceCostMonthly: sourcedSchema(decimal),
    operatingCostMonthly: sourcedSchema(decimal),
    commissionTax: sourcedSchema(
      z.object({
        rate: decimal,
        treatment: z.enum(['STANDARD_RATE', 'EXEMPT', 'OUT_OF_SCOPE']),
      }),
    ),
    compliancePrograms: sourcedSchema(z.array(z.string().max(120)).max(50)),
    paymentProviders: sourcedSchema(z.array(z.string().max(120)).max(50)),
    platformAbsorbsCustoms: z.boolean(),
    stress: z
      .object({
        aovDown: decimal,
        volumeDown: decimal,
        costUp: decimal,
        source: z.string().max(500),
      })
      .optional(),
  })
  .partial()
  .strict();

const atSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const evaluateSchema = z
  .object({
    at: atSchema.optional(),
    input: inputsSchema.optional(),
  })
  .strict();

const decisionSchema = z
  .object({
    decision: z.enum(['GO', 'REVIEW', 'NO-GO']),
    reason: z.string().min(20).max(2000),
    at: atSchema.optional(),
    input: inputsSchema.optional(),
  })
  .strict();

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** All 17 markets, ranked by viability. Read-only. */
marketEntryRoutes.get('/', async (c) => {
  const ctx = getContext(c);
  const at = c.req.query('at') && atSchema.safeParse(c.req.query('at')).success ? c.req.query('at')! : today();
  const evaluations = await listMarketEvaluations(ctx.db, at);
  return c.json({ success: true, data: { at, evaluations } });
});

/** Economic scenarios for all 17 markets, with the recommendation. Read-only. */
marketEntryRoutes.get('/economics', async (c) => {
  const ctx = getContext(c);
  const at = c.req.query('at') && atSchema.safeParse(c.req.query('at')).success ? c.req.query('at')! : today();
  const economics = await listMarketEconomics(ctx.db, at);
  return c.json({ success: true, data: { at, economics } });
});

/** Economic scenarios for one market. Read-only. */
marketEntryRoutes.get('/economics/:code', async (c) => {
  const ctx = getContext(c);
  const at = c.req.query('at') && atSchema.safeParse(c.req.query('at')).success ? c.req.query('at')! : today();
  const economics = await getMarketEconomics(ctx.db, c.req.param('code')!.toUpperCase(), at);
  return c.json({ success: true, data: economics });
});

const overrideSchema = z
  .object({
    value: z.string().regex(/^-?\d+(\.\d{1,6})?$/),
    quality: z.enum(['VERIFIED', 'ESTIMATED', 'ASSUMED']),
    source: z.string().max(1000).nullable(),
    asOf: z.string().max(40).nullable(),
  })
  .strict();

const economicsOverrideSchema = z
  .object({
    at: atSchema.optional(),
    overrides: z
      .object({
        averageOrderValue: overrideSchema,
        monthlyOrders: overrideSchema,
        paymentFeeRate: overrideSchema,
        paymentFixedFee: overrideSchema,
        fxSpreadRate: overrideSchema,
        customsDutyRate: overrideSchema,
        complianceCostPerOrder: overrideSchema,
        complianceCostMonthly: overrideSchema,
        operatingCostMonthly: overrideSchema,
        invoicingCostMonthly: overrideSchema,
      })
      .partial()
      .strict()
      .optional(),
    scenarios: z
      .array(
        z
          .object({
            name: z.enum(['conservative', 'base', 'optimistic']),
            aovDelta: decimal,
            volumeDelta: decimal,
            costDelta: decimal,
          })
          .strict(),
      )
      .length(3)
      .optional(),
  })
  .strict();

/** Recomputes one market with analyst values or custom scenario deltas. Writes nothing. */
marketEntryRoutes.post('/economics/:code', validateBody(economicsOverrideSchema), async (c) => {
  const ctx = getContext(c);
  const body = getValidatedBody<z.infer<typeof economicsOverrideSchema>>(c);
  const economics = await evaluateMarketEconomicsWithOverrides(
    ctx.db,
    c.req.param('code')!.toUpperCase(),
    body.at ?? today(),
    { overrides: body.overrides as never, scenarios: body.scenarios as never },
  );
  return c.json({ success: true, data: economics });
});

/** The decision journal and its chain check. Read-only. */
marketEntryRoutes.get('/decisions', (c) => {
  return c.json({ success: true, data: listDecisionRecords() });
});

/** One market. Read-only. */
marketEntryRoutes.get('/:code', async (c) => {
  const ctx = getContext(c);
  const at = c.req.query('at') && atSchema.safeParse(c.req.query('at')).success ? c.req.query('at')! : today();
  const evaluation = await getMarketEvaluation(ctx.db, c.req.param('code')!.toUpperCase(), at);
  return c.json({ success: true, data: evaluation });
});

/** Re-runs one market with analyst-supplied inputs. Computes, never records. */
marketEntryRoutes.post('/:code/evaluate', validateBody(evaluateSchema), async (c) => {
  const ctx = getContext(c);
  const body = getValidatedBody<z.infer<typeof evaluateSchema>>(c);
  const evaluation = await getMarketEvaluation(
    ctx.db,
    c.req.param('code')!.toUpperCase(),
    body.at ?? today(),
    body.input as never,
  );
  return c.json({ success: true, data: evaluation });
});

/** Records the owner's decision. SUPER_ADMIN only; the gate may refuse it. */
marketEntryRoutes.post(
  '/:code/decision',
  requireRole('SUPER_ADMIN'),
  validateBody(decisionSchema),
  async (c) => {
    const ctx = getContext(c);
    const body = getValidatedBody<z.infer<typeof decisionSchema>>(c);
    const result = await recordMarketDecision(ctx.db, {
      actorId: ctx.user!.id,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      market: c.req.param('code')!.toUpperCase(),
      decision: body.decision,
      reason: body.reason,
      at: body.at ?? today(),
      input: body.input as never,
    });
    return c.json({ success: true, data: result }, 201 as never);
  },
);

export { marketEntryRoutes };
