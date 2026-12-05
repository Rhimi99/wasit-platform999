import { createHash } from 'node:crypto';
import { MARKET_CODES, type Decision, type MarketCode, type MarketEvaluation } from './types.js';

/**
 * The decision journal.
 *
 * A market-entry decision is a governance act: who decided, when, on which
 * evidence, against which rule version. The journal is hash-chained so a record
 * cannot be edited after the fact without breaking every later link.
 *
 * It is deliberately an in-memory port. Persisting it needs a migration, and
 * this task may not create one; `DecisionStore` is the seam a later, approved
 * task implements against the audit/decision table.
 */

export interface DecisionStore {
  append(record: DecisionRecord): void;
  list(): DecisionRecord[];
}

export interface DecisionRecordInput {
  actorId: string;
  market: MarketCode;
  decision: Decision;
  /** Why, in the decider's own words. Short reasons are refused. */
  reason: string;
  /** Hash of the evaluation the decision relied on. */
  evidenceHash: string;
  rulesVersion: string;
  /** The date the evaluation was run for. */
  evaluatedAt: string;
}

export interface DecisionRecord extends DecisionRecordInput {
  seq: number;
  /** When the decision was recorded (ISO timestamp). */
  recordedAt: string;
  prevHash: string | null;
  hash: string;
}

const MIN_REASON = 20;

function hashOf(payload: string): string {
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Fingerprints the evidence a decision relied on: the rule version, the verdict,
 * the numbers and the sources. Two evaluations that differ in any of them get
 * different hashes, so "we decided on this data" is checkable.
 */
export function evidenceHash(evaluation: MarketEvaluation): string {
  return hashOf(
    JSON.stringify({
      market: evaluation.market,
      evaluatedAt: evaluation.evaluatedAt,
      decision: evaluation.decision,
      rulesVersion: evaluation.rulesVersion,
      tax: {
        standardRuleId: evaluation.tax.standardRuleId,
        standardRate: evaluation.tax.standardRate,
        commissionRuleId: evaluation.tax.commissionRuleId,
        commissionRate: evaluation.tax.commissionRate,
      },
      scenarios: evaluation.scenarios.map((s) => [s.name, s.commission, s.marginPerOrder, s.monthlyMargin]),
      sources: [...evaluation.sources].sort(),
    }),
  );
}

export class DecisionJournal implements DecisionStore {
  private readonly entries: DecisionRecord[] = [];

  append(input: DecisionRecordInput, recordedAt: string = new Date().toISOString()): DecisionRecord {
    if (!input.actorId || input.actorId.trim().length === 0) {
      throw new Error('A decision requires an identified actor.');
    }
    if (!(MARKET_CODES as readonly string[]).includes(input.market)) {
      throw new Error(`Unknown market: ${input.market}`);
    }
    if (!input.reason || input.reason.trim().length < MIN_REASON) {
      throw new Error(`A decision requires a reason of at least ${MIN_REASON} characters.`);
    }
    if (!/^[0-9a-f]{64}$/.test(input.evidenceHash)) {
      throw new Error('A decision requires the hash of the evidence it relied on.');
    }

    const prev = this.entries[this.entries.length - 1] ?? null;
    const seq = this.entries.length + 1;
    const payload = JSON.stringify({
      seq,
      actorId: input.actorId,
      market: input.market,
      decision: input.decision,
      reason: input.reason.trim(),
      evidenceHash: input.evidenceHash,
      rulesVersion: input.rulesVersion,
      evaluatedAt: input.evaluatedAt,
      recordedAt,
      prevHash: prev?.hash ?? null,
    });

    const record: DecisionRecord = {
      ...input,
      reason: input.reason.trim(),
      seq,
      recordedAt,
      prevHash: prev?.hash ?? null,
      hash: hashOf(payload),
    };
    this.entries.push(record);
    return record;
  }

  list(): DecisionRecord[] {
    return [...this.entries];
  }

  /** Recomputes every link. Returns the first broken sequence number, if any. */
  verify(): { ok: boolean; brokenAt: number | null } {
    let prevHash: string | null = null;
    for (const entry of this.entries) {
      const payload = JSON.stringify({
        seq: entry.seq,
        actorId: entry.actorId,
        market: entry.market,
        decision: entry.decision,
        reason: entry.reason,
        evidenceHash: entry.evidenceHash,
        rulesVersion: entry.rulesVersion,
        evaluatedAt: entry.evaluatedAt,
        recordedAt: entry.recordedAt,
        prevHash: entry.prevHash,
      });
      if (entry.prevHash !== prevHash || hashOf(payload) !== entry.hash) {
        return { ok: false, brokenAt: entry.seq };
      }
      prevHash = entry.hash;
    }
    return { ok: true, brokenAt: null };
  }
}

/** One journal per process. The route layer reads and writes this instance. */
export const decisionJournal = new DecisionJournal();
