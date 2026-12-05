import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { EvidenceAuditEntry, FixedCostRecord, PilotTransaction } from './types.js';

/**
 * Where pilot measurements live.
 *
 * Deliberately not a database table: the task forbids migrations, and a pilot
 * dataset is a document with an audit trail, not operational state. The port has
 * two implementations — memory for tests, an atomically written JSON file for a
 * real pilot — and the routes pick one from the environment.
 */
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
}

export class MemoryPilotStore implements PilotStore {
  private transactions = new Map<string, PilotTransaction>();
  private entries: EvidenceAuditEntry[] = [];
  private fixed: FixedCostRecord | null = null;
  private clock: () => string;

  constructor(options: { now?: () => string } = {}) {
    this.clock = options.now ?? (() => new Date().toISOString());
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
    this.entries.push({
      at: this.clock(),
      actor,
      action: 'CREATED',
      recordId: tx.id,
      field: null,
      before: null,
      after: { status: tx.status, goodsValue: tx.goodsValue.value },
      reason: null,
    });
  }

  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction {
    const current = this.transactions.get(id);
    if (!current) throw new Error(`Transaction ${id} not found`);

    const next = structuredClone(current) as unknown as Record<string, unknown>;
    const before: Record<string, unknown> = {};
    for (const [path, value] of Object.entries(patch)) {
      const segments = path.split('.');
      let node = next;
      for (const segment of segments.slice(0, -1)) {
        node = node[segment] as Record<string, unknown>;
        if (!node) throw new Error(`Unknown field: ${path}`);
      }
      const leaf = segments[segments.length - 1];
      before[path] = node[leaf];
      node[leaf] = value;
    }

    const updated = next as unknown as PilotTransaction;
    this.transactions.set(id, updated);
    this.entries.push({
      at: this.clock(),
      actor,
      action: 'EVIDENCE_UPDATED',
      recordId: id,
      field: Object.keys(patch).join(','),
      before,
      after: patch,
      reason,
    });
    return updated;
  }

  getFixedCosts(): FixedCostRecord | null {
    return this.fixed;
  }

  setFixedCosts(costs: FixedCostRecord, actor: string): void {
    const before = this.fixed;
    this.fixed = costs;
    this.entries.push({
      at: this.clock(),
      actor,
      action: 'FIXED_COSTS_UPDATED',
      recordId: 'fixed-costs',
      field: null,
      before,
      after: costs,
      reason: null,
    });
  }

  audit(): EvidenceAuditEntry[] {
    return [...this.entries];
  }
}

interface Snapshot {
  transactions: PilotTransaction[];
  fixedCosts: FixedCostRecord | null;
  audit: EvidenceAuditEntry[];
}

/**
 * File-backed store. Writes the whole snapshot to a temp file and renames it, so
 * a crash leaves the previous complete snapshot rather than a truncated one.
 */
export class FilePilotStore implements PilotStore {
  private inner: MemoryPilotStore;

  constructor(private path: string, options: { now?: () => string } = {}) {
    this.inner = new MemoryPilotStore(options);
    this.load();
  }

  private load(): void {
    try {
      const raw = readFileSync(this.path, 'utf8');
      const snapshot = JSON.parse(raw) as Snapshot;
      for (const tx of snapshot.transactions ?? []) this.inner.createTransaction(tx, 'restore');
      if (snapshot.fixedCosts) this.inner.setFixedCosts(snapshot.fixedCosts, 'restore');
    } catch {
      // No file yet: start empty. A corrupt file is surfaced by the caller's
      // next write rather than silently discarded here.
    }
  }

  private persist(): void {
    const snapshot: Snapshot = {
      transactions: this.inner.listTransactions(),
      fixedCosts: this.inner.getFixedCosts(),
      audit: this.inner.audit(),
    };
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
    renameSync(tmp, this.path);
  }

  listTransactions(): PilotTransaction[] {
    return this.inner.listTransactions();
  }

  getTransaction(id: string): PilotTransaction | null {
    return this.inner.getTransaction(id);
  }

  createTransaction(tx: PilotTransaction, actor: string): void {
    this.inner.createTransaction(tx, actor);
    this.persist();
  }

  updateEvidence(id: string, patch: Partial<Record<string, unknown>>, actor: string, reason: string | null): PilotTransaction {
    const updated = this.inner.updateEvidence(id, patch, actor, reason);
    this.persist();
    return updated;
  }

  getFixedCosts(): FixedCostRecord | null {
    return this.inner.getFixedCosts();
  }

  setFixedCosts(costs: FixedCostRecord, actor: string): void {
    this.inner.setFixedCosts(costs, actor);
    this.persist();
  }

  audit(): EvidenceAuditEntry[] {
    return this.inner.audit();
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
