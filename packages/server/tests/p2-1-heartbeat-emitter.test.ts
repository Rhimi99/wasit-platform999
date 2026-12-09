import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ExternalHeartbeatEmitter,
  resolveExternalHeartbeatConfig,
  signHeartbeat,
  verifyHeartbeatEnvelope,
  externalHeartbeatStatus,
  HEARTBEAT_MAX_SKEW_MS,
  type ExternalHeartbeatConfig,
  type HeartbeatPayload,
} from '../src/lib/observability/external-heartbeat.js';
import { ALERT_LOOP_HEARTBEAT, heartbeatSnapshot, recordHeartbeat, resetHeartbeats } from '../src/lib/observability/heartbeat.js';
import { clearRecentLogs, recentLogs, redact } from '../src/lib/observability/logger.js';
import { createApp } from '../src/app.js';

/**
 * P2-1 — secure heartbeat emitter. No database, no network: every HTTP call is
 * an injected fake, and the signing contract is checked with the reference
 * verifier that the external watchdog implements in P2-2.
 */

// Synthetic test credential — never a real secret, never used anywhere else.
const SECRET = 'test-only-heartbeat-secret-0123456789abcdef';
const OTHER_SECRET = 'test-only-other-secret-fedcba9876543210abcdef';

function config(over: Partial<ExternalHeartbeatConfig> = {}): ExternalHeartbeatConfig {
  return {
    url: 'https://monitor.example.test/ingest',
    secret: SECRET,
    keyId: 'k1',
    instanceId: 'api-1',
    intervalMs: 60_000,
    timeoutMs: 500,
    env: 'test',
    version: '0.1.0',
    schedulerEnabled: true,
    ...over,
  };
}

interface Captured {
  url: string;
  init: RequestInit;
}

function captureFetch(status = 202): {
  fetchImpl: typeof fetch;
  calls: Captured[];
} {
  const calls: Captured[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function headersOf(call: Captured): Record<string, string> {
  return (call.init.headers ?? {}) as Record<string, string>;
}

beforeEach(() => {
  resetHeartbeats();
  clearRecentLogs();
});

afterEach(() => {
  clearRecentLogs();
});

describe('External heartbeat — configuration guard', () => {
  it('is off when nothing is configured (no invented identity)', () => {
    const resolved = resolveExternalHeartbeatConfig({ env: 'test' });
    expect(resolved.enabled).toBe(false);
    if (!resolved.enabled) expect(resolved.reason).toBe('not_configured');
  });

  it('refuses to run without a signing secret', () => {
    const resolved = resolveExternalHeartbeatConfig({
      url: 'https://monitor.example.test/ingest',
      instanceId: 'api-1',
      env: 'test',
    });
    expect(resolved.enabled).toBe(false);
    if (!resolved.enabled) {
      expect(resolved.reason).toBe('incomplete_configuration');
      expect(resolved.missing).toContain('EXTERNAL_HEARTBEAT_SECRET');
    }
  });

  it('refuses to run without INSTANCE_ID', () => {
    const resolved = resolveExternalHeartbeatConfig({
      url: 'https://monitor.example.test/ingest',
      secret: SECRET,
      env: 'test',
    });
    expect(resolved.enabled).toBe(false);
    if (!resolved.enabled) {
      expect(resolved.reason).toBe('missing_instance_id');
      expect(resolved.missing).toContain('INSTANCE_ID');
    }
  });

  it('refuses plain http, weak secrets and malformed instance ids', () => {
    const http = resolveExternalHeartbeatConfig({
      url: 'http://monitor.example.test/ingest',
      secret: SECRET,
      instanceId: 'api-1',
      env: 'test',
    });
    expect(http.enabled).toBe(false);
    if (!http.enabled) expect(http.reason).toBe('insecure_url');

    const weak = resolveExternalHeartbeatConfig({
      url: 'https://monitor.example.test/ingest',
      secret: 'short',
      instanceId: 'api-1',
      env: 'test',
    });
    expect(weak.enabled).toBe(false);
    if (!weak.enabled) expect(weak.reason).toBe('weak_secret');

    const badId = resolveExternalHeartbeatConfig({
      url: 'https://monitor.example.test/ingest',
      secret: SECRET,
      instanceId: 'API 1!',
      env: 'test',
    });
    expect(badId.enabled).toBe(false);
    if (!badId.enabled) expect(badId.reason).toBe('invalid_instance_id');
  });
});

describe('External heartbeat — signing contract', () => {
  it('sends a correctly signed envelope that the verifier accepts', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });

    const result = await emitter.sendOnce();
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);

    const call = calls[0];
    expect(call.url).toBe('https://monitor.example.test/ingest');
    expect(call.init.method).toBe('POST');
    const headers = headersOf(call);
    expect(headers['x-wasit-key-id']).toBe('k1');
    expect(headers['x-wasit-signature']).toMatch(/^v1=[0-9a-f]{64}$/);

    const verified = verifyHeartbeatEnvelope({
      secret: SECRET,
      timestamp: headers['x-wasit-timestamp'],
      signature: headers['x-wasit-signature'],
      body: String(call.init.body),
      nowMs: 1_700_000_000_000,
    });
    expect(verified.ok).toBe(true);
  });

  it('rejects a wrong secret', () => {
    const timestamp = '1700000000';
    const body = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 1 });
    const signature = signHeartbeat(SECRET, timestamp, body);
    expect(
      verifyHeartbeatEnvelope({ secret: OTHER_SECRET, timestamp, signature, body, nowMs: 1_700_000_000_000 }),
    ).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('rejects a body modified after signing', () => {
    const timestamp = '1700000000';
    const original = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 1, dbUp: true });
    const tampered = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 1, dbUp: false });
    const signature = signHeartbeat(SECRET, timestamp, original);
    expect(
      verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body: tampered, nowMs: 1_700_000_000_000 }),
    ).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('rejects a validly signed envelope whose timestamp is too old', () => {
    const nowMs = 1_700_000_000_000;
    const timestamp = String(Math.floor((nowMs - HEARTBEAT_MAX_SKEW_MS - 60_000) / 1000));
    const body = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 1 });
    const signature = signHeartbeat(SECRET, timestamp, body);
    expect(verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body, nowMs })).toEqual({
      ok: false,
      reason: 'timestamp_expired',
    });
  });

  it('rejects a validly signed envelope whose timestamp is in the future', () => {
    const nowMs = 1_700_000_000_000;
    const timestamp = String(Math.floor((nowMs + HEARTBEAT_MAX_SKEW_MS + 60_000) / 1000));
    const body = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 1 });
    const signature = signHeartbeat(SECRET, timestamp, body);
    expect(verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body, nowMs })).toEqual({
      ok: false,
      reason: 'timestamp_future',
    });
  });

  it('rejects a replayed or non-monotonic seq even with a valid signature', () => {
    const nowMs = 1_700_000_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));
    const body = JSON.stringify({ v: 1, env: 'test', instanceId: 'api-1', seq: 5 });
    const signature = signHeartbeat(SECRET, timestamp, body);

    expect(
      verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body, nowMs, lastSeq: 5 }),
    ).toEqual({ ok: false, reason: 'replay' });
    expect(
      verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body, nowMs, lastSeq: 9 }),
    ).toEqual({ ok: false, reason: 'replay' });
    expect(
      verifyHeartbeatEnvelope({ secret: SECRET, timestamp, signature, body, nowMs, lastSeq: 4 }),
    ).toMatchObject({ ok: true, seq: 5 });
  });

  it('increments seq on every attempt, including failed ones', async () => {
    const { fetchImpl } = captureFetch(500);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    const first = await emitter.sendOnce();
    const second = await emitter.sendOnce();
    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
  });
});

describe('External heartbeat — payload minimisation', () => {
  it('sends only the agreed technical fields (no customer, order or payment data)', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    recordHeartbeat(ALERT_LOOP_HEARTBEAT, 1_699_999_940_000);
    const emitter = new ExternalHeartbeatEmitter(config(), {
      fetchImpl,
      now: () => 1_700_000_000_000,
      ping: async () => true,
    });

    await emitter.sendOnce();
    const payload = JSON.parse(String(calls[0].init.body)) as HeartbeatPayload;

    expect(Object.keys(payload).sort()).toEqual(
      [
        'alertLoopAgeMs',
        'dbUp',
        'env',
        'generation',
        'instanceId',
        'role',
        'schedulerEnabled',
        'sentAt',
        'seq',
        'startedAt',
        'v',
        'version',
      ].sort(),
    );
    expect(payload.instanceId).toBe('api-1');
    expect(payload.dbUp).toBe(true);
    expect(payload.alertLoopAgeMs).toBe(60_000);
    expect(payload.role).toBe('api');

    const serialised = JSON.stringify(payload);
    expect(serialised).not.toMatch(/@/); // no e-mail/identity
    expect(serialised).not.toMatch(/\b\d{12,}\b/); // no card/order/phone-like numbers
    expect(serialised).not.toContain(SECRET);
  });

  it('reports dbUp=false when the probe throws, without failing the send', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config(), {
      fetchImpl,
      now: () => 1_700_000_000_000,
      ping: async () => {
        throw new Error('connection refused');
      },
    });
    const result = await emitter.sendOnce();
    expect(result.ok).toBe(true);
    expect((JSON.parse(String(calls[0].init.body)) as HeartbeatPayload).dbUp).toBe(false);
  });

  it('sends alertLoopAgeMs=null when the scheduler is disabled', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config({ schedulerEnabled: false }), {
      fetchImpl,
      now: () => 1_700_000_000_000,
    });
    await emitter.sendOnce();
    expect((JSON.parse(String(calls[0].init.body)) as HeartbeatPayload).alertLoopAgeMs).toBeNull();
  });
});

describe('External heartbeat — failure isolation', () => {
  it('survives an unreachable monitor', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    const result = await emitter.sendOnce();
    expect(result).toMatchObject({ ok: false, reason: 'network' });
    expect(emitter.status().consecutiveFailures).toBe(1);
  });

  it('survives DNS/TLS resolution errors and never logs the endpoint or the message', async () => {
    const fetchImpl = (async () => {
      const err = new TypeError('getaddrinfo ENOTFOUND monitor.example.test');
      throw err;
    }) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });

    const result = await emitter.sendOnce();
    expect(result).toMatchObject({ ok: false, reason: 'network' });

    const logText = JSON.stringify(recentLogs());
    expect(logText).not.toContain('monitor.example.test');
    expect(logText).not.toContain('ENOTFOUND');
    expect(logText).not.toContain(SECRET);
  });

  it('aborts a hanging connection at the configured timeout', async () => {
    const fetchImpl = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config({ timeoutMs: 25 }), {
      fetchImpl,
      now: () => 1_700_000_000_000,
    });

    const startedAt = Date.now();
    const result = await emitter.sendOnce();
    expect(result).toMatchObject({ ok: false, reason: 'timeout' });
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });

  it('skips a tick while a send is already in flight (no queue growth)', async () => {
    let entered!: () => void;
    const enteredPromise = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let release!: (response: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetchImpl = (() => {
      entered();
      return gate;
    }) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });

    const first = emitter.sendOnce();
    await enteredPromise; // the first attempt is now genuinely in flight
    const second = await emitter.sendOnce();
    expect(second).toMatchObject({ ok: false, reason: 'in_flight' });
    release(new Response(null, { status: 202 }));
    await expect(first).resolves.toMatchObject({ ok: true });
  });

  it('stops itself when the monitor reports a duplicate instance id', async () => {
    const { fetchImpl } = captureFetch(409);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    const result = await emitter.sendOnce();
    expect(result).toMatchObject({ ok: false, reason: 'duplicate_instance' });
    expect(emitter.status().enabled).toBe(false);
  });

  it('refuses a second emitter with the same instance id in the same process', () => {
    const first = new ExternalHeartbeatEmitter(config(), { fetchImpl: captureFetch().fetchImpl });
    const second = new ExternalHeartbeatEmitter(config(), { fetchImpl: captureFetch().fetchImpl });

    expect(first.start()).toEqual({ started: true });
    expect(second.start()).toEqual({ started: false, reason: 'duplicate_instance_in_process' });
    first.stop();
    expect(second.start()).toEqual({ started: true });
    second.stop();
  });

  it('keeps serving WASIT while the monitor is failing', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config({ intervalMs: 60_000 }), {
      fetchImpl,
      now: () => 1_700_000_000_000,
    });
    emitter.start();
    try {
      const app = createApp();
      const response = await app.fetch(new Request('http://localhost/api/health/live'));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { status: string };
      expect(body.status).toBe('ok');
      expect(emitter.status().consecutiveFailures).toBeGreaterThan(0);
    } finally {
      emitter.stop();
    }
  });
});

describe('External heartbeat — secrecy and non-interference', () => {
  it('never writes the secret or the signature to the log ring', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    await emitter.sendOnce();

    const signature = headersOf(calls[0])['x-wasit-signature'];
    const logText = JSON.stringify(recentLogs());
    expect(logText).not.toContain(SECRET);
    expect(logText).not.toContain(signature.replace('v1=', ''));
  });

  it('redacts the heartbeat secret when it appears under a secret-looking key', () => {
    expect(redact({ EXTERNAL_HEARTBEAT_SECRET: SECRET })).toEqual({
      EXTERNAL_HEARTBEAT_SECRET: '[redacted]',
    });
  });

  it('ignores any command in the monitor response (no control channel)', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ action: 'shutdown', instanceId: 'api-1' }), { status: 200 })) as unknown as typeof fetch;
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });

    const result = await emitter.sendOnce();
    expect(result.ok).toBe(true);
    // The response body is never read as an instruction: the emitter's state is
    // only what it computed locally.
    expect(emitter.status()).toMatchObject({ enabled: true, lastResult: 'sent' });
  });

  it('sends no WASIT credential and opens no inbound surface', async () => {
    const { fetchImpl, calls } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    await emitter.sendOnce();

    const headers = headersOf(calls[0]);
    expect(Object.keys(headers).sort()).toEqual(
      ['content-type', 'x-wasit-key-id', 'x-wasit-signature', 'x-wasit-timestamp'].sort(),
    );
    expect(JSON.stringify(headers)).not.toMatch(/authorization|cookie|bearer/i);

    const status = externalHeartbeatStatus();
    expect(JSON.stringify(status)).not.toContain(SECRET);
    expect(JSON.stringify(status)).not.toContain('signature');
  });

  it('does not mutate the P0-3 heartbeat it reads', async () => {
    const beatAt = 1_699_999_000_000;
    recordHeartbeat(ALERT_LOOP_HEARTBEAT, beatAt);
    const before = heartbeatSnapshot(ALERT_LOOP_HEARTBEAT, 1_700_000_000_000);

    const { fetchImpl } = captureFetch(202);
    const emitter = new ExternalHeartbeatEmitter(config(), { fetchImpl, now: () => 1_700_000_000_000 });
    await emitter.sendOnce();

    const after = heartbeatSnapshot(ALERT_LOOP_HEARTBEAT, 1_700_000_000_000);
    expect(after.lastBeatAt?.getTime()).toBe(before.lastBeatAt?.getTime());
    expect(after.ageMs).toBe(before.ageMs);
  });
});
