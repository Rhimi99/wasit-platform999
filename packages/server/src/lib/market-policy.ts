import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '@wasit/shared';
import type { DB } from '../db/client';
import { countries } from '../db/schema/geo';
import { taxJurisdictions } from '../db/schema/tax';
import { companies, merchants, profiles, suppliers } from '../db/schema/trade';
import { products } from '../db/schema/products';
import { env } from './env';
import { resolvePaymentProviderById } from './payments/resolve';
import { resolvePayoutProviderById } from './payments/payout-resolve';

/**
 * Market policy is configuration, never code: a country carries
 * `policy_config.market` written by an administrator. Everything in this module
 * reads that configuration and refuses to invent a mode when it is missing —
 * an unreadable or absent config means "browse", the safe default.
 */

export type MarketMode = 'trade' | 'browse';

export interface MarketPolicySnapshot {
  mode: MarketMode;
  tradeEnabled: boolean;
  isDefault: boolean;
  currencyCode: string | null;
  defaultLanguage: string | null;
  taxStatus: string | null;
  catalogue: string | null;
  /** Explicit opt-in to publish listings while the market is browse-only. */
}

const SAFE_DEFAULT: MarketPolicySnapshot = {
  mode: 'browse',
  tradeEnabled: false,
  isDefault: false,
  currencyCode: null,
  defaultLanguage: null,
  taxStatus: null,
  catalogue: null,
};

/** Parses a stored market config defensively; malformed JSON never opens a market. */
export function parseMarketPolicy(raw: string | null | undefined): MarketPolicySnapshot {
  if (!raw) return { ...SAFE_DEFAULT };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...SAFE_DEFAULT };
  }
  const market = (parsed as { market?: Record<string, unknown> } | null)?.market;
  if (!market || typeof market !== 'object') return { ...SAFE_DEFAULT };

  const mode: MarketMode = market.mode === 'trade' ? 'trade' : 'browse';
  return {
    mode,
    // A market is trade-enabled only when the mode and the flag agree.
    tradeEnabled: mode === 'trade' && market.tradeEnabled === true,
    isDefault: market.isDefault === true,
    currencyCode: typeof market.currencyCode === 'string' ? market.currencyCode : null,
    defaultLanguage: typeof market.defaultLanguage === 'string' ? market.defaultLanguage : null,
    taxStatus: typeof market.taxStatus === 'string' ? market.taxStatus : null,
    catalogue: typeof market.catalogue === 'string' ? market.catalogue : null,
  };
}

export interface ResolvedMarket {
  countryId: string;
  code: string;
  name: string;
  isActive: boolean;
  policy: MarketPolicySnapshot;
}

function toResolvedMarket(row: {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  policyConfig: string | null;
}): ResolvedMarket {
  return {
    countryId: row.id,
    code: row.code,
    name: row.name,
    isActive: row.isActive,
    policy: parseMarketPolicy(row.policyConfig),
  };
}

/**
 * True only when the market is live AND its policy says trade is enabled.
 * The mode is checked as well as the flag: a row whose mode and flag disagree
 * (a direct database edit, a half-applied config) must stay closed.
 */
export function isTradeEnabled(market: ResolvedMarket | null | undefined): boolean {
  return Boolean(market && market.isActive && market.policy.mode === 'trade' && market.policy.tradeEnabled);
}

export async function loadMarketByCountryId(db: DB, countryId: string): Promise<ResolvedMarket | null> {
  const [row] = await db
    .select({
      id: countries.id,
      code: countries.code,
      name: countries.name,
      isActive: countries.isActive,
      policyConfig: countries.policyConfig,
    })
    .from(countries)
    .where(eq(countries.id, countryId))
    .limit(1);
  return row ? toResolvedMarket(row) : null;
}

export async function loadMarketByCode(db: DB, code: string): Promise<ResolvedMarket | null> {
  const [row] = await db
    .select({
      id: countries.id,
      code: countries.code,
      name: countries.name,
      isActive: countries.isActive,
      policyConfig: countries.policyConfig,
    })
    .from(countries)
    .where(eq(countries.code, code.toUpperCase()))
    .limit(1);
  return row ? toResolvedMarket(row) : null;
}

export async function listMarkets(db: DB): Promise<ResolvedMarket[]> {
  const rows = await db
    .select({
      id: countries.id,
      code: countries.code,
      name: countries.name,
      isActive: countries.isActive,
      policyConfig: countries.policyConfig,
    })
    .from(countries)
    .orderBy(countries.code);
  return rows.map(toResolvedMarket);
}

/** Country ids whose market currently accepts trade. Used to scope public feeds. */
export async function tradeEnabledCountryIds(db: DB): Promise<string[]> {
  const markets = await listMarkets(db);
  return markets.filter((m) => isTradeEnabled(m)).map((m) => m.countryId);
}

/**
 * Resolves the market a seller entity belongs to. Seller country is the
 * authoritative origin of a listing; the owner's profile is only a fallback.
 */
export async function resolveSellerCountryId(
  db: DB,
  sellerId: string,
  sellerType: 'SUPPLIER' | 'MERCHANT' | 'COMPANY',
): Promise<string | null> {
  if (sellerType === 'SUPPLIER') {
    const [row] = await db.select({ countryId: suppliers.countryId }).from(suppliers).where(eq(suppliers.id, sellerId)).limit(1);
    return row?.countryId ?? null;
  }
  if (sellerType === 'MERCHANT') {
    const [row] = await db.select({ countryId: merchants.countryId }).from(merchants).where(eq(merchants.id, sellerId)).limit(1);
    return row?.countryId ?? null;
  }
  const [row] = await db.select({ countryId: companies.countryId }).from(companies).where(eq(companies.id, sellerId)).limit(1);
  return row?.countryId ?? null;
}

export async function resolveBuyerCountryId(db: DB, userId: string): Promise<string | null> {
  const [row] = await db.select({ countryId: profiles.countryId }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row?.countryId ?? null;
}

/** The only trade-enabled market, when exactly one exists (unambiguous attribution). */
export async function singleTradeMarket(db: DB): Promise<ResolvedMarket | null> {
  const enabled = (await listMarkets(db)).filter((m) => isTradeEnabled(m));
  return enabled.length === 1 ? enabled[0] : null;
}

export function assertMarketTradeEnabled(market: ResolvedMarket | null, action: string): ResolvedMarket {
  if (!market) {
    throw new ApiError(
      409,
      'MARKET_NOT_FOUND',
      `This ${action} cannot be attributed to a market. The seller or product has no country configured.`,
    );
  }
  if (!market.isActive) {
    throw new ApiError(
      409,
      'MARKET_INACTIVE',
      `The ${market.code} market is not active. ${action} is unavailable until an administrator activates it.`,
    );
  }
  if (!market.policy.tradeEnabled) {
    throw new ApiError(
      409,
      'MARKET_BROWSE_ONLY',
      `The ${market.code} market is browse-only. ${action} is disabled until a SUPER_ADMIN enables trade for it.`,
    );
  }
  return market;
}

export interface OrderMarketProduct {
  id: string;
  countryId: string | null;
  sellerId: string;
  sellerType: 'SUPPLIER' | 'MERCHANT' | 'COMPANY';
}

export interface OrderMarketResolution {
  market: ResolvedMarket;
  source: 'product' | 'seller' | 'buyer' | 'single-trade-market';
}

/**
 * Resolves the single market an order belongs to. A basket mixing markets is
 * refused: one order cannot be taxed or reported under two jurisdictions.
 */
export async function resolveOrderMarket(
  db: DB,
  items: OrderMarketProduct[],
  buyerUserId: string,
): Promise<OrderMarketResolution> {
  const declared = new Set(items.map((p) => p.countryId).filter((c): c is string => Boolean(c)));
  if (declared.size > 1) {
    throw new ApiError(
      409,
      'MARKET_MIXED_BASKET',
      'This basket mixes products from more than one market. Place one order per market so each can be attributed and taxed correctly.',
    );
  }

  if (declared.size === 1) {
    const [countryId] = [...declared];
    const market = await loadMarketByCountryId(db, countryId);
    return { market: assertMarketTradeEnabled(market, 'Order creation'), source: 'product' };
  }

  const first = items[0];
  const sellerCountry = await resolveSellerCountryId(db, first.sellerId, first.sellerType);
  if (sellerCountry) {
    const market = await loadMarketByCountryId(db, sellerCountry);
    return { market: assertMarketTradeEnabled(market, 'Order creation'), source: 'seller' };
  }

  const buyerCountry = await resolveBuyerCountryId(db, buyerUserId);
  if (buyerCountry) {
    const market = await loadMarketByCountryId(db, buyerCountry);
    return { market: assertMarketTradeEnabled(market, 'Order creation'), source: 'buyer' };
  }

  // Nothing declares a market. If exactly one market trades, attribution is
  // unambiguous; otherwise the order is refused rather than guessed.
  const only = await singleTradeMarket(db);
  if (only) return { market: only, source: 'single-trade-market' };

  throw new ApiError(
    409,
    'MARKET_UNRESOLVED',
    'The market for this order cannot be determined. Assign the product to a country or enable exactly one trade market.',
  );
}

export interface ReadinessCheck {
  key: string;
  label: string;
  mandatory: boolean;
  passed: boolean;
  detail?: string;
}

export interface MarketReadiness {
  market: ResolvedMarket;
  checks: ReadinessCheck[];
  ready: boolean;
  missing: string[];
}

export interface ReadinessInputs {
  isActive: boolean;
  tradeEnabled: boolean;
  taxConfigured: boolean;
  paymentProviderId: string;
  paymentFunctional: boolean;
  paymentDemo: boolean;
  payoutProviderId: string;
  payoutFunctional: boolean;
  payoutDemo: boolean;
  verifiedSellers: number;
  amlProvider: string;
  catalogueSize: number;
}

/**
 * Pure evaluation so the same rules drive the admin panel and the write path.
 * A market is "ready" only when every mandatory check passes — no score, no
 * partial credit, because a market either may take money or may not.
 */
export function evaluateMarketReadiness(input: ReadinessInputs): { checks: ReadinessCheck[]; ready: boolean; missing: string[] } {
  const checks: ReadinessCheck[] = [
    {
      key: 'active',
      label: 'Market is active',
      mandatory: true,
      passed: input.isActive,
      detail: input.isActive ? 'Country is live' : 'Country is inactive',
    },
    {
      key: 'trade_enabled',
      label: 'Trade mode enabled',
      mandatory: true,
      passed: input.tradeEnabled,
      detail: input.tradeEnabled ? 'Mode is trade' : 'Mode is browse',
    },
    {
      key: 'tax',
      label: 'Tax jurisdiction configured',
      mandatory: true,
      passed: input.taxConfigured,
      detail: input.taxConfigured
        ? 'A CONFIGURED tax rule exists for this country'
        : 'No CONFIGURED tax rule — rate must be entered from an official source',
    },
    {
      key: 'payment',
      label: 'Real payment rail',
      mandatory: true,
      passed: input.paymentFunctional && !input.paymentDemo,
      detail: `PAYMENT_PROVIDER=${input.paymentProviderId}${input.paymentDemo ? ' (demo harness)' : ''}`,
    },
    {
      key: 'settlement',
      label: 'Real settlement rail',
      mandatory: true,
      passed: input.payoutFunctional && !input.payoutDemo,
      detail: `PAYOUT_PROVIDER=${input.payoutProviderId}${input.payoutDemo ? ' (demo harness)' : ''}`,
    },
    {
      key: 'verified_sellers',
      label: 'At least one verified seller',
      mandatory: true,
      passed: input.verifiedSellers > 0,
      detail: `${input.verifiedSellers} verified seller entit${input.verifiedSellers === 1 ? 'y' : 'ies'}`,
    },
    {
      key: 'aml',
      label: 'AML / sanctions screening provider',
      mandatory: true,
      passed: input.amlProvider.trim().length > 0,
      detail: input.amlProvider.trim().length > 0
        ? 'AML_PROVIDER is configured'
        : 'No AML provider configured — trade must stay closed',
    },
    {
      key: 'catalogue',
      label: 'Published catalogue',
      mandatory: false,
      passed: input.catalogueSize > 0,
      detail: `${input.catalogueSize} active product(s)`,
    },
  ];

  const missing = checks.filter((c) => c.mandatory && !c.passed).map((c) => c.key);
  return { checks, ready: missing.length === 0, missing };
}

/** Collects the readiness inputs for one market from the live configuration. */
export async function getMarketReadiness(db: DB, market: ResolvedMarket): Promise<MarketReadiness> {
  const [taxRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(taxJurisdictions)
    .where(and(eq(taxJurisdictions.countryId, market.countryId), eq(taxJurisdictions.status, 'CONFIGURED')));

  const [sellerRow] = await db.execute<{ count: number }>(sql`
    select (
      (select count(*)::int from suppliers where country_id = ${market.countryId} and verified = true) +
      (select count(*)::int from merchants where country_id = ${market.countryId} and verified = true) +
      (select count(*)::int from companies where country_id = ${market.countryId} and verified = true)
    ) as count
  `).then((r) => (r as unknown as { rows: { count: number }[] }).rows ?? []);

  const [productRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.countryId, market.countryId), eq(products.status, 'ACTIVE')));

  const payment = resolvePaymentProviderById(env.PAYMENT_PROVIDER);
  const payout = resolvePayoutProviderById(env.PAYOUT_PROVIDER);

  const evaluation = evaluateMarketReadiness({
    isActive: market.isActive,
    tradeEnabled: market.policy.tradeEnabled,
    taxConfigured: Number(taxRow?.count ?? 0) > 0,
    paymentProviderId: payment.id,
    paymentFunctional: payment.isFunctional,
    paymentDemo: payment.capabilities?.demo === true,
    payoutProviderId: payout.id,
    payoutFunctional: payout.isFunctional,
    payoutDemo: payout.capabilities?.demo === true,
    verifiedSellers: Number(sellerRow?.count ?? 0),
    amlProvider: env.AML_PROVIDER,
    catalogueSize: Number(productRow?.count ?? 0),
  });

  return { market, ...evaluation };
}

/** Refuses a mode change that would open a market before its prerequisites exist. */
export async function assertMarketReadyForTrade(db: DB, market: ResolvedMarket): Promise<MarketReadiness> {
  const readiness = await getMarketReadiness(db, market);
  // `trade_enabled` is the field being changed, so it must not veto its own
  // promotion: every other mandatory check decides.
  const blocking = readiness.checks.filter((c) => c.mandatory && !c.passed && c.key !== 'trade_enabled');
  if (blocking.length > 0) {
    throw new ApiError(
      409,
      'MARKET_READINESS_INCOMPLETE',
      `Market ${market.code} cannot be opened for trade. Missing: ${blocking.map((c) => c.key).join(', ')}.`,
    );
  }
  return readiness;
}

/**
 * Writes a new mode into a country's policy config while preserving every other
 * key (verification levels, commission participation, catalogue metadata).
 * A config that cannot be parsed is refused rather than overwritten: silently
 * dropping the other keys would be a policy change nobody asked for.
 */
export function applyMarketMode(raw: string | null, mode: MarketMode): string {
  let base: Record<string, unknown> = {};
  if (raw && raw.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(409, 'MARKET_CONFIG_INVALID', 'The stored market configuration is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ApiError(409, 'MARKET_CONFIG_INVALID', 'The stored market configuration must be a JSON object.');
    }
    base = parsed as Record<string, unknown>;
  }
  const market = typeof base.market === 'object' && base.market !== null && !Array.isArray(base.market)
    ? (base.market as Record<string, unknown>)
    : {};
  return JSON.stringify({ ...base, market: { ...market, mode, tradeEnabled: mode === 'trade' } });
}
