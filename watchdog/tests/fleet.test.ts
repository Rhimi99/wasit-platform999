import { describe, it, expect } from 'vitest';
import { evaluateFleet, instanceHealth, thresholdsFor } from '../src/fleet.js';
import type { InstanceState } from '../src/types.js';

const T0 = 1_700_000_000_000;
const thresholds = thresholdsFor(30_000); // warn 60s, critical 120s

function state(instanceId: string, lastBeatAt: number, over: Partial<InstanceState> = {}): InstanceState {
  return {
    instanceId,
    generation: 'aaaa1111',
    startedAt: new Date(lastBeatAt - 60_000).toISOString(),
    lastSeq: 1,
    lastBeatAt,
    lastSentAt: new Date(lastBeatAt).toISOString(),
    version: '0.1.0',
    env: 'test',
    schedulerEnabled: true,
    alertLoopAgeMs: 1_000,
    dbUp: true,
    generations: { aaaa1111: lastBeatAt },
    invalidCount: 0,
    lastInvalidAt: null,
    staleHits: 0,
    lastStaleAt: null,
    ...over,
  };
}

describe('Fleet evaluation', () => {
  it('is HEALTHY only when every expected instance beat recently', () => {
    const fleet = evaluateFleet(
      ['api-1', 'api-2'],
      { 'api-1': state('api-1', T0 - 1_000), 'api-2': state('api-2', T0 - 2_000) },
      T0,
      thresholds,
    );
    expect(fleet.status).toBe('HEALTHY');
    expect(fleet.healthy).toEqual(['api-1', 'api-2']);
    expect(fleet.silent).toEqual([]);
  });

  it('is WARNING when one instance is silent and another is healthy', () => {
    const fleet = evaluateFleet(
      ['api-1', 'api-2'],
      { 'api-1': state('api-1', T0 - 1_000), 'api-2': state('api-2', T0 - 90_000) },
      T0,
      thresholds,
    );
    expect(fleet.status).toBe('WARNING');
    expect(fleet.silent).toEqual(['api-2']);
    expect(fleet.instances['api-2']?.health).toBe('WARNING');
  });

  it('is CRITICAL when every expected instance is silent', () => {
    const fleet = evaluateFleet(
      ['api-1', 'api-2'],
      { 'api-1': state('api-1', T0 - 200_000), 'api-2': state('api-2', T0 - 300_000) },
      T0,
      thresholds,
    );
    expect(fleet.status).toBe('CRITICAL');
    expect(fleet.healthy).toEqual([]);
  });

  it('is WARNING (not CRITICAL) when only one replica of three still beats', () => {
    const fleet = evaluateFleet(
      ['api-1', 'api-2', 'api-3'],
      {
        'api-1': state('api-1', T0 - 1_000),
        'api-2': state('api-2', T0 - 500_000),
        'api-3': state('api-3', T0 - 500_000),
      },
      T0,
      thresholds,
    );
    expect(fleet.status).toBe('WARNING');
    expect(fleet.healthy).toEqual(['api-1']);
  });

  it('is UNCONFIGURED — never HEALTHY — without an explicit manifest', () => {
    const fleet = evaluateFleet(['api-1'], {}, T0, thresholds);
    expect(fleet.status).toBe('CRITICAL'); // an expected instance never seen
    expect(evaluateFleet([], {}, T0, thresholds).status).toBe('UNCONFIGURED');
    expect(evaluateFleet([], { 'api-1': state('api-1', T0) }, T0, thresholds).status).toBe('UNCONFIGURED');
  });

  it('treats an expected instance that never beat as NEVER_SEEN and CRITICAL', () => {
    const fleet = evaluateFleet(['api-1', 'api-2'], { 'api-1': state('api-1', T0 - 1_000) }, T0, thresholds);
    expect(fleet.instances['api-2']?.health).toBe('NEVER_SEEN');
    expect(fleet.status).toBe('WARNING');
  });

  it('honours the exact warn and critical boundaries', () => {
    expect(instanceHealth(state('api-1', T0 - 60_000), T0, thresholds)).toBe('HEALTHY');
    expect(instanceHealth(state('api-1', T0 - 60_001), T0, thresholds)).toBe('WARNING');
    expect(instanceHealth(state('api-1', T0 - 120_000), T0, thresholds)).toBe('WARNING');
    expect(instanceHealth(state('api-1', T0 - 120_001), T0, thresholds)).toBe('CRITICAL');
  });

  it('does not let a single beating replica vouch for the fleet', () => {
    // api-1 is fresh, api-2 and api-3 are long dead: the fleet is not HEALTHY.
    const fleet = evaluateFleet(
      ['api-1', 'api-2', 'api-3'],
      { 'api-1': state('api-1', T0), 'api-2': state('api-2', T0 - 900_000), 'api-3': state('api-3', T0 - 900_000) },
      T0,
      thresholds,
    );
    expect(fleet.status).not.toBe('HEALTHY');
    expect(fleet.silent).toEqual(['api-2', 'api-3']);
  });
});
