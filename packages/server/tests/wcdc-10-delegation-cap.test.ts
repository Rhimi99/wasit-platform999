import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import argon2 from 'argon2';
import { eq, inArray } from 'drizzle-orm';
import { ApiError, type UserRole } from '@wasit/shared';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { roles, sessions, userRoles, users } from '../src/db/schema/auth.js';
import { securityReadGrants } from '../src/db/schema/security-delegations.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { env } from '../src/lib/env.js';
import {
  ABSOLUTE_MAX_SECURITY_DELEGATION_DAYS,
  DEFAULT_SECURITY_DELEGATION_DAYS,
  createSecurityReadGrant,
  effectiveSecurityDelegationMaxDays,
} from '../src/modules/security/delegations.js';

/**
 * WCDC-10 — the 30-day ceiling on a delegated `SECURITY_READ` grant.
 *
 * `SECURITY_DELEGATION_MAX_DAYS` may lower the window; nothing may raise it.
 * The assertions below run against real PostgreSQL and a real HTTP listener and
 * cover both layers: the API (schema + route) and the service (the only insert
 * and the only update of an expiry).
 */

const app = createApp();
const createdUserIds: string[] = [];
const PASSWORD = `Wcdc-cap-${randomUUID()}`;

let baseUrl = '';
let server: ReturnType<typeof serve> | null = null;
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;
const savedMaxDays = env.SECURITY_DELEGATION_MAX_DAYS;

let ipCounter = 0;

function makeClient(cookie?: string) {
  ipCounter += 1;
  const ip = `198.19.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
  let current = cookie ?? '';
  return {
    ip,
    async req(path: string, options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': ip, ...(options.headers ?? {}) };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (current) headers.Cookie = current;
      const res = await fetch(`${baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) current = setCookie.split(';')[0];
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

async function createUser(role: UserRole, tag: string) {
  const id = randomUUID();
  createdUserIds.push(id);
  const email = `wcdc10-${tag}-${randomUUID()}@wasit.tn`;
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
  const client = makeClient();
  const login = await client.req('/api/auth/login', {
    method: 'POST',
    body: { email, password: PASSWORD, allowUnverifiedEmail: true },
  });
  expect(login.status, `login ${role}`).toBe(200);
  return { id, email, client };
}

function grantBody(
  adminUserId: string,
  overrides: { scopes?: string[]; expiresInDays?: number; expiresAt?: string; reason?: string } = {},
) {
  const body: Record<string, unknown> = {
    adminUserId,
    scopes: overrides.scopes ?? ['overview'],
    reason: overrides.reason ?? 'cover the night shift (WCDC-10 test)',
  };
  if (overrides.expiresAt) body.expiresAt = overrides.expiresAt;
  else body.expiresInDays = overrides.expiresInDays ?? 1;
  return body;
}

function isoFromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

const DAY_MS = 24 * 60 * 60 * 1000;

function fieldMessages(response: { data: any }): string {
  const fields = (response.data?.error?.fieldErrors ?? []) as { message: string }[];
  return fields.map((field) => field.message).join(' | ');
}

async function grantsOf(userId: string) {
  return db.select().from(securityReadGrants).where(eq(securityReadGrants.adminUserId, userId));
}

let gm: Awaited<ReturnType<typeof createUser>>;
let gm2: Awaited<ReturnType<typeof createUser>>;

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

  gm = await createUser('SUPER_ADMIN', 'gm');
  gm2 = await createUser('SUPER_ADMIN', 'gm2');
});

beforeEach(async () => {
  resetWcdcCounters();
  resetWcdcEnforcement();
  resetWcdcMiddlewareCache();
  await resetRateLimitStore();
  env.SECURITY_DELEGATION_MAX_DAYS = savedMaxDays;
});

afterEach(() => {
  env.SECURITY_DELEGATION_MAX_DAYS = savedMaxDays;
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  env.SECURITY_DELEGATION_MAX_DAYS = savedMaxDays;
  if (server) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = null;
  }
  if (createdUserIds.length > 0) {
    await db.delete(securityReadGrants).where(inArray(securityReadGrants.adminUserId, createdUserIds));
    await db.delete(sessions).where(inArray(sessions.userId, createdUserIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('WCDC-10 — the ceiling is compiled in, configuration can only lower it', () => {
  it('exposes 30 as the absolute maximum and the safe default', () => {
    expect(ABSOLUTE_MAX_SECURITY_DELEGATION_DAYS).toBe(30);
    expect(DEFAULT_SECURITY_DELEGATION_DAYS).toBe(30);
  });

  it.each([
    ['30 days stays 30', 30, 30],
    ['14 days stays 14', 14, 14],
    ['1 day stays 1', 1, 1],
    ['31 days is clamped to 30', 31, 30],
    ['365 days is clamped to 30', 365, 30],
    ['a vast value is clamped to 30', 1_000_000, 30],
  ])('%s', (_label, configured, expected) => {
    expect(effectiveSecurityDelegationMaxDays(configured)).toBe(expected);
  });

  it.each([
    ['a negative value falls back to the default', -5],
    ['zero falls back to the default', 0],
    ['a fractional value falls back to the default', 2.5],
    ['a non-numeric value falls back to the default', 'abc'],
    ['an empty string falls back to the default', ''],
    ['undefined falls back to the default', undefined],
    ['Infinity falls back to the default', Infinity],
    ['NaN falls back to the default', Number.NaN],
  ])('%s', (_label, configured) => {
    const resolved = effectiveSecurityDelegationMaxDays(configured);
    expect(resolved).toBe(DEFAULT_SECURITY_DELEGATION_DAYS);
    expect(resolved).toBeLessThanOrEqual(ABSOLUTE_MAX_SECURITY_DELEGATION_DAYS);
  });
});

describe('WCDC-10 — create', () => {
  it('accepts exactly 30 days when the configuration is raised to 365', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'create-30');

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 30 }),
    });
    expect(created.status).toBe(200);

    const [row] = await grantsOf(admin.id);
    const windowDays = (row.expiresAt.getTime() - row.createdAt.getTime()) / DAY_MS;
    expect(windowDays).toBeGreaterThan(29.9);
    expect(windowDays).toBeLessThanOrEqual(30.01);
  });

  it('refuses 31 days and 365 days, and writes nothing', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'create-too-long');

    for (const days of [31, 365]) {
      const refused = await gm.client.req('/api/admin/security/delegations', {
        method: 'POST',
        body: grantBody(admin.id, { expiresInDays: days }),
      });
      expect(refused.status, `${days} days`).toBe(422);
      expect(fieldMessages(refused), `${days} days`).toMatch(/30|expire/i);
      expect((refused.data?.error?.fieldErrors ?? []).length).toBeGreaterThan(0);
    }
    expect(await grantsOf(admin.id)).toHaveLength(0);
  });

  it('refuses an absolute instant past the ceiling even when the configuration says 365', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'create-instant');

    const refused = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresAt: isoFromNow(40 * DAY_MS) }),
    });
    expect(refused.status).toBe(422);
    expect(fieldMessages(refused)).toContain('30 days');
    expect(await grantsOf(admin.id)).toHaveLength(0);
  });

  it('accepts an instant just inside the ceiling and stores the exact UTC moment', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'create-instant-ok');
    const instant = isoFromNow(29 * DAY_MS + 23 * 3600 * 1000);

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresAt: instant }),
    });
    expect(created.status).toBe(200);

    const [row] = await grantsOf(admin.id);
    expect(row.expiresAt.toISOString()).toBe(instant);
  });

  it('refuses an instant two seconds past 30 days and accepts one a minute inside', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 30;
    const admin = await createUser('ADMIN', 'create-boundary');

    const outside = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresAt: isoFromNow(30 * DAY_MS + 2_000) }),
    });
    expect(outside.status).toBe(422);
    expect(await grantsOf(admin.id)).toHaveLength(0);

    const inside = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresAt: isoFromNow(30 * DAY_MS - 60_000) }),
    });
    expect(inside.status).toBe(200);
  });

  it('refuses a timestamp without a zone and a malformed instant', async () => {
    const admin = await createUser('ADMIN', 'create-bad-date');

    for (const expiresAt of ['2026-12-01T10:00:00', '2026-13-45T99:99:99Z', 'not-a-date']) {
      const refused = await gm.client.req('/api/admin/security/delegations', {
        method: 'POST',
        body: grantBody(admin.id, { expiresAt }),
      });
      expect(refused.status, expiresAt).toBe(422);
    }
    expect(await grantsOf(admin.id)).toHaveLength(0);
  });
});

describe('WCDC-10 — amendment and extension', () => {
  it('accepts a shorter window and refuses anything past the ceiling', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'amend');

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 5 }),
    });
    expect(created.status).toBe(200);
    const id = created.data.data.id as string;

    const shortened = await gm.client.req(`/api/admin/security/delegations/${id}`, {
      method: 'PATCH',
      body: { expiresInDays: 2, reason: 'shorter window (WCDC-10)' },
    });
    expect(shortened.status).toBe(200);

    for (const days of [31, 40, 365]) {
      const refused = await gm.client.req(`/api/admin/security/delegations/${id}`, {
        method: 'PATCH',
        body: { expiresInDays: days, reason: 'extend past the ceiling' },
      });
      expect(refused.status, `${days} days`).toBe(422);
    }

    const refusedInstant = await gm.client.req(`/api/admin/security/delegations/${id}`, {
      method: 'PATCH',
      body: { expiresAt: isoFromNow(45 * DAY_MS), reason: 'extend past the ceiling' },
    });
    expect(refusedInstant.status).toBe(422);

    const [row] = await grantsOf(admin.id);
    const windowDays = (row.expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(windowDays).toBeLessThanOrEqual(2.01);
  });

  it('accepts an extension that stays inside the ceiling', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 30;
    const admin = await createUser('ADMIN', 'extend-ok');

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 1 }),
    });
    expect(created.status).toBe(200);
    const id = created.data.data.id as string;

    const extended = await gm.client.req(`/api/admin/security/delegations/${id}`, {
      method: 'PATCH',
      body: { expiresInDays: 30, reason: 'same-day handover (WCDC-10)' },
    });
    expect(extended.status).toBe(200);

    const [row] = await grantsOf(admin.id);
    const windowDays = (row.expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(windowDays).toBeGreaterThan(29.9);
    expect(windowDays).toBeLessThanOrEqual(30.01);
  });
});

describe('WCDC-10 — a lower configuration is honoured', () => {
  it('caps creation and extension at 14 days when the deployment says 14', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 14;
    const admin = await createUser('ADMIN', 'cap-14');

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 14 }),
    });
    expect(created.status).toBe(200);
    const id = created.data.data.id as string;

    const tooLong = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 15 }),
    });
    expect(tooLong.status).toBe(422);
    expect(fieldMessages(tooLong)).toContain('14 days');

    const tooLongAmend = await gm.client.req(`/api/admin/security/delegations/${id}`, {
      method: 'PATCH',
      body: { expiresInDays: 20, reason: 'over the local ceiling' },
    });
    expect(tooLongAmend.status).toBe(422);
    expect(fieldMessages(tooLongAmend)).toContain('14 days');
  });

  it('caps at one day when the deployment says 1', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 1;
    const admin = await createUser('ADMIN', 'cap-1');

    expect(
      (
        await gm.client.req('/api/admin/security/delegations', {
          method: 'POST',
          body: grantBody(admin.id, { expiresInDays: 1 }),
        })
      ).status,
    ).toBe(200);

    const other = await createUser('ADMIN', 'cap-1-b');
    expect(
      (
        await gm.client.req('/api/admin/security/delegations', {
          method: 'POST',
          body: grantBody(other.id, { expiresInDays: 2 }),
        })
      ).status,
    ).toBe(422);
  });

  it('reports the effective ceiling on /delegations, never the raw configuration', async () => {
    for (const [configured, reported] of [
      [365, 30],
      [14, 14],
      [30, 30],
    ] as const) {
      env.SECURITY_DELEGATION_MAX_DAYS = configured;
      const listed = await gm.client.req('/api/admin/security/delegations');
      expect(listed.status).toBe(200);
      expect(listed.data.data.maxDays, `configured ${configured}`).toBe(reported);
    }
  });
});

describe('WCDC-10 — the service layer is the last word', () => {
  it('refuses a 40-day grant passed straight to the service, with no row written', async () => {
    env.SECURITY_DELEGATION_MAX_DAYS = 365;
    const admin = await createUser('ADMIN', 'service-direct');

    let caught: unknown = null;
    try {
      await createSecurityReadGrant(db, {
        adminUserId: admin.id,
        scopes: ['overview'],
        expiresAt: new Date(Date.now() + 40 * DAY_MS),
        reason: 'direct service call past the ceiling',
        actor: { actorId: gm.id, ipAddress: '198.19.255.250', userAgent: 'wcdc-10' },
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).statusCode).toBe(422);
    expect(await grantsOf(admin.id)).toHaveLength(0);
  });

  it('leaves exactly one way to write an expiry, and both go through the ceiling', async () => {
    const source = await import('node:fs');
    const text = source.readFileSync(
      new URL('../src/modules/security/delegations.ts', import.meta.url),
      'utf8',
    );
    expect(text.match(/insert\(securityReadGrants\)/g) ?? []).toHaveLength(1);
    const updates = text.match(/update\(securityReadGrants\)/g) ?? [];
    expect(updates).toHaveLength(3);
    expect(text.match(/effectiveSecurityDelegationMaxDays\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('reads the configured value only through the clamping resolver', async () => {
    const source = await import('node:fs');
    const { readdirSync, readFileSync } = source;
    const { join } = await import('node:path');
    const root = new URL('../src/', import.meta.url).pathname;

    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(root);

    const offenders = files.filter((file) =>
      [...readFileSync(file, 'utf8').matchAll(/env\.SECURITY_DELEGATION_MAX_DAYS/g)].some(
        (match) => !(match.input as string).slice(Math.max(0, match.index - 40), match.index).includes('effectiveSecurityDelegationMaxDays('),
      ),
    );
    expect(offenders.map((file) => file.replace(root, ''))).toEqual([]);
  });
});

describe('WCDC-10 — the delegation rules themselves are unchanged', () => {
  it('still refuses a self-issued grant and a grant to a non-ADMIN', async () => {
    const self = await gm2.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(gm2.id, { expiresInDays: 1 }),
    });
    expect(self.status).toBe(409);

    const customer = await createUser('CUSTOMER', 'non-admin');
    const refused = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(customer.id, { expiresInDays: 1 }),
    });
    expect(refused.status).toBe(409);
  });

  it('keeps revocation immediate on the beneficiary’s existing session', async () => {
    const admin = await createUser('ADMIN', 'revoke');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 30 }),
    });
    expect(created.status).toBe(200);
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(200);

    const revoked = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}/revoke`, {
      method: 'POST',
      body: { reason: 'shift over (WCDC-10)' },
    });
    expect(revoked.status).toBe(200);
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(403);
  });

  it('re-reads the ADMIN role from the database on every request, not from the session', async () => {
    const admin = await createUser('ADMIN', 'role-live');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresInDays: 30 }),
    });
    expect(created.status).toBe(200);
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(200);

    await db.delete(userRoles).where(eq(userRoles.userId, admin.id));
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(403);

    const [roleRow] = await db.select().from(roles).where(eq(roles.name, 'ADMIN')).limit(1);
    await db.insert(userRoles).values({ id: randomUUID(), userId: admin.id, roleId: roleRow!.id });
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(200);
  });
});
