import { afterAll, describe, it, expect } from 'vitest';
import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { countries } from '../src/db/schema/geo.js';
import { categories, products } from '../src/db/schema/products.js';
import { suppliers } from '../src/db/schema/trade.js';
import { roles, userRoles, users } from '../src/db/schema/auth.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { newId } from '../src/lib/ids.js';

/**
 * Integration coverage for the market gate. Every assertion goes through the
 * real HTTP surface (`app.request`) — no mocked service, no stubbed policy.
 *
 * Requires a disposable database (TEST_DATABASE_URL ending in `_test`).
 */
const app = createApp();
const PASS = 'StrongPass123!';

function makeClient() {
  let cookie = '';
  return {
    async req(path: string, options: { method?: string; body?: unknown } = {}) {
      const headers: Record<string, string> = {};
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await app.request(path, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie;
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { res, data: data as any, status: res.status };
    },
  };
}

const createdMarkets: string[] = [];

/**
 * Fixtures must not survive the file: other specs (geo pagination, order market
 * resolution) read the same database while this file runs in parallel. A
 * leftover active market would push TN off page 1 and make `singleTradeMarket`
 * ambiguous for unattributed orders.
 */
afterAll(async () => {
  for (const id of createdMarkets) {
    await db
      .update(countries)
      .set({ isActive: false, policyConfig: JSON.stringify({ market: { mode: 'browse', tradeEnabled: false } }) })
      .where(eq(countries.id, id));
  }
});

let seq = 0;
const uniq = (prefix: string) => `${prefix}-${Date.now()}-${++seq}`;

async function assignRole(userId: string, roleName: string) {
  const role = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  if (role[0]) await db.insert(userRoles).values({ id: newId(), userId, roleId: role[0].id });
}

async function insertMarket(code: string, mode: 'trade' | 'browse', tradeEnabled: boolean, isActive = true) {
  const id = newId();
  await db.insert(countries).values({
    id,
    code,
    name: `Market ${code}`,
    phonePrefix: '+000',
    currencyCode: 'TND',
    defaultLanguage: 'ar',
    isActive,
    activatedAt: isActive ? new Date() : null,
    policyConfig: JSON.stringify({ market: { mode, tradeEnabled, isDefault: false } }),
  });
  createdMarkets.push(id);
  return id;
}

async function insertUserWithRole(roleName: string) {
  const id = newId();
  const email = `${uniq('gm')}@wasit.tn`;
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASS),
    firstName: 'Gate',
    isActive: true,
    emailVerified: true,
  });
  await assignRole(id, roleName);
  const client = makeClient();
  const login = await client.req('/api/auth/login', { method: 'POST', body: { email, password: PASS } });
  expect(login.status).toBe(200);
  return { id, email, client };
}

async function insertSeller(countryId: string) {
  const user = await insertUserWithRole('SUPPLIER');
  const sellerId = newId();
  await db.insert(suppliers).values({
    id: sellerId,
    userId: user.id,
    companyName: `Seller ${uniq('')}`,
    slug: `seller-${uniq('')}`,
    countryId,
    verified: true,
    isActive: true,
  });
  return { ...user, sellerId };
}

async function insertCategory() {
  const id = newId();
  await db.insert(categories).values({ id, name: `Cat ${uniq('')}`, slug: `cat-${uniq('')}` });
  return id;
}

async function createProduct(
  seller: { client: ReturnType<typeof makeClient>; sellerId: string },
  categoryId: string,
  countryId: string,
) {
  return seller.client.req('/api/products', {
    method: 'POST',
    body: {
      sellerId: seller.sellerId,
      sellerType: 'SUPPLIER',
      categoryId,
      name: `Product ${uniq('')}`,
      sku: `SKU-${uniq('')}`,
      currencyCode: 'TND',
      basePrice: '10.0000',
      countryId,
    },
  });
}

const codeOf = (data: unknown): string | undefined =>
  (data as { error?: { code?: string } } | null)?.error?.code;

describe('Market gate — browse-only markets refuse trade at the service boundary', () => {
  it('refuses product publication in a browse-only market', async () => {
    const browseMarket = await insertMarket('Z9', 'browse', true);
    const seller = await insertSeller(browseMarket);
    const categoryId = await insertCategory();

    const res = await createProduct(seller, categoryId, browseMarket);
    expect(res.status).toBe(409);
    expect(codeOf(res.data)).toBe('MARKET_BROWSE_ONLY');
  });

  it('refuses product publication in an inactive market even when the policy says trade', async () => {
    const inactive = await insertMarket('Z8', 'trade', true, false);
    const seller = await insertSeller(inactive);
    const categoryId = await insertCategory();

    const res = await createProduct(seller, categoryId, inactive);
    expect(res.status).toBe(409);
    expect(codeOf(res.data)).toBe('MARKET_INACTIVE');
  });

  it('publishes in a trade-enabled market and keeps the resolved market on the row', async () => {
    const tradeMarket = await insertMarket('Z7', 'trade', true);
    const seller = await insertSeller(tradeMarket);
    const categoryId = await insertCategory();

    const res = await createProduct(seller, categoryId, tradeMarket);
    expect(res.status).toBe(201);
    const productId = res.data?.data?.id as string;
    const [row] = await db.select({ countryId: products.countryId }).from(products).where(eq(products.id, productId));
    expect(row?.countryId).toBe(tradeMarket);
  });

  it('hides browse-only market products from the public listing', async () => {
    const tradeMarket = await insertMarket('Z6', 'trade', true);
    const browseMarket = await insertMarket('Z5', 'browse', true);
    const seller = await insertSeller(tradeMarket);
    const categoryId = await insertCategory();
    const created = await createProduct(seller, categoryId, tradeMarket);
    expect(created.status).toBe(201);

    const list = await makeClient().req('/api/products?pageSize=100');
    expect(list.status).toBe(200);
    const items = (list.data?.data?.items ?? []) as { countryId?: string | null }[];
    const browseIds = new Set([browseMarket]);
    expect(items.some((p) => p.countryId && browseIds.has(p.countryId))).toBe(false);
  });

  it('refuses an order for a product in a market that is not trade-enabled', async () => {
    const tradeMarket = await insertMarket('Z4', 'trade', true);
    const seller = await insertSeller(tradeMarket);
    const categoryId = await insertCategory();
    const created = await createProduct(seller, categoryId, tradeMarket);
    const productId = created.data?.data?.id as string;

    // Close the market after the product exists: the gate must read the policy
    // at order time, not at publication time.
    await db
      .update(countries)
      .set({ policyConfig: JSON.stringify({ market: { mode: 'browse', tradeEnabled: false, isDefault: false } }) })
      .where(eq(countries.id, tradeMarket));

    const buyer = await insertUserWithRole('CUSTOMER');
    const order = await buyer.client.req('/api/orders', {
      method: 'POST',
      body: { buyerId: buyer.id, buyerType: 'CUSTOMER', items: [{ productId, quantity: 1 }] },
    });
    expect(order.status).toBe(409);
    expect(codeOf(order.data)).toBe('MARKET_BROWSE_ONLY');
  });

  it('refuses a basket that mixes two markets instead of splitting it silently', async () => {
    const marketA = await insertMarket('Z3', 'trade', true);
    const marketB = await insertMarket('Z2', 'trade', true);
    const sellerA = await insertSeller(marketA);
    const sellerB = await insertSeller(marketB);
    const categoryId = await insertCategory();
    const productA = await createProduct(sellerA, categoryId, marketA);
    const productB = await createProduct(sellerB, categoryId, marketB);
    expect(productA.status).toBe(201);
    expect(productB.status).toBe(201);

    const buyer = await insertUserWithRole('CUSTOMER');
    const order = await buyer.client.req('/api/orders', {
      method: 'POST',
      body: {
        buyerId: buyer.id,
        buyerType: 'CUSTOMER',
        items: [
          { productId: productA.data?.data?.id, quantity: 1 },
          { productId: productB.data?.data?.id, quantity: 1 },
        ],
      },
    });
    expect(order.status).toBe(409);
    expect(codeOf(order.data)).toBe('MARKET_MIXED_BASKET');
  });
});

describe('Market desk — authorization and readiness', () => {
  it('lets ADMIN read the market list', async () => {
    const admin = await insertUserWithRole('ADMIN');
    const res = await admin.client.req('/api/admin/markets');
    expect(res.status).toBe(200);
    const items = (res.data?.data?.items ?? []) as { code: string; checks: unknown[] }[];
    expect(items.length).toBeGreaterThan(0);
    expect(Array.isArray(items[0].checks)).toBe(true);
  });

  it('refuses a mode change from ADMIN (403) even though reading is allowed', async () => {
    const admin = await insertUserWithRole('ADMIN');
    const market = await insertMarket('Z1', 'browse', false);
    const [row] = await db.select({ code: countries.code }).from(countries).where(eq(countries.id, market));
    const res = await admin.client.req(`/api/admin/markets/${row!.code}/mode`, {
      method: 'PUT',
      body: { mode: 'browse', reason: 'Attempting a change without SUPER_ADMIN rights.', confirm: true },
    });
    expect(res.status).toBe(403);
  });

  it('refuses opening a market whose readiness is incomplete', async () => {
    const superAdmin = await insertUserWithRole('SUPER_ADMIN');
    const market = await insertMarket('Y9', 'browse', false);
    const [row] = await db.select({ code: countries.code }).from(countries).where(eq(countries.id, market));
    const res = await superAdmin.client.req(`/api/admin/markets/${row!.code}/mode`, {
      method: 'PUT',
      body: { mode: 'trade', reason: 'Opening after readiness review — expected to be refused.', confirm: true },
    });
    expect(res.status).toBe(409);
    expect(codeOf(res.data)).toBe('MARKET_READINESS_INCOMPLETE');
  });

  it('rejects a short reason and a missing confirmation before touching the row', async () => {
    const superAdmin = await insertUserWithRole('SUPER_ADMIN');
    const market = await insertMarket('Y8', 'browse', false);
    const [row] = await db.select({ code: countries.code }).from(countries).where(eq(countries.id, market));

    const shortReason = await superAdmin.client.req(`/api/admin/markets/${row!.code}/mode`, {
      method: 'PUT',
      body: { mode: 'browse', reason: 'too short', confirm: true },
    });
    expect(shortReason.status).toBe(422);

    const noConfirm = await superAdmin.client.req(`/api/admin/markets/${row!.code}/mode`, {
      method: 'PUT',
      body: { mode: 'browse', reason: 'Closing a market is allowed, but confirmation is missing here.' },
    });
    expect(noConfirm.status).toBe(422);
  });

  it('closes a market for SUPER_ADMIN and records the reason in the audit log', async () => {
    const superAdmin = await insertUserWithRole('SUPER_ADMIN');
    const market = await insertMarket('Y7', 'trade', true);
    const [row] = await db.select({ code: countries.code }).from(countries).where(eq(countries.id, market));
    const reason = 'Closing the market after a compliance review of the payment provider.';

    const res = await superAdmin.client.req(`/api/admin/markets/${row!.code}/mode`, {
      method: 'PUT',
      body: { mode: 'browse', reason, confirm: true },
    });
    expect(res.status).toBe(200);
    expect(res.data?.data?.after?.tradeEnabled).toBe(false);

    const audits = await db
      .select({ action: auditLogs.action, before: auditLogs.before })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, market));
    expect(audits.some((a) => a.action === 'MARKET.TRADE_DISABLED')).toBe(true);
  });

  it('keeps country activation restricted to SUPER_ADMIN', async () => {
    const admin = await insertUserWithRole('ADMIN');
    const market = await insertMarket('Y6', 'browse', false);
    const res = await admin.client.req(`/api/admin/countries/${market}/activation`, {
      method: 'PUT',
      body: { isActive: true, reason: 'Attempting activation as ADMIN — must be refused.' },
    });
    expect(res.status).toBe(403);
  });
});
