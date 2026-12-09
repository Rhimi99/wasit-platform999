import { describe, it, expect } from 'vitest';
import { DeliveryEngine } from '../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../src/delivery/store.js';
import { FakeClock, FakeProvider, OK, T0, makeIncident, snapshotWith } from './delivery-helpers.js';

const RETRY = [30_000, 120_000];

describe('Monitor-of-monitor signals (AD-P2-07)', () => {
  it('reports a stalled delivery loop until a tick happens', async () => {
    const clock = new FakeClock(T0);
    const engine = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [OK]), backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new MemoryDeliveryStore(),
    );
    expect(engine.needsAttention(T0).stalled).toBe(true);

    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);
    expect(engine.needsAttention(T0).stalled).toBe(false);

    // The loop stops: the signal must flip after the tolerance window.
    expect(engine.needsAttention(T0 + 10 * 60_000).stalled).toBe(true);
    expect(engine.monitorState(T0 + 10 * 60_000).tickAgeMs).toBe(10 * 60_000);
  });

  it('reports a dead-letter backlog as a separate signal', async () => {
    const clock = new FakeClock(T0);
    const engine = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [{ ok: false, kind: 'network' }]), backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new MemoryDeliveryStore(),
    );
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);
    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);

    const monitor = engine.monitorState(T0 + RETRY[0]! + RETRY[1]!);
    expect(monitor.deadLetters).toMatchObject({ total: 1, unprocessed: 1 });
    expect(monitor.deadLetters.oldestAgeMs).toBe(0);
    expect(engine.needsAttention(T0 + RETRY[0]! + RETRY[1]!).backlog).toBe(true);
  });

  it('exposes delivery counters without claiming a deployed supervisor', async () => {
    const clock = new FakeClock(T0);
    const engine = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [OK]), backup: null, clock: clock.now },
      new MemoryDeliveryStore(),
    );
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    const monitor = engine.monitorState(T0);
    expect(monitor.counts.delivered).toBe(1);
    expect(monitor.ticks).toBe(1);
    expect(monitor.lastTickAt).toBe(new Date(T0).toISOString());
    expect(monitor.supervisor).toMatchObject({ required: true, deployed: false });
  });

  it('keeps the incident out of the delivery state machine', async () => {
    const clock = new FakeClock(T0);
    const engine = new DeliveryEngine(
      { primary: null, backup: null, clock: clock.now },
      new MemoryDeliveryStore(),
    );
    const incident = makeIncident();
    engine.sync(snapshotWith([incident]), T0);
    await engine.tick(T0);

    // Delivery failed, but nothing about the incident was mutated or closed.
    expect(engine.snapshot(T0).jobs[0]?.status).toBe('DEAD_LETTER');
    expect(engine.snapshot(T0).jobs[0]?.incidentId).toBe(incident.id);
    expect(incident.status).toBe('OPEN');
  });
});
