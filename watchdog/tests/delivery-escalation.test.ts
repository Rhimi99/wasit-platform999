import { describe, it, expect } from 'vitest';
import { DeliveryEngine } from '../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../src/delivery/store.js';
import { FakeClock, FakeProvider, OK, T0, iso, makeIncident, snapshotWith } from './delivery-helpers.js';

const MIN = 60_000;

function make(clock: FakeClock, primary = new FakeProvider('p1', 'primary', [OK])) {
  const engine = new DeliveryEngine(
    { primary, backup: null, retryDelaysMs: [30_000, 120_000], clock: clock.now },
    new MemoryDeliveryStore(),
  );
  return { engine, primary };
}

describe('Escalation — L1 / L2 / L3', () => {
  it('sends L1 when the incident opens', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    expect(primary.calls).toHaveLength(1);
    expect(primary.calls[0]).toMatchObject({ transition: 'OPENED', level: 'L1' });
  });

  it('sends L2 after 10 minutes and L3 after 30 minutes, once each', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);

    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    engine.sync(snapshotWith([makeIncident()]), T0 + 9 * MIN);
    await engine.tick(T0 + 9 * MIN);
    expect(primary.calls).toHaveLength(1);

    engine.sync(snapshotWith([makeIncident()]), T0 + 10 * MIN);
    await engine.tick(T0 + 10 * MIN);
    expect(primary.calls).toHaveLength(2);
    expect(primary.calls[1]).toMatchObject({ transition: 'ESCALATION_L2', level: 'L2' });

    // Re-evaluating many times must not repeat the level.
    for (let i = 1; i <= 5; i += 1) {
      engine.sync(snapshotWith([makeIncident()]), T0 + (10 + i) * MIN);
      await engine.tick(T0 + (10 + i) * MIN);
    }
    expect(primary.calls).toHaveLength(2);

    engine.sync(snapshotWith([makeIncident()]), T0 + 30 * MIN);
    await engine.tick(T0 + 30 * MIN);
    expect(primary.calls).toHaveLength(3);
    expect(primary.calls[2]).toMatchObject({ transition: 'ESCALATION_L3', level: 'L3' });
  });

  it('does not escalate after an ACK, but keeps the incident open', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);
    const acked = makeIncident({ status: 'ACK', ackedAt: iso(T0 + 2 * MIN), ackedBy: 'op' });

    engine.sync(snapshotWith([acked]), T0 + 40 * MIN);
    await engine.tick(T0 + 40 * MIN);

    expect(primary.calls.map((c) => c.transition)).toEqual(['OPENED', 'ACKED']);
    expect(engine.snapshot(T0).jobs.filter((j) => j.transition.startsWith('ESCALATION'))).toHaveLength(0);
  });

  it('stops at L2 when the ACK arrives during the escalation', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);

    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);
    engine.sync(snapshotWith([makeIncident()]), T0 + 10 * MIN);
    await engine.tick(T0 + 10 * MIN);
    expect(primary.calls.map((c) => c.level)).toEqual(['L1', 'L2']);

    const acked = makeIncident({ status: 'ACK', ackedAt: iso(T0 + 12 * MIN), ackedBy: 'op' });
    engine.sync(snapshotWith([acked]), T0 + 35 * MIN);
    await engine.tick(T0 + 35 * MIN);

    expect(primary.calls.map((c) => c.level)).toEqual(['L1', 'L2', 'NONE']);
    expect(primary.calls[2]?.transition).toBe('ACKED');
    expect(engine.snapshot(T0).jobs.some((j) => j.transition === 'ESCALATION_L3')).toBe(false);
  });

  it('never escalates a resolved incident and cancels the pending levels', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);

    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    const resolved = makeIncident({ status: 'RESOLVED', resolvedAt: iso(T0 + 5 * MIN) });
    const synced = engine.sync(snapshotWith([resolved]), T0 + 45 * MIN);
    await engine.tick(T0 + 45 * MIN);

    const transitions = primary.calls.map((c) => c.transition);
    expect(transitions).toEqual(['OPENED', 'RESOLVED']);
    expect(synced.cancelled).toEqual([]); // nothing pending at 45 min, L2/L3 were never created
    expect(engine.snapshot(T0).jobs.some((j) => j.transition.startsWith('ESCALATION'))).toBe(false);
  });

  it('cancels an already-pending escalation when the incident resolves first', async () => {
    const clock = new FakeClock(T0);

    // L2 is due at 10 min but the channel is failing, so it stays pending.
    const failing = new FakeProvider('p1', 'primary', [{ ok: false, kind: 'timeout' }]);
    const engine2 = new DeliveryEngine(
      { primary: failing, backup: null, retryDelaysMs: [30_000, 120_000], clock: clock.now },
      new MemoryDeliveryStore(),
    );
    engine2.sync(snapshotWith([makeIncident()]), T0);
    await engine2.tick(T0);
    engine2.sync(snapshotWith([makeIncident()]), T0 + 10 * MIN);
    await engine2.tick(T0 + 10 * MIN); // L2 attempt 1 fails -> RETRY_PENDING

    const resolved = makeIncident({ status: 'RESOLVED', resolvedAt: iso(T0 + 11 * MIN) });
    const synced = engine2.sync(snapshotWith([resolved]), T0 + 12 * MIN);
    expect(synced.cancelled.length).toBeGreaterThan(0);

    const l2 = engine2.snapshot(T0).jobs.find((j) => j.transition === 'ESCALATION_L2')!;
    expect(l2.status).toBe('CANCELLED');
    expect(l2.cancelReason).toBe('incident_resolved');
  });

  it('does not escalate an incident that never existed as open', async () => {
    const clock = new FakeClock(T0);
    const { engine, primary } = make(clock);
    const resolved = makeIncident({ status: 'RESOLVED', resolvedAt: iso(T0 + 1 * MIN) });
    engine.sync(snapshotWith([resolved]), T0 + 60 * MIN);
    await engine.tick(T0 + 60 * MIN);
    expect(primary.calls.map((c) => c.transition)).toEqual(['OPENED', 'RESOLVED']);
  });
});
