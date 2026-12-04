import { describe, it, expect } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/client.js';
import { countries } from '../src/db/schema/geo.js';
import { products } from '../src/db/schema/products.js';
import { newId } from '../src/lib/ids.js';
import {
  MARKET_SCOPED_TABLES,
  MarketScopeError,
  assertRowInMarket,
  isRowInMarket,
  normalizeMarketScope,
  withMarketScope,
} from '../src/lib/market-scope.js';

/**
 * Two layers:
 *  - pure scope helpers (always run);
 *  - row-level isolation (runs only when the RLS artifact has been applied and
 *    `MARKET_RLS_APPLIED=1` is set, because the DDL is a manual, owner-approved
 *    step — see `src/db/rls/market_isolation.sql`).
 */

describe('market scope helpers', () => {
  it('refuses an empty, blank or missing scope instead of widening the query', () => {
    expect(() => normalizeMarketScope('')).toThrow(MarketScopeError);
    expect(() => normalizeMarketScope('   ')).toThrow(MarketScopeError);
    expect(() => normalizeMarketScope(null)).toThrow(MarketScopeError);
    expect(() => normalizeMarketScope(undefined)).toThrow(MarketScopeError);
  });

  it('trims a valid scope', () => {
    expect(normalizeMarketScope('  country-1  ')).toBe('country-1');
  });

  it('treats an unscoped caller as platform-level', () => {
    expect(isRowInMarket(null, 'a')).toBe(true);
    expect(isRowInMarket(null, null)).toBe(true);
    expect(() => assertRowInMarket(null, 'a')).not.toThrow();
  });

  it('refuses a row from another market', () => {
    expect(isRowInMarket('a', 'b')).toBe(false);
    expect(() => assertRowInMarket('a', 'b')).toThrow(MarketScopeError);
  });

  it('refuses an unattributed row when a scope is set', () => {
    expect(isRowInMarket('a', null)).toBe(false);
    expect(isRowInMarket('a', undefined)).toBe(false);
    expect(() => assertRowInMarket('a', null)).toThrow(MarketScopeError);
  });

  it('accepts a row in the scoped market', () => {
    expect(isRowInMarket('a', 'a')).toBe(true);
    expect(() => assertRowInMarket('a', 'a')).not.toThrow();
  });

  it('keeps the scoped-table list aligned with the RLS artifact', () => {
    expect([...MARKET_SCOPED_TABLES]).toEqual([
      'products',
      'suppliers',
      'merchants',
      'companies',
      'policies',
      'country_policy_gaps',
      'tax_jurisdictions',
    ]);
  });
});

const rlsApplied = process.env.MARKET_RLS_APPLIED === '1';

describe.skipIf(!rlsApplied)('row-level market isolation (requires applied RLS)', () => {
  async function seedTwoMarkets() {
    const mk = async (code: string) => {
      const id = newId();
      await db.insert(countries).values({
        id,
        code,
        name: `Iso ${code}`,
        phonePrefix: '+000',
        currencyCode: 'TND',
        defaultLanguage: 'ar',
        isActive: true,
      });
      return id;
    };
    const a = await mk('W1');
    const b = await mk('W2');
    const addProduct = async (countryId: string) => {
      const id = newId();
      await db.insert(products).values({
        id,
        sellerId: newId(),
        sellerType: 'SUPPLIER',
        categoryId: newId(),
        name: `Iso product ${id}`,
        slug: `iso-product-${id}`,
        sku: `ISO-${id}`,
        currencyCode: 'TND',
        basePrice: '10.0000',
        countryId,
        status: 'ACTIVE',
      });
      return id;
    };
    return { a, b, productA: await addProduct(a), productB: await addProduct(b) };
  }

  it('does not return another market’s rows under an enforced scope', async () => {
    const { a, b, productA, productB } = await seedTwoMarkets();
    const rows = await withMarketScope(
      db,
      a,
      async (scoped) => {
        const res = (await scoped.execute(sql`select id from products where id in (${productA}, ${productB})`)) as unknown as {
          rows: { id: string }[];
        };
        return res.rows.map((r) => r.id);
      },
      'enforce',
    );
    expect(rows).toEqual([productA]);
  });

  it('returns no rows at all in enforce mode without a scope', async () => {
    await seedTwoMarkets();
    const rows = await withMarketScope(
      db,
      null,
      async (scoped) => {
        const res = (await scoped.execute(sql`select count(*)::int as count from products`)) as unknown as {
          rows: { count: number }[];
        };
        return res.rows[0]?.count ?? -1;
      },
      'enforce',
    );
    expect(rows).toBe(0);
  });

  it('refuses a write attributed to another market', async () => {
    const { a, b } = await seedTwoMarkets();
    await expect(
      withMarketScope(
        db,
        a,
        async (scoped) => {
          await scoped.insert(products).values({
            id: newId(),
            sellerId: newId(),
            sellerType: 'SUPPLIER',
            categoryId: newId(),
            name: 'Cross-market write',
            slug: `x-${newId()}`,
            sku: `X-${newId()}`,
            currencyCode: 'TND',
            basePrice: '10.0000',
            countryId: b,
            status: 'ACTIVE',
          });
        },
        'enforce',
      ),
    ).rejects.toThrow();
  });
});
