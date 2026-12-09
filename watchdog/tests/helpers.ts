import { signHeartbeat } from '../src/contract.js';
import { MemoryStore, type StateStore } from '../src/store.js';
import { Watchdog, type WatchdogConfig } from '../src/watchdog.js';
import type { HeartbeatEnvelope } from '../src/types.js';

/** Synthetic credentials — never real, never reused outside these tests. */
export const SECRET_A = 'watchdog-test-key-a-0123456789abcdef';
export const SECRET_B = 'watchdog-test-key-b-fedcba9876543210';
export const T0 = 1_700_000_000_000;

export interface BeatOptions {
  instanceId?: string;
  seq?: number;
  generation?: string;
  startedAt?: string;
  env?: string;
  secret?: string;
  keyId?: string;
  schedulerEnabled?: boolean;
  alertLoopAgeMs?: number | null;
  dbUp?: boolean;
  tsMs?: number;
  /** Applied before signing, so the signature covers the mutated body. */
  mutate?: (payload: HeartbeatEnvelope) => void;
}

export interface SignedBeat {
  headers: Record<string, string | undefined>;
  body: string;
  payload: HeartbeatEnvelope;
}

export function buildBeat(options: BeatOptions = {}): SignedBeat {
  const tsMs = options.tsMs ?? T0;
  const payload: HeartbeatEnvelope = {
    v: 1,
    env: options.env ?? 'test',
    instanceId: options.instanceId ?? 'api-1',
    seq: options.seq ?? 1,
    generation: options.generation ?? 'aaaa1111',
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
  const timestamp = String(Math.floor(tsMs / 1000));
  const signature = signHeartbeat(options.secret ?? SECRET_A, timestamp, body);
  return {
    body,
    payload,
    headers: {
      'x-wasit-signature': `v1=${signature}`,
      'x-wasit-timestamp': timestamp,
      'x-wasit-key-id': options.keyId ?? 'k1',
    },
  };
}

export function makeWatchdog(
  overrides: Partial<WatchdogConfig> = {},
  store: StateStore = new MemoryStore(),
): Watchdog {
  return new Watchdog(
    {
      env: 'test',
      expectedInstances: ['api-1', 'api-2'],
      schedulerOwner: 'api-1',
      intervalMs: 30_000,
      keys: { k1: SECRET_A, k2: SECRET_B },
      clock: () => T0,
      ...overrides,
    },
    store,
  );
}

/** Feeds a healthy beat for an instance at a given moment. */
export function feed(
  watchdog: Watchdog,
  options: BeatOptions,
  nowMs: number,
): ReturnType<Watchdog['ingest']> {
  const beat = buildBeat({ ...options, tsMs: options.tsMs ?? nowMs });
  return watchdog.ingest({ headers: beat.headers, body: beat.body, nowMs });
}
