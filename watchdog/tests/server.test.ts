import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequestHandler } from '../src/server.js';
import { buildBeat, makeWatchdog, T0 } from './helpers.js';

/** Exercises the HTTP adapter with in-memory streams: no socket is opened. */

function request(options: {
  method: string;
  url: string;
  headers?: Record<string, string | undefined>;
  body?: string;
}): IncomingMessage {
  const stream = Readable.from(options.body ? [Buffer.from(options.body)] : []) as unknown as IncomingMessage;
  stream.method = options.method;
  stream.url = options.url;
  stream.headers = options.headers ?? {};
  return stream;
}

function response() {
  const captured = { status: 0, body: '', headers: {} as Record<string, unknown> };
  const res = {
    writeHead(status: number, headers: Record<string, unknown>) {
      captured.status = status;
      captured.headers = headers;
    },
    end(body: string) {
      captured.body = body;
    },
  } as unknown as ServerResponse;
  return { res, captured };
}

describe('HTTP adapter', () => {
  it('answers the watchdog liveness probe', async () => {
    const handler = createRequestHandler(makeWatchdog(), { now: () => T0 });
    const { res, captured } = response();
    await handler(request({ method: 'GET', url: '/health' }), res);
    expect(captured.status).toBe(200);
    expect(JSON.parse(captured.body)).toMatchObject({ status: 'ok', watchdog: 'up' });
  });

  it('exposes a read-only state snapshot without secrets', async () => {
    const w = makeWatchdog();
    const beat = buildBeat({ instanceId: 'api-1', seq: 1 });
    w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 });

    const handler = createRequestHandler(w, { now: () => T0 });
    const { res, captured } = response();
    await handler(request({ method: 'GET', url: '/state' }), res);
    expect(captured.status).toBe(200);
    const state = JSON.parse(captured.body);
    expect(state.instances[0]).toMatchObject({ instanceId: 'api-1', seq: 1 });
    expect(captured.body).not.toMatch(/secret/i);
  });

  it('routes an ingest to the same verification as the core', async () => {
    const w = makeWatchdog();
    const beat = buildBeat({ instanceId: 'api-1', seq: 1 });
    const handler = createRequestHandler(w, { now: () => T0 });

    const accepted = response();
    await handler(
      request({ method: 'POST', url: '/ingest', headers: beat.headers, body: beat.body }),
      accepted.res,
    );
    expect(accepted.captured.status).toBe(202);

    const rejected = response();
    await handler(
      request({
        method: 'POST',
        url: '/ingest',
        headers: { ...beat.headers, 'x-wasit-signature': 'v1=' + '0'.repeat(64) },
        body: beat.body,
      }),
      rejected.res,
    );
    expect(rejected.captured.status).toBe(401);
  });

  it('rejects an oversized body and an unknown route', async () => {
    const handler = createRequestHandler(makeWatchdog(), { now: () => T0 });

    const big = response();
    await handler(
      request({ method: 'POST', url: '/ingest', body: JSON.stringify({ pad: 'x'.repeat(10_000) }) }),
      big.res,
    );
    expect(big.captured.status).toBe(413);

    const missing = response();
    await handler(request({ method: 'GET', url: '/admin' }), missing.res);
    expect(missing.captured.status).toBe(404);
  });
});
