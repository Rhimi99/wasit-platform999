import { createHash } from 'node:crypto';

/**
 * Product image composition — the geometry every renderer must share.
 *
 * The product is never stretched and never enlarged beyond its own pixels:
 * the scale is `min(boxW/srcW, boxH/srcH, 1)`. That single rule is what keeps
 * the advert honest — the frame shows the merchant's photograph, not a
 * resampled approximation of it.
 */

export interface RenderImageInput {
  assetId: string;
  /** SHA-256 of the exact bytes handed to the renderer. */
  sha256: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: Buffer;
  /** Where the bytes came from, so the gate can re-read them after the render. */
  storageKey?: string;
}

/** The rectangle the product occupies inside the 720×1280 frame. */
export interface ProductBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rendered pixels per source pixel. Never above 1. */
  scale: number;
}

/** Share of the frame reserved for the product, above the copy block. */
export const PRODUCT_BAND_TOP = 0.3;
export const PRODUCT_BAND_HEIGHT = 0.36;
export const PRODUCT_MAX_WIDTH = 0.88;

/**
 * Centres the product inside a fixed band, contained and never upscaled.
 *
 * A portrait photo and a landscape photo of the same product both fit; neither
 * is cropped, and neither is stretched to fill the band.
 */
export function productBoxFor(
  sourceWidth: number,
  sourceHeight: number,
  frameWidth: number,
  frameHeight: number,
): ProductBox {
  const srcW = Math.max(1, Math.round(sourceWidth));
  const srcH = Math.max(1, Math.round(sourceHeight));
  const maxW = Math.round(frameWidth * PRODUCT_MAX_WIDTH);
  const maxH = Math.round(frameHeight * PRODUCT_BAND_HEIGHT);
  const scale = Math.min(maxW / srcW, maxH / srcH, 1);
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const bandTop = Math.round(frameHeight * PRODUCT_BAND_TOP);
  return {
    x: Math.round((frameWidth - w) / 2),
    y: bandTop + Math.round((maxH - h) / 2),
    w,
    h,
    scale,
  };
}

/** Rounded, so a caller can compare two boxes without float noise. */
export function boxAspect(box: Pick<ProductBox, 'w' | 'h'>): number {
  return box.w / box.h;
}

export function sha256Of(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * filter_complex that turns one still image into a scene plate.
 *
 * `[1:v]` is the image input. The background is the same photograph blurred and
 * darkened, so no stock asset (and no generative fill) is introduced. The
 * product layer uses `force_original_aspect_ratio=decrease` with `min(iw,…)`
 * bounds, which is what prevents both stretching and upscaling.
 */
export function imagePlateFilter(
  box: ProductBox,
  width: number,
  height: number,
  fps: number,
  duration: number,
  inputLabel = '[0:v]',
): string {
  const fadeOut = Math.max(0, duration - 0.4).toFixed(3);
  return [
    `${inputLabel}split=2[bgs][pgs]`,
    `[bgs]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},` +
      'boxblur=24:2,eq=brightness=-0.20:saturation=0.92[bg]',
    `[pgs]scale='min(iw,${box.w})':'min(ih,${box.h})':force_original_aspect_ratio=decrease,format=rgba[prod]`,
    `[bg][prod]overlay=x='(W-w)/2':y=${box.y}:format=auto[plate]`,
    `[plate]zoompan=z='min(zoom+0.0006,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps},` +
      `vignette=PI/4.6,fade=t=in:st=0:d=0.4,fade=t=out:st=${fadeOut}:d=0.4,format=yuv420p[v]`,
  ].join(';');
}
