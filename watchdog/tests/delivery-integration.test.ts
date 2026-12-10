import { describe, it, expect } from 'vitest';
import { DeliveryEngine } from '../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../src/delivery/store.js';
import { createMonitorRuntime } from '../src/delivery/runtime.js';
import { makeWatchdog, feed, T0 } from './helpers.js';
import { FakeClock, FakeProvider, OK } from './delivery-helpers.js';

const S = 1_000;

function wire(clock: FakeClock, primary = new FakeProvider('p1', 'primary', [OK])) {
  const watchdog = makeWatchdog({ expectedInstances: ['api-1'], schedulerOwner: 'api-1' });
  const delivery = new DeliveryEngine(
    { primary, backup: null, retryDelaysMs: [30_000, 120_000], clock: clock.now },
    new MemoryDeliveryStore(),
  );
  const runtime = createMonitorRuntime({ watchdog, delivery, clock: clock.now });
  return { watchdog, delivery, runtime, primary };
}

describe('Integration — real watchdog incidents reach the delivery engine', () => {
  it('delivers an incident opened by the watchdog, with its identity intact', async () => {
    const clock = new FakeClock(T0);
    const { watchdog, runtime, primary } = wire(clock);

    feed(watchdog, { instanceId: 'api-1', seq: 1 }, T0);
    const result = await runtime.runOnce(T0 + 200 * S); // instance silent -> CRITICAL

    expect(result.report.fleet.status).toBe('CRITICAL');
    expect(primary.calls.length).toBeGreaterThan(0);
    const incidentIds = new Set(watchdog.snapshot(T0).incidents.map((i) => i.id));
    for (const call of primary.calls) {
      expect(incidentIds.has(call.incidentId)).toBe(true);
    }
  });

  it('delivers the recovery when the incident resolves', async () => {
    const clock = new FakeClock(T0);
    const { watchdog, runtime, primary } = wire(clock);

    feed(watchdog, { instanceId: 'api-1', seq: 1 }, T0);
    await runtime.runOnce(T0 + 200 * S);
    const opened = primary.calls.filter((c) => c.transition === 'OPENED').length;

    feed(watchdog, { instanceId: 'api-1', seq: 2 }, T0 + 300 * S);
    await runtime.runOnce(T0 + 300 * S);
    await runtime.runOnce(T0 + 301 * S);

    expect(primary.calls.filter((c) => c.transition === 'RESOLVED').length).toBeGreaterThan(0);
    expect(opened).toBeGreaterThan(0);
  });

  it('ACK does not stop the watchdog from monitoring the incident', async () => {
    const clock = new FakeClock(T0);
    const { watchdog, delivery, runtime, primary } = wire(clock);

    feed(watchdog, { instanceId: 'api-1', seq: 1 }, T0);
    await runtime.runOnce(T0 + 200 * S);
    const incident = watchdog.snapshot(T0 + 200 * S).incidents[0]!;

    watchdog.ack(incident.id, 'operator@test', T0 + 210 * S);
    await runtime.runOnce(T0 + 210 * S);
    expect(primary.calls.some((c) => c.transition === 'ACKED')).toBe(true);

    // Still open and still monitored: it resolves only on real recovery.
    expect(watchdog.snapshot(T0 + 210 * S).incidents[0]?.status).toBe('ACK');
    feed(watchdog, { instanceId: 'api-1', seq: 2 }, T0 + 300 * S);
    await runtime.runOnce(T0 + 300 * S);
    await runtime.runOnce(T0 + 301 * S);
    expect(watchdog.snapshot(T0 + 301 * S).incidents[0]?.status).toBe('RESOLVED');
    expect(delivery.snapshot(T0).jobs.some((j) => j.transition === 'RESOLVED' && j.status === 'DELIVERED')).toBe(true);
  });

  it('does not lose the incident when every notification fails', async () => {
    const clock = new FakeClock(T0);
    const failing = new FakeProvider('p1', 'primary', [{ ok: false, kind: 'network' }]);
    const { watchdog, delivery, runtime } = wire(clock, failing);

    feed(watchdog, { instanceId: 'api-1', seq: 1 }, T0);
    await runtime.runOnce(T0 + 200 * S);
    for (let i = 1; i <= 3; i += 1) {
      await runtime.runOnce(T0 + 200 * S + i * 130 * S);
    }

    expect(delivery.deadLetters().length).toBeGreaterThan(0);
    const incidents = watchdog.snapshot(T0).incidents;
    expect(incidents.length).toBeGreaterThan(0);
    expect(incidents[0]?.status).toBe('OPEN');
    expect(delivery.deadLetters()[0]?.incidentId).toBe(incidents[0]?.id);
  });

  it('keeps the watchdog healthy while delivery is degraded', async () => {
    const clock = new FakeClock(T0);
    const failing = new FakeProvider('p1', 'primary', [{ ok: false, kind: 'timeout' }]);
    const { watchdog, runtime, delivery } = wire(clock, failing);

    feed(watchdog, { instanceId: 'api-1', seq: 1 }, T0);
    feed(watchdog, { instanceId: 'api-1', seq: 2 }, T0 + 30 * S);
    await runtime.runOnce(T0 + 31 * S);

    expect(runtime.state(T0 + 31 * S).watchdog.fleet.status).toBe('HEALTHY');
    expect(delivery.monitorState(T0 + 31 * S).storage.degraded).toBe(false);
  });
});
