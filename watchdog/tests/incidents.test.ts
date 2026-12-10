import { describe, it, expect } from 'vitest';
import { feed, makeWatchdog, T0 } from './helpers.js';

const S = 1_000;

describe('Incident lifecycle — OPEN → ACK → RESOLVED', () => {
  it('opens one incident per condition and does not duplicate it', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);

    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const first = w.evaluate(T0 + 90 * S);
    expect(first.fleet.status).toBe('WARNING');
    expect(first.incidents.opened).toHaveLength(1);

    feed(w, { instanceId: 'api-1', seq: 3 }, T0 + 95 * S);
    const second = w.evaluate(T0 + 95 * S);
    expect(second.incidents.opened).toHaveLength(0);
    const incidents = w.snapshot(T0 + 95 * S).incidents.filter((i) => i.rule === 'instance_silent');
    expect(incidents).toHaveLength(1);
    expect(incidents[0]?.target).toBe('api-2');
  });

  it('ACK records the human, not a recovery', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const id = w.evaluate(T0 + 90 * S).incidents.opened[0]!;

    const acked = w.ack(id, 'operator@test', T0 + 100 * S);
    expect(acked).toMatchObject({ status: 'ACK', ackedBy: 'operator@test' });
    expect(acked?.resolvedAt).toBeNull();

    feed(w, { instanceId: 'api-1', seq: 3 }, T0 + 101 * S);
    const next = w.evaluate(T0 + 101 * S);
    expect(next.incidents.resolved).toHaveLength(0);
    expect(w.snapshot(T0 + 101 * S).incidents.find((i) => i.id === id)?.status).toBe('ACK');
  });

  it('does not resolve on a single heartbeat (needs consecutive healthy passes)', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const id = w.evaluate(T0 + 90 * S).incidents.opened[0]!;

    feed(w, { instanceId: 'api-1', seq: 3 }, T0 + 100 * S);
    feed(w, { instanceId: 'api-2', seq: 2 }, T0 + 100 * S);
    const afterOneBeat = w.evaluate(T0 + 100 * S);
    expect(afterOneBeat.incidents.resolved).toHaveLength(0);
    expect(w.snapshot(T0 + 100 * S).incidents.find((i) => i.id === id)?.status).not.toBe('RESOLVED');

    feed(w, { instanceId: 'api-1', seq: 4 }, T0 + 101 * S);
    feed(w, { instanceId: 'api-2', seq: 3 }, T0 + 101 * S);
    const afterSecond = w.evaluate(T0 + 101 * S);
    expect(afterSecond.incidents.resolved).toEqual([id]);
    expect(w.snapshot(T0 + 101 * S).incidents.find((i) => i.id === id)?.status).toBe('RESOLVED');
  });

  it('opens a new incident when the condition returns after a resolution', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const firstId = w.evaluate(T0 + 90 * S).incidents.opened[0]!;

    feed(w, { instanceId: 'api-1', seq: 3 }, T0 + 100 * S);
    feed(w, { instanceId: 'api-2', seq: 2 }, T0 + 100 * S);
    w.evaluate(T0 + 100 * S);
    feed(w, { instanceId: 'api-1', seq: 4 }, T0 + 101 * S);
    feed(w, { instanceId: 'api-2', seq: 3 }, T0 + 101 * S);
    expect(w.evaluate(T0 + 101 * S).incidents.resolved).toEqual([firstId]);

    feed(w, { instanceId: 'api-1', seq: 5 }, T0 + 200 * S);
    const reopened = w.evaluate(T0 + 200 * S);
    expect(reopened.incidents.opened).toHaveLength(1);
    expect(reopened.incidents.opened[0]).not.toBe(firstId);
  });

  it('keeps one incident per instance when several are silent', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    const report = w.evaluate(T0 + 200 * S);
    const silentIncidents = w
      .snapshot(T0 + 200 * S)
      .incidents.filter((i) => i.rule === 'instance_silent')
      .map((i) => i.target)
      .sort();
    expect(report.fleet.status).toBe('CRITICAL');
    expect(silentIncidents).toEqual(['api-1', 'api-2']);
  });

  it('closes manually as an operator action, not as a recovery', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    feed(w, { instanceId: 'api-1', seq: 2 }, T0 + 90 * S);
    const id = w.evaluate(T0 + 90 * S).incidents.opened[0]!;

    const closed = w.close(id, 'operator@test', T0 + 95 * S);
    expect(closed?.status).toBe('RESOLVED');
    expect(closed?.evidence).toMatchObject({ closedBy: 'operator@test' });
  });
});
