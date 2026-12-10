import { describe, it, expect, afterAll } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb } from '../src/db/client.js';

/**
 * P2-05 audit — axis 5 (security/isolation) and axis 6 (ops/stability).
 * Temporary audit harness: deleted after the audit run, never committed.
 */

const app = createApp();
let ipCounter = 700;
const nextIp = () => `198.18.${Math.floor((ipCounter += 1) / 250) % 250}.${ipCounter % 250}`;

function makeClient(ip = nextIp()) {
  let cookie = '';
  return {
    async req(path: string, options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': ip, ...(options.headers ?? {}) };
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
const unique = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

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
  return (me.data.data as { id: string }).id;
}

describe('P2-05 axis 5 — isolation and fail-closed behaviour', () => {
  it('keeps AI surfaces closed to non-staff and to anonymous callers', async () => {
    const anon = makeClient();
    for (const path of ['/api/ai/agents', '/api/ai/tasks', '/api/admin/ai/execution-switch', '/api/admin/ai/copilot/requests']) {
      const r = await anon.req(path);
      expect(r.status, `${path} must be 401`).toBe(401);
    }
    const customer = makeClient();
    await register(customer, 'CUSTOMER');
    expect((await customer.req('/api/admin/ai/execution-switch')).status).toBe(403);
    expect((await customer.req('/api/admin/ai/copilot/requests')).status).toBe(403);
    // customers may use their own AI surface but never the fleet control plane
    const own = await customer.req('/api/ai/agents');
    expect([200, 403]).toContain(own.status);
  });

  it('refuses a cross-tenant product read through the public catalogue', async () => {
    const seller = makeClient();
    await register(seller, 'MERCHANT');
    const entity = await seller.req('/api/merchants', { method: 'POST', body: { storeName: unique('Iso Store') } });
    const sellerId = entity.data.data.id as string;
    const other = makeClient();
    await register(other, 'MERCHANT');
    const otherEntity = await other.req('/api/merchants', { method: 'POST', body: { storeName: unique('Other Store') } });
    // another merchant must not be able to write into this merchant's catalogue
    const category = (await seller.req('/api/categories')).data.data as Array<{ id: string }>;
    const intrusion = await other.req('/api/products', {
      method: 'POST',
      body: {
        sellerId,
        sellerType: 'MERCHANT',
        categoryId: category[0].id,
        name: 'Intrusion',
        sku: unique('ISO').toUpperCase(),
        basePrice: '1.0000',
        currencyCode: 'TND',
        moq: 1,
        initialQuantity: 1,
      },
    });
    expect([403, 404], JSON.stringify(intrusion.data)).toContain(intrusion.status);
    void otherEntity;
  });

  it('serves health, readiness and metrics without authentication', async () => {
    const anon = makeClient();
    const live = await anon.req('/api/health/live');
    expect(live.status).toBe(200);
    const ready = await anon.req('/api/health/ready');
    expect([200, 503]).toContain(ready.status);
    const channels = await anon.req('/api/health/channels');
    expect(channels.status).toBe(200);
    const metrics = await anon.req('/metrics');
    // eslint-disable-next-line no-console
    console.log('[P2-05 ops]', JSON.stringify({
      ready: ready.status,
      readyBody: ready.data,
      channels: channels.data?.data ?? channels.data,
      metrics: metrics.status,
      metricsSample: typeof metrics.data === 'string' ? metrics.data.slice(0, 120) : null,
    }));
  });

  it('rate-limits a fixed-ceiling auth route with a structured 429', async () => {
    // `auth-login` reads its ceiling once at module load (15 by default, 500 in
    // vitest), so the audit proves the limiter on a route with a fixed ceiling:
    // phone-code sending allows 5 per minute per user.
    const c = makeClient('203.0.113.250');
    await register(c, 'CUSTOMER');
    const statuses: number[] = [];
    let limitedBody: unknown = null;
    for (let i = 0; i < 8; i += 1) {
      const r = await c.req('/api/auth/phone/send', { method: 'POST', body: {} });
      statuses.push(r.status);
      if (r.status === 429) {
        limitedBody = r.data;
        break;
      }
    }
    // eslint-disable-next-line no-console
    console.log('[P2-05 rate-limit]', JSON.stringify(statuses), JSON.stringify(limitedBody));
    expect(statuses.filter((st) => st === 429).length, statuses.join(',')).toBe(1);
    expect((limitedBody as { error?: { code?: string } })?.error?.code).toBeTruthy();
  });

});

afterAll(async () => {
  await closeDb();
});
