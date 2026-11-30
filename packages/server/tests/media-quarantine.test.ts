import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { roles, userRoles, users } from '../src/db/schema/auth.js';
import { mediaAssets } from '../src/db/schema/media.js';
import { securityIncidents } from '../src/db/schema/security.js';
import { resolveMediaStorage } from '../src/lib/media/resolve.js';
import { resolveVideoProvider } from '../src/lib/media/resolve.js';
import { signDownloadToken } from '../src/lib/media/tokens.js';
import { env } from '../src/lib/env.js';
import type { UserRole } from '@wasit/shared';

/**
 * Quarantine hardening (WCDC-04, phase 4).
 *
 * Containment that quarantines an asset is only worth anything if the file is
 * genuinely unreachable afterwards — with a *valid* signed link, by its owner,
 * with every permission the owner has. These cases pin that behaviour to the
 * storage boundary rather than to a route-level string check.
 */

const app = createApp();
const createdUserIds: string[] = [];
const createdAssetIds: string[] = [];
const PASSWORD = 'Quarantine!2026-xyz';

function makeClient() {
  let cookie = '';
  return {
    async req(
      path: string,
      options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
    ) {
      const headers: Record<string, string> = { ...(options.headers ?? {}) };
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
        data = await res.clone().json();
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
  const email = `quar-${tag}-${randomUUID()}@wasit.tn`;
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
  expect(login.status).toBe(200);
  return { id, email, client };
}

async function createAsset(ownerId: string, status: 'READY' | 'QUARANTINED' | 'FAILED', content = 'video-bytes') {
  const id = randomUUID();
  const storageKey = `videos/${id}.mp4`;
  const storage = resolveMediaStorage();
  expect(await storage.isAvailable()).toBe(true);
  await storage.put({ key: storageKey, body: Buffer.from(content), contentType: 'video/mp4' });
  await db.insert(mediaAssets).values({
    id,
    ownerUserId: ownerId,
    kind: 'MARKETING_VIDEO',
    provider: resolveVideoProvider().id,
    status,
    storageKey,
    mimeType: 'video/mp4',
    extension: 'mp4',
    sizeBytes: content.length,
    title: 'quarantine fixture',
  });
  createdAssetIds.push(id);
  return { id, storageKey };
}

const tokenFor = (assetId: string, userId: string) => signDownloadToken(assetId, userId, 600);

let owner: Awaited<ReturnType<typeof createUser>>;
let stranger: Awaited<ReturnType<typeof createUser>>;
let gm: Awaited<ReturnType<typeof createUser>>;
let gm2: Awaited<ReturnType<typeof createUser>>;

async function seedUsers() {
  owner = await createUser('MERCHANT', 'owner');
  stranger = await createUser('CUSTOMER', 'stranger');
  gm = await createUser('SUPER_ADMIN', 'gm');
  gm2 = await createUser('SUPER_ADMIN', 'gm2');
}

async function incidentId(): Promise<string> {
  const [row] = await db.select({ id: securityIncidents.id }).from(securityIncidents).limit(1);
  if (row) return row.id;
  const id = randomUUID();
  await db.insert(securityIncidents).values({
    id,
    ruleId: 'UPLOAD_REJECTED',
    category: 'UPLOAD',
    title: 'quarantine fixture',
    severity: 'HIGH',
    status: 'OPEN',
    subjectKey: 'asset:fixture',
    eventCount: 1,
    lastSeenAt: new Date(),
  });
  return id;
}

afterAll(async () => {
  if (createdAssetIds.length > 0) {
    const rows = await db.select().from(mediaAssets).where(inArray(mediaAssets.id, createdAssetIds));
    const storage = resolveMediaStorage();
    for (const row of rows) {
      if (row.storageKey) await storage.delete(row.storageKey).catch(() => undefined);
    }
    await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdAssetIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('quarantined assets are unreachable even with a valid link', () => {
  it('refuses a valid token for a QUARANTINED asset', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'QUARANTINED', 'should-never-be-served');
    const token = tokenFor(asset.id, owner.id);

    const res = await app.request(`/api/media/assets/${asset.id}/content?token=${token}`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('should-never-be-served');
  });

  it('refuses a FAILED asset with the same valid token', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'FAILED');
    const res = await app.request(`/api/media/assets/${asset.id}/content?token=${tokenFor(asset.id, owner.id)}`);
    expect(res.status).toBe(404);
  });

  it('serves a READY asset to its owner, and only under every existing condition', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'READY', 'legitimate-video');

    const ownerRes = await app.request(`/api/media/assets/${asset.id}/content?token=${tokenFor(asset.id, owner.id)}`);
    expect(ownerRes.status).toBe(200);
    expect(await ownerRes.text()).toBe('legitimate-video');

    // a token is worthless without the signature
    expect((await app.request(`/api/media/assets/${asset.id}/content?token=tampered`)).status).toBe(401);
    // a token minted for someone else is refused even when that user is signed in
    const strangerRes = await stranger.client.req(
      `/api/media/assets/${asset.id}/content?token=${tokenFor(asset.id, stranger.id)}`,
    );
    expect(strangerRes.status).toBe(403);
    // a token for this asset cannot read a different one
    const other = await createAsset(owner.id, 'READY', 'other-bytes');
    const crossRes = await app.request(
      `/api/media/assets/${other.id}/content?token=${tokenFor(asset.id, owner.id)}`,
    );
    expect(crossRes.status).toBe(401);
  });

  it('does not let anything turn a quarantined asset back into READY', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'QUARANTINED');
    const token = tokenFor(asset.id, owner.id);

    // every read path an owner can reach, plus the download with a valid link
    await owner.client.req(`/api/media/assets/${asset.id}`);
    await owner.client.req('/api/media/assets');
    await app.request(`/api/media/assets/${asset.id}/content?token=${token}`);
    await app.request(`/api/media/assets/${asset.id}/content?token=${token}&download=1`);

    const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, asset.id));
    expect(row?.status).toBe('QUARANTINED');
  });

  it('breaks a live owner link the moment the GM quarantines the asset', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'READY', 'served-until-quarantined');
    const token = tokenFor(asset.id, owner.id);
    expect((await app.request(`/api/media/assets/${asset.id}/content?token=${token}`)).status).toBe(200);

    const incident = await incidentId();
    const quarantine = await gm.client.req(`/api/admin/security/incidents/${incident}/respond`, {
      method: 'POST',
      body: { action: 'QUARANTINE_ASSET', target: asset.id, reason: 'malware report' },
    });
    expect(quarantine.status).toBe(200);
    // containment that destroys availability needs a second GM
    expect(quarantine.data.data.status).toBe('REQUIRES_APPROVAL');
    const approval = await gm2.client.req(
      `/api/admin/security/actions/${quarantine.data.data.id}/approve`,
      { method: 'POST' },
    );
    expect(approval.status).toBe(200);
    expect(approval.data.data.status).toBe('EXECUTED');

    // same owner, same still-valid signed link, same permissions
    const after = await app.request(`/api/media/assets/${asset.id}/content?token=${token}`);
    expect(after.status).toBe(404);
    expect(await after.text()).not.toContain('served-until-quarantined');
  });

  it('never exposes the storage key as a fetchable path', async () => {
    if (!owner) await seedUsers();
    const asset = await createAsset(owner.id, 'READY', 'key-should-not-be-a-url');
    const candidates = [
      `/${asset.storageKey}`,
      `/media/${asset.storageKey}`,
      `/api/media/${asset.storageKey}`,
      `/api/media/assets/${asset.storageKey}`,
      `/${env.MEDIA_STORAGE_DIR.replace(/^\./, '')}/${asset.storageKey}`,
    ];
    for (const path of candidates) {
      const res = await app.request(path);
      // anything but a served file: 401 (auth wall), 403 or 404 all mean the key is not a URL
      expect(res.status, `${path} → ${res.status}`).not.toBe(200);
      expect([401, 403, 404], `${path} → ${res.status}`).toContain(res.status);
      const body = await res.text();
      expect(body).not.toContain('key-should-not-be-a-url');
    }
  });

  it('keeps the storage directory itself out of reach of a path traversal key', async () => {
    if (!owner) await seedUsers();
    const storage = resolveMediaStorage();
    await expect(storage.get('../../etc/passwd')).rejects.toThrow();
  });
});
