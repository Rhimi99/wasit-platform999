import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeliveryEngine } from '../src/delivery/engine.js';
import {
  FileDeliveryStore,
  MemoryDeliveryStore,
  type DeliveryStore,
} from '../src/delivery/store.js';
import { FakeClock, FakeProvider, OK, T0, makeIncident, snapshotWith } from './delivery-helpers.js';

const dirs: string[] = [];
function tempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wasit-delivery-'));
  dirs.push(dir);
  return join(dir, 'delivery.json');
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const RETRY = [30_000, 120_000];

describe('Delivery storage — restart and failure', () => {
  it('delivers a pending job after a restart (state survives)', async () => {
    const file = tempFile();
    const clock = new FakeClock(T0);
    const snapshot = snapshotWith([makeIncident()]);

    const first = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [{ ok: false, kind: 'timeout' }]), backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new FileDeliveryStore(file),
    );
    first.sync(snapshot, T0);
    await first.tick(T0);
    expect(first.snapshot(T0).jobs[0]?.status).toBe('RETRY_PENDING');

    // Restart: a new process, a new provider, the same file.
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const second = new DeliveryEngine(
      { primary, backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new FileDeliveryStore(file),
    );
    second.sync(snapshot, T0 + RETRY[0]!);
    await second.tick(T0 + RETRY[0]!);

    expect(primary.calls).toHaveLength(1);
    expect(second.snapshot(T0).jobs[0]).toMatchObject({ status: 'DELIVERED', attemptsOnChannel: 2 });
    expect(second.snapshot(T0).jobs[0]?.incidentId).toBe('inc-1');
  });

  it('re-queues a job that was mid-send when the process died (at-least-once)', async () => {
    const file = tempFile();
    const clock = new FakeClock(T0);
    const snapshot = snapshotWith([makeIncident()]);

    const first = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [OK]), backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new FileDeliveryStore(file),
    );
    first.sync(snapshot, T0);

    // Simulate a crash inside the send: the file still says DELIVERING.
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    raw.jobs[0].status = 'DELIVERING';
    raw.jobs[0].attemptsOnChannel = 1;
    writeFileSync(file, JSON.stringify(raw), 'utf8');

    const primary = new FakeProvider('p1', 'primary', [OK]);
    const second = new DeliveryEngine(
      { primary, backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new FileDeliveryStore(file),
    );
    await second.tick(T0 + 1_000);

    expect(primary.calls).toHaveLength(1);
    expect(second.snapshot(T0).jobs[0]?.status).toBe('DELIVERED');
  });

  it('keeps delivering when the store write fails, and reports the degradation', async () => {
    class FailingStore implements DeliveryStore {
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
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = new DeliveryEngine({ primary, backup: null, retryDelaysMs: RETRY, clock: clock.now }, store);

    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    expect(store.saves).toBeGreaterThan(0);
    expect(primary.calls).toHaveLength(1);
    const monitor = engine.monitorState(T0);
    expect(monitor.storage).toMatchObject({ degraded: true, store: 'failing' });
    expect(monitor.storage.failures).toBeGreaterThan(0);
    // The incident identity is still intact in memory.
    expect(engine.snapshot(T0).jobs[0]?.incidentId).toBe('inc-1');
  });

  it('starts empty on a corrupt file and reports it', () => {
    const file = tempFile();
    writeFileSync(file, '{ broken', 'utf8');
    const engine = new DeliveryEngine(
      { primary: null, backup: null, clock: () => T0 },
      new FileDeliveryStore(file),
    );
    expect(engine.monitorState(T0).storage.corruptedOnLoad).toBe(true);
    expect(engine.snapshot(T0).jobs).toEqual([]);
  });

  it('writes the delivery state atomically and keeps dead letters across a restart', async () => {
    const file = tempFile();
    const clock = new FakeClock(T0);
    const engine = new DeliveryEngine(
      { primary: new FakeProvider('p1', 'primary', [{ ok: false, kind: 'network' }]), backup: null, retryDelaysMs: RETRY, clock: clock.now },
      new FileDeliveryStore(file),
    );
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);
    await engine.tick(T0 + RETRY[0]!);
    await engine.tick(T0 + RETRY[0]! + RETRY[1]!);

    const second = new DeliveryEngine({ primary: null, backup: null, clock: clock.now }, new FileDeliveryStore(file));
    expect(second.deadLetters()).toHaveLength(1);
    expect(second.snapshot(T0).jobs[0]?.status).toBe('DEAD_LETTER');
  });

  it('a memory store keeps state across engine instances in one process', async () => {
    const store = new MemoryDeliveryStore();
    const clock = new FakeClock(T0);
    const first = new DeliveryEngine({ primary: null, backup: null, clock: clock.now }, store);
    first.sync(snapshotWith([makeIncident()]), T0);

    const second = new DeliveryEngine({ primary: null, backup: null, clock: clock.now }, store);
    expect(second.snapshot(T0).jobs).toHaveLength(1);
  });
});
