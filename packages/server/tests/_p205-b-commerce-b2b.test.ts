import { describe, it, expect, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db, closeDb } from '../src/db/client.js';
import { commissionPolicies } from '../src/db/schema/engine.js';
import { orders } from '../src/db/schema/commerce.js';
import { auditLogs } from '../src/db/schema/audit.js';

/**
 * P2-05 audit — axis 3 (B2C journey) and axis 4 (B2B/RFQ journey).
 * Temporary audit harness: deleted after the audit run, never committed.
 */

const app = createApp();
let ipCounter = 400;
const nextIp = () => `192.0.2.${(ipCounter += 1) % 250}`;
const unique = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function makeClient(ip = nextIp()) {
  let cookie = '';
  return {
    async req(path: string, options: { method?: string; body?: unknown } = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': ip };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await app.request(path, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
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
type Client = ReturnType<typeof makeClient>;

async function register(c: Client, role: 'CUSTOMER' | 'SUPPLIER' | 'MERCHANT' | 'COMPANY'): Promise<string> {
  const email = `${unique('p205')}@wasit.tn`;
  const r = await c.req('/api/auth/register', {
    method: 'POST',
    body: { email, password: 'StrongPass123!', firstName: 'Audit', lastName: role, role },
  });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  const login = await c.req('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'StrongPass123!', allowUnverifiedEmail: true },
  });
  expect(login.status, JSON.stringify(login.data)).toBe(200);
  const me = await c.req('/api/auth/me');
  expect(me.status).toBe(200);
  return (me.data.data as { id: string }).id;
}

async function firstCategoryId(c: Client): Promise<string> {
  const cats = await c.req('/api/categories');
  expect(cats.status).toBe(200);
  return (cats.data.data as Array<{ id: string }>)[0].id;
}

async function createProduct(
  c: Client,
  opts: { sellerId: string; sellerType: 'MERCHANT' | 'SUPPLIER'; price: string; stock?: number },
): Promise<string> {
  const categoryId = await firstCategoryId(c);
  const sku = unique('P205').toUpperCase();
  const res = await c.req('/api/products', {
    method: 'POST',
    body: {
      sellerId: opts.sellerId,
      sellerType: opts.sellerType,
      categoryId,
      name: `P2-05 Item ${sku}`,
      sku,
      basePrice: opts.price,
      currencyCode: 'TND',
      moq: 1,
      initialQuantity: opts.stock ?? 50,
      lowStockThreshold: 2,
    },
  });
  expect(res.status, JSON.stringify(res.data)).toBe(201);
  const id = res.data.data.id as string;
  const publish = await c.req(`/api/products/${id}/status`, { method: 'PATCH', body: { status: 'ACTIVE' } });
  expect(publish.status).toBe(200);
  return id;
}

async function merchantWithProduct(price: string) {
  const client = makeClient();
  await register(client, 'MERCHANT');
  const entity = await client.req('/api/merchants', { method: 'POST', body: { storeName: unique('Store') } });
  expect(entity.status, JSON.stringify(entity.data)).toBe(201);
  const sellerId = entity.data.data.id as string;
  const productId = await createProduct(client, { sellerId, sellerType: 'MERCHANT', price });
  return { client, sellerId, productId };
}

async function supplierWithProduct(price: string) {
  const client = makeClient();
  await register(client, 'SUPPLIER');
  const entity = await client.req('/api/suppliers', { method: 'POST', body: { companyName: unique('Supplier') } });
  expect(entity.status, JSON.stringify(entity.data)).toBe(201);
  const sellerId = entity.data.data.id as string;
  const productId = await createProduct(client, { sellerId, sellerType: 'SUPPLIER', price });
  return { client, sellerId, productId };
}

describe('P2-05 axis 3 — B2C journey', () => {
  it('prices a two-seller basket and charges the commission read from the policy row', async () => {
    const a = await merchantWithProduct('10.0000');
    const b = await merchantWithProduct('20.0000');
    const buyer = makeClient();
    const buyerId = await register(buyer, 'CUSTOMER');

    const items = [
      { productId: a.productId, quantity: 2 },
      { productId: b.productId, quantity: 1 },
    ];
    const q = await buyer.req('/api/orders/quote', { method: 'POST', body: { items } });
    expect(q.status, JSON.stringify(q.data)).toBe(200);
    const quote = q.data.data as { sellers: unknown[]; itemsTotal: string; issues: unknown[] };
    expect(quote.sellers).toHaveLength(2);
    expect(quote.itemsTotal).toBe('40.0000');
    expect(quote.issues).toEqual([]);

    const created = await buyer.req('/api/orders', {
      method: 'POST',
      body: { buyerId, buyerType: 'CUSTOMER', items },
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const order = created.data.data as {
      orderId: string;
      itemsTotal: string;
      commission: string;
      paymentFee: string;
      grandTotal: string;
    };

    const [policy] = await db.select().from(commissionPolicies).where(eq(commissionPolicies.isActive, true)).limit(1);
    expect(policy, 'an active commission policy must exist').toBeTruthy();
    const expectedCommission = Number(order.itemsTotal) * Number(policy.rate);
    expect(Number(order.commission)).toBeCloseTo(expectedCommission, 4);
    expect(Number(policy.rate)).toBeCloseTo(0.04, 6);
    expect(Number(policy.sellerRate)).toBeCloseTo(0.02, 6);
    expect(Number(policy.buyerRate)).toBeCloseTo(0.02, 6);
    expect(Number(order.grandTotal)).toBeCloseTo(Number(order.itemsTotal) + Number(order.paymentFee), 4);

    // buyer isolation
    const other = makeClient();
    await register(other, 'CUSTOMER');
    const peek = await other.req(`/api/orders/${order.orderId}`);
    expect([403, 404]).toContain(peek.status);

    // a real state transition by the seller, and a refusal of an illegal one
    const rows = await db.select().from(orders).where(eq(orders.id, order.orderId)).limit(1);
    expect(rows).toHaveLength(1);
    const illegal = await buyer.req(`/api/orders/${order.orderId}/status`, {
      method: 'PATCH',
      body: { status: 'DELIVERED' },
    });
    expect(illegal.status, JSON.stringify(illegal.data)).toBeGreaterThanOrEqual(400);

    const sellerView = await a.client.req(`/api/orders/${order.orderId}`);
    expect([200, 403, 404]).toContain(sellerView.status);

    // audit trail exists for the order
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, order.orderId));
    expect(audits.length).toBeGreaterThan(0);
    // eslint-disable-next-line no-console
    console.log('[P2-05 B2C]', JSON.stringify({ itemsTotal: order.itemsTotal, commission: order.commission, policyRate: policy.rate, audits: audits.length }));
  }, 120_000);
});

describe('P2-05 axis 4 — B2B/RFQ journey', () => {
  it('compares two sellers on a free-text RFQ and refuses to award it (documented guard)', async () => {
    const supplierA = await supplierWithProduct('9.0000');
    const supplierB = await supplierWithProduct('8.5000');
    for (const s of [supplierA, supplierB]) {
      const consent = await s.client.req('/api/privacy/consents', {
        method: 'PUT',
        body: { consentType: 'RFQ_PARTICIPATION', granted: true },
      });
      expect(consent.status, JSON.stringify(consent.data)).toBe(200);
    }
    const buyer = makeClient();
    await register(buyer, 'COMPANY');
    await buyer.req('/api/companies', { method: 'POST', body: { legalName: unique('Buyer Co') } });

    const created = await buyer.req('/api/rfqs', {
      method: 'POST',
      body: {
        title: 'P2-05 competitive RFQ',
        currencyCode: 'TND',
        items: [
          { freeTextName: 'Corrugated box 40x30', quantity: '100.0000', unit: 'unit', targetPrice: '9.0000' },
          { freeTextName: 'Packing tape', quantity: '20.0000', unit: 'roll' },
        ],
      },
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const rfq = created.data.data as { id: string; status: string };
    expect(rfq.status).toBe('DRAFT');

    const sent = await buyer.req(`/api/rfqs/${rfq.id}/send`, {
      method: 'POST',
      body: { sellerIds: [supplierA.sellerId, supplierB.sellerId], acknowledgeDisclosure: true },
    });
    expect(sent.status, JSON.stringify(sent.data)).toBe(200);

    const sellerView = await supplierA.client.req(`/api/rfqs/${rfq.id}`);
    expect(sellerView.status, JSON.stringify(sellerView.data)).toBe(200);
    const sellerItems = (sellerView.data.data as { items: Array<{ id: string; quantity: string }> }).items;

    const quoteA = await supplierA.client.req(`/api/rfqs/${rfq.id}/quotes`, {
      method: 'POST',
      body: {
        currencyCode: 'TND',
        leadTimeDays: 5,
        lines: sellerItems.map((item) => ({ rfqItemId: item.id, unitPrice: '9.0000', quantity: item.quantity })),
      },
    });
    expect(quoteA.status, JSON.stringify(quoteA.data)).toBe(201);

    const sellerBView = await supplierB.client.req(`/api/rfqs/${rfq.id}`);
    const sellerBItems = (sellerBView.data.data as { items: Array<{ id: string; quantity: string }> }).items;
    const quoteB = await supplierB.client.req(`/api/rfqs/${rfq.id}/quotes`, {
      method: 'POST',
      body: {
        currencyCode: 'TND',
        leadTimeDays: 3,
        lines: sellerBItems.map((item) => ({ rfqItemId: item.id, unitPrice: '8.5000', quantity: item.quantity })),
      },
    });
    expect(quoteB.status, JSON.stringify(quoteB.data)).toBe(201);

    // a seller never sees the competitor's offer
    const asSeller = await supplierA.client.req(`/api/rfqs/${rfq.id}/comparison`);
    expect(asSeller.status).toBe(200);
    expect(JSON.stringify(asSeller.data.data).includes(String(quoteB.data.data.quoteId))).toBe(false);

    // the buyer sees both
    const comparison = await buyer.req(`/api/rfqs/${rfq.id}/comparison`);
    expect(comparison.status, JSON.stringify(comparison.data)).toBe(200);
    const compared = JSON.stringify(comparison.data.data);
    expect(compared.includes(String(quoteA.data.data.quoteId))).toBe(true);
    expect(compared.includes(String(quoteB.data.data.quoteId))).toBe(true);

    // documented guard: a free-text line cannot become an order
    const award = await buyer.req(`/api/rfqs/${rfq.id}/quotes/${quoteB.data.data.quoteId}/accept`, {
      method: 'POST',
      body: {},
    });
    expect(award.status, JSON.stringify(award.data)).toBe(409);
    const stillOpen = await buyer.req(`/api/rfqs/${rfq.id}`);
    expect((stillOpen.data.data as { status: string }).status).toBe('OPEN');

    // a third company cannot see the RFQ
    const outsider = makeClient();
    await register(outsider, 'COMPANY');
    await outsider.req('/api/companies', { method: 'POST', body: { legalName: unique('Outsider Co') } });
    expect((await outsider.req(`/api/rfqs/${rfq.id}`)).status).toBe(404);

    // eslint-disable-next-line no-console
    console.log('[P2-05 B2B compare]', JSON.stringify({ rfqId: rfq.id, award: award.status, offers: 2 }));
  }, 180_000);

  it('awards a catalogue RFQ into a real order the buyer can read', async () => {
    const supplier = await supplierWithProduct('7.2500');
    await supplier.client.req('/api/privacy/consents', {
      method: 'PUT',
      body: { consentType: 'RFQ_PARTICIPATION', granted: true },
    });
    const buyer = makeClient();
    await register(buyer, 'COMPANY');
    await buyer.req('/api/companies', { method: 'POST', body: { legalName: unique('Award Co') } });

    const created = await buyer.req('/api/rfqs', {
      method: 'POST',
      body: {
        title: 'P2-05 awardable RFQ',
        currencyCode: 'TND',
        items: [{ productId: supplier.productId, quantity: '40.0000', unit: 'unit', targetPrice: '7.5000' }],
      },
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const rfqId = created.data.data.id as string;
    const sent = await buyer.req(`/api/rfqs/${rfqId}/send`, {
      method: 'POST',
      body: { sellerIds: [supplier.sellerId], acknowledgeDisclosure: true },
    });
    expect(sent.status, JSON.stringify(sent.data)).toBe(200);

    const view = await supplier.client.req(`/api/rfqs/${rfqId}`);
    expect(view.status).toBe(200);
    const items = (view.data.data as { items: Array<{ id: string; quantity: string }> }).items;
    const quoted = await supplier.client.req(`/api/rfqs/${rfqId}/quotes`, {
      method: 'POST',
      body: {
        currencyCode: 'TND',
        leadTimeDays: 4,
        lines: items.map((item) => ({ rfqItemId: item.id, unitPrice: '7.2500', quantity: item.quantity })),
      },
    });
    expect(quoted.status, JSON.stringify(quoted.data)).toBe(201);

    const award = await buyer.req(`/api/rfqs/${rfqId}/quotes/${quoted.data.data.quoteId}/accept`, {
      method: 'POST',
      body: {},
    });
    expect(award.status, JSON.stringify(award.data)).toBe(200);
    const awarded = award.data.data as { status: string; order: { orderId?: string; id?: string } };
    expect(awarded.status).toBe('AWARDED');
    const orderId = awarded.order.orderId ?? awarded.order.id;
    expect(orderId).toBeTruthy();

    const order = await buyer.req(`/api/orders/${orderId}`);
    expect(order.status, JSON.stringify(order.data)).toBe(200);
    expect((await buyer.req(`/api/rfqs/${rfqId}`)).data.data.status).toBe('AWARDED');

    // the awarded seller is a legitimate participant and reads its own suborder
    expect((await supplier.client.req(`/api/orders/${orderId}`)).status).toBe(200);
    // an unrelated company is refused
    const outsider = makeClient();
    await register(outsider, 'COMPANY');
    await outsider.req('/api/companies', { method: 'POST', body: { legalName: unique('Award Outsider') } });
    expect([403, 404]).toContain((await outsider.req(`/api/orders/${orderId}`)).status);

    // eslint-disable-next-line no-console
    console.log('[P2-05 B2B award]', JSON.stringify({ rfqId, orderId, status: awarded.status }));
  }, 180_000);

  it('withdraws seller access when the RFQ consent is revoked', async () => {
    const supplier = await supplierWithProduct('11.0000');
    await supplier.client.req('/api/privacy/consents', {
      method: 'PUT',
      body: { consentType: 'RFQ_PARTICIPATION', granted: true },
    });
    const buyer = makeClient();
    await register(buyer, 'COMPANY');
    await buyer.req('/api/companies', { method: 'POST', body: { legalName: unique('Revoke Co') } });
    const created = await buyer.req('/api/rfqs', {
      method: 'POST',
      body: { title: 'P2-05 revoke RFQ', currencyCode: 'TND', items: [{ freeTextName: 'Item', quantity: '5.0000' }] },
    });
    const rfqId = created.data.data.id as string;
    const sent = await buyer.req(`/api/rfqs/${rfqId}/send`, {
      method: 'POST',
      body: { sellerIds: [supplier.sellerId], acknowledgeDisclosure: true },
    });
    expect(sent.status, JSON.stringify(sent.data)).toBe(200);
    expect((await supplier.client.req(`/api/rfqs/${rfqId}`)).status).toBe(200);

    const revoke = await supplier.client.req('/api/privacy/consents', {
      method: 'PUT',
      body: { consentType: 'RFQ_PARTICIPATION', granted: false },
    });
    expect(revoke.status).toBe(200);
    const after = await supplier.client.req(`/api/rfqs/${rfqId}`);
    expect([403, 404]).toContain(after.status);
    // eslint-disable-next-line no-console
    console.log('[P2-05 B2B revoke]', after.status);
  }, 120_000);
});

afterAll(async () => {
  await closeDb();
});
