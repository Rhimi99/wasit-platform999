/**
 * Liveness heartbeats for in-process background loops.
 *
 * A heartbeat is written by the loop itself (the timer callback), never by the
 * code that consumes it. That separation is the whole point: an alert rule may
 * be evaluated by an operator on demand, and doing so must not look like the
 * loop just ran. Otherwise a dead scheduler reports itself healthy every time
 * someone asks "is the scheduler healthy?".
 *
 * The registry is in-process, so it answers "is the loop that should be beating
 * still beating in this process". A process that dies takes its heartbeats with
 * it, and only an out-of-process observer can notice that.
 */

/**
 * Heartbeat written by the alert evaluation timer.
 *
 * It is deliberately the only heartbeat: the rule that watches it
 * (`alert_scheduler_stale`) exists because a dead alert loop means total
 * silence, and this loop is the one whose death produces that silence. Writing
 * the same name from any other loop would degrade the signal to "some loop is
 * alive".
 */
export const ALERT_LOOP_HEARTBEAT = 'alert_loop';

interface Beat {
  lastBeatAt: number;
  /** Optional free-form source, kept for diagnostics only. */
  source?: string;
}

const beats = new Map<string, Beat>();

/**
 * Baseline used when a loop has not beaten yet: the moment this module loaded,
 * which is effectively process start. Without a baseline an unbounded grace
 * window would make a scheduler that never starts invisible forever.
 */
let processStartedAt = Date.now();

export function recordHeartbeat(name: string, atMs: number = Date.now(), source?: string): void {
  beats.set(name, { lastBeatAt: atMs, source });
}

export interface HeartbeatSnapshot {
  name: string;
  /** Null when the loop has not beaten since this process started. */
  lastBeatAt: Date | null;
  /** The timestamp staleness is measured from (last beat, else process start). */
  baselineAt: Date;
  ageMs: number;
  source?: string;
}

export function heartbeatSnapshot(name: string, nowMs: number = Date.now()): HeartbeatSnapshot {
  const beat = beats.get(name);
  const baselineMs = beat?.lastBeatAt ?? processStartedAt;
  return {
    name,
    lastBeatAt: beat ? new Date(beat.lastBeatAt) : null,
    baselineAt: new Date(baselineMs),
    ageMs: Math.max(0, nowMs - baselineMs),
    source: beat?.source,
  };
}

/**
 * Test seam: forget every heartbeat and optionally backdate the process start so
 * "no beat since boot" scenarios can be exercised without sleeping.
 */
export function resetHeartbeats(atMs: number = Date.now()): void {
  beats.clear();
  processStartedAt = atMs;
}

/** Diagnostic helper used by the report tooling and tests. */
export function heartbeatNames(): string[] {
  return [...beats.keys()];
}
