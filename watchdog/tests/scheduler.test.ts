import { describe, it, expect } from 'vitest';
import { evaluateScheduler, thresholdsFor } from '../src/fleet.js';
import type { InstanceState } from '../src/types.js';
import { buildBeat, makeWatchdog, T0 } from './helpers.js';

const thresholds = thresholdsFor(30_000); // scheduler threshold = 15 min

function state(over: Partial<InstanceState> = {}): InstanceState {
  return {
    instanceId: 'api-1',
    generation: 'aaaa1111',
    startedAt: new Date(T0 - 3_600_000).toISOString(),
    lastSeq: 1,
    lastBeatAt: T0,
    lastSentAt: new Date(T0).toISOString(),
    version: '0.1.0',
    env: 'test',
    schedulerEnabled: true,
    alertLoopAgeMs: 5_000,
    dbUp: true,
    generations: { aaaa1111: T0 },
    invalidCount: 0,
    lastInvalidAt: null,
    staleHits: 0,
    lastStaleAt: null,
    ...over,
  };
}

describe('Scheduler evaluation — independent of the scheduler', () => {
  it('is RUNNING when the last successful pass is recent', () => {
    expect(evaluateScheduler('api-1', { 'api-1': state() }, T0, thresholds)).toMatchObject({
      health: 'RUNNING',
      ageMs: 5_000,
    });
  });

  it('is STALLED when the API keeps beating but the scheduler does not', () => {
    const stalled = state({ alertLoopAgeMs: 20 * 60_000 });
    expect(evaluateScheduler('api-1', { 'api-1': stalled }, T0, thresholds).health).toBe('STALLED');
  });

  it('ages the reported scheduler age with the watchdog clock', () => {
    // The beat said "5s ago"; 15 more minutes pass without a new beat, so the
    // scheduler evidence is now older than the 15-minute threshold.
    const aged = evaluateScheduler('api-1', { 'api-1': state() }, T0 + 15 * 60_000, thresholds);
    expect(aged.ageMs).toBe(5_000 + 15 * 60_000);
    expect(aged.health).toBe('STALLED');
  });

  it('is UNKNOWN — never RUNNING — when a heartbeat carries no scheduler evidence', () => {
    const noEvidence = state({ alertLoopAgeMs: null });
    expect(evaluateScheduler('api-1', { 'api-1': noEvidence }, T0, thresholds).health).toBe('UNKNOWN');
  });

  it('is UNKNOWN when the owner has never beaten', () => {
    expect(evaluateScheduler('api-1', {}, T0, thresholds).health).toBe('UNKNOWN');
  });

  it('is DISABLED (not CRITICAL) when the scheduler is switched off on purpose', () => {
    const disabled = state({ schedulerEnabled: false, alertLoopAgeMs: null });
    expect(evaluateScheduler('api-1', { 'api-1': disabled }, T0, thresholds).health).toBe('DISABLED');
    expect(
      evaluateScheduler(null, { 'api-1': disabled, 'api-2': { ...disabled, instanceId: 'api-2' } }, T0, thresholds).health,
    ).toBe('DISABLED');
  });

  it('honours the threshold boundary exactly', () => {
    const atLimit = state({ alertLoopAgeMs: thresholds.schedulerThresholdMs });
    const past = state({ alertLoopAgeMs: thresholds.schedulerThresholdMs + 1 });
    expect(evaluateScheduler('api-1', { 'api-1': atLimit }, T0, thresholds).health).toBe('RUNNING');
    expect(evaluateScheduler('api-1', { 'api-1': past }, T0, thresholds).health).toBe('STALLED');
  });

  it('reports a stalled scheduler end-to-end while the API stays healthy', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ seq: 1, alertLoopAgeMs: 20 * 60_000 });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status).toBe(202);

    const report = w.evaluate(T0);
    expect(report.fleet.status).toBe('WARNING'); // api-2 has not beaten yet
    expect(report.scheduler.health).toBe('STALLED');
    expect(report.findings).toContainEqual(
      expect.objectContaining({ rule: 'scheduler_stalled', severity: 'CRITICAL' }),
    );
  });

  it('does not treat an arriving heartbeat as proof that the scheduler ran', () => {
    const w = makeWatchdog();
    const beat = buildBeat({ seq: 1, alertLoopAgeMs: null });
    w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 });
    const report = w.evaluate(T0);
    expect(report.scheduler.health).toBe('UNKNOWN');
    expect(report.findings.some((f) => f.rule === 'scheduler_unknown')).toBe(true);
    expect(report.findings.some((f) => f.rule === 'scheduler_stalled')).toBe(false);
  });
});
