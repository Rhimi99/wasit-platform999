import { sql } from 'drizzle-orm';
import type { DB } from '../db/client';

/**
 * Market (country) data scope.
 *
 * The enforced boundary today is the service layer: order creation resolves the
 * market and refuses a mixed basket, product writes resolve and store the
 * market, and payments re-check the order's market. This module adds the second
 * layer — the seam the PostgreSQL policies in `db/rls/market_isolation.sql` read
 * from — so a query can be executed under an explicit market scope instead of
 * relying on every caller remembering to filter.
 *
 * Two modes, both set per transaction:
 * - `compat`  (default): a NULL scope means "unscoped" (platform jobs, admin
 *   reads). A set scope restricts rows to that market.
 * - `enforce`: a NULL scope matches nothing. Used by verification and by any
 *   request path that must prove isolation rather than assume it.
 *
 * A scope that is not a non-empty string is refused: a typo must not silently
 * widen a query to every market.
 */

export type MarketScopeMode = 'compat' | 'enforce';

export const MARKET_SCOPED_TABLES = [
  'products',
  'suppliers',
  'merchants',
  'companies',
  'policies',
  'country_policy_gaps',
  'tax_jurisdictions',
] as const;

export class MarketScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarketScopeError';
  }
}

/** Accepts only a non-empty, non-whitespace country id; anything else is refused. */
export function normalizeMarketScope(countryId: string | null | undefined): string {
  if (typeof countryId !== 'string' || countryId.trim().length === 0) {
    throw new MarketScopeError('A market scope requires a non-empty country id.');
  }
  return countryId.trim();
}

/**
 * Applies the scope to an existing transaction. `set_config(..., true)` is
 * transaction-local, so the setting cannot leak into another request that
 * reuses the pooled connection.
 */
export async function setMarketScope(
  tx: DB,
  countryId: string | null,
  mode: MarketScopeMode = 'compat',
): Promise<void> {
  const scope = countryId === null ? '' : normalizeMarketScope(countryId);
  await tx.execute(sql`select set_config('app.market_country_id', ${scope}, true)`);
  await tx.execute(sql`select set_config('app.market_scope_mode', ${mode}, true)`);
}

/** Runs `fn` inside a transaction that carries the market scope. */
export async function withMarketScope<T>(
  db: DB,
  countryId: string | null,
  fn: (scoped: DB) => Promise<T>,
  mode: MarketScopeMode = 'compat',
): Promise<T> {
  return db.transaction(async (tx) => {
    const tdb = tx as unknown as DB;
    await setMarketScope(tdb, countryId, mode);
    return fn(tdb);
  });
}

/**
 * Service-level guard for a single row. Used where a query may return rows from
 * several markets and each row must be checked against the caller's scope.
 * A row with no market is refused when a scope is set: an unattributed row is
 * not evidence that it belongs to the scoped market.
 */
export function assertRowInMarket(scopeCountryId: string | null, rowCountryId: string | null | undefined): void {
  if (scopeCountryId === null) return;
  if (!rowCountryId || rowCountryId !== scopeCountryId) {
    throw new MarketScopeError('This record belongs to another market.');
  }
}

/** True when the row may be read/written under the scope (non-throwing variant). */
export function isRowInMarket(scopeCountryId: string | null, rowCountryId: string | null | undefined): boolean {
  return scopeCountryId === null || (Boolean(rowCountryId) && rowCountryId === scopeCountryId);
}
