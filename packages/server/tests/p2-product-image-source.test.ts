import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { eq, inArray } from 'drizzle-orm';
import { db, closeDb } from '../src/db/client.js';
import { users, roles, userRoles } from '../src/db/schema/auth.js';
import { products, categories, productImages } from '../src/db/schema/products.js';
import { suppliers } from '../src/db/schema/trade.js';
import { mediaAssets } from '../src/db/schema/media.js';
import { loadProductImages } from '../src/lib/media/product-image-source.js';
import { ffmpegBin } from '../src/lib/media/binaries.js';
import { probeImage } from '../src/lib/media/image-probe.js';
import { resolveMediaStorage } from '../src/lib/media/resolve.js';
import { productImageUrl } from '../src/modules/media/images.js';
import { cleanupOwnedRows } from './support/ownership-cleanup.js';

/**
 * P2 — the only source of product photographs.
 *
 * Every case here proves a refusal as much as a success: the renderer may only
 * receive bytes that belong to this product, decode, and are big enough to look
 * sharp in a 720×1280 advert.
 */

const execFileAsync = promisify(execFile);
const userIds: string[] = [];
const supplierIds: string[] = [];
const productIds: string[] = [];
const categoryIds: string[] = [];
const storageKeys: string[] = [];

async function createOwner(): Promise<string> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    email: `it-p2-img-${Date.now()}-${Math.floor(Math.random() * 1e6)}@wasit.tn`,
    passwordHash: 'x',
    firstName: 'IT',
    isActive: true,
    emailVerified: true,
  });
  const role = await db.select().from(roles).where(eq(roles.name, 'SUPPLIER')).limit(1);
  if (role[0]) await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: role[0].id });
  userIds.push(id);
  return id;
}

async function createSupplier(userId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(suppliers).values({
    id,
    userId,
    companyName: `IT P2 ${id.slice(0, 6)}`,
    slug: `it-p2-${id.slice(0, 8)}`,
  });
  supplierIds.push(id);
  return id;
}

async function createProduct(sellerId: string): Promise<string> {
  const id = randomUUID();
  const categoryId = randomUUID();
  await db.insert(categories).values({ id: categoryId, name: `IT P2 Cat ${id.slice(0, 6)}`, slug: `it-p2-cat-${id.slice(0, 8)}` });
  categoryIds.push(categoryId);
  await db.insert(products).values({
    id,
    sellerId,
    sellerType: 'SUPPLIER',
    categoryId,
    name: 'Olive Oil 1L',
    slug: `it-p2-olive-${id.slice(0, 8)}`,
    sku: `ITP2-${id.slice(0, 8)}`,
    basePrice: '24.5000',
    currencyCode: 'TND',
    status: 'ACTIVE',
    isPublished: true,
    description: 'Cold-pressed extra virgin olive oil.',
  });
  productIds.push(id);
  return id;
}

/** Writes a real PNG into the private store and returns its bytes and probe. */
async function png(width: number, height: number): Promise<{ bytes: Buffer; width: number; height: number; mimeType: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), 'it-p2-img-'));
  const file = path.join(dir, 'photo.png');
  await execFileAsync(ffmpegBin(), ['-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${width}x${height}`, '-frames:v', '1', '-y', file]);
  const bytes = await readFile(file);
  await rm(dir, { recursive: true, force: true });
  const probe = probeImage(bytes);
  if (!probe) throw new Error('fixture is not a decodable image');
  return { bytes, ...probe };
}

async function attach(
  productId: string,
  ownerUserId: string,
  image: { bytes: Buffer; width: number; height: number; mimeType: string },
  options: { isPrimary?: boolean; sortOrder?: number; status?: 'READY' | 'PENDING'; link?: boolean; body?: Buffer } = {},
): Promise<string> {
  const assetId = randomUUID();
  const storageKey = `products/${productId}/${assetId}.png`;
  await resolveMediaStorage().put({ key: storageKey, body: options.body ?? image.bytes, contentType: image.mimeType });
  storageKeys.push(storageKey);
  await db.insert(mediaAssets).values({
    id: assetId,
    ownerUserId,
    kind: 'IMAGE',
    status: options.status ?? 'READY',
    title: 'IT photo',
    productId,
    storageKey,
    mimeType: image.mimeType,
    extension: 'png',
    sizeBytes: image.bytes.length,
    width: String(image.width),
    height: String(image.height),
  });
  if (options.link !== false) {
    await db.insert(productImages).values({
      id: randomUUID(),
      productId,
      url: productImageUrl(productId, assetId),
      altText: 'IT photo',
      sortOrder: options.sortOrder ?? 0,
      isPrimary: options.isPrimary ?? false,
    });
  }
  return assetId;
}

afterAll(async () => {
  if (productIds.length > 0) {
    await db.delete(productImages).where(inArray(productImages.productId, productIds));
    await db.delete(mediaAssets).where(inArray(mediaAssets.productId, productIds));
  }
  await cleanupOwnedRows(db, { userIds, productIds, categoryIds });
  if (supplierIds.length > 0) await db.delete(suppliers).where(inArray(suppliers.id, supplierIds));
  for (const key of storageKeys) await resolveMediaStorage().delete(key).catch(() => undefined);
  await closeDb();
});

describe('P2 — loading a product’s own photographs', () => {
  it('returns the primary photograph first, with bytes read from the private store', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const primary = await attach(productId, owner, await png(1200, 1500), { isPrimary: true, sortOrder: 3 });
    const second = await attach(productId, owner, await png(1500, 1200), { sortOrder: 1 });

    const loaded = await loadProductImages(db, productId, { limit: 8 });
    expect(loaded.rejected).toEqual([]);
    expect(loaded.images.map((i) => i.assetId)).toEqual([primary, second]);
    expect(loaded.images[0].width).toBe(1200);
    expect(loaded.images[0].height).toBe(1500);
    expect(loaded.images[0].bytes.length).toBeGreaterThan(1000);
    expect(loaded.images[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(loaded.images[0].storageKey).toContain(productId);
  });

  it('never returns another product’s photograph', async () => {
    const owner = await createOwner();
    const supplierId = await createSupplier(owner);
    const mine = await createProduct(supplierId);
    const other = await createProduct(supplierId);
    await attach(mine, owner, await png(1200, 1500));
    const foreign = await attach(other, owner, await png(1200, 1500));

    const loaded = await loadProductImages(db, mine, { limit: 8 });
    expect(loaded.images).toHaveLength(1);
    expect(loaded.images.some((i) => i.assetId === foreign)).toBe(false);
  });

  it('rejects an asset that is not READY', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const pending = await attach(productId, owner, await png(1200, 1500), { status: 'PENDING' });

    const loaded = await loadProductImages(db, productId, { limit: 8 });
    expect(loaded.images).toHaveLength(0);
    expect(loaded.rejected).toEqual([{ assetId: pending, reason: 'NOT_READY', detail: 'status=PENDING' }]);
  });

  it('rejects a stored file that no longer decodes', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const broken = await attach(productId, owner, await png(1200, 1500), { body: Buffer.from('not a png') });

    const loaded = await loadProductImages(db, productId, { limit: 8 });
    expect(loaded.images).toHaveLength(0);
    expect(loaded.rejected[0]).toMatchObject({ assetId: broken, reason: 'UNDECODABLE' });
  });

  it('rejects a photograph too small to look sharp instead of upscaling it', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const small = await attach(productId, owner, await png(400, 400));

    const loaded = await loadProductImages(db, productId, { limit: 8 });
    expect(loaded.images).toHaveLength(0);
    expect(loaded.rejected[0]).toMatchObject({ assetId: small, reason: 'TOO_SMALL' });
  });

  it('reads no bytes for a plan-only caller but still reports the dimensions', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const assetId = await attach(productId, owner, await png(1200, 1500), { isPrimary: true });

    const loaded = await loadProductImages(db, productId, { limit: 8, readBytes: false });
    expect(loaded.images).toHaveLength(1);
    expect(loaded.images[0]).toMatchObject({ assetId, width: 1200, height: 1500, sha256: '' });
    expect(loaded.images[0].bytes.length).toBe(0);
  });

  it('finds a READY asset even when the link row was never written', async () => {
    const owner = await createOwner();
    const productId = await createProduct(await createSupplier(owner));
    const orphan = await attach(productId, owner, await png(1200, 1500), { link: false });

    const loaded = await loadProductImages(db, productId, { limit: 8 });
    expect(loaded.images.map((i) => i.assetId)).toEqual([orphan]);
  });
});
