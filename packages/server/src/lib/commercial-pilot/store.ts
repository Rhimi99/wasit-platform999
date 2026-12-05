import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import type { EvidenceAuditEntry, FixedCostRecord, PilotTransaction } from './types.js';
import { assertSafePatchPath, transactionFingerprint } from './types.js';
import type { PilotCase, PilotConditionRecord, PilotParty } from './protocol.js';

/**
 * Where pilot measurements live.
 *
 * Deliberately not a database table: the task forbids migrations, and a pilot
 * dataset is a document with an audit trail, not operational state. The port has
 * two implementations — memory for tests, an atomically written JSON file for a
 * real pilot — and the routes pick one from the environment.
 *
 * Two properties are load-bearing and tested:
 *  - a submission is deduplicated by an explicit idempotency key plus a payload
 *    fingerprint, never by "looks the same";
 *  - a file mutation is a read-modify-write inside an exclusive lock, so two
 *    writers cannot silently overwrite each other's records.
 */

const GENESIS = '0'.repeat(64);

export interface CreateResult {
  transaction: PilotTransaction;
  /** True when this submission was a replay of an already-recorded key. */
  replayed: boolean;
}

export interface PilotStore {
  listTransactions(): PilotTransaction[];
  getTransaction(id: string): PilotTransaction | null;
  /** Returns the stored record, or the existing one for an idempotent replay. */
  createTransaction(tx: PilotTransaction, actor: string): CreateResult;
  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction;
  getFixedCosts(): FixedCostRecord | null;
  setFixedCosts(costs: FixedCostRecord, actor: string): void;
  /** Records a rejected submission in the audit trail. */
  recordConflict(details: {
    recordId: string;
    actor: string;
    key: string;
    existingId: string;
    incomingFingerprint: string;
    existingFingerprint: string;
  }): void;
  /** Protocol cases in flight, so the desk can see a stage before a record exists. */
  listCases(): PilotCase[];
  getCase(id: string): PilotCase | null;
  saveCase(next: PilotCase, previous: PilotCase | null, actor: string): PilotCase;
  listConditions(): PilotConditionRecord[];
  saveCondition(next: PilotConditionRecord, previous: PilotConditionRecord | null, actor: string): PilotConditionRecord;
  listParties(): PilotParty[];
  addParty(party: PilotParty, actor: string): PilotParty;
  audit(): EvidenceAuditEntry[];
  /** Recomputes the hash chain. Returns the first broken position, or null. */
  verifyAudit(): { ok: boolean; brokenAt: number | null };
  /** Monotonic write counter, for proving that a write actually happened. */
  revision(): number;
}

/** Thrown when a store file exists but cannot be understood. Never overwritten. */
export class PilotStoreCorruptError extends Error {
  constructor(public path: string, cause: string) {
    super(`Pilot store at ${path} is unreadable (${cause}). It was left untouched.`);
    this.name = 'PilotStoreCorruptError';
  }
}

/** Thrown when a key is reused for a materially different submission. */
export class IdempotencyConflictError extends Error {
  constructor(
    public key: string,
    public existingId: string,
  ) {
    super(`Idempotency key ${key} was already used for a different submission (${existingId}).`);
    this.name = 'IdempotencyConflictError';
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
  protected cases = new Map<string, PilotCase>();
  protected conditions = new Map<string, PilotConditionRecord>();
  protected parties = new Map<string, PilotParty>();
  protected clock: () => string;
  protected revisionCounter = 0;
  private idempotency = new Map<string, { recordId: string; fingerprint: string }>();

  constructor(options: { now?: () => string } = {}) {
    this.clock = options.now ?? (() => new Date().toISOString());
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

  createTransaction(tx: PilotTransaction, actor: string): CreateResult {
    if (tx.idempotencyKey !== null && !/^[A-Za-z0-9_.:-]{8,128}$/.test(tx.idempotencyKey)) {
      throw new Error('idempotencyKey: must be 8-128 chars of [A-Za-z0-9_.:-]');
    }

    // The key is checked before the id: a replay may arrive with a regenerated
    // id, and it is still the same act.
    if (tx.idempotencyKey) {
      const seen = this.idempotency.get(tx.idempotencyKey);
      if (seen) {
        const fingerprint = transactionFingerprint(tx);
        if (seen.fingerprint === fingerprint) {
          return { transaction: this.transactions.get(seen.recordId)!, replayed: true };
        }
        throw new IdempotencyConflictError(tx.idempotencyKey, seen.recordId);
      }
    }

    if (this.transactions.has(tx.id)) throw new Error(`Transaction ${tx.id} already recorded`);

    this.transactions.set(tx.id, tx);
    if (tx.idempotencyKey) {
      this.idempotency.set(tx.idempotencyKey, { recordId: tx.id, fingerprint: transactionFingerprint(tx) });
    }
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
    this.revisionCounter += 1;
    return { transaction: tx, replayed: false };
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
    this.revisionCounter += 1;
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
    this.revisionCounter += 1;
  }

  recordConflict(details: {
    recordId: string;
    actor: string;
    key: string;
    existingId: string;
    incomingFingerprint: string;
    existingFingerprint: string;
  }): void {
    this.append({
      at: this.clock(),
      actor: details.actor,
      action: 'IDEMPOTENCY_CONFLICT',
      recordId: details.recordId,
      field: 'idempotencyKey',
      before: { key: details.key, existingId: details.existingId, fingerprint: details.existingFingerprint },
      after: { key: details.key, fingerprint: details.incomingFingerprint },
      reason: 'The same idempotency key arrived with a different payload.',
    });
    this.revisionCounter += 1;
  }

  listCases(): PilotCase[] {
    return [...this.cases.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  getCase(id: string): PilotCase | null {
    return this.cases.get(id) ?? null;
  }

  saveCase(next: PilotCase, previous: PilotCase | null, actor: string): PilotCase {
    this.cases.set(next.id, next);
    this.append({
      at: this.clock(),
      actor,
      action: 'CASE_UPDATED',
      recordId: next.id,
      field: 'stage',
      before: { stage: previous?.stage ?? null, closedAs: previous?.closedAs ?? null },
      after: { stage: next.stage, closedAs: next.closedAs },
      reason: previous === null ? 'case opened' : `${previous.stage} → ${next.stage}`,
    });
    this.revisionCounter += 1;
    return next;
  }

  listConditions(): PilotConditionRecord[] {
    return [...this.conditions.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  saveCondition(next: PilotConditionRecord, previous: PilotConditionRecord | null, actor: string): PilotConditionRecord {
    this.conditions.set(next.code, next);
    this.append({
      at: this.clock(),
      actor,
      action: 'CONDITION_UPDATED',
      recordId: next.code,
      field: 'status',
      before: previous ? { status: previous.status, evidence: previous.evidence.length } : null,
      after: { status: next.status, evidence: next.evidence.length },
      reason: next.reason,
    });
    this.revisionCounter += 1;
    return next;
  }

  listParties(): PilotParty[] {
    return [...this.parties.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  addParty(party: PilotParty, actor: string): PilotParty {
    const previous = this.parties.get(party.id) ?? null;
    this.parties.set(party.id, party);
    this.append({
      at: this.clock(),
      actor,
      action: 'PARTY_REGISTERED',
      recordId: party.id,
      field: 'eligibility',
      before: previous ? { eligible: previous.eligible, verification: previous.verification } : null,
      after: { kind: party.kind, role: party.role, channel: party.channel, eligible: party.eligible },
      reason: null,
    });
    this.revisionCounter += 1;
    return party;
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

  revision(): number {
    return this.revisionCounter;
  }

  /** Restores a snapshot verbatim, without inventing audit entries. */
  restore(snapshot: {
    transactions?: PilotTransaction[];
    fixedCosts?: FixedCostRecord | null;
    audit?: EvidenceAuditEntry[];
    revision?: number;
    cases?: PilotCase[];
    conditions?: PilotConditionRecord[];
    parties?: PilotParty[];
  }): void {
    this.transactions.clear();
    this.entries = [];
    this.fixed = null;
    this.idempotency.clear();
    this.cases.clear();
    this.conditions.clear();
    this.parties.clear();
    for (const c of snapshot.cases ?? []) this.cases.set(c.id, c);
    for (const c of snapshot.conditions ?? []) this.conditions.set(c.code, c);
    for (const p of snapshot.parties ?? []) this.parties.set(p.id, p);
    for (const tx of snapshot.transactions ?? []) {
      this.transactions.set(tx.id, tx);
      if (tx.idempotencyKey) {
        this.idempotency.set(tx.idempotencyKey, { recordId: tx.id, fingerprint: transactionFingerprint(tx) });
      }
    }
    for (const entry of snapshot.audit ?? []) this.entries.push(entry);
    this.fixed = snapshot.fixedCosts ?? null;
    this.revisionCounter = snapshot.revision ?? 0;
  }
}

interface Snapshot {
  version: 4;
  revision: number;
  transactions: PilotTransaction[];
  fixedCosts: FixedCostRecord | null;
  audit: EvidenceAuditEntry[];
  cases: PilotCase[];
  conditions: PilotConditionRecord[];
  parties: PilotParty[];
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
 * Every mutation runs as: acquire lock → re-read the file → apply → write →
 * release. The re-read is what prevents last-writer-wins: a writer that loaded
 * the file ten seconds ago still sees the other writer's record before it
 * computes its own snapshot.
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
    this.reload();
  }

  private reload(): void {
    let raw: string;
    try {
      raw = readFileSync(this.path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        this.inner.restore({});
        return;
      }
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

  private writeSnapshot(): void {
    const snapshot: Snapshot = {
      version: 4,
      revision: this.inner.revision(),
      transactions: this.inner.listTransactions(),
      fixedCosts: this.inner.getFixedCosts(),
      audit: this.inner.audit(),
      cases: this.inner.listCases(),
      conditions: this.inner.listConditions(),
      parties: this.inner.listParties(),
    };
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, this.path);
  }

  /** Read-modify-write under an exclusive lock. */
  private transact<T>(fn: () => { value: T; changed: boolean }): T {
    this.acquireLock();
    try {
      this.reload();
      const { value, changed } = fn();
      if (changed) this.writeSnapshot();
      return value;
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

  createTransaction(tx: PilotTransaction, actor: string): CreateResult {
    return this.transact(() => {
      const result = this.inner.createTransaction(tx, actor);
      return { value: result, changed: !result.replayed };
    });
  }

  updateEvidence(
    id: string,
    patch: Partial<Record<string, unknown>>,
    actor: string,
    reason: string | null,
  ): PilotTransaction {
    return this.transact(() => ({ value: this.inner.updateEvidence(id, patch, actor, reason), changed: true }));
  }

  getFixedCosts(): FixedCostRecord | null {
    return this.inner.getFixedCosts();
  }

  setFixedCosts(costs: FixedCostRecord, actor: string): void {
    this.transact(() => {
      this.inner.setFixedCosts(costs, actor);
      return { value: undefined, changed: true };
    });
  }

  recordConflict(details: {
    recordId: string;
    actor: string;
    key: string;
    existingId: string;
    incomingFingerprint: string;
    existingFingerprint: string;
  }): void {
    this.transact(() => {
      this.inner.recordConflict(details);
      return { value: undefined, changed: true };
    });
  }

  listCases(): PilotCase[] {
    return this.inner.listCases();
  }

  getCase(id: string): PilotCase | null {
    return this.inner.getCase(id);
  }

  saveCase(next: PilotCase, previous: PilotCase | null, actor: string): PilotCase {
    return this.transact(() => ({ value: this.inner.saveCase(next, previous, actor), changed: true }));
  }

  listConditions(): PilotConditionRecord[] {
    return this.inner.listConditions();
  }

  saveCondition(next: PilotConditionRecord, previous: PilotConditionRecord | null, actor: string): PilotConditionRecord {
    return this.transact(() => ({ value: this.inner.saveCondition(next, previous, actor), changed: true }));
  }

  listParties(): PilotParty[] {
    return this.inner.listParties();
  }

  addParty(party: PilotParty, actor: string): PilotParty {
    return this.transact(() => ({ value: this.inner.addParty(party, actor), changed: true }));
  }

  audit(): EvidenceAuditEntry[] {
    return this.inner.audit();
  }

  verifyAudit(): { ok: boolean; brokenAt: number | null } {
    return this.inner.verifyAudit();
  }

  revision(): number {
    return this.inner.revision();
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
