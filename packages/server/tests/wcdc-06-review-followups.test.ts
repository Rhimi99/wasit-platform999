import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import argon2 from 'argon2';
import { desc, eq, inArray } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { roles, userRoles, users } from '../src/db/schema/auth.js';
import { securityReadGrants } from '../src/db/schema/security-delegations.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { env } from '../src/lib/env.js';
import {
  REFUSAL_AUDIT_WINDOW_SECONDS,
  refusalAuditGate,
  resetRefusalAuditWindows,
} from '../src/modules/security/guard.js';
import type { UserRole } from '@wasit/shared';

/**
 * WCDC-06 — the six review notes on PR #11.
 *
 * Each block below pins one note against the real app and real Postgres:
 *  A. refusal rows are collapsed per window without losing the count;
 *  B. `expiresAt` takes `Z` or a numeric offset and refuses ambiguous input;
 *  C. an amendment cannot state the expiry twice;
 *  D. the list reports who amended the grant last;
 *  F. migration 0051 ends with a newline and keeps its content.
 */

const app = createApp();
const createdUserIds: string[] = [];
const PASSWORD = 'Wcdc06Review!2026-xyz';

let baseUrl = '';
let server: ReturnType<typeof serve> | null = null;
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;

let ipCounter = 0;

function makeClient(cookie?: string) {
  ipCounter += 1;
  const ip = `198.19.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
  let current = cookie ?? '';
  return {
    ip,
    get cookie() {
      return current;
    },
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
  const email = `wcdc06-${tag}-${randomUUID()}@wasit.tn`;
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
  overrides: Partial<{ scopes: string[]; expiresInDays: number; expiresAt: string; reason: string }> = {},
) {
  const { expiresAt, ...rest } = overrides;
  return {
    adminUserId,
    scopes: rest.scopes ?? ['overview', 'incidents'],
    ...(expiresAt ? { expiresAt } : { expiresInDays: rest.expiresInDays ?? 1 }),
    reason: rest.reason ?? 'cover the night shift (WCDC-06 test)',
  };
}

function isoAt(offsetMs: number, zone: 'Z' | '+01:00' | '+02:00' | '-05:30' = 'Z'): string {
  const instant = new Date(Date.now() + offsetMs);
  const shifted =
    zone === 'Z'
      ? instant
      : new Date(
          instant.getTime() +
            (zone === '-05:30' ? -330 : Number(zone.slice(0, 3)) * 60) * 60_000,
        );
  const body = shifted.toISOString().replace('Z', '');
  return zone === 'Z' ? `${body}Z` : `${body}${zone}`;
}

function instantOf(iso: string): number {
  return new Date(iso).getTime();
}

async function refusalsFor(actorId: string, action: 'SECURITY.READ_REFUSED' | 'SECURITY.READ_SCOPE_REFUSED') {
  const rows = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, action))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);
  return rows.filter((row) => row.actorId === actorId);
}

const SECURITY_SURFACES = [
  '/api/admin/security/overview',
  '/api/admin/security/incidents',
  '/api/admin/security/events',
  '/api/admin/security/actions',
  '/api/admin/security/blocks',
  '/api/admin/security/rules',
  '/api/admin/security/sessions/at-risk',
  '/api/admin/security/external',
];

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
  resetRefusalAuditWindows();
  await resetRateLimitStore();
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  if (server) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = null;
  }
  if (createdUserIds.length > 0) {
    await db.delete(securityReadGrants).where(inArray(securityReadGrants.adminUserId, createdUserIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('WCDC-06-A — a visit writes one refusal row, not eight', () => {
  it('collapses a page load into one row, keeps it across reloads, and still records every actor', async () => {
    const first = await createUser('ADMIN', 'dedupe-a');
    const second = await createUser('ADMIN', 'dedupe-b');

    for (const path of SECURITY_SURFACES) {
      expect((await first.client.req(path)).status, path).toBe(403);
    }
    const afterFirstVisit = await refusalsFor(first.id, 'SECURITY.READ_REFUSED');
    expect(afterFirstVisit).toHaveLength(1);
    const [row] = afterFirstVisit;
    expect(row.entityType).toBe('security_read_grant');
    expect(row.after).toMatchObject({
      code: 'NO_ACTIVE_GRANT',
      auditWindowSeconds: REFUSAL_AUDIT_WINDOW_SECONDS,
      collapsedSincePreviousRow: 0,
    });
    expect((row.after as { path: string }).path).toBe(SECURITY_SURFACES[0]);

    // A reload inside the window adds nothing, but still answers 403.
    for (const path of SECURITY_SURFACES) {
      expect((await first.client.req(path)).status, path).toBe(403);
    }
    expect(await refusalsFor(first.id, 'SECURITY.READ_REFUSED')).toHaveLength(1);

    // Suppression is per actor: another administrator is not silenced by this one.
    expect((await second.client.req('/api/admin/security/overview')).status).toBe(403);
    expect(await refusalsFor(second.id, 'SECURITY.READ_REFUSED')).toHaveLength(1);
  });

  it('collapses a delegated administrator probing several undelegated surfaces', async () => {
    const admin = await createUser('ADMIN', 'dedupe-scope');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { scopes: ['overview'] }),
    });
    expect(created.status).toBe(200);

    for (const path of [
      '/api/admin/security/incidents',
      '/api/admin/security/events',
      '/api/admin/security/blocks',
      '/api/admin/security/rules',
    ]) {
      expect((await admin.client.req(path)).status, path).toBe(403);
    }

    const rows = await refusalsFor(admin.id, 'SECURITY.READ_SCOPE_REFUSED');
    expect(rows).toHaveLength(1);
    expect(rows[0].entityId).toBe(created.data.data.id);
    expect(rows[0].after).toMatchObject({
      scope: 'incidents',
      auditWindowSeconds: REFUSAL_AUDIT_WINDOW_SECONDS,
    });
  });

  it('counts the repeats it collapses, and starts a new window with that count', () => {
    const key = `NO_ACTIVE_GRANT:${randomUUID()}`;
    const t0 = 1_700_000_000_000;

    expect(refusalAuditGate(key, t0)).toEqual({ write: true, collapsed: 0 });
    expect(refusalAuditGate(key, t0 + 1_000)).toEqual({ write: false, collapsed: 0 });
    expect(refusalAuditGate(key, t0 + 2_000)).toEqual({ write: false, collapsed: 0 });
    expect(refusalAuditGate(key, t0 + REFUSAL_AUDIT_WINDOW_SECONDS * 1000)).toEqual({
      write: true,
      collapsed: 2,
    });
    expect(refusalAuditGate(key, t0 + REFUSAL_AUDIT_WINDOW_SECONDS * 1000 + 500)).toEqual({
      write: false,
      collapsed: 0,
    });
  });

  it('never collapses the read trail itself', async () => {
    const admin = await createUser('ADMIN', 'dedupe-reads');
    await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { scopes: ['incidents', 'events'] }),
    });

    expect((await admin.client.req('/api/admin/security/incidents')).status).toBe(200);
    expect((await admin.client.req('/api/admin/security/incidents')).status).toBe(200);
    expect((await admin.client.req('/api/admin/security/events')).status).toBe(200);

    const reads = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'SECURITY.DELEGATED_READ'))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);
    const mine = reads.filter((row) => row.actorId === admin.id);
    expect(mine).toHaveLength(3);
  });
});

describe('WCDC-06-B — expiresAt accepts a zone and refuses ambiguity', () => {
  it('reads Z and +01:00 as the same instant, and stores UTC', async () => {
    const admin = await createUser('ADMIN', 'tz');
    const instant = isoAt(2 * 3600 * 1000, 'Z');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { expiresAt: instant }),
    });
    expect(created.status).toBe(200);
    expect(instantOf(created.data.data.expiresAt)).toBe(instantOf(instant));

    const admin2 = await createUser('ADMIN', 'tz-offset');
    const withOffset = isoAt(3 * 3600 * 1000, '+01:00');
    const created2 = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin2.id, { expiresAt: withOffset }),
    });
    expect(created2.status).toBe(200);
    // Same wall-clock-in-UTC instant as the offset spells out.
    expect(instantOf(created2.data.data.expiresAt)).toBe(instantOf(withOffset));

    const admin3 = await createUser('ADMIN', 'tz-negative');
    const negative = isoAt(4 * 3600 * 1000, '-05:30');
    const created3 = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin3.id, { expiresAt: negative }),
    });
    expect(created3.status).toBe(200);
    expect(instantOf(created3.data.data.expiresAt)).toBe(instantOf(negative));

    const [stored] = await db.select().from(securityReadGrants).where(eq(securityReadGrants.id, created2.data.data.id));
    expect(stored.expiresAt.toISOString()).toBe(new Date(instantOf(withOffset)).toISOString());
  });

  it('refuses a bare local timestamp, an impossible offset, a past instant and one past the cap', async () => {
    const admin = await createUser('ADMIN', 'tz-bad');
    const base = { adminUserId: admin.id, scopes: ['overview'], reason: 'timezone validation case' };

    for (const expiresAt of [
      '2026-12-01T10:00:00',
      '2026-12-01T10:00:00+99:00',
      '2026-13-01T10:00:00Z',
      'not-a-date',
      isoAt(-3600 * 1000, 'Z'),
      isoAt((env.SECURITY_DELEGATION_MAX_DAYS + 1) * 24 * 3600 * 1000, 'Z'),
    ]) {
      const res = await gm.client.req('/api/admin/security/delegations', {
        method: 'POST',
        body: { ...base, expiresAt },
      });
      expect(res.status, `${expiresAt} must be refused`).toBe(422);
    }
    expect(await db.select().from(securityReadGrants).where(eq(securityReadGrants.adminUserId, admin.id))).toHaveLength(0);
  });

  it('applies the same rules when amending', async () => {
    const admin = await createUser('ADMIN', 'tz-amend');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id),
    });
    const target = isoAt(8 * 3600 * 1000, '+02:00');

    const amended = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { expiresAt: target },
    });
    expect(amended.status).toBe(200);
    expect(instantOf(amended.data.data.expiresAt)).toBe(instantOf(target));

    const naive = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { expiresAt: '2026-12-01T10:00:00' },
    });
    expect(naive.status).toBe(422);
  });
});

describe('WCDC-06-C — an amendment states the expiry once', () => {
  it('refuses expiresInDays together with expiresAt and leaves the grant untouched', async () => {
    const admin = await createUser('ADMIN', 'amend-both');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { scopes: ['overview', 'rules'], expiresInDays: 2 }),
    });
    const before = created.data.data.expiresAt as string;

    const refused = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { expiresInDays: 20, expiresAt: isoAt(20 * 24 * 3600 * 1000, 'Z'), reason: 'ambiguous' },
    });
    expect(refused.status).toBe(422);

    const [row] = await db.select().from(securityReadGrants).where(eq(securityReadGrants.id, created.data.data.id));
    expect(row.expiresAt.toISOString()).toBe(new Date(before).toISOString());
    expect(row.scopes).toEqual(['overview', 'rules']);
    expect(row.lastAmendedById).toBeNull();
  });

  it('accepts each field on its own', async () => {
    const admin = await createUser('ADMIN', 'amend-one');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id),
    });

    const byDays = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { expiresInDays: 3 },
    });
    expect(byDays.status).toBe(200);

    const byInstant = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { expiresAt: isoAt(5 * 24 * 3600 * 1000, 'Z') },
    });
    expect(byInstant.status).toBe(200);

    const byScopes = await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { scopes: ['overview'] },
    });
    expect(byScopes.status).toBe(200);
    expect(byScopes.data.data.scopes).toEqual(['overview']);
  });

  it('still refuses a create that states both', async () => {
    const admin = await createUser('ADMIN', 'create-both');
    const res = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: {
        adminUserId: admin.id,
        scopes: ['overview'],
        expiresInDays: 2,
        expiresAt: isoAt(3600 * 1000, 'Z'),
        reason: 'two expiries, no dice',
      },
    });
    expect(res.status).toBe(422);
  });
});

describe('WCDC-06-D — the list names the last person who amended', () => {
  async function listByAdmin(adminUserId: string) {
    const res = await gm.client.req('/api/admin/security/delegations?includeClosed=true');
    expect(res.status).toBe(200);
    const items = res.data.data.items as Array<Record<string, unknown>>;
    return items.filter((item) => item.adminUserId === adminUserId);
  }

  it('is null before any amendment, then the issuer, then the second amender', async () => {
    const admin = await createUser('ADMIN', 'amend-who');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id),
    });
    const grantId = created.data.data.id as string;

    const [never] = await listByAdmin(admin.id);
    expect(never.lastAmendedById).toBeNull();
    expect(never.lastAmendedByEmail).toBeNull();
    expect(never.adminEmail).toBe(admin.email);

    await gm.client.req(`/api/admin/security/delegations/${grantId}`, {
      method: 'PATCH',
      body: { scopes: ['overview'] },
    });
    const [once] = await listByAdmin(admin.id);
    expect(once.lastAmendedById).toBe(gm.id);
    expect(once.lastAmendedByEmail).toBe(gm.email);

    await gm2.client.req(`/api/admin/security/delegations/${grantId}`, {
      method: 'PATCH',
      body: { scopes: ['overview', 'rules'] },
    });
    const [twice] = await listByAdmin(admin.id);
    expect(twice.lastAmendedById).toBe(gm2.id);
    expect(twice.lastAmendedByEmail).toBe(gm2.email);
  });

  it('keeps the untouched grant blank while a neighbour is amended', async () => {
    const amended = await createUser('ADMIN', 'amend-neighbour-a');
    const untouched = await createUser('ADMIN', 'amend-neighbour-b');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(amended.id),
    });
    expect(created.status).toBe(200);
    expect(
      (await gm.client.req('/api/admin/security/delegations', { method: 'POST', body: grantBody(untouched.id) })).status,
    ).toBe(200);
    await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { scopes: ['overview'] },
    });

    const [a] = await listByAdmin(amended.id);
    const [b] = await listByAdmin(untouched.id);
    expect(a.lastAmendedByEmail).toBe(gm.email);
    expect(b.lastAmendedByEmail).toBeNull();
  });

  it('does not leak the field to an administrator, on the list or on /me', async () => {
    const admin = await createUser('ADMIN', 'amend-privacy');
    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id),
    });
    await gm.client.req(`/api/admin/security/delegations/${created.data.data.id}`, {
      method: 'PATCH',
      body: { scopes: ['overview'] },
    });

    expect((await admin.client.req('/api/admin/security/delegations')).status).toBe(403);

    const me = await admin.client.req('/api/admin/security/delegations/me');
    expect(me.status).toBe(200);
    expect(JSON.stringify(me.data.data)).not.toContain(gm.email);
    expect(me.data.data.grant).not.toHaveProperty('lastAmendedByEmail');
    expect(me.data.data.grant).not.toHaveProperty('adminEmail');
  });
});

describe('WCDC-06 — the delegation model is unchanged', () => {
  it('still refuses self-issue, grant-to-customer, a second administrator and post-revocation reads', async () => {
    const admin = await createUser('ADMIN', 'model');
    const other = await createUser('ADMIN', 'model-other');
    const customer = await createUser('CUSTOMER', 'model-customer');

    expect(
      (await admin.client.req('/api/admin/security/delegations', { method: 'POST', body: grantBody(admin.id) })).status,
    ).toBe(403);
    expect(
      (await gm.client.req('/api/admin/security/delegations', { method: 'POST', body: grantBody(customer.id) })).status,
    ).toBe(409);

    const created = await gm.client.req('/api/admin/security/delegations', {
      method: 'POST',
      body: grantBody(admin.id, { scopes: ['overview'] }),
    });
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(200);
    // The neighbour's grant does not open the door for anyone else.
    expect((await other.client.req('/api/admin/security/overview')).status).toBe(403);

    await gm2.client.req(`/api/admin/security/delegations/${created.data.data.id}/revoke`, {
      method: 'POST',
      body: { reason: 'shift ended' },
    });
    expect((await admin.client.req('/api/admin/security/overview')).status).toBe(403);
    // A read grant still cannot contain anything: both the respond and the
    // manage surfaces refuse an administrator, grant or no grant.
    const incidentId = randomUUID();
    expect(
      (
        await admin.client.req(`/api/admin/security/incidents/${incidentId}/status`, {
          method: 'POST',
          body: { status: 'CONTAINED', note: 'delegated read must not contain' },
        })
      ).status,
    ).toBe(403);
    expect((await admin.client.req('/api/admin/security/scan', { method: 'POST', body: {} })).status).toBe(403);
  });
});

describe('WCDC-06-F — migration 0051 keeps its shape', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const migrationPath = resolve(here, '../src/db/migrations/0051_amused_tattoo.sql');
  const journalPath = resolve(here, '../src/db/migrations/meta/_journal.json');

  it('ends with exactly one newline and no CRLF', () => {
    const sql = readFileSync(migrationPath, 'utf8');
    expect(sql.endsWith('\n')).toBe(true);
    expect(sql.endsWith('\n\n')).toBe(false);
    expect(sql).not.toContain('\r');
    expect(sql.trimEnd().endsWith('("expires_at");')).toBe(true);
  });

  it('still creates the same table and indexes', () => {
    const sql = readFileSync(migrationPath, 'utf8');
    for (const fragment of [
      'ALTER TYPE "public"."security_action_type" ADD VALUE IF NOT EXISTS \'UNBLOCK_IP\' BEFORE \'REVOKE_SESSION\'',
      'CREATE TABLE IF NOT EXISTS "security_read_grants"',
      '"last_amended_by_id" varchar(36)',
      'CREATE UNIQUE INDEX IF NOT EXISTS "security_read_grants_one_live_idx"',
      'CREATE INDEX IF NOT EXISTS "security_read_grants_expiry_idx" ON "security_read_grants" USING btree ("expires_at")',
    ]) {
      expect(sql, fragment).toContain(fragment);
    }
  });

  it('leaves the journal entry, and therefore the apply order, untouched', () => {
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
      entries: Array<{ idx: number; tag: string; when: number }>;
    };
    const entry = journal.entries.find((item) => item.idx === 51);
    expect(entry).toEqual({ idx: 51, version: '7', when: 1795840112328, tag: '0051_amused_tattoo', breakpoints: true });
  });
});
