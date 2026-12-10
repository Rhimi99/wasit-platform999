import { describe, it, expect } from 'vitest';
import { DeliveryEngine } from '../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../src/delivery/store.js';
import {
  FAIL_HTTP,
  FAIL_NETWORK,
  FAIL_TIMEOUT,
  FakeClock,
  FakeProvider,
  OK,
  T0,
  makeIncident,
  snapshotWith,
} from './delivery-helpers.js';

const RETRY = [30_000, 120_000];

function engineWith(primary: FakeProvider | null, backup: FakeProvider | null, clock: FakeClock, store = new MemoryDeliveryStore()) {
  return new DeliveryEngine(
    { primary, backup, retryDelaysMs: RETRY, attemptTimeoutMs: 1_000, clock: clock.now },
    store,
  );
}

describe('Delivery — three-attempt policy', () => {
  it('delivers on the first attempt', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = engineWith(primary, null, clock);

    engine.sync(snapshotWith([makeIncident()]), T0);
    const result = await engine.tick(T0);

    expect(result).toMatchObject({ processed: 1, delivered: 1 });
    expect(primary.calls).toHaveLength(1);
    const job = engine.snapshot(T0).jobs[0]!;
    expect(job).toMatchObject({ status: 'DELIVERED', attemptsOnChannel: 1, deliveredVia: 'primary' });
  });

  it('retries after the first failure and succeeds on the second attempt', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_TIMEOUT, OK]);
    const engine = engineWith(primary, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    expect(engine.snapshot(T0).jobs[0]?.status).toBe('RETRY_PENDING');

    // No attempt before the delay elapses.
    await engine.tick(T0 + RETRY[0]! - 1);
    expect(primary.calls).toHaveLength(1);

    await engine.tick(T0 + RETRY[0]!);
    expect(primary.calls).toHaveLength(2);
    expect(engine.snapshot(T0).jobs[0]).toMatchObject({ status: 'DELIVERED', attemptsOnChannel: 2 });
  });

  it('succeeds on the third attempt after two failures', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_NETWORK, FAIL_NETWORK, OK]);
    const engine = engineWith(primary, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);
    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);

    expect(primary.calls).toHaveLength(3);
    const job = engine.snapshot(T0).jobs[0]!;
    expect(job.status).toBe('DELIVERED');
    expect(job.totalAttempts).toBe(3);
    expect(engine.deadLetters()).toHaveLength(0);
  });

  it('stops at three attempts per channel and switches to the backup', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_HTTP]);
    const backup = new FakeProvider('b1', 'backup', [OK]);
    const engine = engineWith(primary, backup, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);
    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);
    expect(primary.calls).toHaveLength(3);

    const afterPrimary = engine.snapshot(T0).jobs[0]!;
    expect(afterPrimary.channel).toBe('backup');
    expect(afterPrimary.status).toBe('RETRY_PENDING');
    expect(engine.deadLetters()).toHaveLength(1);
    expect(engine.deadLetters()[0]).toMatchObject({
      channel: 'primary',
      providerId: 'p1',
      attempts: 3,
      lastErrorClass: 'http_error',
      lastHttpStatus: 503,
      processingStatus: 'UNPROCESSED',
    });

    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);
    const job = engine.snapshot(T0).jobs[0]!;
    expect(backup.calls).toHaveLength(1);
    expect(job).toMatchObject({ status: 'DELIVERED', deliveredVia: 'backup' });
  });

  it('dead-letters both channels after 3 + 3 failures, without a fourth attempt', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_TIMEOUT]);
    const backup = new FakeProvider('b1', 'backup', [FAIL_NETWORK]);
    const engine = engineWith(primary, backup, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    let t = T0;
    await engine.tick(t);
    await engine.tick((t += RETRY[0]!));
    await engine.tick((t += RETRY[1]!)); // primary exhausted -> backup
    await engine.tick(t); // backup attempt 1
    await engine.tick((t += RETRY[0]!)); // backup attempt 2
    await engine.tick((t += RETRY[1]!)); // backup attempt 3 -> dead letter

    expect(primary.calls).toHaveLength(3);
    expect(backup.calls).toHaveLength(3);

    const job = engine.snapshot(t).jobs[0]!;
    expect(job.status).toBe('DEAD_LETTER');
    expect(job.totalAttempts).toBe(6);
    expect(engine.deadLetters()).toHaveLength(2);
    expect(engine.deadLetters().map((d) => d.channel)).toEqual(['primary', 'backup']);
    expect(engine.monitorState(t).deliveryFailures).toBe(1);

    // A further tick changes nothing: no loop, no seventh attempt.
    await engine.tick(t + 10 * 60_000);
    expect(primary.calls).toHaveLength(3);
    expect(backup.calls).toHaveLength(3);
  });

  it('classifies timeouts, network errors and HTTP failures separately', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_TIMEOUT, FAIL_NETWORK, FAIL_HTTP]);
    const engine = engineWith(primary, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);
    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);

    expect(engine.snapshot(T0).jobs[0]?.attempts.map((a) => a.result)).toEqual([
      'timeout',
      'network',
      'http_error',
    ]);
    expect(engine.deadLetters()[0]?.lastErrorClass).toBe('http_error');
  });

  it('dead-letters immediately when no provider is configured (never silently drops)', async () => {
    const clock = new FakeClock(T0);
    const engine = engineWith(null, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);
    const result = await engine.tick(T0);

    expect(result.deadLettered).toBe(1);
    const job = engine.snapshot(T0).jobs[0]!;
    expect(job.status).toBe('DEAD_LETTER');
    expect(engine.deadLetters()[0]).toMatchObject({ lastErrorClass: 'provider_unconfigured', attempts: 0 });
    // The incident identity survives the delivery failure.
    expect(job.incidentId).toBe('inc-1');
  });
});

describe('Delivery — deduplication', () => {
  it('does not create a second delivery for the same incident transition', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = engineWith(primary, null, clock);
    const snapshot = snapshotWith([makeIncident()]);

    engine.sync(snapshot, T0);
    engine.sync(snapshot, T0 + 1_000);
    engine.sync(snapshot, T0 + 2_000);
    await engine.tick(T0 + 2_000);
    await engine.tick(T0 + 3_000);

    expect(engine.snapshot(T0).jobs).toHaveLength(1);
    expect(primary.calls).toHaveLength(1);
  });

  it('does not resend a delivered alert on a later tick', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = engineWith(primary, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    await engine.tick(T0 + 60_000);
    await engine.tick(T0 + 600_000);
    expect(primary.calls).toHaveLength(1);
  });

  it('keeps incident identity in every message and attempt', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [FAIL_TIMEOUT, OK]);
    const engine = engineWith(primary, null, clock);
    engine.sync(snapshotWith([makeIncident()]), T0);

    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);

    for (const call of primary.calls) {
      expect(call.incidentId).toBe('inc-1');
      expect(call.deliveryId).toBe(primary.calls[0]?.deliveryId);
      expect(call.idempotencyKey).toBe(call.deliveryId);
    }
    expect(primary.calls[0]?.attempt).toBe(1);
    expect(primary.calls[1]?.attempt).toBe(2);
  });
});
