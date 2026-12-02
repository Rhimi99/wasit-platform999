import pg from 'pg';
import '../lib/env.js';
import {
  genesisHash,
  verifyAuditChain,
  type AuditChainRecord,
  type ChainVerification,
} from '../lib/audit-chain.js';

/**
 * Independent verification of the `audit_logs` hash chain (WCDC F-07).
 *
 * Read-only by construction: it issues SELECT statements only, so it can run as
 * `wasit_audit_verifier` — a role that cannot write anything. It recomputes every
 * hash from the audit row itself and does not trust the trigger that wrote the
 * chain.
 *
 * Exit codes: 0 chain intact · 1 chain broken or legacy history changed ·
 * 2 the chain is not installed or the database is unreachable.
 */

const BATCH = 500;

const connectionString =
  process.env.AUDIT_VERIFY_DATABASE_URL ?? process.env.DATABASE_URL ?? '';

interface ChainRow {
  seq: string;
  audit_id: string;
  prev_hash: string;
  entry_hash: string;
  id: string | null;
  action: string | null;
  entity_type: string | null;
  entity_id: string | null;
  actor_id: string | null;
  actor_type: string | null;
  created_at_us: string | null;
  before_text: string | null;
  after_text: string | null;
  metadata_text: string | null;
  ip_address: string | null;
  user_agent: string | null;
}

function toRecord(row: ChainRow): AuditChainRecord {
  const entry =
    row.id === null
      ? null
      : {
          seq: row.seq,
          prevHash: row.prev_hash,
          id: row.id,
          action: row.action ?? '',
          entityType: row.entity_type ?? '',
          entityId: row.entity_id,
          actorId: row.actor_id,
          actorType: row.actor_type ?? '',
          createdAtUs: row.created_at_us ?? '',
          beforeText: row.before_text,
          afterText: row.after_text,
          metadataText: row.metadata_text,
          ipAddress: row.ip_address,
          userAgent: row.user_agent,
        };

  return {
    seq: row.seq,
    auditId: row.audit_id,
    prevHash: row.prev_hash,
    entryHash: row.entry_hash,
    entry,
  };
}

async function main(): Promise<number> {
  if (!connectionString) {
    console.error('verify-audit-chain: set AUDIT_VERIFY_DATABASE_URL or DATABASE_URL.');
    return 2;
  }

  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    const state = await pool.query<{
      genesis_hash: string;
      legacy_row_count: string;
    }>('SELECT genesis_hash, legacy_row_count FROM audit_chain_state WHERE id = 1');

    if (state.rowCount === 0) {
      console.error('verify-audit-chain: no chain anchor — migration 0052 is not applied.');
      return 2;
    }

    const declared = state.rows[0].legacy_row_count;
    const genesis = { hash: state.rows[0].genesis_hash };

    if (genesis.hash !== genesisHash(declared)) {
      console.error(
        `verify-audit-chain: BROKEN — the anchor does not match the recorded legacy count (${declared}).`,
      );
      return 1;
    }

    const unchained = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM audit_logs a
        WHERE NOT EXISTS (SELECT 1 FROM audit_log_chain c WHERE c.audit_id = a.id)`,
    );
    if (unchained.rows[0].count !== declared) {
      console.error(
        `verify-audit-chain: BROKEN — ${declared} pre-chain rows were declared, ${unchained.rows[0].count} remain.`,
      );
      return 1;
    }

    let checked = 0;
    let cursor = '0';
    let start: { nextSeq: number; prevHash: string } | undefined;
    let verdict: ChainVerification = {
      ok: true,
      checked: 0,
      headSeq: null,
      headHash: null,
    };

    for (;;) {
      const batch = await pool.query<ChainRow>(
        `SELECT c.seq::text AS seq,
                c.audit_id,
                c.prev_hash,
                c.entry_hash,
                a.id,
                a.action,
                a.entity_type,
                a.entity_id,
                a.actor_id,
                a.actor_type,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_us,
                a."before"::text AS before_text,
                a."after"::text AS after_text,
                a.metadata::text AS metadata_text,
                a.ip_address,
                a.user_agent
           FROM audit_log_chain c
           LEFT JOIN audit_logs a ON a.id = c.audit_id
          WHERE c.seq > $1::bigint
          ORDER BY c.seq
          LIMIT $2`,
        [cursor, BATCH],
      );

      if (batch.rowCount === 0) break;

      const records = batch.rows.map(toRecord);
      verdict = verifyAuditChain(records, genesis, start);
      if (!verdict.ok) {
        console.error(
          `verify-audit-chain: BROKEN at seq ${verdict.firstBadSeq} (${verdict.reason}) — ${verdict.detail}`,
        );
        return 1;
      }

      checked += records.length;
      const last = records[records.length - 1];
      cursor = last.seq;
      start = { nextSeq: Number(last.seq) + 1, prevHash: last.entryHash };

      if (records.length < BATCH) break;
    }

    console.log('Audit chain verification');
    console.log(`  pre-chain rows anchored : ${declared}`);
    console.log(`  chained entries checked : ${checked}`);
    console.log(`  head                    : seq ${verdict.headSeq ?? '—'} ${verdict.headHash ?? ''}`);
    console.log('  result                  : OK');

    if (checked === 0) {
      console.log('  note                    : the chain is installed and empty — nothing written yet.');
    }

    return 0;
  } catch (error) {
    console.error('verify-audit-chain: cannot verify —', (error as Error).message);
    return 2;
  } finally {
    await pool.end();
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error('verify-audit-chain failed:', error);
    process.exitCode = 2;
  });
