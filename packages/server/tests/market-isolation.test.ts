import { afterAll, describe, it, expect } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db, type DB } from '../src/db/client.js';
import { countries } from '../src/db/schema/geo.js';
import { products } from '../src/db/schema/products.js';
import { newId } from '../src/lib/ids.js';
import {
  MARKET_SCOPED_TABLES,
  MarketScopeError,
  assertRowInMarket,
  isRowInMarket,
  normalizeMarketScope,
  setMarketScope,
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
  const createdMarkets: string[] = [];
  const createdProducts: string[] = [];

  afterAll(async () => {
    // Fixtures are removed so repeated runs against a persistent test database
    // stay clean (the country code column is only two characters wide).
    for (const id of createdProducts) await db.delete(products).where(eq(products.id, id));
    for (const id of createdMarkets) await db.delete(countries).where(eq(countries.id, id));
  });

  /** `countries.code` is varchar(2): probe for a free code instead of assuming one. */
  async function freeCode(): Promise<string> {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 200; attempt++) {
      const code = alphabet[Math.floor(Math.random() * alphabet.length)] + alphabet[Math.floor(Math.random() * alphabet.length)];
      const [taken] = await db.select({ id: countries.id }).from(countries).where(eq(countries.code, code)).limit(1);
      if (!taken) return code;
    }
    throw new Error('could not allocate a free country code for the isolation fixtures');
  }

  async function seedTwoMarkets() {
    const mk = async () => {
      const id = newId();
      const code = await freeCode();
      await db.insert(countries).values({
        id,
        code,
        name: `Iso ${code}`,
        phonePrefix: '+000',
        currencyCode: 'TND',
        defaultLanguage: 'ar',
        isActive: true,
      });
      createdMarkets.push(id);
      return id;
    };
    const a = await mk();
    const b = await mk();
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
      createdProducts.push(id);
      return id;
    };
    return { a, b, productA: await addProduct(a), productB: await addProduct(b) };
  }

  const visibleIds = async (scoped: DB, ids: string[]) => {
    const res = (await scoped.execute(
      sql`select id from products where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) order by id`,
    )) as unknown as { rows: { id: string }[] };
    return res.rows.map((r) => r.id);
  };

  it('shows the scoped market’s rows and hides the other market’s rows', async () => {
    const { a, productA, productB } = await seedTwoMarkets();
    const seen = await withMarketScope(db, a, (scoped) => visibleIds(scoped, [productA, productB]), 'enforce');
    expect(seen).toEqual([productA]);
  });

  it('returns no rows at all in enforce mode without a scope', async () => {
    const { productA } = await seedTwoMarkets();
    const seen = await withMarketScope(db, null, (scoped) => visibleIds(scoped, [productA]), 'enforce');
    expect(seen).toEqual([]);
  });

  it('treats a tampered scope (unknown market id) as empty, not as “everything”', async () => {
    const { productA, productB } = await seedTwoMarkets();
    const seen = await withMarketScope(db, newId(), (scoped) => visibleIds(scoped, [productA, productB]), 'enforce');
    expect(seen).toEqual([]);
  });

  it('switching the scope inside one transaction follows the last scope', async () => {
    const { a, b, productA, productB } = await seedTwoMarkets();
    const seen = await withMarketScope(
      db,
      a,
      async (scoped) => {
        await setMarketScope(scoped, b, 'enforce');
        return visibleIds(scoped, [productA, productB]);
      },
      'enforce',
    );
    expect(seen).toEqual([productB]);
  });

  it('does not leak the scope to the next statement on the same connection', async () => {
    const { a, productA, productB } = await seedTwoMarkets();
    await withMarketScope(db, a, (scoped) => visibleIds(scoped, [productA]), 'enforce');
    // Back on the pool: unscoped `compat` must see both rows again.
    const after = await visibleIds(db, [productA, productB]);
    expect(after.sort()).toEqual([productA, productB].sort());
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

  it('refuses an unattributed write when a scope is set', async () => {
    const { a } = await seedTwoMarkets();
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
            name: 'Unattributed write',
            slug: `u-${newId()}`,
            sku: `U-${newId()}`,
            currencyCode: 'TND',
            basePrice: '10.0000',
            countryId: null,
            status: 'ACTIVE',
          });
        },
        'enforce',
      ),
    ).rejects.toThrow();
  });
});
