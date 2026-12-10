import type { Watchdog, WatchdogSnapshot } from '../watchdog.js';
import type { DeliveryEngine, MonitorState, TickResult } from './engine.js';
import type { EvaluationReport } from '../types.js';

/**
 * Wiring between the P2-2 watchdog and the P2-3 delivery engine.
 *
 * Deliberately additive: P2-2's `Watchdog` and its HTTP adapter are unchanged.
 * An operator loop calls `runOnce`, which evaluates the fleet, derives the
 * deliveries implied by the incident state, then drains what is due.
 */

export interface MonitorRuntimeDeps {
  watchdog: Watchdog;
  delivery: DeliveryEngine;
  clock?: () => number;
}

export interface RunOnceResult {
  at: string;
  report: EvaluationReport;
  synced: { created: string[]; cancelled: string[] };
  ticked: TickResult;
  attention: { stalled: boolean; backlog: boolean };
}

export interface RuntimeState {
  watchdog: WatchdogSnapshot;
  delivery: MonitorState;
}

export function createMonitorRuntime(deps: MonitorRuntimeDeps) {
  const clock = deps.clock ?? (() => Date.now());

  return {
    async runOnce(nowMs?: number): Promise<RunOnceResult> {
      const now = nowMs ?? clock();
      const report = deps.watchdog.evaluate(now);
      const synced = deps.delivery.sync(deps.watchdog.snapshot(now), now);
      const ticked = await deps.delivery.tick(now);
      return {
        at: new Date(now).toISOString(),
        report,
        synced,
        ticked,
        attention: deps.delivery.needsAttention(now),
      };
    },

    state(nowMs?: number): RuntimeState {
      const now = nowMs ?? clock();
      return { watchdog: deps.watchdog.snapshot(now), delivery: deps.delivery.monitorState(now) };
    },
  };
}
