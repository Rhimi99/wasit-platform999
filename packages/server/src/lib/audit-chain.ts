import { createHash } from 'node:crypto';

/**
 * Hash chain over `audit_logs`.
 *
 * Every audit row is appended to `audit_log_chain` by a database trigger, so no
 * application path can write an audit row without extending the chain. The
 * chain row stores only `seq`, `prev_hash`, `entry_hash` and the audit id —
 * never the payload again, and never a secret.
 *
 * The canonical payload below is the single specification. The trigger in
 * `db/migrations/0052_*.sql` builds the same string with `wasit_audit_canonical`;
 * any change to one side must change both, and the golden-vector test in
 * `tests/f07-audit-chain.test.ts` pins the format so a silent divergence fails.
 *
 * Field values are hashed individually so the `|` separator can never be forged
 * from inside a value (a metadata blob containing `|` cannot shift a boundary).
 */

export const CHAIN_VERSION = 'v1';

export interface AuditChainEntry {
  /** `audit_log_chain.seq`, as text (bigint never becomes a lossy number). */
  seq: string;
  prevHash: string;
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  actorType: string;
  /** `to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`. */
  createdAtUs: string;
  /** `before::text` straight from PostgreSQL — never re-serialized in JS. */
  beforeText: string | null;
  afterText: string | null;
  metadataText: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AuditChainRecord {
  seq: string;
  auditId: string;
  prevHash: string;
  entryHash: string;
  /** `null` when the audit row this entry points at no longer exists. */
  entry: AuditChainEntry | null;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function fieldDigest(value: string | null): string {
  return sha256Hex(value ?? '');
}

export function canonicalAuditPayload(entry: AuditChainEntry): string {
  return [
    CHAIN_VERSION,
    entry.seq,
    entry.prevHash,
    fieldDigest(entry.id),
    fieldDigest(entry.action),
    fieldDigest(entry.entityType),
    fieldDigest(entry.entityId),
    fieldDigest(entry.actorId),
    fieldDigest(entry.actorType),
    entry.createdAtUs,
    fieldDigest(entry.beforeText),
    fieldDigest(entry.afterText),
    fieldDigest(entry.metadataText),
    fieldDigest(entry.ipAddress),
    fieldDigest(entry.userAgent),
  ].join('|');
}

export function auditEntryHash(entry: AuditChainEntry): string {
  return sha256Hex(canonicalAuditPayload(entry));
}

/** `wasit-audit-chain-genesis|<legacy rows at migration time>`. */
export function genesisHash(legacyRowCount: number | string): string {
  return sha256Hex(`wasit-audit-chain-genesis|${legacyRowCount}`);
}

export const GENESIS_PREV_HASH = '0'.repeat(64);

export type ChainFailureReason =
  | 'sequence_gap'
  | 'genesis_mismatch'
  | 'missing_audit_row'
  | 'entry_hash_mismatch'
  | 'prev_hash_mismatch';

export type ChainVerification =
  | { ok: true; checked: number; headSeq: string | null; headHash: string | null }
  | {
      ok: false;
      checked: number;
      firstBadSeq: string;
      reason: ChainFailureReason;
      detail: string;
    };

/**
 * Verifies the chain from its first record to the last one supplied.
 *
 * The caller supplies the records in `seq` order; this function recomputes every
 * hash from the audit row itself, so it does not trust the writer. It detects a
 * changed field, a deleted audit row, a deleted chain entry (sequence gap), a
 * reordered pair and a broken link.
 *
 * It cannot detect a rewrite of the whole chain by a role that can also recompute
 * every hash — see `docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md`.
 *
 * `start` continues a verification across batches: pass the sequence number and
 * hash the next record must follow.
 */
export function verifyAuditChain(
  records: readonly AuditChainRecord[],
  genesis: { hash: string } | null,
  start?: { nextSeq: number; prevHash: string },
): ChainVerification {
  let expectedSeq = start?.nextSeq ?? 1;
  let expectedPrev = start?.prevHash ?? genesis?.hash ?? GENESIS_PREV_HASH;
  let checked = 0;
  let head: AuditChainRecord | null = null;

  for (const record of records) {
    const seqNumber = Number(record.seq);
    if (!Number.isSafeInteger(seqNumber) || String(seqNumber) !== record.seq) {
      return fail(checked, record.seq, 'sequence_gap', `seq is not a plain integer: ${record.seq}`);
    }
    if (seqNumber !== expectedSeq) {
      return fail(
        checked,
        record.seq,
        'sequence_gap',
        `expected seq ${expectedSeq}, found ${seqNumber}`,
      );
    }
    if (checked === 0 && !start && genesis && record.prevHash !== genesis.hash) {
      return fail(checked, record.seq, 'genesis_mismatch', 'first entry does not point at the genesis anchor');
    }
    if (record.prevHash !== expectedPrev) {
      return fail(checked, record.seq, 'prev_hash_mismatch', 'prev_hash does not match the previous entry');
    }
    if (!record.entry) {
      return fail(checked, record.seq, 'missing_audit_row', `audit_logs row ${record.auditId} is gone`);
    }
    if (record.entry.id !== record.auditId || record.entry.seq !== record.seq) {
      return fail(checked, record.seq, 'entry_hash_mismatch', 'entry does not describe this chain slot');
    }
    const recomputed = auditEntryHash({ ...record.entry, prevHash: record.prevHash });
    if (recomputed !== record.entryHash) {
      return fail(
        checked,
        record.seq,
        'entry_hash_mismatch',
        `stored hash ${record.entryHash.slice(0, 12)}… != recomputed ${recomputed.slice(0, 12)}…`,
      );
    }
    expectedPrev = record.entryHash;
    expectedSeq += 1;
    checked += 1;
    head = record;
  }

  return { ok: true, checked, headSeq: head?.seq ?? null, headHash: head?.entryHash ?? null };
}

function fail(
  checked: number,
  seq: string,
  reason: ChainFailureReason,
  detail: string,
): ChainVerification {
  return { ok: false, checked, firstBadSeq: seq, reason, detail };
}
