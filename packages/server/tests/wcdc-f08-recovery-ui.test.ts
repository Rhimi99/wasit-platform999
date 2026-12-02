import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import argon2 from 'argon2';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { UserRole } from '@wasit/shared';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { roles, sessions, userRoles, users } from '../src/db/schema/auth.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { securityActions, securityBlocks, securityEvents, securityIncidents } from '../src/db/schema/security.js';
import { securityReadGrants } from '../src/db/schema/security-delegations.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { invalidateBlockedIps, resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { setRateLimitStore } from '../src/lib/rate-limit/resolve.js';
import { env } from '../src/lib/env.js';

/**
 * WCDC-P1-F08 — the emergency recovery desk.
 *
 * The screen itself is UI, but everything it can do is decided here: who may
 * read the recovery state, who may preview, who may lift, what is audited, and
 * what the counter does when it cannot answer. These cases pin those decisions
 * against the real app and the real database, and they never perform a real
 * recovery on anything but throwaway fixture rows.
 */

const app = createApp();
const createdUserIds: string[] = [];
const fixtureActionIds: string[] = [];
const fixtureIncidentIds: string[] = [];
const PASSWORD = 'Recovery!2026-xyz';
const RECOVERY = '/api/admin/security/recovery';
const EMERGENCY = '/api/admin/security/emergency-unblock';
// Same /24 as the other WCDC fixtures so their `like` cleanup removes ours, but
// host numbers no other spec asserts on: the hardening spec counts EXECUTED
// actions for 198.51.100.11, and a fixture action of ours on that address would
// be read as a real containment.
const IP_PREFIX = '198.51.100.';

let baseUrl = '';
let server: ReturnType<typeof serve> | null = null;
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;
const savedMax = env.SECURITY_EMERGENCY_UNBLOCK_MAX;
const savedWindow = env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS;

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
      return { data: data as any, status: res.status, raw: JSON.stringify(data ?? {}) };
    },
  };
}

async function createUser(role: UserRole, tag: string, ip: string) {
  const id = randomUUID();
  createdUserIds.push(id);
  const email = `recov-${tag}-${randomUUID()}@wasit.tn`;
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

async function blockIp(ip: string, extra: { actionId?: string; reason?: string } = {}): Promise<string> {
  const id = randomUUID();
  await db.insert(securityBlocks).values({
    id,
    kind: 'IP',
    target: ip,
    reason: extra.reason ?? 'f08 fixture',
    actionId: extra.actionId ?? null,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  invalidateBlockedIps();
  return id;
}

async function activeBlocksOn(ip: string) {
  return db
    .select()
    .from(securityBlocks)
    .where(and(eq(securityBlocks.target, ip), isNull(securityBlocks.revokedAt), sql`${securityBlocks.expiresAt} > now()`));
}

async function recoveryAudits() {
  const rows = await db.select().from(auditLogs).where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
  return rows.filter((r) => r.actorId === null || createdUserIds.includes(r.actorId));
}

async function outcomes(): Promise<string[]> {
  return (await recoveryAudits()).map((r) => String((r.metadata as Record<string, unknown> | null)?.outcome ?? ''));
}

async function recoveryEvents() {
  const rows = await db.select().from(securityEvents).where(eq(securityEvents.ruleId, 'EMERGENCY_RECOVERY'));
  return rows.filter((r) => (r.actorId ? createdUserIds.includes(r.actorId) : true));
}

async function blockWithRule(ip: string, ruleId: string): Promise<string> {
  const incidentId = randomUUID();
  fixtureIncidentIds.push(incidentId);
  await db.insert(securityIncidents).values({
    id: incidentId,
    ruleId,
    category: 'ACCESS',
    title: `f08 fixture ${ruleId}`,
    severity: 'HIGH',
    status: 'OPEN',
    subjectKey: `ip:${ip}`,
    ipAddress: ip,
    summary: 'f08 fixture incident',
  });
  const actionId = randomUUID();
  fixtureActionIds.push(actionId);
  await db.insert(securityActions).values({
    id: actionId,
    incidentId,
    actionType: 'BLOCK_IP',
    status: 'EXECUTED',
    mode: 'MANUAL',
    target: ip,
    reason: 'f08 fixture action',
    requestedById: null,
  });
  return blockIp(ip, { actionId, reason: 'blocked by the fixture rule' });
}

let gm: Awaited<ReturnType<typeof createUser>>;
let admin: Awaited<ReturnType<typeof createUser>>;

const GM_IP = `${IP_PREFIX}211`;
const ADMIN_IP = `${IP_PREFIX}212`;
const OTHER_IP = `${IP_PREFIX}213`;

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
  await db.delete(securityBlocks).where(sql`${securityBlocks.target} like ${`${IP_PREFIX}%`}`);
  await db.delete(securityEvents).where(eq(securityEvents.ruleId, 'EMERGENCY_RECOVERY'));
  await db.delete(auditLogs).where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
  await db.delete(securityReadGrants).where(inArray(securityReadGrants.adminUserId, createdUserIds));
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  env.SECURITY_EMERGENCY_UNBLOCK_MAX = savedMax;
  env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS = savedWindow;
  // Leave nothing behind: another spec counts EXECUTED actions and blocks per
  // address, so a fixture row outliving this file would read as a real
  // containment.
  await db.delete(securityBlocks).where(sql`${securityBlocks.target} like ${`${IP_PREFIX}%`}`);
  await db.delete(securityEvents).where(eq(securityEvents.ruleId, 'EMERGENCY_RECOVERY'));
  await db.delete(auditLogs).where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
  if (fixtureActionIds.length > 0) {
    await db.delete(securityActions).where(inArray(securityActions.id, fixtureActionIds));
  }
  if (fixtureIncidentIds.length > 0) {
    await db.delete(securityIncidents).where(inArray(securityIncidents.id, fixtureIncidentIds));
  }
  resetWcdcCounters();
  resetWcdcEnforcement();
  resetWcdcMiddlewareCache();
  invalidateBlockedIps();
  await resetRateLimitStore();
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  if (createdUserIds.length > 0) {
    await db.delete(securityReadGrants).where(inArray(securityReadGrants.adminUserId, createdUserIds));
    await db.delete(sessions).where(inArray(sessions.userId, createdUserIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('who may read the recovery state', () => {
  it('refuses an anonymous caller', async () => {
    const anonymous = makeClient(`${IP_PREFIX}250`);
    expect((await anonymous.req(RECOVERY)).status).toBe(401);
    expect((await anonymous.req(`${EMERGENCY}?preview=true`, { method: 'POST' })).status).toBe(401);
  });

  it('refuses an ADMIN with no delegation, and audits the refusal', async () => {
    const res = await admin.client.req(RECOVERY);
    expect(res.status).toBe(403);

    const refusals = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'SECURITY.READ_REFUSED'));
    expect(refusals.some((row) => row.actorId === admin.id)).toBe(true);
  });

  it('lets a delegated ADMIN read it, and reports that they cannot respond', async () => {
    const grant = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: { adminUserId: admin.id, scopes: ['blocks'], expiresInDays: 1, reason: 'f08 delegation' },
    });
    expect(grant.status).toBe(200);

    const res = await admin.client.req(RECOVERY);
    expect(res.status).toBe(200);
    // The screen disables the button from this flag; the server still refuses.
    expect(res.data.data.canRespond).toBe(false);

    const attempt = await admin.client.req(EMERGENCY, { method: 'POST' });
    expect(attempt.status).toBe(403);
    expect(await outcomes()).toContain('forbidden');
  });

  it('reports the full state to the GM', async () => {
    const res = await gm.client.req(RECOVERY);
    expect(res.status).toBe(200);
    const data = res.data.data;
    expect(data.endpoint).toBe(EMERGENCY);
    expect(data.currentAddress).toBe(GM_IP);
    expect(data.canRespond).toBe(true);
    expect(data.limit).toEqual({ max: 5, windowSeconds: 60 });
    expect(data.addressBlocks).toEqual([]);
    expect(Array.isArray(data.attempts)).toBe(true);
    expect(data.store === null || typeof data.store.id === 'string').toBe(true);
  });

  it('reads the block with its rule and expiry through the preview, while blocked', async () => {
    // The read model cannot show a block that is being enforced on this very
    // request — the middleware refuses the read first. The preview is the
    // documented way to see reason, rule and expiry before lifting, so it is
    // the surface that must carry them.
    await blockWithRule(GM_IP, 'RATE_BURST');

    expect((await gm.client.req(RECOVERY)).status).toBe(403);

    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    expect(preview.status).toBe(200);
    const [block] = preview.data.data.active;
    expect(block.id).toBeTruthy();
    expect(block.reason).toBe('blocked by the fixture rule');
    expect(block.ruleId).toBe('RATE_BURST');
    expect(block.severity).toBe('HIGH');
    expect(Date.parse(block.expiresAt)).toBeGreaterThan(Date.now());
  });

  it('reports an empty block list once the address is free again', async () => {
    const id = await blockIp(GM_IP);
    expect((await gm.client.req(EMERGENCY, { method: 'POST' })).status).toBe(200);

    const res = await gm.client.req(RECOVERY);
    expect(res.status).toBe(200);
    expect(res.data.data.addressBlocks).toEqual([]);
    // The lifted row is still visible in the trail, with the address it came from.
    const liftedRow = res.data.data.attempts.find((a: { outcome: string }) => a.outcome === 'lifted');
    expect(liftedRow.ip).toBe(GM_IP);
    expect(liftedRow.lifted).toBe(1);
    expect((await activeBlocksOn(GM_IP)).some((row) => row.id === id)).toBe(false);
  });
});

describe('the screen while the address is blocked', () => {
  it('refuses every read but answers the preview', async () => {
    await blockIp(GM_IP, { reason: 'blocked for the fixture' });

    const read = await gm.client.req(RECOVERY);
    expect(read.status).toBe(403);
    expect(read.data.error.code).toBe('SECURITY_BLOCKED');

    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    expect(preview.status).toBe(200);
    expect(preview.data.data.preview).toBe(true);
    expect(preview.data.data.ip).toBe(GM_IP);
    expect(preview.data.data.active).toHaveLength(1);
    expect(preview.data.data.active[0].reason).toBe('blocked for the fixture');
  });

  it('previews without lifting anything', async () => {
    const id = await blockIp(GM_IP);
    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });

    expect(preview.status).toBe(200);
    const still = await activeBlocksOn(GM_IP);
    expect(still).toHaveLength(1);
    expect(still[0]!.id).toBe(id);
    expect(await outcomes()).toContain('preview');
  });

  it('answers an empty preview when nothing is blocked', async () => {
    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    expect(preview.status).toBe(200);
    expect(preview.data.data.active).toEqual([]);
  });

  it('counts the preview against the same budget as the lift', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' })).status).toBe(200);
    }
    expect((await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' })).status).toBe(429);
    expect(await outcomes()).toContain('rate_limited');
  });

  it('fails closed when the counter store cannot answer', async () => {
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

    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    expect(preview.status).toBe(503);
    expect(await activeBlocksOn(GM_IP)).toHaveLength(1);
    expect(await outcomes()).toContain('store_unavailable');
  });
});

describe('the lift keeps its contract', () => {
  it('lifts only after a preview, and both attempts are in the trail', async () => {
    await blockIp(GM_IP);

    expect((await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' })).status).toBe(200);
    const lift = await gm.client.req(EMERGENCY, { method: 'POST' });

    expect(lift.status).toBe(200);
    expect(lift.data.data.lifted).toHaveLength(1);
    expect(await activeBlocksOn(GM_IP)).toHaveLength(0);

    const seen = await outcomes();
    expect(seen).toContain('preview');
    expect(seen).toContain('lifted');
  });

  it('never releases an address the caller does not arrive from', async () => {
    await blockIp(OTHER_IP);
    const lift = await gm.client.req(EMERGENCY, { method: 'POST', body: { ip: OTHER_IP, target: OTHER_IP } });

    expect(lift.status).toBe(404);
    expect(await activeBlocksOn(OTHER_IP)).toHaveLength(1);
  });

  it('surfaces the attempts in the read model', async () => {
    await blockIp(GM_IP);
    await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    await gm.client.req(EMERGENCY, { method: 'POST' });

    const res = await gm.client.req(RECOVERY);
    expect(res.status).toBe(200);
    const seen = res.data.data.attempts.map((a: { outcome: string }) => a.outcome);
    expect(seen).toContain('preview');
    expect(seen).toContain('lifted');
    const preview = res.data.data.attempts.find((a: { outcome: string }) => a.outcome === 'preview');
    expect(preview.actorId).toBe(gm.id);
    expect(preview.ip).toBe(GM_IP);
  });

  it('records a WCDC event for a preview and for a lift', async () => {
    await blockIp(GM_IP);
    await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    await gm.client.req(EMERGENCY, { method: 'POST' });

    const events = await recoveryEvents();
    const kinds = events.map((e) => String((e.metadata as Record<string, unknown>)?.outcome ?? ''));
    expect(kinds).toContain('preview');
    expect(kinds).toContain('lifted');
    // A preview changes nothing, so it is not raised as a HIGH signal.
    const previewEvent = events.find((e) => (e.metadata as Record<string, unknown>)?.outcome === 'preview');
    expect(previewEvent?.severity).toBe('LOW');
  });
});

describe('nothing sensitive leaves the recovery surface', () => {
  it('returns no session token, cookie name or hash', async () => {
    await blockIp(GM_IP);
    const preview = await gm.client.req(`${EMERGENCY}?preview=true`, { method: 'POST' });
    const lift = await gm.client.req(EMERGENCY, { method: 'POST' });
    const read = await gm.client.req(RECOVERY);

    for (const res of [preview, lift, read]) {
      expect(res.raw.toLowerCase()).not.toContain('wasit_session');
      expect(res.raw.toLowerCase()).not.toContain('tokenhash');
      expect(res.raw.toLowerCase()).not.toContain('password');
      expect(res.raw.toLowerCase()).not.toContain('cookie');
      expect(res.raw).not.toMatch(/[0-9a-f]{64}/);
    }
  });
});
