import { describe, expect, it } from 'vitest';
import {
  GENESIS_PREV_HASH,
  auditEntryHash,
  canonicalAuditPayload,
  genesisHash,
  sha256Hex,
  verifyAuditChain,
  type AuditChainEntry,
  type AuditChainRecord,
} from '../src/lib/audit-chain.js';

/**
 * WCDC F-07 — the hash chain that makes a rewritten or deleted audit row visible.
 *
 * These specs are database-free: they exercise the canonical payload, the hash
 * and the verifier directly. The SQL side of the same contract is checked in
 * `f07-db-least-privilege.test.ts` (field order in `wasit_audit_canonical`).
 */

const BASE: AuditChainEntry = {
  seq: '1',
  prevHash: GENESIS_PREV_HASH,
  id: 'audit-1',
  action: 'AUTH.LOGIN',
  entityType: 'USER',
  entityId: null,
  actorId: 'user-1',
  actorType: 'USER',
  createdAtUs: '2026-01-01T00:00:00.000000Z',
  beforeText: null,
  afterText: '{"a": 1}',
  metadataText: '{"k": "v"}',
  ipAddress: '127.0.0.1',
  userAgent: null,
};

/** Pins the format the SQL trigger must reproduce byte for byte. */
const GOLDEN_CANONICAL =
  'v1|1|0000000000000000000000000000000000000000000000000000000000000000|' +
  '5689fc411674474e30c75be00391d6c22be846358a7dd3baf05c288f66e0864b|' +
  '5d6ed140798f30b5607df8cf6121e6ec83d1fb2c52d326b60693f77ab8eb6b58|' +
  '92b7b421992ef490f3b75898ec0e511f1a5c02422819d89719b20362b023ee4f|' +
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|' +
  'c6c289e49e9c05b2145860387b73bcb18df43fb09a1e4a4a9713c76c88bb541b|' +
  '92b7b421992ef490f3b75898ec0e511f1a5c02422819d89719b20362b023ee4f|' +
  '2026-01-01T00:00:00.000000Z|' +
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|' +
  'f9d86028c6e0d64e225186f96acb69338b2c59764df79162107f5c4bb34d1310|' +
  '4be281edc378f1c5e5eb9c15f9dbf5a80da2977981850f93553d5d70b75f1626|' +
  '12ca17b49af2289436f303e0166030a21e525d266e209267433801a8fd4071a0|' +
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const GOLDEN_ENTRY_HASH = 'f5e34a3d8d1b7f4ffe12dd65bf1b4bbd0b28b4c8995017101e48a6cf717ef0c4';

function buildChain(count: number, genesis: string): AuditChainRecord[] {
  const records: AuditChainRecord[] = [];
  let prev = genesis;
  for (let index = 1; index <= count; index += 1) {
    const entry: AuditChainEntry = {
      ...BASE,
      seq: String(index),
      prevHash: prev,
      id: `audit-${index}`,
      action: `AUTH.LOGIN.${index}`,
    };
    const entryHash = auditEntryHash(entry);
    records.push({
      seq: String(index),
      auditId: entry.id,
      prevHash: prev,
      entryHash,
      entry,
    });
    prev = entryHash;
  }
  return records;
}

const GENESIS = { hash: genesisHash(0) };

describe('F-07 — canonical payload', () => {
  it('produces the pinned v1 layout', () => {
    expect(canonicalAuditPayload(BASE)).toBe(GOLDEN_CANONICAL);
  });

  it('hashes the payload into a 64-hex entry hash', () => {
    expect(auditEntryHash(BASE)).toBe(GOLDEN_ENTRY_HASH);
    expect(GOLDEN_ENTRY_HASH).toMatch(/^[0-9a-f]{64}$/);
  });

  it('binds the genesis anchor to the number of pre-chain rows', () => {
    expect(genesisHash(0)).toMatch(/^[0-9a-f]{64}$/);
    expect(genesisHash(0)).not.toBe(genesisHash(1));
    expect(genesisHash('0')).toBe(genesisHash(0));
  });

  it('changes when any single field changes', () => {
    const mutations: Array<Partial<AuditChainEntry>> = [
      { seq: '2' },
      { prevHash: 'a'.repeat(64) },
      { id: 'audit-2' },
      { action: 'AUTH.LOGOUT' },
      { entityType: 'ORDER' },
      { entityId: 'entity-1' },
      { actorId: 'user-2' },
      { actorType: 'SYSTEM' },
      { createdAtUs: '2026-01-01T00:00:00.000001Z' },
      { beforeText: '{}' },
      { afterText: '{"a": 2}' },
      { metadataText: '{"k": "w"}' },
      { ipAddress: '10.0.0.1' },
      { userAgent: 'agent' },
    ];
    const baseline = auditEntryHash(BASE);
    for (const mutation of mutations) {
      expect(auditEntryHash({ ...BASE, ...mutation })).not.toBe(baseline);
    }
  });

  it('cannot be forged by moving a field boundary', () => {
    // A value carrying the separator must not be able to imitate two fields.
    const crafted = auditEntryHash({ ...BASE, action: 'AUTH.LOGIN|x' });
    const split = auditEntryHash({ ...BASE, action: 'AUTH.LOGIN', entityType: 'x' });
    expect(crafted).not.toBe(split);
  });

  it('hashes null and empty identically, and that is documented behaviour', () => {
    expect(sha256Hex('')).toBe(sha256Hex(''));
    expect(auditEntryHash({ ...BASE, entityId: null })).toBe(
      auditEntryHash({ ...BASE, entityId: '' }),
    );
  });
});

describe('F-07 — chain verification', () => {
  it('accepts an intact chain', () => {
    const records = buildChain(5, GENESIS.hash);
    const verdict = verifyAuditChain(records, GENESIS);
    expect(verdict).toMatchObject({ ok: true, checked: 5, headSeq: '5' });
  });

  it('accepts an empty chain', () => {
    expect(verifyAuditChain([], GENESIS)).toEqual({
      ok: true,
      checked: 0,
      headSeq: null,
      headHash: null,
    });
  });

  it('detects a changed audit field', () => {
    const records = buildChain(3, GENESIS.hash);
    records[1] = {
      ...records[1],
      entry: { ...records[1].entry!, action: 'AUTH.LOGIN.FORGED' },
    };
    const verdict = verifyAuditChain(records, GENESIS);
    expect(verdict).toMatchObject({ ok: false, firstBadSeq: '2', reason: 'entry_hash_mismatch' });
  });

  it('detects a deleted audit row behind a chain entry', () => {
    const records = buildChain(3, GENESIS.hash);
    records[2] = { ...records[2], entry: null };
    const verdict = verifyAuditChain(records, GENESIS);
    expect(verdict).toMatchObject({ ok: false, firstBadSeq: '3', reason: 'missing_audit_row' });
  });

  it('detects a deleted chain entry as a sequence gap', () => {
    const records = buildChain(4, GENESIS.hash);
    const withHole = [records[0], records[2], records[3]];
    const verdict = verifyAuditChain(withHole, GENESIS);
    expect(verdict).toMatchObject({ ok: false, firstBadSeq: '3', reason: 'sequence_gap' });
  });

  it('detects reordered entries', () => {
    const records = buildChain(3, GENESIS.hash);
    const swapped = [records[1], records[0], records[2]];
    const verdict = verifyAuditChain(swapped, GENESIS);
    expect(verdict.ok).toBe(false);
  });

  it('detects a rewritten first entry that does not point at the anchor', () => {
    const records = buildChain(2, GENESIS.hash);
    const forged: AuditChainEntry = { ...records[0].entry!, prevHash: 'b'.repeat(64) };
    const forgedRecords = [
      { ...records[0], prevHash: forged.prevHash, entry: forged, entryHash: auditEntryHash(forged) },
      records[1],
    ];
    const verdict = verifyAuditChain(forgedRecords, GENESIS);
    expect(verdict).toMatchObject({ ok: false, firstBadSeq: '1', reason: 'genesis_mismatch' });
  });

  it('rejects a chain whose entries do not describe their own slot', () => {
    const records = buildChain(2, GENESIS.hash);
    const mismatched = [{ ...records[0], auditId: 'other-id' }, records[1]];
    const verdict = verifyAuditChain(mismatched, GENESIS);
    expect(verdict).toMatchObject({ ok: false, firstBadSeq: '1', reason: 'entry_hash_mismatch' });
  });

  it('verifies the same chain whether read in one pass or in batches', () => {
    const records = buildChain(7, GENESIS.hash);
    const whole = verifyAuditChain(records, GENESIS);
    expect(whole.ok).toBe(true);

    let start: { nextSeq: number; prevHash: string } | undefined;
    let checked = 0;
    for (let offset = 0; offset < records.length; offset += 3) {
      const batch = records.slice(offset, offset + 3);
      const verdict = verifyAuditChain(batch, GENESIS, start);
      expect(verdict.ok).toBe(true);
      checked += batch.length;
      const last = batch[batch.length - 1];
      start = { nextSeq: Number(last.seq) + 1, prevHash: last.entryHash };
    }
    expect(checked).toBe(7);
  });

  it('keeps reporting a break found in a later batch', () => {
    const records = buildChain(6, GENESIS.hash);
    records[4] = { ...records[4], entry: { ...records[4].entry!, metadataText: '{"tampered": true}' } };

    let start: { nextSeq: number; prevHash: string } | undefined;
    let failure: { seq: string; reason: string } | null = null;
    for (let offset = 0; offset < records.length; offset += 3) {
      const batch = records.slice(offset, offset + 3);
      const verdict = verifyAuditChain(batch, GENESIS, start);
      if (!verdict.ok) {
        failure = { seq: verdict.firstBadSeq, reason: verdict.reason };
        break;
      }
      const last = batch[batch.length - 1];
      start = { nextSeq: Number(last.seq) + 1, prevHash: last.entryHash };
    }
    expect(failure).toEqual({ seq: '5', reason: 'entry_hash_mismatch' });
  });
});
