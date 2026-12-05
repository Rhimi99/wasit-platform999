import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import type { EvidenceAuditEntry, FixedCostRecord, PilotTransaction } from './types.js';
import { assertSafePatchPath } from './types.js';

/**
 * Where pilot measurements live.
 *
 * Deliberately not a database table: the task forbids migrations, and a pilot
 * dataset is a document with an audit trail, not operational state. The port has
 * two implementations — memory for tests, an atomically written JSON file for a
 * real pilot — and the routes pick one from the environment.
 */

const GENESIS = '0'.repeat(64);

export interface PilotStore {
  listTransactions(): PilotTransaction[];
  getTransaction(id: string): PilotTransaction | null;
  createTransaction(tx: PilotTransaction, actor: string): void;
  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction;
  getFixedCosts(): FixedCostRecord | null;
  setFixedCosts(costs: FixedCostRecord, actor: string): void;
  audit(): EvidenceAuditEntry[];
  /** Recomputes the hash chain. Returns the first broken position, or null. */
  verifyAudit(): { ok: boolean; brokenAt: number | null };
}

/** Thrown when a store file exists but cannot be understood. Never overwritten. */
export class PilotStoreCorruptError extends Error {
  constructor(public path: string, cause: string) {
    super(`Pilot store at ${path} is unreadable (${cause}). It was left untouched.`);
    this.name = 'PilotStoreCorruptError';
  }
}

function hashEntry(entry: Omit<EvidenceAuditEntry, 'hash'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        entry.seq,
        entry.at,
        entry.actor,
        entry.action,
        entry.recordId,
        entry.field,
        entry.before,
        entry.after,
        entry.reason,
        entry.prevHash,
      ]),
    )
    .digest('hex');
}

export class MemoryPilotStore implements PilotStore {
  protected transactions = new Map<string, PilotTransaction>();
  protected entries: EvidenceAuditEntry[] = [];
  protected fixed: FixedCostRecord | null = null;
  protected clock: () => string;
  private onWrite: (() => void) | null = null;

  constructor(options: { now?: () => string } = {}) {
    this.clock = options.now ?? (() => new Date().toISOString());
  }

  /** Subclass hook: runs after every successful mutation. */
  protected afterMutation(): void {
    this.onWrite?.();
  }

  setWriteHook(hook: (() => void) | null): void {
    this.onWrite = hook;
  }

  private append(entry: Omit<EvidenceAuditEntry, 'seq' | 'prevHash' | 'hash'>): void {
    const previous = this.entries[this.entries.length - 1];
    const base = {
      ...entry,
      seq: (previous?.seq ?? 0) + 1,
      prevHash: previous?.hash ?? GENESIS,
    };
    this.entries.push({ ...base, hash: hashEntry(base) });
  }

  listTransactions(): PilotTransaction[] {
    return [...this.transactions.values()].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }

  getTransaction(id: string): PilotTransaction | null {
    return this.transactions.get(id) ?? null;
  }

  createTransaction(tx: PilotTransaction, actor: string): void {
    if (this.transactions.has(tx.id)) throw new Error(`Transaction ${tx.id} already recorded`);
    this.transactions.set(tx.id, tx);
    this.append({
      at: this.clock(),
      actor,
      action: 'CREATED',
      recordId: tx.id,
      field: null,
      before: null,
      after: { status: tx.status, goodsValue: tx.goodsValue.value, synthetic: tx.synthetic },
      reason: null,
    });
    this.afterMutation();
  }

  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction {
    const current = this.transactions.get(id);
    if (!current) throw new Error(`Transaction ${id} not found`);
    if (Object.keys(patch).length === 0) throw new Error('Patch is empty');

    const next = structuredClone(current) as unknown as Record<string, unknown>;
    const before: Record<string, unknown> = {};
    for (const [path, value] of Object.entries(patch)) {
      assertSafePatchPath(path);
      const segments = path.split('.');
      let node = next;
      for (const segment of segments.slice(0, -1)) {
        const child = node[segment] as Record<string, unknown> | undefined;
        if (!child) throw new Error(`Unknown field: ${path}`);
        node = child;
      }
      const leaf = segments[segments.length - 1];
      if (!(leaf in node)) throw new Error(`Unknown field: ${path}`);
      before[path] = node[leaf];
      node[leaf] = value;
    }

    const updated = next as unknown as PilotTransaction;
    this.transactions.set(id, updated);
    this.append({
      at: this.clock(),
      actor,
      action: 'EVIDENCE_UPDATED',
      recordId: id,
      field: Object.keys(patch).join(','),
      before,
      after: patch,
      reason,
    });
    this.afterMutation();
    return updated;
  }

  getFixedCosts(): FixedCostRecord | null {
    return this.fixed;
  }

  setFixedCosts(costs: FixedCostRecord, actor: string): void {
    const before = this.fixed;
    this.fixed = costs;
    this.append({
      at: this.clock(),
      actor,
      action: 'FIXED_COSTS_UPDATED',
      recordId: 'fixed-costs',
      field: null,
      before,
      after: costs,
      reason: null,
    });
    this.afterMutation();
  }

  audit(): EvidenceAuditEntry[] {
    return [...this.entries];
  }

  verifyAudit(): { ok: boolean; brokenAt: number | null } {
    let previous = GENESIS;
    for (const entry of this.entries) {
      if (entry.prevHash !== previous) return { ok: false, brokenAt: entry.seq };
      const { hash, ...rest } = entry;
      if (hashEntry(rest) !== hash) return { ok: false, brokenAt: entry.seq };
      previous = hash;
    }
    return { ok: true, brokenAt: null };
  }

  /** Restores a snapshot verbatim, without inventing audit entries. */
  restore(snapshot: {
    transactions?: PilotTransaction[];
    fixedCosts?: FixedCostRecord | null;
    audit?: EvidenceAuditEntry[];
  }): void {
    this.transactions.clear();
    this.entries = [];
    this.fixed = null;
    for (const tx of snapshot.transactions ?? []) this.transactions.set(tx.id, tx);
    for (const entry of snapshot.audit ?? []) this.entries.push(entry);
    this.fixed = snapshot.fixedCosts ?? null;
  }
}

interface Snapshot {
  version: 2;
  transactions: PilotTransaction[];
  fixedCosts: FixedCostRecord | null;
  audit: EvidenceAuditEntry[];
}

const LOCK_TIMEOUT_MS = 5_000;
const LOCK_STALE_MS = 30_000;

function sleep(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Busy wait: persist() is synchronous by design and the hold is milliseconds.
  }
}

/**
 * File-backed store.
 *
 * Guarantees:
 *  - a write goes to `<path>.tmp` and is renamed into place, so a crash leaves
 *    the previous complete snapshot rather than a truncated one;
 *  - writers take an exclusive lock file, so two processes never interleave;
 *  - a file that exists but does not parse raises `PilotStoreCorruptError` and
 *    is left untouched — it is never silently replaced with an empty dataset;
 *  - the file is created with mode 0600.
 */
export class FilePilotStore implements PilotStore {
  private inner: MemoryPilotStore;
  private lockPath: string;
  private lockTimeoutMs: number;
  private lockStaleMs: number;

  constructor(
    private path: string,
    options: { now?: () => string; lockTimeoutMs?: number; lockStaleMs?: number } = {},
  ) {
    this.inner = new MemoryPilotStore(options);
    this.lockPath = `${path}.lock`;
    this.lockTimeoutMs = options.lockTimeoutMs ?? LOCK_TIMEOUT_MS;
    this.lockStaleMs = options.lockStaleMs ?? LOCK_STALE_MS;
    this.load();
    this.inner.setWriteHook(() => this.persist());
  }

  private load(): void {
    let raw: string;
    try {
      raw = readFileSync(this.path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return; // first run
      throw new PilotStoreCorruptError(this.path, (err as Error).message);
    }
    if (raw.trim() === '') throw new PilotStoreCorruptError(this.path, 'file is empty');
    try {
      const snapshot = JSON.parse(raw) as Snapshot;
      if (!Array.isArray(snapshot.transactions) || !Array.isArray(snapshot.audit)) {
        throw new Error('missing transactions/audit arrays');
      }
      this.inner.restore(snapshot);
    } catch (err) {
      throw new PilotStoreCorruptError(this.path, (err as Error).message);
    }
    const integrity = this.inner.verifyAudit();
    if (!integrity.ok) {
      throw new PilotStoreCorruptError(this.path, `audit chain broken at entry ${integrity.brokenAt}`);
    }
  }

  private acquireLock(): void {
    const deadline = Date.now() + this.lockTimeoutMs;
    for (;;) {
      try {
        const fd = openSync(this.lockPath, 'wx', 0o600);
        closeSync(fd);
        return;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        try {
          const age = Date.now() - statSync(this.lockPath).mtimeMs;
          if (age > this.lockStaleMs) {
            rmSync(this.lockPath, { force: true });
            continue;
          }
        } catch {
          continue; // lock disappeared between open and stat
        }
        if (Date.now() > deadline) throw new Error(`Pilot store is locked by another writer (${this.lockPath})`);
        sleep(10);
      }
    }
  }

  private persist(): void {
    this.acquireLock();
    try {
      const snapshot: Snapshot = {
        version: 2,
        transactions: this.inner.listTransactions(),
        fixedCosts: this.inner.getFixedCosts(),
        audit: this.inner.audit(),
      };
      mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
      const tmp = `${this.path}.tmp`;
      writeFileSync(tmp, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600 });
      renameSync(tmp, this.path);
    } finally {
      rmSync(this.lockPath, { force: true });
    }
  }

  listTransactions(): PilotTransaction[] {
    return this.inner.listTransactions();
  }

  getTransaction(id: string): PilotTransaction | null {
    return this.inner.getTransaction(id);
  }

  createTransaction(tx: PilotTransaction, actor: string): void {
    this.inner.createTransaction(tx, actor);
  }

  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction {
    return this.inner.updateEvidence(id, patch, actor, reason);
  }

  getFixedCosts(): FixedCostRecord | null {
    return this.inner.getFixedCosts();
  }

  setFixedCosts(costs: FixedCostRecord, actor: string): void {
    this.inner.setFixedCosts(costs, actor);
  }

  audit(): EvidenceAuditEntry[] {
    return this.inner.audit();
  }

  verifyAudit(): { ok: boolean; brokenAt: number | null } {
    return this.inner.verifyAudit();
  }
}

let singleton: PilotStore | null = null;

/**
 * The store the admin routes use. Without `PILOT_DATA_PATH` it stays in memory:
 * a misconfigured environment loses measurements on restart, but never invents
 * a place to write them.
 */
export function resolvePilotStore(): PilotStore {
  if (singleton) return singleton;
  const path = process.env.PILOT_DATA_PATH;
  singleton = path ? new FilePilotStore(path) : new MemoryPilotStore();
  return singleton;
}

/** Test seam: replaces the singleton without touching the environment. */
export function setPilotStore(store: PilotStore | null): void {
  singleton = store;
}
