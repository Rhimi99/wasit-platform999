import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import argon2 from 'argon2';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { roles, sessions, userRoles, users } from '../src/db/schema/auth.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { notifications } from '../src/db/schema/messaging.js';
import { securityBlocks, securityEvents } from '../src/db/schema/security.js';
import { rateLimitCounters } from '../src/db/schema/rate_limit.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { invalidateBlockedIps, resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { isAutoContainable } from '../src/lib/wcdc/types.js';
import { setEmergencyAlertSender } from '../src/modules/security/emergency-limit.js';
import {
  ABSOLUTE_MAX_EMERGENCY_UNBLOCK_MAX,
  ABSOLUTE_MAX_EMERGENCY_UNBLOCK_WINDOW_SECONDS,
  DEFAULT_EMERGENCY_UNBLOCK_MAX,
  effectiveEmergencyUnblockMax,
  effectiveEmergencyUnblockWindowSeconds,
  emergencyUnblockLimitNow,
} from '../src/modules/security/emergency-limit.js';
import { PostgresRateLimitStore } from '../src/lib/rate-limit/postgres.js';
import { resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { setRateLimitStore } from '../src/lib/rate-limit/resolve.js';
import { env } from '../src/lib/env.js';
import type { UserRole } from '@wasit/shared';

/**
 * WCDC-HARDEN-01 — metering the one route an address block lets through.
 *
 * The emergency path is exempt from WCDC's blocking guard by design: the account
 * that can lift a block may be the one behind it. These cases pin the hardening
 * of that exemption — a per-account budget in the shared store, a fail-closed
 * counter, an audit row for every attempt, and WCDC visibility that never
 * refuses the recovery itself.
 */

const app = createApp();
const createdUserIds: string[] = [];
const PASSWORD = 'Emergency!2026-xyz';
const PATH = '/api/admin/security/emergency-unblock';
let baseUrl = '';
let server: ReturnType<typeof serve> | null = null;
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;
const savedMax = env.SECURITY_EMERGENCY_UNBLOCK_MAX;
const savedWindow = env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS;
const savedBurstMax = env.WCDC_BURST_MAX;
const savedBurstWindow = env.WCDC_BURST_WINDOW_SECONDS;

function makeClient(ip: string) {
  let cookie = '';
  return {
    ip,
    get cookie() {
      return cookie;
    },
    async req(path: string, options: { method?: string; body?: unknown } = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': ip };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await fetch(`${baseUrl}${path}`, {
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
      return { data: data as any, status: res.status, retryAfter: res.headers.get('retry-after') };
    },
  };
}

async function createUser(role: UserRole, tag: string, ip: string) {
  const id = randomUUID();
  createdUserIds.push(id);
  const email = `emerg-${tag}-${randomUUID()}@wasit.tn`;
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD),
    firstName: tag,
    isActive: true,
    emailVerified: true,
  });
  const [roleRow] = await db.select().from(roles).where(eq(roles.name, role)).limit(1);
  if (roleRow) await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: roleRow.id });
  const client = makeClient(ip);
  const login = await client.req('/api/auth/login', {
    method: 'POST',
    body: { email, password: PASSWORD, allowUnverifiedEmail: true },
  });
  expect(login.status, `login ${role}`).toBe(200);
  return { id, email, client };
}

async function blockIp(ip: string): Promise<string> {
  const id = randomUUID();
  await db.insert(securityBlocks).values({
    id,
    kind: 'IP',
    target: ip,
    reason: 'harden-01 fixture',
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  invalidateBlockedIps();
  return id;
}

async function activeBlocksOn(ip: string) {
  return db
    .select()
    .from(securityBlocks)
    .where(
      and(eq(securityBlocks.target, ip), isNull(securityBlocks.revokedAt), sql`${securityBlocks.expiresAt} > now()`),
    );
}

function emergency(client: ReturnType<typeof makeClient>, body?: unknown) {
  return client.req(PATH, { method: 'POST', body: body ?? {} });
}

async function auditRows(actorIds: string[] = createdUserIds) {
  const rows = await db.select().from(auditLogs).where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
  return rows.filter((r) => r.actorId === null || actorIds.includes(r.actorId));
}

async function outcomes(actorIds: string[] = createdUserIds): Promise<string[]> {
  const rows = await auditRows(actorIds);
  return rows.map((r) => String((r.metadata as Record<string, unknown> | null)?.outcome ?? ''));
}

async function emergencyEvents(actorIds: string[] = createdUserIds) {
  const rows = await db.select().from(securityEvents).where(eq(securityEvents.ruleId, 'EMERGENCY_RECOVERY'));
  return rows.filter((r) => (r.actorId ? actorIds.includes(r.actorId) : true));
}

let gm: Awaited<ReturnType<typeof createUser>>;
let gm2: Awaited<ReturnType<typeof createUser>>;
let admin: Awaited<ReturnType<typeof createUser>>;

const GM_IP = '203.0.113.21';
const GM2_IP = '203.0.113.22';
const ADMIN_IP = '203.0.113.23';
const OTHER_IP = '203.0.113.24';

beforeAll(async () => {
  env.TRUSTED_PROXY_HOPS = 1;
  env.TRUSTED_PROXY_CIDRS = '127.0.0.1/32,::1/128';
  env.SECURITY_EMERGENCY_UNBLOCK_MAX = 5;
  env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS = 60;
  server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
  await new Promise<void>((resolve) => {
    const started = server as unknown as { on: (event: string, cb: () => void) => void };
    if ((server as unknown as { listening?: boolean }).listening) return resolve();
    started.on('listening', () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  gm = await createUser('SUPER_ADMIN', 'gm', GM_IP);
  gm2 = await createUser('SUPER_ADMIN', 'gm2', GM2_IP);
  admin = await createUser('ADMIN', 'admin', ADMIN_IP);
});

beforeEach(async () => {
  resetWcdcCounters();
  resetWcdcEnforcement();
  resetWcdcMiddlewareCache();
  invalidateBlockedIps();
  await resetRateLimitStore();
  env.SECURITY_EMERGENCY_UNBLOCK_MAX = 5;
  env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS = 60;
  await db.delete(securityBlocks).where(sql`${securityBlocks.target} like '203.0.113.%'`);
  await db.delete(securityEvents).where(eq(securityEvents.ruleId, 'EMERGENCY_RECOVERY'));
  await db.delete(auditLogs).where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
  await db.delete(notifications).where(inArray(notifications.userId, createdUserIds));
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  env.SECURITY_EMERGENCY_UNBLOCK_MAX = savedMax;
  env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS = savedWindow;
  env.WCDC_BURST_MAX = savedBurstMax;
  env.WCDC_BURST_WINDOW_SECONDS = savedBurstWindow;
  await resetRateLimitStore();
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  if (createdUserIds.length > 0) {
    await db.delete(sessions).where(inArray(sessions.userId, createdUserIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('per-account budget on the recovery path', () => {
  it('lets the first five calls through exactly as before', async () => {
    await blockIp(GM_IP);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await emergency(gm.client)).status);

    // The first call lifts the block; the rest have nothing to lift. Neither
    // outcome is a rate-limit refusal.
    expect(statuses).toEqual([200, 404, 404, 404, 404]);
    expect(await activeBlocksOn(GM_IP)).toHaveLength(0);
  });

  it('refuses the sixth call in the window with 429 and Retry-After', async () => {
    for (let i = 0; i < 5; i += 1) await emergency(gm.client);
    const sixth = await emergency(gm.client);

    expect(sixth.status).toBe(429);
    expect(sixth.retryAfter).toBe('60');
    expect(await outcomes([gm.id])).toContain('rate_limited');
  });

  it('does not grant a new bucket when the caller changes address', async () => {
    // Five calls from five different addresses, all as the same account.
    for (let i = 0; i < 5; i += 1) {
      const client = makeClient(`203.0.113.${100 + i}`);
      const login = await client.req('/api/auth/login', {
        method: 'POST',
        body: { email: gm.email, password: PASSWORD, allowUnverifiedEmail: true },
      });
      expect(login.status).toBe(200);
      await emergency(client);
    }
    const sixth = await emergency(makeClient('203.0.113.200'));
    // The fresh client has no cookie: the refusal is the limiter's 401, not a
    // fresh bucket. Signing in again from the new address keeps the same key.
    expect([401, 429]).toContain(sixth.status);

    const client = makeClient('203.0.113.201');
    await client.req('/api/auth/login', {
      method: 'POST',
      body: { email: gm.email, password: PASSWORD, allowUnverifiedEmail: true },
    });
    expect((await emergency(client)).status).toBe(429);
  });

  it('keeps a separate bucket per account', async () => {
    for (let i = 0; i < 5; i += 1) await emergency(gm.client);
    expect((await emergency(gm.client)).status).toBe(429);

    const other = await emergency(gm2.client);
    expect(other.status).toBe(404); // nothing to lift, but not rate-limited
  });
});

describe('the route keeps every existing condition', () => {
  it('never executes for an unauthenticated caller', async () => {
    await blockIp(ADMIN_IP);
    const anonymous = makeClient(ADMIN_IP);
    const res = await emergency(anonymous);

    expect(res.status).toBe(401);
    expect(await activeBlocksOn(ADMIN_IP)).toHaveLength(1);
  });

  it('refuses a signed-in user without SECURITY_RESPOND and audits it', async () => {
    // The block sits on another address: a block on the caller's own address
    // would be refused by the edge guard before RBAC ever runs, which is a
    // different refusal than the one under test.
    await blockIp(OTHER_IP);
    const res = await emergency(admin.client);

    expect(res.status).toBe(403);
    expect(res.data.error.code).not.toBe('SECURITY_BLOCKED');
    expect(await activeBlocksOn(OTHER_IP)).toHaveLength(1);
    expect(await outcomes([admin.id])).toContain('forbidden');
  });

  it('ignores an address supplied by the client', async () => {
    await blockIp(GM_IP);
    await blockIp(OTHER_IP);

    const res = await emergency(gm.client, { ip: OTHER_IP, target: OTHER_IP });

    expect(res.status).toBe(200);
    expect(res.data.data.ip).toBe(GM_IP);
    expect(await activeBlocksOn(GM_IP)).toHaveLength(0);
    // The address the client asked for is untouched.
    expect(await activeBlocksOn(OTHER_IP)).toHaveLength(1);
  });
});

describe('the counter fails closed', () => {
  it('refuses the call when the store cannot answer, and keeps the block', async () => {
    await blockIp(GM_IP);
    setRateLimitStore({
      id: 'postgres',
      increment: (key: string) =>
        key.startsWith('security-emergency-unblock')
          ? Promise.reject(new Error('counter store down'))
          : Promise.resolve(1),
      reset: () => Promise.resolve(),
      purgeExpired: () => Promise.resolve(0),
      probe: () => Promise.reject(new Error('down')),
    });

    const res = await emergency(gm.client);

    expect(res.status).toBe(503);
    expect(await activeBlocksOn(GM_IP)).toHaveLength(1);
    expect(await outcomes([gm.id])).toContain('store_unavailable');
  });

  it('counts atomically under concurrency in the shared store', async () => {
    // The Postgres store is the one a multi-instance deployment shares; ten
    // simultaneous calls must not each read a stale count.
    setRateLimitStore(new PostgresRateLimitStore(db));
    const results = await Promise.all(Array.from({ length: 10 }, () => emergency(gm.client)));

    const allowed = results.filter((r) => r.status !== 429).length;
    const limited = results.filter((r) => r.status === 429).length;
    expect(limited).toBe(5);
    expect(allowed).toBe(5);
  });
});

describe('visibility: audit and WCDC', () => {
  it('writes an audit row for every attempt that reaches the platform', async () => {
    await blockIp(GM_IP);
    await emergency(gm.client); // lifted
    await emergency(gm.client); // nothing to lift
    await blockIp(OTHER_IP);
    await emergency(admin.client); // forbidden
    for (let i = 0; i < 4; i += 1) await emergency(gm.client); // the 6th is limited

    const seen = await outcomes();
    expect(seen).toContain('lifted');
    expect(seen).toContain('none');
    expect(seen).toContain('forbidden');
    expect(seen).toContain('rate_limited');
  });

  it('records WCDC events and alerts the GM when the limit is exceeded', async () => {
    for (let i = 0; i < 6; i += 1) await emergency(gm.client);

    const events = await emergencyEvents([gm.id]);
    const limited = events.filter((e) => (e.metadata as Record<string, unknown>)?.outcome === 'rate_limited');
    expect(limited.length).toBeGreaterThanOrEqual(1);
    expect(limited[0]!.severity).toBe('HIGH');

    const alerts = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, 'SECURITY_ALERT'), eq(notifications.userId, gm.id)));
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(alerts[0]!.title).toContain('Emergency recovery');
    // The alert names the account and the route, never a token.
    const payload = JSON.stringify(alerts[0]!.data);
    expect(payload).toContain(PATH);
    expect(payload.toLowerCase()).not.toContain('wasit_session');
  });

  it('records a successful recovery without hiding it', async () => {
    await blockIp(GM_IP);
    await emergency(gm.client);

    const events = await emergencyEvents([gm.id]);
    expect(events.some((e) => (e.metadata as Record<string, unknown>)?.outcome === 'lifted')).toBe(true);
  });

  it('meters the path without ever refusing the recovery itself', async () => {
    // A burst policy tight enough to flag ordinary traffic. The recovery path
    // must still answer — it is metered, never throttled — and the traffic must
    // show up as an address-burst signal.
    env.WCDC_BURST_MAX = 3;
    env.WCDC_BURST_WINDOW_SECONDS = 300;
    resetWcdcMiddlewareCache();
    await blockIp(GM_IP);

    const statuses: number[] = [];
    for (let i = 0; i < 30; i += 1) statuses.push((await emergency(gm.client)).status);

    // No WCDC refusal at all: the only refusals are the account budget.
    expect(statuses.filter((s) => s === 403)).toHaveLength(0);
    expect(statuses[0]).toBe(200);
    expect(statuses.filter((s) => s === 429)).toHaveLength(25);

    const burst = (await emergencyEvents([gm.id])).filter(
      (e) => (e.metadata as Record<string, unknown>)?.outcome === 'address_burst',
    );
    expect(burst).toHaveLength(1);
    expect((burst[0]!.metadata as Record<string, unknown>).requests).toBe(30);
  });
});

describe('configuration cannot widen the ceiling', () => {
  it('clamps the configured limit to the compiled-in maximum', () => {
    expect(effectiveEmergencyUnblockMax(365)).toBe(ABSOLUTE_MAX_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockMax(5)).toBe(5);
    expect(effectiveEmergencyUnblockMax(0)).toBe(DEFAULT_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockMax(-3)).toBe(DEFAULT_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockMax(2.5)).toBe(DEFAULT_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockMax('abc')).toBe(DEFAULT_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockMax(undefined)).toBe(DEFAULT_EMERGENCY_UNBLOCK_MAX);
    expect(effectiveEmergencyUnblockWindowSeconds(100_000)).toBe(ABSOLUTE_MAX_EMERGENCY_UNBLOCK_WINDOW_SECONDS);
    expect(effectiveEmergencyUnblockWindowSeconds(0)).toBe(60);
  });

  it('reads the ceiling from the environment at call time', () => {
    env.SECURITY_EMERGENCY_UNBLOCK_MAX = 365;
    env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS = 9_999;
    expect(emergencyUnblockLimitNow()).toEqual({
      max: ABSOLUTE_MAX_EMERGENCY_UNBLOCK_MAX,
      windowSeconds: ABSOLUTE_MAX_EMERGENCY_UNBLOCK_WINDOW_SECONDS,
    });
  });

  it('never turns its own 429s into a containment on the caller', async () => {
    // The generic 429 observer feeds RATE_LIMIT_ABUSE, which is auto-containable
    // under `limited` policy. Even then the address guard refuses to block an
    // address carrying the caller's own live session, so hammering the recovery
    // path cannot lock the manager out.
    for (let i = 0; i < 12; i += 1) await emergency(gm.client);
    const rows = await db.select().from(securityBlocks).where(eq(securityBlocks.target, GM_IP));
    expect(rows.filter((r) => r.revokedAt === null)).toHaveLength(0);
  });

  it('keeps the rule out of automatic containment', () => {
    expect(isAutoContainable('EMERGENCY_RECOVERY')).toBe(false);
  });
});

describe('alerting cannot be flooded', () => {
  async function securityAlerts(userId: string) {
    return db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, 'SECURITY_ALERT'), eq(notifications.userId, userId)));
  }

  it('raises one alert per account per window even under concurrency', async () => {
    // The shared store decides "first": ten simultaneous refusals across
    // processes must still produce a single notification per GM.
    setRateLimitStore(new PostgresRateLimitStore(db));
    for (let i = 0; i < 5; i += 1) await emergency(gm.client);
    await Promise.all(Array.from({ length: 10 }, () => emergency(gm.client)));

    expect(await securityAlerts(gm.id)).toHaveLength(1);
  });

  it('does not alert twice for two separate windows', async () => {
    for (let i = 0; i < 6; i += 1) await emergency(gm.client);
    expect(await securityAlerts(gm.id)).toHaveLength(1);

    // A new window opens (the store starts empty): the slot is claimable again.
    await resetRateLimitStore();
    for (let i = 0; i < 6; i += 1) await emergency(gm.client);
    expect(await securityAlerts(gm.id)).toHaveLength(2);
  });

  it('keeps the refusal, the audit and the limit when delivery fails', async () => {
    setEmergencyAlertSender(() => Promise.reject(new Error('notifier down')));
    try {
      for (let i = 0; i < 5; i += 1) await emergency(gm.client);
      const sixth = await emergency(gm.client);

      expect(sixth.status).toBe(429);
      expect(sixth.retryAfter).toBe('60');
      expect(await outcomes([gm.id])).toContain('rate_limited');
      // The budget is still spent: a failure to alert does not reset it.
      expect((await emergency(gm.client)).status).toBe(429);
    } finally {
      setEmergencyAlertSender(null);
    }
  });

  it('falls back to one alert per process when the alert counter is unreadable', async () => {
    setRateLimitStore({
      id: 'postgres',
      increment: (key: string) =>
        key.includes(':alert:user:') ? Promise.reject(new Error('counter flake')) : Promise.resolve(99),
      reset: () => Promise.resolve(),
      purgeExpired: () => Promise.resolve(0),
      probe: () => Promise.resolve(),
    });
    await Promise.all(Array.from({ length: 8 }, () => emergency(gm.client)));

    expect(await securityAlerts(gm.id)).toHaveLength(1);
  });

  it('sends alerts to SUPER_ADMINs only and carries no session material', async () => {
    for (let i = 0; i < 6; i += 1) await emergency(gm.client);

    const rows = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, 'SECURITY_ALERT'), eq(notifications.title, 'Emergency recovery limit exceeded')));
    expect(rows.length).toBeGreaterThanOrEqual(1);

    const recipients = [...new Set(rows.map((r) => r.userId))];
    const staff = await db
      .select({ userId: userRoles.userId, role: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(inArray(userRoles.userId, recipients));
    for (const recipient of recipients) {
      const held = staff.filter((r) => r.userId === recipient).map((r) => r.role);
      expect(held, recipient).toContain('SUPER_ADMIN');
    }
    expect(recipients).not.toContain(admin.id);

    for (const row of rows) {
      const payload = JSON.stringify({ title: row.title, body: row.body, data: row.data }).toLowerCase();
      for (const forbidden of ['wasit_session', 'authorization', 'bearer', 'password', 'token', 'cookie', 'sessionhash']) {
        expect(payload, forbidden).not.toContain(forbidden);
      }
    }
  });
});

describe('counter housekeeping', () => {
  const PREFIX = `purge-${randomUUID()}`;
  const store = new PostgresRateLimitStore(db);

  afterAll(async () => {
    await db.delete(rateLimitCounters).where(sql`bucket_key like ${`${PREFIX}%`}`);
  });

  it('never deletes a bucket whose window is still open', async () => {
    await store.increment(`${PREFIX}:active`, 300);
    await store.increment(`${PREFIX}:expired`, 60);

    const removed = await store.purgeExpired(Date.now() + 61_000);

    expect(removed).toBe(1);
    // The active bucket keeps counting from where it was, not from zero.
    expect(await store.increment(`${PREFIX}:active`, 300)).toBe(2);
  });

  it('does not hand back a budget before the window ends', async () => {
    for (let i = 0; i < 5; i += 1) await emergency(gm.client);
    await store.purgeExpired();

    expect((await emergency(gm.client)).status).toBe(429);
  });

  it('frees the budget once the window has ended', async () => {
    for (let i = 0; i < 6; i += 1) await emergency(gm.client);
    expect((await emergency(gm.client)).status).toBe(429);

    await store.purgeExpired(Date.now() + 61_000);
    await resetRateLimitStore();
    setRateLimitStore(new PostgresRateLimitStore(db));

    expect((await emergency(gm.client)).status).not.toBe(429);
  });

  it('sweeps in bounded batches', async () => {
    for (let i = 0; i < 3; i += 1) await store.increment(`${PREFIX}:batch:${i}`, 30);
    const future = Date.now() + 31_000;

    expect(await store.purgeExpired(future, 1)).toBe(1);
    expect(await store.purgeExpired(future, 1)).toBe(1);
    expect(await store.purgeExpired(future, 1)).toBe(1);
    expect(await store.purgeExpired(future, 1)).toBe(0);
  });

  it('survives concurrent sweeps without losing an active counter', async () => {
    const key = `${PREFIX}:contended`;
    await store.increment(key, 300);

    await Promise.all([
      store.purgeExpired(),
      store.purgeExpired(),
      store.increment(key, 300),
      store.purgeExpired(),
    ]);

    const [row] = await db
      .select()
      .from(rateLimitCounters)
      .where(eq(rateLimitCounters.bucketKey, key));
    expect(row).toBeTruthy();
    expect(row!.count).toBeGreaterThanOrEqual(2);
  });
});
