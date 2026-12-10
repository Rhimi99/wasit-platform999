import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { eq, inArray, sql } from 'drizzle-orm';
import { db, closeDb } from '../src/db/client.js';
import { users, roles, userRoles } from '../src/db/schema/auth.js';
import { agentTasks } from '../src/db/schema/agents.js';
import { products, categories, productImages } from '../src/db/schema/products.js';
import { suppliers } from '../src/db/schema/trade.js';
import { mediaAssets } from '../src/db/schema/media.js';
import { createAgentTask, decideAgentTask } from '../src/modules/ai/agents.js';
import { generateMarketingVideo } from '../src/modules/media/service.js';
import { measureMp4DurationSeconds } from '../src/lib/media/mp4.js';
import { cleanupOwnedRows } from './support/ownership-cleanup.js';
import { resolveVoice } from '../src/lib/media/tts.js';
import { ffmpegBin } from '../src/lib/media/binaries.js';
import { probeImage } from '../src/lib/media/image-probe.js';
import { resolveMediaStorage } from '../src/lib/media/resolve.js';
import { productImageUrl } from '../src/modules/media/images.js';

// Rendering a real advert needs the local voice engine. Without it the gate
// fails by design, so the render-dependent cases are skipped rather than
// asserting a silent video is finished (run scripts/install-tts.sh).
const voiceReady = resolveVoice('en').voice !== null;

/**
 * Marketing Video Agent — real lifecycle against Postgres.
 *
 * The agent plans from live product data and hands the owner an executable
 * render request. The render itself runs in the media module: it writes a
 * media_assets row and an audit entry, and agents may not write audit_logs
 * (A2), so an executor can never perform it. These tests assert both halves:
 * the plan is real, and the agent writes nothing.
 */

const createdUserIds: string[] = [];
const createdTaskIds: string[] = [];
const createdProductIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdSupplierIds: string[] = [];
const createdAssetIds: string[] = [];
const AUDIT = { actorId: 'it-video-agent', ipAddress: null, userAgent: null };

async function createUser(roleName: string): Promise<string> {
  const id = randomUUID();
  const email = `it-video-${Date.now()}-${Math.floor(Math.random() * 1e6)}@wasit.tn`;
  await db.insert(users).values({ id, email, passwordHash: 'x', firstName: 'IT', isActive: true, emailVerified: true });
  const role = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);
  if (role[0]) await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: role[0].id });
  createdUserIds.push(id);
  return id;
}

async function createSupplier(userId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(suppliers).values({
    id,
    userId,
    companyName: `IT Groves ${id.slice(0, 6)}`,
    slug: `it-groves-${id.slice(0, 8)}`,
  });
  createdSupplierIds.push(id);
  return id;
}

async function createCategory(): Promise<string> {
  const id = randomUUID();
  await db.insert(categories).values({ id, name: `IT Cat ${id.slice(0, 6)}`, slug: `it-cat-${id.slice(0, 8)}` });
  createdCategoryIds.push(id);
  return id;
}

async function createProduct(sellerId: string, status: 'ACTIVE' | 'DRAFT' = 'ACTIVE'): Promise<string> {
  const id = randomUUID();
  const categoryId = await createCategory();
  await db.insert(products).values({
    id,
    sellerId,
    sellerType: 'SUPPLIER',
    categoryId,
    name: 'Olive Oil 1L',
    nameAr: 'زيت زيتون 1 لتر',
    slug: `it-olive-${id.slice(0, 8)}`,
    sku: `IT-${id.slice(0, 8)}`,
    basePrice: '24.5000',
    currencyCode: 'TND',
    status,
    isPublished: true,
    description: 'Cold-pressed extra virgin olive oil from Sfax.',
  });
  createdProductIds.push(id);
  return id;
}

const execFileAsync = promisify(execFile);
const storedKeys: string[] = [];

/**
 * Gives a product a real photograph the way the upload route does: a READY
 * media asset in the private store plus the product_images link that points at
 * it. The video pipeline reads exactly these two rows.
 */
async function attachProductImage(productId: string, ownerUserId: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'it-video-img-'));
  const file = path.join(dir, 'photo.png');
  await execFileAsync(ffmpegBin(), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1200x1500', '-frames:v', '1', '-y', file]);
  const bytes = await readFile(file);
  const probe = probeImage(bytes);
  if (!probe) throw new Error('fixture is not a decodable image');
  await rm(dir, { recursive: true, force: true });

  const assetId = randomUUID();
  const storageKey = `products/${productId}/${assetId}.png`;
  await resolveMediaStorage().put({ key: storageKey, body: bytes, contentType: probe.mimeType });
  storedKeys.push(storageKey);
  await db.insert(mediaAssets).values({
    id: assetId,
    ownerUserId,
    kind: 'IMAGE',
    status: 'READY',
    title: 'IT product photo',
    productId,
    storageKey,
    mimeType: probe.mimeType,
    extension: 'png',
    sizeBytes: bytes.length,
    width: String(probe.width),
    height: String(probe.height),
  });
  await db.insert(productImages).values({
    id: randomUUID(),
    productId,
    url: productImageUrl(productId, assetId),
    altText: 'IT product photo',
    sortOrder: 0,
    isPrimary: true,
  });
  return assetId;
}

/** Runs a gated task to completion, approving it as a separate SUPER_ADMIN. */
async function runVideoTask(requestedBy: string, input: Record<string, unknown>) {
  const created = await createAgentTask(
    db,
    ['SUPPLIER'],
    requestedBy,
    { agentKey: 'marketing-video-agent', requestedBy, input },
    AUDIT,
  );
  createdTaskIds.push(created.id);
  expect(created.status).toBe('awaiting_approval');
  const approver = await createUser('SUPER_ADMIN');
  const done = await decideAgentTask(db, created.id, approver, 'APPROVE', 'it approval', AUDIT);
  // Approval executes inline and returns the completed task (status may still
  // read `approved` when the executor finished within the same call).
  expect(['succeeded', 'approved'], JSON.stringify(done.error)).toContain(done.status);
  expect(done.error).toBeNull();
  const advice = JSON.parse((done.result as { advice: string }).advice);
  return { task: done, advice };
}

/**
 * Counts the media rows a given product owns.
 *
 * Deliberately scoped: a global `count(*)` raced the other video suites that
 * vitest runs in parallel (each of which inserts assets), which turned a true
 * "the agent wrote no row" assertion into a flaky one. The product is created
 * by this test, so a scoped count is both deterministic and stricter — it
 * asserts that *nothing at all* was recorded for it.
 */
async function mediaAssetCountForProduct(productId: string): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(mediaAssets)
    .where(eq(mediaAssets.productId, productId));
  return Number(rows[0]?.n ?? 0);
}

afterAll(async () => {
  if (createdProductIds.length > 0) {
    await db.delete(productImages).where(inArray(productImages.productId, createdProductIds));
    await db.delete(mediaAssets).where(inArray(mediaAssets.productId, createdProductIds));
  }
  for (const key of storedKeys) await resolveMediaStorage().delete(key).catch(() => undefined);
  if (createdAssetIds.length > 0) {
    await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdAssetIds));
  }
  await cleanupOwnedRows(db, {
    userIds: createdUserIds,
    taskIds: createdTaskIds,
    productIds: createdProductIds,
    categoryIds: createdCategoryIds,
  });
  if (createdSupplierIds.length > 0) {
    await db.delete(suppliers).where(inArray(suppliers.id, createdSupplierIds));
  }
  await closeDb();
});

describe.skipIf(!voiceReady)('AI — Marketing Video Agent (real DB)', () => {
  it('plans from live product data and renders a verified file without writing platform rows', async () => {
    const supplierUser = await createUser('SUPPLIER');
    const supplierId = await createSupplier(supplierUser);
    const productId = await createProduct(supplierId);
    await attachProductImage(productId, supplierUser);
    const before = await mediaAssetCountForProduct(productId);

    const { advice } = await runVideoTask(supplierUser, { productId, durationSeconds: 60 });

    expect(advice.readOnly).toBe(true);
    expect(advice.renders).toBe(true);
    expect(advice.writesPlatformRows).toBe(false);
    expect(advice.publishes).toBe(false);
    expect(advice.product).toMatchObject({ id: productId, status: 'ACTIVE', currencyCode: 'TND' });
    expect(advice.plan.durationSeconds).toBe(60);
    expect(advice.plan.scenes).toHaveLength(5);
    expect(advice.plan.scenes.map((s: { headline: string }) => s.headline).join(' ')).toContain('Olive Oil 1L');
    expect(advice.plan.cta).toBe('Order now on WASIT');
    expect(advice.plan.script.length).toBeGreaterThan(20);
    expect(advice.plan.delivery).toMatchObject({ container: 'mp4', videoCodec: 'h264', audioCodec: 'aac' });
    // Readiness reports the real renderer, not a promise.
    expect(advice.readiness.provider).toBe('structural+voice');
    expect(advice.readiness.externalServices).toBe(false);
    expect(typeof advice.readiness.available).toBe('boolean');
    expect(advice.readiness.available || typeof advice.readiness.reason === 'string').toBe(true);
    expect(advice.renderRequest).toMatchObject({
      method: 'POST',
      path: '/api/media/marketing-videos',
      body: { productId, language: 'en', audience: 'B2B', style: 'MODERN', durationSeconds: 60 },
    });
    expect(advice.publish.available).toBe(false);

    // The render ran inside the agent task and the file was verified by ffprobe
    // plus a full decode — not by its extension.
    expect(advice.render.status).toBe('READY');
    expect(advice.qualityGate.passed).toBe(true);
    expect(advice.images).toMatchObject({ required: true, used: 1 });
    expect(advice.images.assets[0].width).toBe(1200);
    expect(advice.qualityGate.checks.some((c: { id: string }) => c.id === 'image.frame_presence')).toBe(true);
    expect(advice.qualityGate.checks.every((c: { passed: boolean }) => c.passed)).toBe(true);
    expect(advice.qualityGate.metrics.audio.present).toBe(true);
    expect(advice.qualityGate.metrics.audio.loudnessLufs).toBeLessThan(-9);
    expect(advice.plan.voiceover.voiceId).toBe('piper-en-us-lessac');
    expect(advice.video).toMatchObject({
      storage: 'local',
      contentType: 'video/mp4',
      codec: 'h264',
      width: 720,
      height: 1280,
      verified: true,
    });
    expect(advice.video.storageKey).toMatch(/^agent-videos\/[0-9a-f-]{36}\//);
    expect(advice.video.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(advice.video.bytes).toBeGreaterThan(10_000);
    expect(advice.video.durationSeconds).toBeGreaterThanOrEqual(35);
    expect(advice.video.durationSeconds).toBeLessThanOrEqual(120);
    expect(Math.abs(advice.video.durationSeconds - advice.video.containerDurationSeconds)).toBeLessThanOrEqual(0.5);
    expect(advice.video.decode.ok).toBe(true);
    expect(advice.steps.map((s: { step: string }) => s.step)).toEqual([
      'precheck_renderer',
      'precheck_voice',
      'produce',
      'quality_gate',
      'read',
      'store',
    ]);
    expect(advice.steps.every((s: { ok: boolean }) => s.ok)).toBe(true);

    // No platform row was written: rendering is a file, not a media_assets or
    // audit_logs write (both are out of reach for an agent).
    expect(await mediaAssetCountForProduct(productId)).toBe(before);
  }, 240_000);

  it('can plan without rendering when the caller asks for a plan only', async () => {
    const supplierUser = await createUser('SUPPLIER');
    const supplierId = await createSupplier(supplierUser);
    const productId = await createProduct(supplierId);

    const { advice } = await runVideoTask(supplierUser, { productId, render: false });

    expect(advice.renders).toBe(false);
    expect(advice.render.status).toBe('SKIPPED');
    expect(advice.video).toBeNull();
    expect(advice.plan.scenes).toHaveLength(5);
  });

  it('clamps the requested duration into the 35–120s window', async () => {
    const supplierUser = await createUser('SUPPLIER');
    const supplierId = await createSupplier(supplierUser);
    const productId = await createProduct(supplierId);

    // Clamping is policy, not rendering: plan-only keeps this fast and exact.
    const short = await runVideoTask(supplierUser, { productId, durationSeconds: 5, render: false });
    expect(short.advice.plan.durationSeconds).toBe(35);
    const long = await runVideoTask(supplierUser, { productId, durationSeconds: 999, render: false });
    expect(long.advice.plan.durationSeconds).toBe(120);
  });

  it('refuses a product owned by another seller without leaking it', async () => {
    const owner = await createUser('SUPPLIER');
    const ownerSupplier = await createSupplier(owner);
    const foreignProduct = await createProduct(ownerSupplier);

    const intruder = await createUser('SUPPLIER');
    await createSupplier(intruder);

    const { advice } = await runVideoTask(intruder, { productId: foreignProduct });
    expect(advice.refused).toBe(true);
    expect(advice.error.code).toBe('PRODUCT_NOT_OWNED');
    expect(advice.product).toBeUndefined();
    expect(advice.plan).toBeUndefined();
    expect(advice.renderRequest).toBeUndefined();
  });

  it('refuses an inactive product, a missing product and a missing productId', async () => {
    const supplierUser = await createUser('SUPPLIER');
    const supplierId = await createSupplier(supplierUser);
    const draft = await createProduct(supplierId, 'DRAFT');

    const inactive = await runVideoTask(supplierUser, { productId: draft });
    expect(inactive.advice.error.code).toBe('PRODUCT_NOT_ACTIVE');

    const missing = await runVideoTask(supplierUser, { productId: randomUUID() });
    expect(missing.advice.error.code).toBe('PRODUCT_NOT_FOUND');

    const none = await runVideoTask(supplierUser, {});
    expect(none.advice.error.code).toBe('PRODUCT_REQUIRED');
  });

  it('lets an admin plan for any seller and hands over a render request that really renders', async () => {
    const owner = await createUser('SUPPLIER');
    const ownerSupplier = await createSupplier(owner);
    const productId = await createProduct(ownerSupplier);
    await attachProductImage(productId, owner);

    const admin = await createUser('SUPER_ADMIN');
    const { advice } = await runVideoTask(admin, { productId, durationSeconds: 35, language: 'ar' });
    expect(advice.refused).toBeUndefined();
    expect(advice.product.id).toBe(productId);
    expect(advice.plan.language).toBe('ar');

    // Execute the hand-off exactly as the owner would.
    const before = await mediaAssetCountForProduct(productId);
    const asset = await generateMarketingVideo(
      db,
      { userId: owner, roles: ['SUPPLIER'] },
      advice.renderRequest.body,
      AUDIT,
    );
    createdAssetIds.push(asset.id);
    expect(asset.status).toBe('READY');
    expect(asset.provider).toBe('structural');
    expect(asset.durationSeconds).toBe(35);
    expect(asset.previewable).toBe(true);
    expect(asset.downloadable).toBe(true);
    expect(await mediaAssetCountForProduct(productId)).toBe(before + 1);
  }, 300_000);

  it('refuses to render a product without a photograph instead of inventing one', async () => {
    const supplierUser = await createUser('SUPPLIER');
    const supplierId = await createSupplier(supplierUser);
    const productId = await createProduct(supplierId);

    const { advice } = await runVideoTask(supplierUser, { productId });
    expect(advice.refused).toBe(true);
    expect(advice.error.code).toBe('PRODUCT_IMAGE_REQUIRED');
    expect(advice.images).toMatchObject({ required: true, used: 0 });
    expect(advice.render).toBeUndefined();

    // The public endpoint applies the same rule, so neither path can ship a
    // "product video" that never shows the product.
    await expect(
      generateMarketingVideo(db, { userId: supplierUser, roles: ['SUPPLIER'] }, { productId }, AUDIT),
    ).rejects.toMatchObject({ code: 'PRODUCT_IMAGE_REQUIRED' });
    expect(await mediaAssetCountForProduct(productId)).toBe(0);
  }, 120_000);
});
