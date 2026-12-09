import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DeliveryState } from './types.js';

/**
 * Delivery state store, separate from the watchdog's own state file so that a
 * delivery failure can never corrupt incident state (and vice versa).
 *
 * Same durability trade-off as P2-2: atomic file replace, no external store.
 * A crash between two writes can lose the last transition; delivery is
 * at-least-once, so the recovery path is a re-send, not a lost incident.
 */

export interface DeliveryLoadResult {
  state: DeliveryState | null;
  corrupted: boolean;
}

export interface DeliveryStore {
  load(): DeliveryLoadResult;
  save(state: DeliveryState): void;
  describe(): string;
}

export function emptyDeliveryState(): DeliveryState {
  return {
    version: 1,
    jobs: [],
    deadLetters: [],
    lastTickAt: null,
    ticks: 0,
    deliveryFailures: 0,
    persistedAt: null,
  };
}

export class MemoryDeliveryStore implements DeliveryStore {
  private state: DeliveryState | null = null;

  constructor(initial: DeliveryState | null = null) {
    this.state = initial ? structuredClone(initial) : null;
  }

  load(): DeliveryLoadResult {
    return { state: this.state ? structuredClone(this.state) : null, corrupted: false };
  }

  save(state: DeliveryState): void {
    this.state = structuredClone(state);
  }

  describe(): string {
    return 'memory';
  }
}

export class FileDeliveryStore implements DeliveryStore {
  constructor(private readonly filePath: string) {}

  load(): DeliveryLoadResult {
    if (!existsSync(this.filePath)) return { state: null, corrupted: false };
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as DeliveryState;
      if (
        parsed === null ||
        typeof parsed !== 'object' ||
        parsed.version !== 1 ||
        !Array.isArray(parsed.jobs) ||
        !Array.isArray(parsed.deadLetters)
      ) {
        return { state: null, corrupted: true };
      }
      return { state: parsed, corrupted: false };
    } catch {
      return { state: null, corrupted: true };
    }
  }

  save(state: DeliveryState): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, this.filePath);
  }

  describe(): string {
    return `file:${this.filePath}`;
  }
}
