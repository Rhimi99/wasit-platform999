import type {
  FleetStatus,
  InstanceHealth,
  InstanceState,
  SchedulerHealth,
  Thresholds,
} from './types.js';

/**
 * Pure fleet evaluation. Every age is measured with the watchdog clock; nothing
 * here reads a timestamp produced by the application.
 */

export function thresholdsFor(intervalMs: number): Thresholds {
  return {
    intervalMs,
    warnAfterMs: intervalMs * 2,
    criticalAfterMs: intervalMs * 4,
    // AD-P2-04: identical to the internal P0-3 threshold, so the two verdicts
    // can never disagree about the same silence.
    schedulerThresholdMs: Math.max(intervalMs * 3, 15 * 60_000),
  };
}

export function instanceHealth(
  state: InstanceState | undefined,
  nowMs: number,
  thresholds: Thresholds,
): InstanceHealth {
  if (!state) return 'NEVER_SEEN';
  const age = nowMs - state.lastBeatAt;
  if (age <= thresholds.warnAfterMs) return 'HEALTHY';
  if (age <= thresholds.criticalAfterMs) return 'WARNING';
  return 'CRITICAL';
}

export interface FleetEvaluation {
  status: FleetStatus;
  healthy: string[];
  silent: string[];
  instances: Record<string, { health: InstanceHealth; ageMs: number | null; lastBeatAt: string | null }>;
}

export function evaluateFleet(
  expected: string[],
  states: Record<string, InstanceState>,
  nowMs: number,
  thresholds: Thresholds,
): FleetEvaluation {
  const instances: FleetEvaluation['instances'] = {};
  const healthy: string[] = [];
  const silent: string[] = [];

  for (const id of expected) {
    const state = states[id];
    const health = instanceHealth(state, nowMs, thresholds);
    instances[id] = {
      health,
      ageMs: state ? nowMs - state.lastBeatAt : null,
      lastBeatAt: state ? new Date(state.lastBeatAt).toISOString() : null,
    };
    if (health === 'HEALTHY') healthy.push(id);
    else silent.push(id);
  }

  let status: FleetStatus;
  if (expected.length === 0) {
    // No manifest is never "healthy": an unconfigured watchdog proves nothing.
    status = 'UNCONFIGURED';
  } else if (healthy.length === expected.length) {
    status = 'HEALTHY';
  } else if (healthy.length === 0) {
    status = 'CRITICAL';
  } else {
    status = 'WARNING';
  }

  return { status, healthy, silent, instances };
}

export interface SchedulerEvaluation {
  health: SchedulerHealth;
  ageMs: number | null;
  owner: string | null;
}

/**
 * Scheduler health is derived from the last *successful* pass reported by the
 * application, aged forward with the watchdog clock since that beat arrived:
 *
 *   age = alertLoopAgeMs (at beat time) + (now - beatReceivedAt)
 *
 * A heartbeat that arrives without that evidence is UNKNOWN, never RUNNING.
 */
export function evaluateScheduler(
  owner: string | null,
  states: Record<string, InstanceState>,
  nowMs: number,
  thresholds: Thresholds,
): SchedulerEvaluation {
  const candidates = owner ? [owner] : Object.keys(states).filter((id) => states[id]?.schedulerEnabled);
  if (candidates.length === 0) {
    const all = Object.values(states);
    // Explicitly disabled everywhere is a configuration, not an outage.
    if (all.length > 0 && all.every((state) => !state.schedulerEnabled)) {
      return { health: 'DISABLED', ageMs: null, owner };
    }
    return { health: 'UNKNOWN', ageMs: null, owner };
  }

  const rank: Record<SchedulerHealth, number> = { RUNNING: 0, DISABLED: 1, UNKNOWN: 2, STALLED: 3 };
  let worst: SchedulerHealth = 'RUNNING';
  let worstAge: number | null = null;

  for (const id of candidates) {
    const state = states[id];
    let health: SchedulerHealth;
    if (!state) {
      health = 'UNKNOWN';
    } else if (!state.schedulerEnabled) {
      health = 'DISABLED';
    } else if (state.alertLoopAgeMs === null) {
      health = 'UNKNOWN';
    } else {
      const age = state.alertLoopAgeMs + (nowMs - state.lastBeatAt);
      if (worstAge === null || age > worstAge) worstAge = age;
      health = age > thresholds.schedulerThresholdMs ? 'STALLED' : 'RUNNING';
    }
    if (rank[health] > rank[worst]) worst = health;
  }

  return { health: worst, ageMs: worstAge, owner };
}
