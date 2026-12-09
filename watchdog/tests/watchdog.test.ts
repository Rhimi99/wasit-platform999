import { describe, it, expect } from 'vitest';
import { buildBeat, feed, makeWatchdog, T0 } from './helpers.js';

const S = 1_000;

describe('Watchdog — end-to-end evaluation', () => {
  it('reports HEALTHY and opens nothing while both instances beat', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    const report = w.evaluate(T0 + 5 * S);
    expect(report.fleet.status).toBe('HEALTHY');
    expect(report.scheduler.health).toBe('RUNNING');
    expect(report.incidents.opened).toEqual([]);
    expect(report.findings).toEqual([]);
  });

  it('WARNING for one silent replica, CRITICAL when all are silent', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);

    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    expect(w.evaluate(T0 + 90 * S).fleet.status).toBe('WARNING');

    const allDown = w.evaluate(T0 + 400 * S);
    expect(allDown.fleet.status).toBe('CRITICAL');
    expect(allDown.findings).toContainEqual(
      expect.objectContaining({ rule: 'fleet_down', severity: 'CRITICAL' }),
    );
  });

  it('measures age from receipt, not from the application clock', () => {
    const w = makeWatchdog();
    // Signed 4 minutes ago (inside the ±5 min window) but delivered only now.
    const late = buildBeat({ instanceId: 'api-1', seq: 1, tsMs: T0 - 240 * S });
    const deliveredAt = T0;
    expect(w.ingest({ headers: late.headers, body: late.body, nowMs: deliveredAt }).status).toBe(202);

    const snapshot = w.snapshot(deliveredAt);
    expect(snapshot.instances[0]?.ageMs).toBe(0);
    expect(snapshot.instances[0]?.lastBeatAt).toBe(new Date(deliveredAt).toISOString());
  });

  it('rejects a heartbeat older than the window even when it arrives late', () => {
    const w = makeWatchdog();
    const tooLate = buildBeat({ instanceId: 'api-1', seq: 1, tsMs: T0 - 400 * S });
    expect(w.ingest({ headers: tooLate.headers, body: tooLate.body, nowMs: T0 })).toMatchObject({
      status: 401,
      body: { reason: 'timestamp_expired' },
    });
  });

  it('recovers a replica and resolves its incident after sustained health', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const incidentId = w.evaluate(T0 + 90 * S).incidents.opened[0]!;

    feed(w, { instanceId: 'api-1', seq: 3 }, T0 + 100 * S);
    feed(w, { instanceId: 'api-2', seq: 2 }, T0 + 100 * S);
    expect(w.evaluate(T0 + 100 * S).incidents.resolved).toEqual([]);

    feed(w, { instanceId: 'api-1', seq: 4 }, T0 + 101 * S);
    feed(w, { instanceId: 'api-2', seq: 3 }, T0 + 101 * S);
    const healed = w.evaluate(T0 + 101 * S);
    expect(healed.fleet.status).toBe('HEALTHY');
    expect(healed.incidents.resolved).toEqual([incidentId]);
  });

  it('rate-limits one instance without affecting another', () => {
    const w = makeWatchdog({ maxRequestsPerMinute: 5 });
    const statuses: number[] = [];
    for (let seq = 1; seq <= 7; seq += 1) {
      const beat = buildBeat({ instanceId: 'api-1', seq });
      statuses.push(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);

    const other = buildBeat({ instanceId: 'api-2', seq: 1 });
    expect(w.ingest({ headers: other.headers, body: other.body, nowMs: T0 }).status).toBe(202);
  });

  it('absorbs a signature flood without crashing or growing the rate window', () => {
    const w = makeWatchdog({ maxRequestsPerMinute: 10 });
    const results: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const beat = buildBeat({ instanceId: 'api-1', seq: 1, secret: 'wrong-secret-but-long-enough-0123456789' });
      results.push(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status);
    }
    expect(results.filter((s) => s === 401).length).toBe(10);
    expect(results.filter((s) => s === 429).length).toBe(190);

    // A legitimate beat from another instance still gets through.
    const ok = buildBeat({ instanceId: 'api-2', seq: 1 });
    expect(w.ingest({ headers: ok.headers, body: ok.body, nowMs: T0 }).status).toBe(202);
  });

  it('reports UNCONFIGURED when the manifest is empty, never HEALTHY', () => {
    const w = makeWatchdog({ expectedInstances: [] });
    const report = w.evaluate(T0);
    expect(report.fleet.status).toBe('UNCONFIGURED');
    expect(report.findings).toContainEqual(
      expect.objectContaining({ rule: 'fleet_unconfigured', severity: 'WARNING' }),
    );
  });

  it('turns repeated invalid heartbeats into one incident', () => {
    const w = makeWatchdog({ maxRequestsPerMinute: 50 });
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    for (let i = 0; i < 3; i += 1) {
      const bad = buildBeat({ instanceId: 'api-1', seq: 2, secret: 'not-the-right-secret-0123456789abc' });
      w.ingest({ headers: bad.headers, body: bad.body, nowMs: T0 + i });
    }
    const report = w.evaluate(T0 + 10);
    expect(report.invalid).toContain('api-1');
    expect(report.findings).toContainEqual(
      expect.objectContaining({ rule: 'invalid_heartbeat', target: 'api-1' }),
    );
    const again = w.evaluate(T0 + 20);
    expect(again.incidents.opened).toEqual([]);
  });
});
