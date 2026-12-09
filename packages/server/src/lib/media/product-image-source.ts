import { and, asc, desc, eq } from 'drizzle-orm';
import type { DB } from '../../db/client.js';
import { mediaAssets } from '../../db/schema/media.js';
import { productImages } from '../../db/schema/products.js';
import { env } from '../env.js';
import { probeImage } from './image-probe.js';
import { resolveMediaStorage } from './resolve.js';
import { sha256Of, type RenderImageInput } from './render-image.js';

/**
 * Reads a product's own photographs for a render.
 *
 * Two rules are absolute here:
 *  - the caller cannot pass a path or a URL; every byte comes from a
 *    `media_assets` row whose `product_id` is the product being rendered;
 *  - the bytes are re-validated at render time (magic bytes + dimensions), so
 *    a file replaced on disk after upload is refused instead of composited.
 */

/** Matches `productImageUrl()` in `modules/media/images.ts`; kept local so lib/ never imports modules/. */
const PRODUCT_IMAGE_URL_RE = /\/images\/([0-9a-f-]{36})\/content$/;

export function assetIdFromProductImageUrl(url: string): string | null {
  return PRODUCT_IMAGE_URL_RE.exec(url)?.[1] ?? null;
}

export interface ProductImageLink {
  url: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ProductImageRow {
  id: string;
  productId: string | null;
  kind: string;
  status: string;
  storageKey: string | null;
  mimeType: string;
  width: string | null;
  height: string | null;
  sizeBytes: number;
  createdAt?: Date;
}

export interface RejectedProductImage {
  assetId: string | null;
  reason:
    | 'NOT_THIS_PRODUCT'
    | 'NOT_AN_IMAGE'
    | 'NOT_READY'
    | 'NO_STORAGE_KEY'
    | 'UNREADABLE'
    | 'EMPTY'
    | 'TOO_LARGE'
    | 'UNDECODABLE'
    | 'TOO_SMALL';
  detail: string;
}

export interface ProductImageAsset extends RenderImageInput {
  storageKey: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface LoadedProductImages {
  images: ProductImageAsset[];
  rejected: RejectedProductImage[];
}

/** A product photograph below this long edge is refused rather than upscaled. */
export const MIN_PRODUCT_IMAGE_EDGE = 600;

/**
 * Pure ordering step: primary first, then the merchant's own order, then any
 * READY asset that never made it into `product_images`.
 *
 * `product_images` has no `media_asset_id`, so the link is the URL. Assets that
 * the link table does not mention are appended rather than dropped: an upload
 * that failed halfway must not silently lose the only photo.
 */
export function orderImageAssets(
  links: readonly ProductImageLink[],
  assets: readonly ProductImageRow[],
): { ordered: ProductImageRow[]; rejected: RejectedProductImage[] } {
  const rejected: RejectedProductImage[] = [];
  const usable = new Map<string, ProductImageRow>();
  for (const asset of assets) {
    if (asset.kind !== 'IMAGE') {
      rejected.push({ assetId: asset.id, reason: 'NOT_AN_IMAGE', detail: `kind=${asset.kind}` });
      continue;
    }
    if (asset.status !== 'READY') {
      rejected.push({ assetId: asset.id, reason: 'NOT_READY', detail: `status=${asset.status}` });
      continue;
    }
    if (!asset.storageKey) {
      rejected.push({ assetId: asset.id, reason: 'NO_STORAGE_KEY', detail: 'READY asset without a stored object' });
      continue;
    }
    usable.set(asset.id, asset);
  }

  const ordered: ProductImageRow[] = [];
  const seen = new Set<string>();
  const ranked = [...links].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.sortOrder - b.sortOrder;
  });
  for (const link of ranked) {
    const id = assetIdFromProductImageUrl(link.url);
    if (!id || seen.has(id)) continue;
    const asset = usable.get(id);
    if (!asset) continue;
    ordered.push(asset);
    seen.add(id);
  }

  const leftovers = [...usable.values()]
    .filter((a) => !seen.has(a.id))
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  ordered.push(...leftovers);

  return { ordered, rejected };
}

export interface LoadProductImagesOptions {
  /** Hard ceiling; defaults to the platform per-product limit. */
  limit?: number;
  /** Plan-only callers skip the storage reads and receive dimensions from the row. */
  readBytes?: boolean;
}

export async function loadProductImages(
  db: DB,
  productId: string,
  options: LoadProductImagesOptions = {},
): Promise<LoadedProductImages> {
  const limit = Math.min(Math.max(options.limit ?? env.MEDIA_MAX_IMAGES_PER_PRODUCT, 1), env.MEDIA_MAX_IMAGES_PER_PRODUCT);
  const readBytes = options.readBytes !== false;

  const [links, assets] = await Promise.all([
    db
      .select({ url: productImages.url, isPrimary: productImages.isPrimary, sortOrder: productImages.sortOrder })
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder)),
    db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.productId, productId), eq(mediaAssets.kind, 'IMAGE')))
      .orderBy(desc(mediaAssets.createdAt)),
  ]);

  const { ordered, rejected } = orderImageAssets(links, assets as ProductImageRow[]);
  const storage = resolveMediaStorage();
  const images: ProductImageAsset[] = [];
  const linkMeta = new Map<string, { isPrimary: boolean; sortOrder: number }>();
  for (const link of links) {
    const id = assetIdFromProductImageUrl(link.url);
    if (id) linkMeta.set(id, { isPrimary: link.isPrimary, sortOrder: link.sortOrder });
  }

  for (const row of ordered) {
    if (images.length >= limit) break;
    const storageKey = row.storageKey as string;
    const meta = linkMeta.get(row.id) ?? { isPrimary: false, sortOrder: Number.MAX_SAFE_INTEGER };

    if (row.productId !== productId) {
      rejected.push({ assetId: row.id, reason: 'NOT_THIS_PRODUCT', detail: 'asset belongs to another product' });
      continue;
    }

    const width = Number(row.width ?? 0);
    const height = Number(row.height ?? 0);
    if (!readBytes) {
      images.push({
        assetId: row.id,
        sha256: '',
        mimeType: row.mimeType,
        width,
        height,
        bytes: Buffer.alloc(0),
        storageKey,
        ...meta,
      });
      continue;
    }

    let bytes: Buffer;
    try {
      bytes = await storage.get(storageKey);
    } catch (error) {
      rejected.push({ assetId: row.id, reason: 'UNREADABLE', detail: (error as Error).message.slice(0, 160) });
      continue;
    }
    if (bytes.length === 0) {
      rejected.push({ assetId: row.id, reason: 'EMPTY', detail: 'stored object is empty' });
      continue;
    }
    if (bytes.length > env.MEDIA_MAX_IMAGE_BYTES) {
      rejected.push({ assetId: row.id, reason: 'TOO_LARGE', detail: `${bytes.length} bytes` });
      continue;
    }
    const probe = probeImage(bytes);
    if (!probe) {
      rejected.push({ assetId: row.id, reason: 'UNDECODABLE', detail: 'bytes are not a JPEG, PNG or WebP image' });
      continue;
    }
    if (Math.max(probe.width, probe.height) < MIN_PRODUCT_IMAGE_EDGE) {
      rejected.push({
        assetId: row.id,
        reason: 'TOO_SMALL',
        detail: `${probe.width}x${probe.height} (long edge < ${MIN_PRODUCT_IMAGE_EDGE}px)`,
      });
      continue;
    }

    images.push({
      assetId: row.id,
      sha256: sha256Of(bytes),
      mimeType: probe.mimeType,
      width: probe.width,
      height: probe.height,
      bytes,
      storageKey,
      ...meta,
    });
  }

  return { images, rejected };
}
