import { createHash } from 'node:crypto';
import type { TaxRule } from './types.js';

/**
 * Append-only audit trail for tax decisions.
 *
 * Each entry carries the hash of its predecessor, so a rewritten history is
 * detectable without a database. The trail stores the *snapshot* of the rule
 * used for a transaction: a later rate change never rewrites what was applied.
 */
export interface TaxAuditEntry {
  seq: number;
  at: string;
  action:
    | 'RESOLVED'
    | 'CALCULATED'
    | 'REFUSED'
    | 'STATUS_CHANGED'
    | 'VERSION_CREATED'
    | 'REPORT_GENERATED';
  countryCode: string;
  ruleId: string | null;
  transactionRef: string | null;
  detail: Record<string, unknown>;
  previousHash: string;
  hash: string;
}

export interface TaxAuditInput {
  action: TaxAuditEntry['action'];
  countryCode: string;
  ruleId?: string | null;
  transactionRef?: string | null;
  detail?: Record<string, unknown>;
}

export class TaxAuditTrail {
  private readonly entries: TaxAuditEntry[] = [];
  private readonly clock: () => Date;

  constructor(options: { clock?: () => Date } = {}) {
    this.clock = options.clock ?? (() => new Date());
  }

  append(input: TaxAuditInput): TaxAuditEntry {
    const previous = this.entries[this.entries.length - 1];
    const previousHash = previous?.hash ?? 'GENESIS';
    const base = {
      seq: this.entries.length + 1,
      at: this.clock().toISOString(),
      action: input.action,
      countryCode: input.countryCode,
      ruleId: input.ruleId ?? null,
      transactionRef: input.transactionRef ?? null,
      detail: input.detail ?? {},
      previousHash,
    };
    const entry: TaxAuditEntry = { ...base, hash: hashEntry(base) };
    this.entries.push(entry);
    return entry;
  }

  all(): readonly TaxAuditEntry[] {
    return [...this.entries];
  }

  /** Recomputes the chain and reports the first broken link, if any. */
  verify(): { valid: boolean; brokenAt: number | null } {
    let previousHash = 'GENESIS';
    for (const entry of this.entries) {
      const { hash, ...rest } = entry;
      if (rest.previousHash !== previousHash) return { valid: false, brokenAt: entry.seq };
      if (hashEntry(rest) !== hash) return { valid: false, brokenAt: entry.seq };
      previousHash = hash;
    }
    return { valid: true, brokenAt: null };
  }
}

function hashEntry(entry: Omit<TaxAuditEntry, 'hash'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        seq: entry.seq,
        at: entry.at,
        action: entry.action,
        countryCode: entry.countryCode,
        ruleId: entry.ruleId,
        transactionRef: entry.transactionRef,
        detail: entry.detail,
        previousHash: entry.previousHash,
      }),
    )
    .digest('hex');
}

/** Frozen copy of the rule that was applied, stored with the transaction. */
export function ruleSnapshot(rule: TaxRule): Readonly<TaxRule> {
  return Object.freeze({
    ...rule,
    liability: rule.liability.map((l) => Object.freeze({ ...l })),
    citations: rule.citations.map((c) => Object.freeze({ ...c })),
  });
}
