import type { AlertMessage, AlertProvider, DeliveryChannel, ProviderResult } from '../src/delivery/types.js';
import type { WatchdogSnapshot } from '../src/watchdog.js';
import type { Incident } from '../src/types.js';

/** Synthetic providers and clocks: no network, no sockets, no real credentials. */

export class FakeProvider implements AlertProvider {
  readonly calls: AlertMessage[] = [];
  private index = 0;

  constructor(
    readonly id: string,
    readonly channel: DeliveryChannel,
    private readonly plan: ProviderResult[] | (() => ProviderResult) = [{ ok: true }],
  ) {}

  async send(message: AlertMessage): Promise<ProviderResult> {
    this.calls.push(message);
    if (typeof this.plan === 'function') return this.plan();
    const result = this.plan[Math.min(this.index, this.plan.length - 1)] ?? { ok: true };
    this.index += 1;
    return result;
  }
}

export const FAIL_TIMEOUT: ProviderResult = { ok: false, kind: 'timeout', errorName: 'AbortError' };
export const FAIL_NETWORK: ProviderResult = { ok: false, kind: 'network', errorName: 'TypeError' };
export const FAIL_HTTP: ProviderResult = { ok: false, kind: 'http_error', status: 503 };
export const OK: ProviderResult = { ok: true, status: 200 };

export class FakeClock {
  constructor(public t: number) {}
  now = (): number => this.t;
  advance(ms: number): number {
    this.t += ms;
    return this.t;
  }
}

export const T0 = 1_700_000_000_000;

export function iso(ms: number): string {
  return new Date(ms).toISOString();
}

export function makeIncident(over: Partial<Incident> = {}): Incident {
  return {
    id: 'inc-1',
    key: 'test|FLEET|fleet|fleet_down',
    rule: 'fleet_down',
    severity: 'CRITICAL',
    scope: 'FLEET',
    target: 'fleet',
    status: 'OPEN',
    openedAt: iso(T0),
    ackedAt: null,
    ackedBy: null,
    resolvedAt: null,
    healthyEvaluations: 0,
    evidence: { silent: ['api-1'] },
    delivery: { attempts: 0, lastResult: 'pending', lastAttemptAt: null },
    ...over,
  };
}

/** Minimal snapshot shaped like the watchdog's, carrying only what delivery reads. */
export function snapshotWith(incidents: Incident[]): WatchdogSnapshot {
  return {
    env: 'test',
    expectedInstances: ['api-1'],
    schedulerOwner: 'api-1',
    instances: [],
    fleet: { status: 'CRITICAL', healthy: [], silent: ['api-1'] },
    scheduler: { health: 'RUNNING', ageMs: 1000, thresholdMs: 900_000 },
    incidents,
    storage: { store: 'memory', degraded: false, failures: 0, lastErrorName: null, corruptedOnLoad: false },
    lastEvaluationAt: iso(T0),
    evaluations: 1,
  };
}
