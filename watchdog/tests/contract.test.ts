import { describe, it, expect } from 'vitest';
import { buildBeat, makeWatchdog, SECRET_A, SECRET_B, T0 } from './helpers.js';
import { signHeartbeat } from '../src/contract.js';

describe('Contract — ingest verification', () => {
  it('accepts a correctly signed heartbeat', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ seq: 1 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toEqual({
      status: 202,
      body: { ok: true },
    });
    expect(w.snapshot(T0).instances[0]?.seq).toBe(1);
  });

  it('rejects a wrong HMAC', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ secret: SECRET_B, keyId: 'k1' });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'bad_signature' },
    });
  });

  it('rejects an unknown key id as a bad signature (no key enumeration)', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ keyId: 'nope' });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'bad_signature' },
    });
  });

  it('rejects a body modified after signing', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ seq: 3 });
    const tampered = beat.body.replace('"dbUp":true', '"dbUp":false');
    expect(tampered).not.toBe(beat.body);
    expect(w.ingest({ headers: beat.headers, body: tampered, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'bad_signature' },
    });
  });

  it('rejects a replayed seq', () => {
    const w = makeWatchdog();
    expect(w.ingest({ headers: buildBeat({ seq: 5 }).headers, body: buildBeat({ seq: 5 }).body, nowMs: T0 }).status).toBe(202);
    const replay = buildBeat({ seq: 5 });
    expect(w.ingest({ headers: replay.headers, body: replay.body, nowMs: T0 })).toMatchObject({
      status: 409,
      body: { reason: 'replay' },
    });
  });

  it('rejects a non-monotonic seq (older than the last accepted)', () => {
    const w = makeWatchdog();
    const high = buildBeat({ seq: 9 });
    w.ingest({ headers: high.headers, body: high.body, nowMs: T0 });
    const lower = buildBeat({ seq: 4 });
    expect(w.ingest({ headers: lower.headers, body: lower.body, nowMs: T0 })).toMatchObject({
      status: 409,
      body: { reason: 'replay' },
    });
  });

  it('rejects an expired timestamp even with a valid signature', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ tsMs: T0 - 6 * 60_000 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'timestamp_expired' },
    });
  });

  it('rejects a future timestamp even with a valid signature', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ tsMs: T0 + 6 * 60_000 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'timestamp_future' },
    });
  });

  it('rejects an unknown instance as configuration drift', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ instanceId: 'api-9', seq: 1 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 403,
      body: { reason: 'unknown_instance' },
    });
    const report = w.evaluate(T0);
    expect(report.drift).toEqual(['api-9']);
    expect(report.findings.some((f) => f.rule === 'configuration_drift')).toBe(true);
  });

  it('rejects a heartbeat from another environment', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ env: 'production' });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 })).toMatchObject({
      status: 400,
      body: { reason: 'env_mismatch' },
    });
  });

  it('rejects malformed JSON and oversized bodies', () => {
    const w = makeWatchdog();
    expect(w.ingest({ headers: {}, body: '{not json', nowMs: T0 })).toMatchObject({
      status: 400,
      body: { reason: 'malformed' },
    });

    const huge = JSON.stringify({ pad: 'x'.repeat(3000) });
    expect(w.ingest({ headers: {}, body: huge, nowMs: T0 })).toMatchObject({
      status: 413,
      body: { reason: 'too_large' },
    });
  });

  it('rejects a payload with an invalid instance id shape (path/name safety)', () => {
    const w = makeWatchdog();
    for (const bad of ['../api-1', 'API 1', 'a'.repeat(80), 'api/1']) {
      const beat = buildBeat({ instanceId: bad });
      expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status).toBe(400);
    }
  });

  it('accepts a legitimate restart: new generation, newer startedAt', () => {
    const w = makeWatchdog();
    const first = buildBeat({ seq: 40, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString() });
    expect(w.ingest({ headers: first.headers, body: first.body, nowMs: T0 }).status).toBe(202);

    const restarted = buildBeat({
      seq: 1,
      generation: 'bbbb2222',
      startedAt: new Date(T0 + 1_000).toISOString(),
      tsMs: T0 + 1_000,
    });
    expect(w.ingest({ headers: restarted.headers, body: restarted.body, nowMs: T0 + 1_000 }).status).toBe(202);
    expect(w.snapshot(T0 + 1_000).instances[0]).toMatchObject({ seq: 1, generation: 'bbbb2222' });
  });

  it('rejects a different generation with an older startedAt', () => {
    const w = makeWatchdog();
    const first = buildBeat({ seq: 5, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString() });
    w.ingest({ headers: first.headers, body: first.body, nowMs: T0 });

    const older = buildBeat({
      seq: 1,
      generation: 'cccc3333',
      startedAt: new Date(T0 - 600_000).toISOString(),
    });
    expect(w.ingest({ headers: older.headers, body: older.body, nowMs: T0 })).toMatchObject({
      status: 409,
      body: { reason: 'invalid_generation' },
    });
  });

  it('rejects the same generation with a different startedAt', () => {
    const w = makeWatchdog();
    const first = buildBeat({ seq: 5, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString() });
    w.ingest({ headers: first.headers, body: first.body, nowMs: T0 });

    const forged = buildBeat({
      seq: 6,
      generation: 'aaaa1111',
      startedAt: new Date(T0 - 30_000).toISOString(),
    });
    expect(w.ingest({ headers: forged.headers, body: forged.body, nowMs: T0 })).toMatchObject({
      status: 409,
      body: { reason: 'invalid_generation' },
    });
  });

  it('detects a duplicate instance id when two live generations interleave', () => {
    const w = makeWatchdog();
    const a = buildBeat({ seq: 10, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString() });
    w.ingest({ headers: a.headers, body: a.body, nowMs: T0 });

    // A second process claims the same id with a newer start.
    const b = buildBeat({ seq: 1, generation: 'bbbb2222', startedAt: new Date(T0).toISOString() });
    expect(w.ingest({ headers: b.headers, body: b.body, nowMs: T0 + 1_000 }).status).toBe(202);

    // The first process is still alive and speaks again.
    const aAgain = buildBeat({ seq: 11, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString(), tsMs: T0 + 2_000 });
    expect(w.ingest({ headers: aAgain.headers, body: aAgain.body, nowMs: T0 + 2_000 })).toMatchObject({
      status: 409,
      body: { reason: 'duplicate_instance' },
    });
    const aThird = buildBeat({ seq: 12, generation: 'aaaa1111', startedAt: new Date(T0 - 60_000).toISOString(), tsMs: T0 + 3_000 });
    w.ingest({ headers: aThird.headers, body: aThird.body, nowMs: T0 + 3_000 });

    const report = w.evaluate(T0 + 3_000);
    expect(report.duplicates).toEqual(['api-1']);
    expect(report.findings.some((f) => f.rule === 'duplicate_instance' && f.severity === 'CRITICAL')).toBe(true);
  });

  it('pins an instance to one key id when a mapping is configured', () => {
    const w = makeWatchdog({ instanceKeys: { 'api-1': 'k1' } });
    const wrongKey = buildBeat({ keyId: 'k2', secret: SECRET_B });
    expect(w.ingest({ headers: wrongKey.headers, body: wrongKey.body, nowMs: T0 })).toMatchObject({
      status: 403,
      body: { reason: 'wrong_key_for_instance' },
    });
  });

  it('matches the P2-1 signature for a known answer vector (interop)', () => {
    // Generated once with the P2-1 emitter's signHeartbeat for this exact body
    // and timestamp. A drift in either implementation breaks this test without
    // making the watchdog depend on application code.
    const timestamp = '1700000000';
    const body =
      '{"v":1,"env":"test","instanceId":"api-1","seq":7,"generation":"aaaa1111","sentAt":"2023-11-14T22:13:20.000Z","startedAt":"2023-11-14T22:12:20.000Z","version":"0.1.0","role":"api","schedulerEnabled":true,"alertLoopAgeMs":5000,"dbUp":true}';
    expect(signHeartbeat(SECRET_A, timestamp, body)).toBe('dfcffef7f8b5548786775274aa29f294faff112a0fe5a392fd8b4138928aa772');

    const w = makeWatchdog();
    const beat = buildBeat({ seq: 7, tsMs: T0 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status).toBe(202);
  });
});
