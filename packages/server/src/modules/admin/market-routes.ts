import { Hono } from 'hono';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { PERMISSIONS } from '@wasit/shared';
import { getContext } from '../../lib/request-context';
import { validateBody, getValidatedBody } from '../../middleware/validate';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import { countries } from '../../db/schema/geo';
import { writeAudit } from '../../lib/audit';
import { invalidateCache } from '../../lib/cache/resolve';
import { CACHE_PREFIX } from '../../lib/cache/keys';
import {
  applyMarketMode,
  assertMarketReadyForTrade,
  getMarketReadiness,
  listMarkets,
  loadMarketByCode,
} from '../../lib/market-policy';

/**
 * Central market desk. Reading is open to anyone holding `admin:policies`
 * (the policy pages need the country list); changing a market's trade mode is
 * reserved to SUPER_ADMIN, because opening a market is a legal/commercial
 * decision, not an operational one. Every write is audited with the previous
 * and the new value plus the reason supplied by the operator.
 */
export const adminMarketRoutes = new Hono();

adminMarketRoutes.use('*', requireAuth, requirePermission(PERMISSIONS.ADMIN_POLICIES));

/** All configured markets with their readiness checks and missing prerequisites. */
adminMarketRoutes.get('/', async (c) => {
  const ctx = getContext(c);
  const markets = await listMarkets(ctx.db);
  const items = await Promise.all(markets.map((m) => getMarketReadiness(ctx.db, m)));
  return c.json({
    success: true,
    data: {
      items: items.map((r) => ({
        countryId: r.market.countryId,
        code: r.market.code,
        name: r.market.name,
        isActive: r.market.isActive,
        mode: r.market.policy.mode,
        tradeEnabled: r.market.policy.tradeEnabled,
        isDefault: r.market.policy.isDefault,
        currencyCode: r.market.policy.currencyCode,
        defaultLanguage: r.market.policy.defaultLanguage,
        ready: r.ready,
        missing: r.missing,
        checks: r.checks,
      })),
    },
  });
});

/** One market, with the same readiness detail. */
adminMarketRoutes.get('/:code', async (c) => {
  const ctx = getContext(c);
  const market = await loadMarketByCode(ctx.db, c.req.param('code')!);
  if (!market) return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Market not found.' } }, 404);
  const readiness = await getMarketReadiness(ctx.db, market);
  return c.json({ success: true, data: readiness });
});

const modeSchema = z
  .object({
    mode: z.enum(['trade', 'browse']),
    // The reason is part of the record, not a formality: it is what an auditor
    // reads months later to understand why a market was opened or closed.
    reason: z.string().min(20).max(1000),
    confirm: z.literal(true),
  })
  .strict();

/**
 * Switches a market between browse-only and trade-enabled.
 * Enabling trade is refused unless every mandatory readiness check passes.
 */
adminMarketRoutes.put('/:code/mode', requireRole('SUPER_ADMIN'), validateBody(modeSchema), async (c) => {
  const ctx = getContext(c);
  const body = getValidatedBody<z.infer<typeof modeSchema>>(c);
  const code = c.req.param('code')!.toUpperCase();

  const market = await loadMarketByCode(ctx.db, code);
  if (!market) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: `Market ${code} not found.` } }, 404);
  }

  const before = { mode: market.policy.mode, tradeEnabled: market.policy.tradeEnabled };

  // Opening a market is gated; closing one never is.
  if (body.mode === 'trade') {
    await assertMarketReadyForTrade(ctx.db, market);
  }

  const [row] = await ctx.db
    .select({ policyConfig: countries.policyConfig })
    .from(countries)
    .where(eq(countries.id, market.countryId))
    .limit(1);
  const nextConfig = applyMarketMode(row?.policyConfig ?? null, body.mode);

  await ctx.db
    .update(countries)
    .set({ policyConfig: nextConfig, updatedAt: new Date() })
    .where(eq(countries.id, market.countryId));

  await writeAudit(
    ctx.db,
    { actorId: ctx.user!.id, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
    {
      action: body.mode === 'trade' ? 'MARKET.TRADE_ENABLED' : 'MARKET.TRADE_DISABLED',
      entityType: 'COUNTRY',
      entityId: market.countryId,
      before: { ...before, reason: body.reason },
      after: { mode: body.mode, tradeEnabled: body.mode === 'trade', reason: body.reason },
    },
  );

  // A market going live must not stay hidden (or stay visible) behind a cached read.
  await invalidateCache(CACHE_PREFIX.GEO);

  const updated = await loadMarketByCode(ctx.db, code);
  const readiness = updated ? await getMarketReadiness(ctx.db, updated) : null;
  return c.json({
    success: true,
    data: {
      code,
      before,
      after: { mode: body.mode, tradeEnabled: body.mode === 'trade' },
      readiness,
    },
  });
});
