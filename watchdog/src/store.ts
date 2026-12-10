import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { WatchdogState } from './types.js';

/**
 * Durable state for the watchdog. Deliberately isolated from WASIT: no shared
 * database, no network store. Two implementations are provided:
 *
 * - MemoryStore: tests and ephemeral runs. Loses everything on exit.
 * - FileStore:   a single JSON document written atomically (temp + rename), so
 *                a crash leaves either the previous file or the new one — never
 *                a half-written one.
 *
 * What must survive a restart: per-instance seq/generation (otherwise a replay
 * would be accepted), incidents and their ACK/resolution history.
 */

export interface LoadResult {
  state: WatchdogState | null;
  corrupted: boolean;
}

export interface StateStore {
  load(): LoadResult;
  save(state: WatchdogState): void;
  describe(): string;
}

export function emptyState(env: string): WatchdogState {
  return {
    version: 1,
    env,
    instances: {},
    drift: {},
    incidents: [],
    lastEvaluationAt: null,
    evaluations: 0,
    persistedAt: null,
  };
}

export class MemoryStore implements StateStore {
  private state: WatchdogState | null = null;

  constructor(initial: WatchdogState | null = null) {
    this.state = initial ? structuredClone(initial) : null;
  }

  load(): LoadResult {
    return { state: this.state ? structuredClone(this.state) : null, corrupted: false };
  }

  save(state: WatchdogState): void {
    this.state = structuredClone(state);
  }

  describe(): string {
    return 'memory';
  }
}

export class FileStore implements StateStore {
  constructor(private readonly filePath: string) {}

  load(): LoadResult {
    if (!existsSync(this.filePath)) return { state: null, corrupted: false };
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as WatchdogState;
      if (
        parsed === null ||
        typeof parsed !== 'object' ||
        parsed.version !== 1 ||
        typeof parsed.instances !== 'object' ||
        !Array.isArray(parsed.incidents)
      ) {
        return { state: null, corrupted: true };
      }
      return { state: parsed, corrupted: false };
    } catch {
      // A corrupt file must not stop the watchdog: it starts empty and reports
      // the loss, rather than refusing to monitor at all.
      return { state: null, corrupted: true };
    }
  }

  save(state: WatchdogState): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, this.filePath);
  }

  describe(): string {
    return `file:${this.filePath}`;
  }
}
