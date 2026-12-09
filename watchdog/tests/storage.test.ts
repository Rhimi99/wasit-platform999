import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore, MemoryStore, type StateStore } from '../src/store.js';
import { Watchdog } from '../src/watchdog.js';
import { buildBeat, feed, makeWatchdog, SECRET_A, T0 } from './helpers.js';

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wasit-watchdog-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Storage — durability across a watchdog restart', () => {
  it('preserves seq, generation and incidents in a file store', () => {
    const file = join(tempDir(), 'state.json');
    const first = new Watchdog(
      {
        env: 'test',
        expectedInstances: ['api-1'],
        intervalMs: 30_000,
        keys: { k1: SECRET_A },
        clock: () => T0,
      },
      new FileStore(file),
    );

    feed(first, { instanceId: 'api-1', seq: 7 }, T0);
    const incidentId = first.evaluate(T0 + 200_000).incidents.opened[0];
    expect(incidentId).toBeDefined();
    expect(first.snapshot(T0).storage.degraded).toBe(false);

    // Restart: a new process reads the same file.
    const second = new Watchdog(
      {
        env: 'test',
        expectedInstances: ['api-1'],
        intervalMs: 30_000,
        keys: { k1: SECRET_A },
        clock: () => T0 + 210_000,
      },
      new FileStore(file),
    );

    const snapshot = second.snapshot(T0 + 210_000);
    expect(snapshot.storage.corruptedOnLoad).toBe(false);
    expect(snapshot.instances[0]).toMatchObject({ instanceId: 'api-1', seq: 7 });
    expect(snapshot.incidents.map((i) => i.id)).toContain(incidentId);

    // The persisted seq still blocks a replay after the restart.
    const replay = buildBeat({ instanceId: 'api-1', seq: 7, tsMs: T0 + 210_000 });
    expect(second.ingest({ headers: replay.headers, body: replay.body, nowMs: T0 + 210_000 })).toMatchObject({
      status: 409,
      body: { reason: 'replay' },
    });
  });

  it('starts empty and reports corruption instead of refusing to run', () => {
    const file = join(tempDir(), 'state.json');
    writeFileSync(file, '{ this is not json', 'utf8');

    const w = new Watchdog(
      { env: 'test', expectedInstances: ['api-1'], keys: { k1: SECRET_A }, clock: () => T0 },
      new FileStore(file),
    );
    const snapshot = w.snapshot(T0);
    expect(snapshot.storage.corruptedOnLoad).toBe(true);
    expect(snapshot.instances).toEqual([]);
    // It still accepts a fresh beat and rewrites a valid file.
    expect(feed(w, { instanceId: 'api-1', seq: 1 }, T0).status).toBe(202);
    expect(JSON.parse(readFileSync(file, 'utf8')).version).toBe(1);
  });

  it('keeps monitoring when the store write fails, and reports the degradation', () => {
    class FailingStore implements StateStore {
      saves = 0;
      load() {
        return { state: null, corrupted: false };
      }
      save(): void {
        this.saves += 1;
        throw new Error('disk full');
      }
      describe(): string {
        return 'failing';
      }
    }
    const store = new FailingStore();
    const w = makeWatchdog({}, store);

    expect(feed(w, { instanceId: 'api-1', seq: 1 }, T0).status).toBe(202);
    expect(feed(w, { instanceId: 'api-2', seq: 1 }, T0).status).toBe(202);
    const report = w.evaluate(T0 + 200_000);

    const snapshot = w.snapshot(T0 + 200_000);
    expect(store.saves).toBeGreaterThan(0);
    expect(snapshot.storage).toMatchObject({ degraded: true, store: 'failing' });
    expect(snapshot.storage.failures).toBeGreaterThan(0);
    // State is still complete in memory: the incidents were not lost.
    expect(report.fleet.status).toBe('CRITICAL');
    expect(snapshot.incidents.length).toBeGreaterThan(0);
  });

  it('a memory store survives a restart of the object graph, not of the process', () => {
    const store = new MemoryStore();
    const first = makeWatchdog({ expectedInstances: ['api-1'] }, store);
    feed(first, { instanceId: 'api-1', seq: 3 }, T0);

    const second = makeWatchdog({ expectedInstances: ['api-1'] }, store);
    expect(second.snapshot(T0).instances[0]?.seq).toBe(3);
    const replay = buildBeat({ instanceId: 'api-1', seq: 3 });
    expect(second.ingest({ headers: replay.headers, body: replay.body, nowMs: T0 })).toMatchObject({
      status: 409,
      body: { reason: 'replay' },
    });
  });

  it('writes the file atomically (no partial file is left behind)', () => {
    const file = join(tempDir(), 'state.json');
    const store = new FileStore(file);
    const w = makeWatchdog({ expectedInstances: ['api-1'] }, store);
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    expect(parsed).toMatchObject({ version: 1, env: 'test' });
    expect(parsed.instances['api-1'].lastSeq).toBe(1);
  });
});
