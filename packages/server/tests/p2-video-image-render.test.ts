import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { env } from '../src/lib/env.js';
import { ffmpegBin } from '../src/lib/media/binaries.js';
import { probeImage } from '../src/lib/media/image-probe.js';
import { produceMarketingVideo, type ProducedVideo } from '../src/lib/media/marketing-video.js';
import { evaluateMarketingVideo } from '../src/lib/media/video-quality.js';
import { productBoxFor, sha256Of, type RenderImageInput } from '../src/lib/media/render-image.js';
import { resolveMediaStorage } from '../src/lib/media/resolve.js';
import { StructuralVideoProvider } from '../src/lib/media/video-provider.js';
import { resolveVoice } from '../src/lib/media/tts.js';

const run = promisify(execFile);
const voiceReady = resolveVoice('en').voice !== null;

const FACTS = {
  name: 'Olive Oil 1L',
  brand: 'Sfax Groves',
  description: 'Cold-pressed extra virgin olive oil from Sfax.',
  price: '24.500',
  currencyCode: 'TND',
  sellerName: 'Sfax Groves',
};

const PRODUCT_SOURCE = 'Olive Oil 1L Sfax Groves Cold-pressed extra virgin olive oil from Sfax. 24.500 TND';

let workDir: string;
const storedKeys: string[] = [];

async function makeImage(name: string, width: number, height: number, source: string): Promise<RenderImageInput> {
  const file = path.join(workDir, `${name}.png`);
  const lavfi = source === 'TEXTURE' ? `testsrc2=s=${width}x${height}` : `color=c=${source}:s=${width}x${height}`;
  await run(ffmpegBin(), ['-v', 'error', '-f', 'lavfi', '-i', lavfi, '-frames:v', '1', '-y', file]);
  const bytes = await readFile(file);
  const probe = probeImage(bytes);
  if (!probe) throw new Error('fixture is not a decodable image');
  const assetId = `00000000-0000-4000-8000-${String(storedKeys.length + 1).padStart(12, '0')}`;
  const storageKey = `products/p2-tests/${assetId}.png`;
  await resolveMediaStorage().put({ key: storageKey, body: bytes, contentType: 'image/png' });
  storedKeys.push(storageKey);
  return {
    assetId,
    sha256: sha256Of(bytes),
    mimeType: probe.mimeType,
    width: probe.width,
    height: probe.height,
    bytes,
    storageKey,
  };
}

async function produce(images: RenderImageInput[], seconds = 35): Promise<ProducedVideo> {
  return produceMarketingVideo({
    facts: FACTS,
    images,
    language: 'en',
    objective: 'SALES',
    audience: 'B2C',
    style: 'MODERN',
    targetSeconds: seconds,
    workDir,
    outFile: path.join(workDir, `out-${Date.now()}-${Math.random().toString(16).slice(2)}.mp4`),
  });
}

/** Mean RGB of a rectangle in a decoded frame, as 3 numbers in 0–255. */
async function meanRgb(file: string, atSeconds: number, box: { x: number; y: number; w: number; h: number }): Promise<[number, number, number]> {
  const { stdout } = await run(
    ffmpegBin(),
    ['-v', 'error', '-ss', atSeconds.toFixed(3), '-i', file, '-frames:v', '1',
      '-vf', `crop=${box.w}:${box.h}:${box.x}:${box.y},scale=16:16`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 },
  );
  const buf = stdout as unknown as Buffer;
  const pixels = buf.length / 3;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < pixels; i += 1) {
    r += buf[i * 3];
    g += buf[i * 3 + 1];
    b += buf[i * 3 + 2];
  }
  return [r / pixels, g / pixels, b / pixels];
}

beforeAll(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), 'wasit-p2-'));
});

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  for (const key of storedKeys) await resolveMediaStorage().delete(key).catch(() => undefined);
});

describe.skipIf(!voiceReady)('P2 — real product photograph inside the rendered advert', () => {
  it('composites the merchant photograph into the MP4 and proves it from the pixels', async () => {
    const image = await makeImage('magenta', 1200, 1500, '0xFF00FF');
    const produced = await produce([image]);

    expect(produced.images).toHaveLength(1);
    expect(produced.timeline.scenes.every((s) => s.imageAssetId === image.assetId)).toBe(true);

    const report = await evaluateMarketingVideo({
      file: produced.file,
      produced,
      expected: { language: 'en', width: 720, height: 1280, fps: 25, images: [image] },
      productSource: PRODUCT_SOURCE,
    });

    expect(report.passed, report.message ?? '').toBe(true);
    const imageChecks = report.checks.filter((c) => c.id.startsWith('image.'));
    expect(imageChecks.map((c) => c.id).sort()).toEqual([
      'image.aspect_preserved',
      'image.decoded',
      'image.frame_presence',
      'image.hash_match',
      'image.min_resolution',
      'image.no_upscale',
      'image.present',
    ]);
    expect(imageChecks.every((c) => c.passed)).toBe(true);

    // Independent of the gate: read the product box out of the finished file
    // and compare it with the source. A video that merely mentions the image
    // in metadata cannot pass this.
    const hero = produced.timeline.scenes[0];
    const box = productBoxFor(image.width, image.height, 720, 1280);
    const at = (hero.startSeconds + hero.endSeconds) / 2;
    const [r, g, b] = await meanRgb(produced.file, at, box);
    expect(r).toBeGreaterThan(180);
    expect(b).toBeGreaterThan(180);
    expect(g).toBeLessThan(90);

    const [br, bg, bb] = await meanRgb(produced.file, at, { x: 20, y: 40, w: 120, h: 120 });
    expect(br + bg + bb).toBeLessThan(r + g + b - 40);
  }, 300_000);

  it('fails the gate when the stored photograph changes after the render', async () => {
    const image = await makeImage('tamper', 1200, 1500, '0x00FF00');
    const produced = await produce([image]);
    await resolveMediaStorage().put({
      key: image.storageKey as string,
      body: Buffer.concat([image.bytes, Buffer.from('tampered')]),
      contentType: 'image/png',
    });

    const report = await evaluateMarketingVideo({
      file: produced.file,
      produced,
      expected: { language: 'en', width: 720, height: 1280, fps: 25, images: [image] },
      productSource: PRODUCT_SOURCE,
    });
    expect(report.passed).toBe(false);
    expect(report.reason).toBe('image.hash_match');
  }, 300_000);

  it('fails frame presence when the declared dimensions do not match the pixels', async () => {
    const image = await makeImage('mismatch', 1200, 1500, 'TEXTURE');
    const lying = { ...image, width: image.height, height: image.width };
    const produced = await produce([lying]);

    const report = await evaluateMarketingVideo({
      file: produced.file,
      produced,
      expected: { language: 'en', width: 720, height: 1280, fps: 25, images: [lying] },
      productSource: PRODUCT_SOURCE,
    });
    expect(report.passed).toBe(false);
    expect(report.reason).toBe('image.frame_presence');
  }, 300_000);

  it('distributes several photographs across the scenes in order', async () => {
    const first = await makeImage('multi-a', 1200, 1500, '0xFFAA00');
    const second = await makeImage('multi-b', 1500, 1200, '0x00AAFF');
    const third = await makeImage('multi-c', 1200, 1200, '0xAA00FF');
    const produced = await produce([first, second, third]);

    expect(produced.images).toHaveLength(3);
    expect(produced.timeline.scenes.map((s) => s.imageAssetId)).toEqual([
      first.assetId,
      second.assetId,
      third.assetId,
      first.assetId,
      second.assetId,
    ]);
  }, 300_000);

  it('keeps the text-only cut working when no photograph is supplied', async () => {
    const produced = await produce([]);
    expect(produced.images).toHaveLength(0);
    expect(produced.timeline.scenes.every((s) => s.imageAssetId === undefined)).toBe(true);

    const report = await evaluateMarketingVideo({
      file: produced.file,
      produced,
      expected: { language: 'en', width: 720, height: 1280, fps: 25 },
      productSource: PRODUCT_SOURCE,
    });
    expect(report.passed, report.message ?? '').toBe(true);
    expect(report.checks.some((c) => c.id.startsWith('image.'))).toBe(false);
  }, 300_000);

  it('rejects bytes that are not an image instead of compositing them', async () => {
    const broken: RenderImageInput = {
      assetId: '00000000-0000-4000-8000-0000000000ff',
      sha256: sha256Of(Buffer.from('not an image')),
      mimeType: 'image/png',
      width: 1200,
      height: 1500,
      bytes: Buffer.from('not an image'),
    };
    await expect(produce([broken])).rejects.toBeTruthy();
  }, 300_000);
});

describe('P2 — the renderer never dereferences an image reference', () => {
  it('refuses a URL that arrives without bytes', async () => {
    const provider = new StructuralVideoProvider();
    await expect(
      provider.render({
        productId: 'p1',
        productName: 'Olive Oil',
        description: 'x',
        currencyCode: 'TND',
        imageUrl: 'http://169.254.169.254/latest/meta-data/',
        language: 'en',
        audience: 'B2C',
        style: 'MODERN',
        durationSeconds: 35,
      }),
    ).rejects.toThrow(/does not fetch URLs/);
  });
});
