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
import { securityActions, securityBlocks, securityIncidents } from '../src/db/schema/security.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { invalidateBlockedIps, isTightened, resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { AUTO_CONTAINABLE_RULES, SECURITY_RULES, isAutoContainable } from '../src/lib/wcdc/types.js';
import { normalizeIp, securityManagerSessionsOnIp } from '../src/lib/wcdc/address-guard.js';
import type { WcdcPolicy } from '../src/lib/wcdc/policy.js';
import { resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { env } from '../src/lib/env.js';
import type { UserRole } from '@wasit/shared';

const app = createApp();
const createdUserIds: string[] = [];
const PASSWORD = 'Hardening!2026-xyz';
let baseUrl = '';
let server: ReturnType<typeof serve> | null = null;
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;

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
      return { data: data as any, status: res.status };
    },
  };
}

async function createUser(role: UserRole, tag: string, ip: string) {
  const id = randomUUID();
  createdUserIds.push(id);
  const email = `hard-${tag}-${randomUUID()}@wasit.tn`;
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

/** A session row on `ip` for `userId`, as if the account had signed in there. */
async function addSession(userId: string, ip: string) {
  const id = randomUUID();
  await db.insert(sessions).values({
    id,
    userId,
    tokenHash: randomUUID().replace(/-/g, ''),
    ipAddress: ip,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  return id;
}

async function incidentId(): Promise<string> {
  const [row] = await db.select({ id: securityIncidents.id }).from(securityIncidents).limit(1);
  if (row) return row.id;
  const id = randomUUID();
  await db.insert(securityIncidents).values({
    id,
    ruleId: 'SQL_INJECTION',
    category: 'INJECTION',
    title: 'hardening fixture',
    severity: 'CRITICAL',
    status: 'OPEN',
    subjectKey: 'ip:198.51.100.99',
    eventCount: 1,
    lastSeenAt: new Date(),
  });
  return id;
}

function policy(overrides: Partial<WcdcPolicy> = {}): WcdcPolicy {
  return {
    autoContainment: 'limited',
    blockTtlMinutes: 60,
    tightenTtlMinutes: 30,
    burstMax: 600,
    burstWindowSeconds: 10,
    source: 'default',
    policyId: null,
    policyVersion: null,
    ...overrides,
  };
}

async function blocksOn(ip: string) {
  return db
    .select()
    .from(securityBlocks)
    .where(and(eq(securityBlocks.target, ip), isNull(securityBlocks.revokedAt)));
}

async function respond(
  client: ReturnType<typeof makeClient>,
  incident: string,
  body: { action: string; target?: string; reason?: string },
) {
  return client.req(`/api/admin/security/incidents/${incident}/respond`, {
    method: 'POST',
    body: { reason: 'hardening check', ...body },
  });
}

let gm: Awaited<ReturnType<typeof createUser>>;
let gm2: Awaited<ReturnType<typeof createUser>>;
let admin: Awaited<ReturnType<typeof createUser>>;
let customer: Awaited<ReturnType<typeof createUser>>;

const GM_IP = '198.51.100.11';
const GM2_IP = '198.51.100.12';
const ADMIN_IP = '198.51.100.13';
const CUSTOMER_IP = '198.51.100.14';

beforeAll(async () => {
  env.TRUSTED_PROXY_HOPS = 1;
  env.TRUSTED_PROXY_CIDRS = '127.0.0.1/32,::1/128';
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
  customer = await createUser('CUSTOMER', 'cust', CUSTOMER_IP);
});

beforeEach(async () => {
  resetWcdcCounters();
  resetWcdcEnforcement();
  resetWcdcMiddlewareCache();
  invalidateBlockedIps();
  await resetRateLimitStore();
  await db.delete(securityBlocks).where(sql`${securityBlocks.target} like '198.51.100.%'`);
  await db.delete(securityBlocks).where(sql`${securityBlocks.target} like '2001:db8%'`);
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  if (createdUserIds.length > 0) {
    await db.delete(sessions).where(inArray(sessions.userId, createdUserIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('autoEligible — one source of truth', () => {
  it('derives the flag from the allow-list for every rule', () => {
    for (const rule of Object.values(SECURITY_RULES)) {
      expect(rule.autoEligible, rule.id).toBe(isAutoContainable(rule.id));
      expect(rule.autoNote.length).toBeGreaterThan(10);
    }
  });

  it('states plainly that a brute-force rule is not auto-contained', () => {
    const brute = SECURITY_RULES.AUTH_BRUTEFORCE!;
    expect(brute.autoEligible).toBe(false);
    expect(brute.autoNote).toMatch(/operator/i);
    expect(AUTO_CONTAINABLE_RULES).not.toContain('AUTH_BRUTEFORCE');
  });

  it('advertises the same flags on /rules as the engine uses', async () => {
    const res = await gm.client.req('/api/admin/security/rules');
    expect(res.status).toBe(200);
    const advertised = res.data.data.rules as { id: string; autoEligible: boolean }[];
    expect(advertised.length).toBe(Object.keys(SECURITY_RULES).length);
    for (const rule of advertised) {
      expect(rule.autoEligible, rule.id).toBe(isAutoContainable(rule.id));
      expect(rule.autoEligible, rule.id).toBe(SECURITY_RULES[rule.id]!.autoEligible);
    }
  });

  it('refuses auto-containment for every rule outside the list, and still acts on the listed ones', async () => {
    const { maybeAutoContain } = await import('../src/lib/wcdc/response.js');
    const incident = await incidentId();
    const outside = Object.keys(SECURITY_RULES).filter((id) => !isAutoContainable(id));
    expect(outside.length).toBeGreaterThan(10);

    for (const [index, ruleId] of outside.entries()) {
      const ip = `198.51.100.${100 + index}`;
      const outcome = await maybeAutoContain(db, policy(), {
        ruleId,
        ipAddress: ip,
        incidentId: incident,
        reason: 'hardening: must not act',
      });
      expect(outcome, ruleId).toBeNull();
      expect(await blocksOn(ip), ruleId).toHaveLength(0);
    }

    const acted = await maybeAutoContain(db, policy(), {
      ruleId: 'RATE_BURST',
      ipAddress: '198.51.100.24',
      incidentId: incident,
      reason: 'hardening: must act',
    });
    expect(acted?.status).toBe('EXECUTED');
    expect(await blocksOn('198.51.100.24')).toHaveLength(1);
  });
});

describe('address protection — a containment cannot lock out its own operator', () => {
  it('refuses to block the address of the acting security manager', async () => {
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'BLOCK_IP', target: GM_IP });
    expect(res.status).toBe(409);
    expect(await blocksOn(GM_IP)).toHaveLength(0);
    const executed = await db
      .select()
      .from(securityActions)
      .where(and(eq(securityActions.target, GM_IP), eq(securityActions.status, 'EXECUTED')));
    expect(executed).toHaveLength(0);
  });

  it('refuses to block an address another security manager is signed in from', async () => {
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'BLOCK_IP', target: GM2_IP });
    expect(res.status).toBe(409);
    expect(await blocksOn(GM2_IP)).toHaveLength(0);
  });

  it('matches IPv6 addresses by value, not by spelling', async () => {
    const ipv6Gm = await createUser('SUPER_ADMIN', 'gm6', '2001:db8::5');
    expect(await securityManagerSessionsOnIp(db, '2001:0db8:0000:0000:0000:0000:0000:0005')).toHaveLength(1);
    const incident = await incidentId();
    const res = await respond(gm.client, incident, {
      action: 'BLOCK_IP',
      target: '2001:0db8:0000:0000:0000:0000:0000:0005',
    });
    expect(res.status).toBe(409);
    expect(await blocksOn('2001:db8::5')).toHaveLength(0);
    expect(ipv6Gm.id).toBeTruthy();
  });

  it('protects a shared address that carries more than one manager session', async () => {
    await addSession(gm.id, '198.51.100.25');
    await addSession(gm2.id, '198.51.100.25');
    const holders = await securityManagerSessionsOnIp(db, '198.51.100.25');
    expect(holders.length).toBeGreaterThanOrEqual(2);
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'BLOCK_IP', target: '198.51.100.25' });
    expect(res.status).toBe(409);
    expect(await blocksOn('198.51.100.25')).toHaveLength(0);
  });

  it('does not protect an administrator who only reads the centre', async () => {
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'BLOCK_IP', target: ADMIN_IP });
    expect(res.status).toBe(200);
    expect(res.data.data.status).toBe('EXECUTED');
    expect(await blocksOn(ADMIN_IP)).toHaveLength(1);
  });

  it('grants no blocking power to an administrator', async () => {
    const incident = await incidentId();
    const res = await respond(admin.client, incident, { action: 'BLOCK_IP', target: '198.51.100.21' });
    expect(res.status).toBe(403);
    expect(await blocksOn('198.51.100.21')).toHaveLength(0);
  });

  it('still blocks an address with no manager session, and the block takes effect', async () => {
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'BLOCK_IP', target: '198.51.100.21' });
    expect(res.status).toBe(200);
    const attacker = makeClient('198.51.100.21');
    expect((await attacker.req('/api/geo/countries')).status).toBe(403);
  });

  it('refuses to tighten an address a security manager is working from', async () => {
    const incident = await incidentId();
    const res = await respond(gm.client, incident, { action: 'RATE_LIMIT_TIGHTEN', target: GM_IP });
    expect(res.status).toBe(409);
    expect(isTightened(GM_IP)).toBe(false);
  });

  it('skips automatic containment on a protected address without failing the request', async () => {
    const { maybeAutoContain } = await import('../src/lib/wcdc/response.js');
    const incident = await incidentId();
    const outcome = await maybeAutoContain(db, policy(), {
      ruleId: 'RATE_BURST',
      ipAddress: GM_IP,
      incidentId: incident,
      reason: 'hardening: auto must not lock out a manager',
    });
    expect(outcome).toBeNull();
    expect(await blocksOn(GM_IP)).toHaveLength(0);
  });

  it('never leaves an active block on an address a manager signs in from (race invariant)', async () => {
    const incident = await incidentId();
    const target = '198.51.100.22';
    await Promise.all([
      respond(gm.client, incident, { action: 'BLOCK_IP', target }),
      respond(gm.client, incident, { action: 'BLOCK_IP', target }),
      addSession(gm2.id, target),
      respond(gm.client, incident, { action: 'BLOCK_IP', target }),
      addSession(gm.id, target),
      respond(gm.client, incident, { action: 'BLOCK_IP', target }),
    ]);
    const active = await blocksOn(target);
    const holders = await securityManagerSessionsOnIp(db, target);
    expect(holders.length).toBeGreaterThan(0);
    // The invariant that matters: whatever won the race, no live block sits on
    // an address that carries a live manager session.
    expect(active).toHaveLength(0);
  });
});

describe('emergency recovery — narrow, authorized, audited', () => {
  async function blockAddress(ip: string, createdById = gm.id) {
    const id = randomUUID();
    await db.insert(securityBlocks).values({
      id,
      kind: 'IP',
      target: ip,
      reason: 'hardening fixture block',
      expiresAt: new Date(Date.now() + 3_600_000),
      createdById,
    });
    invalidateBlockedIps();
    return id;
  }

  it('lets the blocked GM lift the block on their own address', async () => {
    await blockAddress(GM_IP);
    expect((await gm.client.req('/api/admin/security/overview')).status).toBe(403);

    const recovered = await gm.client.req('/api/admin/security/emergency-unblock', { method: 'POST' });
    expect(recovered.status).toBe(200);
    expect(recovered.data.data.ip).toBe(GM_IP);
    expect(recovered.data.data.lifted).toHaveLength(1);

    expect((await gm.client.req('/api/admin/security/overview')).status).toBe(200);
    expect(await blocksOn(GM_IP)).toHaveLength(0);
  });

  it('releases only the caller’s own address, never another block', async () => {
    await blockAddress(GM_IP);
    await blockAddress('198.51.100.23');
    const recovered = await gm.client.req('/api/admin/security/emergency-unblock', { method: 'POST' });
    expect(recovered.status).toBe(200);
    expect(await blocksOn(GM_IP)).toHaveLength(0);
    expect(await blocksOn('198.51.100.23')).toHaveLength(1);
  });

  it('is closed to an administrator and to an anonymous caller', async () => {
    await blockAddress(ADMIN_IP);
    const anon = makeClient(ADMIN_IP);
    expect((await anon.req('/api/admin/security/emergency-unblock', { method: 'POST' })).status).toBe(401);
    // an ADMIN cannot use the recovery path even though they are blocked
    const res = await admin.client.req('/api/admin/security/emergency-unblock', { method: 'POST' });
    expect([401, 403]).toContain(res.status);
    expect(await blocksOn(ADMIN_IP)).toHaveLength(1);
  });

  it('changes nothing when there is no block', async () => {
    const res = await gm.client.req('/api/admin/security/emergency-unblock', { method: 'POST' });
    expect(res.status).toBe(404);
  });

  it('records the recovery and grants nothing', async () => {
    const rolesBefore = await db.select().from(userRoles);
    await blockAddress(GM_IP);
    const res = await gm.client.req('/api/admin/security/emergency-unblock', { method: 'POST' });
    expect(res.status).toBe(200);
    const audit = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'SECURITY.EMERGENCY_UNBLOCK'));
    expect(audit.length).toBeGreaterThan(0);
    expect(audit.at(-1)?.actorId).toBe(gm.id);
    expect(await db.select().from(userRoles)).toEqual(rolesBefore);
  });
});

describe('address normalisation', () => {
  it('treats equivalent spellings as the same address', () => {
    expect(normalizeIp('2001:DB8:0:0:0:0:0:5')).toBe(normalizeIp('2001:db8::5'));
    expect(normalizeIp('::ffff:1.2.3.4')).toBe(normalizeIp('0:0:0:0:0:ffff:102:304'));
    expect(normalizeIp(' 198.51.100.1 ')).toBe('198.51.100.1');
    expect(normalizeIp('not-an-address')).toBe('not-an-address');
    expect(normalizeIp(null)).toBe('');
  });
});
