import { describe, it, expect } from 'vitest';
import {
  PRODUCT_BAND_HEIGHT,
  PRODUCT_BAND_TOP,
  boxAspect,
  imagePlateFilter,
  productBoxFor,
  sha256Of,
} from '../../src/lib/media/render-image.js';
import {
  assetIdFromProductImageUrl,
  orderImageAssets,
  type ProductImageLink,
  type ProductImageRow,
} from '../../src/lib/media/product-image-source.js';
import { productImageUrl } from '../../src/modules/media/images.js';

const FRAME_W = 720;
const FRAME_H = 1280;

describe('P2 — product image geometry', () => {
  const ratios = [
    { w: 1200, h: 1500, label: '4:5 portrait' },
    { w: 1600, h: 1600, label: 'square' },
    { w: 2000, h: 1125, label: '16:9 landscape' },
    { w: 3000, h: 900, label: 'extreme panorama' },
    { w: 601, h: 1800, label: 'tall narrow' },
  ];

  it.each(ratios)('preserves the aspect ratio of a $label photo', ({ w, h }) => {
    const box = productBoxFor(w, h, FRAME_W, FRAME_H);
    const source = w / h;
    expect(Math.abs(boxAspect(box) - source) / source).toBeLessThan(0.01);
  });

  it('never upscales, even when the photo is smaller than the band', () => {
    const box = productBoxFor(700, 900, FRAME_W, FRAME_H);
    expect(box.scale).toBeLessThanOrEqual(1);
    expect(box.w).toBeLessThanOrEqual(700);
    expect(box.h).toBeLessThanOrEqual(900);
  });

  it('keeps the product inside the reserved band and the frame', () => {
    for (const { w, h } of ratios) {
      const box = productBoxFor(w, h, FRAME_W, FRAME_H);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(Math.round(FRAME_H * PRODUCT_BAND_TOP));
      expect(box.x + box.w).toBeLessThanOrEqual(FRAME_W);
      expect(box.y + box.h).toBeLessThanOrEqual(
        Math.round(FRAME_H * PRODUCT_BAND_TOP) + Math.round(FRAME_H * PRODUCT_BAND_HEIGHT),
      );
    }
  });

  it('scales the product layer with contain semantics, never stretch or increase', () => {
    const filter = imagePlateFilter(productBoxFor(1200, 1500, FRAME_W, FRAME_H), FRAME_W, FRAME_H, 25, 8);
    const productChain = filter.split(';').find((part) => part.startsWith('[pgs]')) ?? '';
    expect(productChain).toContain('force_original_aspect_ratio=decrease');
    expect(productChain).toContain("min(iw,");
    expect(productChain).toContain("min(ih,");
    expect(productChain).not.toContain('increase');
    expect(productChain).not.toContain('setsar');
  });

  it('hashes the exact bytes it was given', () => {
    const bytes = Buffer.from('merchant photo bytes');
    expect(sha256Of(bytes)).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Of(bytes)).not.toBe(sha256Of(Buffer.from('merchant photo bytes ')));
  });
});

describe('P2 — product image ordering', () => {
  const asset = (id: string, overrides: Partial<ProductImageRow> = {}): ProductImageRow => ({
    id,
    productId: 'p1',
    kind: 'IMAGE',
    status: 'READY',
    storageKey: `products/p1/${id}.jpg`,
    mimeType: 'image/jpeg',
    width: '1200',
    height: '1500',
    sizeBytes: 1000,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });

  const link = (id: string, isPrimary: boolean, sortOrder: number): ProductImageLink => ({
    url: productImageUrl('p1', id),
    isPrimary,
    sortOrder,
  });

  it('reads the asset id out of the URL the upload path writes', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(assetIdFromProductImageUrl(productImageUrl('p1', id))).toBe(id);
    expect(assetIdFromProductImageUrl('/api/media/products/p1/images/not-a-uuid/content')).toBeNull();
  });

  it('puts the primary image first, then the merchant order', () => {
    const a = asset('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const b = asset('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const c = asset('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const { ordered } = orderImageAssets(
      [link(b.id, false, 1), link(c.id, false, 2), link(a.id, true, 3)],
      [a, b, c],
    );
    expect(ordered.map((r) => r.id)).toEqual([a.id, b.id, c.id]);
  });

  it('rejects assets that are not READY or not images', () => {
    const ready = asset('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const pending = asset('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', { status: 'PENDING' });
    const video = asset('cccccccc-cccc-4ccc-8ccc-cccccccccccc', { kind: 'MARKETING_VIDEO' });
    const { ordered, rejected } = orderImageAssets(
      [link(ready.id, true, 0), link(pending.id, false, 1), link(video.id, false, 2)],
      [ready, pending, video],
    );
    expect(ordered.map((r) => r.id)).toEqual([ready.id]);
    expect(rejected.map((r) => r.reason).sort()).toEqual(['NOT_AN_IMAGE', 'NOT_READY']);
  });

  it('appends a READY asset that the link table never mentioned', () => {
    const linked = asset('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const orphan = asset('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    const { ordered } = orderImageAssets([link(linked.id, true, 0)], [linked, orphan]);
    expect(ordered.map((r) => r.id)).toEqual([linked.id, orphan.id]);
  });
});
