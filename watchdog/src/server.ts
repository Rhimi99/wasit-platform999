import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Watchdog } from './watchdog.js';

/**
 * Minimal HTTP adapter. Not started by any test and not part of the application:
 * a deployment runs this file on the monitoring host.
 *
 * Defaults to 127.0.0.1 so a local run is never exposed by accident; binding a
 * public interface is an explicit deployment decision (and requires TLS in
 * front, which is out of scope for P2-2).
 */

export interface ServerOptions {
  host?: string;
  port?: number;
  /** Periodic evaluation interval; 0 disables the timer. */
  evaluateEveryMs?: number;
  now?: () => number;
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<{ ok: true; body: string } | { ok: false }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let aborted = false;
    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      size += chunk.length;
      if (size > maxBytes) {
        aborted = true;
        resolve({ ok: false });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve({ ok: true, body: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', () => {
      if (!aborted) resolve({ ok: false });
    });
  });
}

function send(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body);
}

/**
 * Transport-level request handler, exported so it can be exercised without
 * binding a socket. It only routes: all validation lives in the watchdog.
 */
export function createRequestHandler(watchdog: Watchdog, options: { now?: () => number } = {}) {
  const now = options.now ?? (() => Date.now());
  const maxBytes = 4096;

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = req.url ?? '/';

    if (req.method === 'GET' && url === '/health') {
      send(res, 200, { status: 'ok', watchdog: 'up', at: new Date(now()).toISOString() });
      return;
    }

    if (req.method === 'GET' && url === '/state') {
      send(res, 200, watchdog.snapshot(now()));
      return;
    }

    if (req.method === 'POST' && url === '/ingest') {
      const read = await readBody(req, maxBytes);
      if (!read.ok) {
        send(res, 413, { ok: false, reason: 'too_large' });
        return;
      }
      const result = watchdog.ingest({
        headers: {
          'x-wasit-signature': header(req, 'x-wasit-signature'),
          'x-wasit-timestamp': header(req, 'x-wasit-timestamp'),
          'x-wasit-key-id': header(req, 'x-wasit-key-id'),
        },
        body: read.body,
        nowMs: now(),
      });
      send(res, result.status, result.body);
      return;
    }

    send(res, 404, { ok: false, reason: 'not_found' });
  };
}

export function createWatchdogServer(watchdog: Watchdog, options: ServerOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const handler = createRequestHandler(watchdog, { now });
  const server = createServer((req, res) => {
    void handler(req, res);
  });

  const evaluateEveryMs = options.evaluateEveryMs ?? 10_000;
  let timer: ReturnType<typeof setInterval> | null = null;
  if (evaluateEveryMs > 0) {
    timer = setInterval(() => watchdog.evaluate(now()), evaluateEveryMs);
    timer.unref();
  }

  return {
    server,
    listen: () =>
      new Promise<{ host: string; port: number }>((resolve) => {
        server.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
          const address = server.address();
          const port = typeof address === 'object' && address ? address.port : 0;
          resolve({ host: options.host ?? '127.0.0.1', port });
        });
      }),
    close: () =>
      new Promise<void>((resolve) => {
        if (timer) clearInterval(timer);
        server.close(() => resolve());
      }),
  };
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}
