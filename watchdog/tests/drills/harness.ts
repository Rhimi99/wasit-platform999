import { signHeartbeat } from '../../src/contract.js';
import { MemoryStore, type StateStore } from '../../src/store.js';
import { Watchdog } from '../../src/watchdog.js';
import { DeliveryEngine } from '../../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../../src/delivery/store.js';
import { createMonitorRuntime } from '../../src/delivery/runtime.js';
import type { AlertProvider, ProviderResult } from '../../src/delivery/types.js';
import type { HeartbeatEnvelope, Incident, IngestResult } from '../../src/types.js';

/**
 * P2-5 drill harness — synthetic, in-process, no network and no database.
 *
 * It drives the *real* P2-2 watchdog and P2-3 delivery engine with an injected
 * clock. Nothing here imports the application, opens a socket or writes outside
 * a temp directory, so a drill cannot touch Demo, production or a real channel.
 */

export const DRILL_ENV = 'drill';
export const DRILL_KEY_ID = 'drill-k1';
/** Synthetic HMAC key: drill-only, never a production credential. */
export const DRILL_SECRET = 'drill-synthetic-hmac-key-0123456789abcdef';
export const T0 = 1_700_000_000_000;
export const INTERVAL_MS = 30_000;
/** Default of `createWatchdogServer({ evaluateEveryMs })`. */
export const EVAL_EVERY_MS = 10_000;

export class DrillClock {
  constructor(public t: number) {}
  now = (): number => this.t;
  set(t: number): number {
    this.t = t;
    return this.t;
  }
  advance(ms: number): number {
    this.t += ms;
    return this.t;
  }
}

export class ScriptedProvider implements AlertProvider {
  readonly calls: Array<{ at: number; incidentId: string }> = [];
  private index = 0;

  constructor(
    readonly id: string,
    readonly channel: 'primary' | 'backup',
    private readonly plan: ProviderResult[] | (() => ProviderResult),
    private readonly clock: () => number,
  ) {}

  async send(message: { incidentId: string }): Promise<ProviderResult> {
    this.calls.push({ at: this.clock(), incidentId: message.incidentId });
    if (typeof this.plan === 'function') return this.plan();
    const result = this.plan[Math.min(this.index, this.plan.length - 1)] ?? { ok: true, status: 200 };
    this.index += 1;
    return result;
  }
}

export const OK: ProviderResult = { ok: true, status: 200 };
export const HTTP_500: ProviderResult = { ok: false, kind: 'http_error', status: 500 };

export interface BeatOptions {
  instanceId?: string;
  seq?: number;
  generation?: string;
  startedAt?: string;
  schedulerEnabled?: boolean;
  alertLoopAgeMs?: number | null;
  dbUp?: boolean;
  secret?: string;
  keyId?: string;
  tsMs?: number;
  mutate?: (payload: HeartbeatEnvelope) => void;
}

export interface WorldOptions {
  expected?: string[];
  schedulerOwner?: string | null;
  store?: StateStore;
  primary?: AlertProvider | null;
  backup?: AlertProvider | null;
  clock?: DrillClock;
  intervalMs?: number;
  resolveAfterHealthyEvaluations?: number;
  duplicateWindowMs?: number;
}

export interface UntilResult {
  ok: boolean;
  elapsedMs: number;
  evaluations: number;
}

export class World {
  readonly clock: DrillClock;
  readonly watchdog: Watchdog;
  readonly delivery: DeliveryEngine;
  readonly runtime: ReturnType<typeof createMonitorRuntime>;
  private readonly seqs = new Map<string, number>();

  constructor(options: WorldOptions = {}) {
    this.clock = options.clock ?? new DrillClock(T0);
    this.watchdog = new Watchdog(
      {
        env: DRILL_ENV,
        expectedInstances: options.expected ?? ['api-1', 'api-2'],
        schedulerOwner: options.schedulerOwner ?? null,
        intervalMs: options.intervalMs ?? INTERVAL_MS,
        keys: { [DRILL_KEY_ID]: DRILL_SECRET },
        resolveAfterHealthyEvaluations: options.resolveAfterHealthyEvaluations,
        duplicateWindowMs: options.duplicateWindowMs,
        clock: this.clock.now,
      },
      options.store ?? new MemoryStore(),
    );
    this.delivery = new DeliveryEngine(
      {
        primary: options.primary ?? null,
        backup: options.backup ?? null,
        retryDelaysMs: [30_000, 120_000],
        attemptTimeoutMs: 1_000,
        clock: this.clock.now,
      },
      new MemoryDeliveryStore(),
    );
    this.runtime = createMonitorRuntime({ watchdog: this.watchdog, delivery: this.delivery, clock: this.clock.now });
  }

  beat(options: BeatOptions = {}): IngestResult {
    const instanceId = options.instanceId ?? 'api-1';
    const seq = options.seq ?? (this.seqs.get(instanceId) ?? 0) + 1;
    this.seqs.set(instanceId, Math.max(seq, this.seqs.get(instanceId) ?? 0));
    const tsMs = options.tsMs ?? this.clock.t;
    const payload: HeartbeatEnvelope = {
      v: 1,
      env: DRILL_ENV,
      instanceId,
      seq,
      generation: options.generation ?? 'aaaaaaaa',
      sentAt: new Date(tsMs).toISOString(),
      startedAt: options.startedAt ?? new Date(T0 - 60_000).toISOString(),
      version: '0.1.0',
      role: 'api',
      schedulerEnabled: options.schedulerEnabled ?? true,
      alertLoopAgeMs: options.alertLoopAgeMs === undefined ? 5_000 : options.alertLoopAgeMs,
      dbUp: options.dbUp ?? true,
    };
    options.mutate?.(payload);
    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(tsMs / 1_000));
    return this.watchdog.ingest({
      headers: {
        'x-wasit-signature': `v1=${signHeartbeat(options.secret ?? DRILL_SECRET, timestamp, body)}`,
        'x-wasit-timestamp': timestamp,
        'x-wasit-key-id': options.keyId ?? DRILL_KEY_ID,
      },
      body,
      nowMs: this.clock.t,
    });
  }

  evaluate(): ReturnType<Watchdog['evaluate']> {
    return this.watchdog.evaluate(this.clock.t);
  }

  incidents(): Incident[] {
    return this.watchdog.snapshot(this.clock.t).incidents;
  }

  incident(rule: string, target?: string): Incident | undefined {
    return this.incidents().find((i) => i.rule === rule && i.status !== 'RESOLVED' && (target === undefined || i.target === target));
  }

  /** Advances the clock in `step` increments, evaluating until `predicate` holds. */
  until(predicate: (world: World) => boolean, options: { step?: number; maxMs?: number } = {}): UntilResult {
    const step = options.step ?? EVAL_EVERY_MS;
    const max = options.maxMs ?? 30 * 60_000;
    let elapsed = 0;
    let evaluations = 0;
    while (elapsed < max) {
      this.clock.advance(step);
      elapsed += step;
      this.evaluate();
      evaluations += 1;
      if (predicate(this)) return { ok: true, elapsedMs: elapsed, evaluations };
    }
    return { ok: false, elapsedMs: elapsed, evaluations };
  }
}

export function createWorld(options: WorldOptions = {}): World {
  return new World(options);
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[middle - 1]! + sorted[middle]!) / 2) : sorted[middle]!;
}
