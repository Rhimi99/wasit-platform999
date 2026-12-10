import type { TaxRule, TaxRuleStatus } from './types.js';

/**
 * Rule lifecycle. A rule reaches ACTIVE only through an explicit owner decision:
 * the engine never promotes anything on its own, and a source being verified is
 * not the same as the business approving the obligation.
 */
const ALLOWED: Record<TaxRuleStatus, TaxRuleStatus[]> = {
  DRAFT: ['NEEDS_VERIFICATION', 'SUSPENDED', 'EXPIRED'],
  NEEDS_VERIFICATION: ['VERIFIED', 'DRAFT', 'SUSPENDED', 'EXPIRED'],
  VERIFIED: ['APPROVED', 'NEEDS_VERIFICATION', 'SUSPENDED', 'EXPIRED'],
  APPROVED: ['ACTIVE', 'SUSPENDED', 'EXPIRED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED'],
  EXPIRED: [],
};

export class TaxRuleTransitionError extends Error {
  constructor(
    readonly from: TaxRuleStatus,
    readonly to: TaxRuleStatus,
  ) {
    super(`Tax rule cannot move from ${from} to ${to}`);
    this.name = 'TaxRuleTransitionError';
  }
}

export function canTransition(from: TaxRuleStatus, to: TaxRuleStatus): boolean {
  return ALLOWED[from].includes(to);
}

/** Applies a status change, refusing anything the lifecycle does not allow. */
export function transition(rule: TaxRule, to: TaxRuleStatus, at: Date = new Date()): TaxRule {
  if (!canTransition(rule.status, to)) throw new TaxRuleTransitionError(rule.status, to);
  return {
    ...rule,
    status: to,
    // Expiry closes the rule at the moment it stops applying.
    effectiveTo: to === 'EXPIRED' ? (rule.effectiveTo ?? at.toISOString().slice(0, 10)) : rule.effectiveTo,
  };
}

/**
 * Creates the next version of a rule. The successor always starts as DRAFT:
 * re-issuing a rate is a new legal claim that must be verified and approved
 * again, never an in-place edit of something already relied upon.
 */
export function supersede(rule: TaxRule, patch: Partial<Omit<TaxRule, 'id' | 'version' | 'supersedes' | 'status'>>): TaxRule {
  return {
    ...rule,
    ...patch,
    id: `${rule.id}@v${rule.version + 1}`,
    version: rule.version + 1,
    supersedes: rule.id,
    status: 'DRAFT',
    citations: patch.citations ?? rule.citations,
  };
}

/** Whether a rule may be used to compute a committed (billable) amount. */
export function isUsableForCommit(status: TaxRuleStatus): boolean {
  return status === 'ACTIVE';
}

/** Whether a rule may be used for a non-binding preview/estimate. */
export function isUsableForPreview(status: TaxRuleStatus): boolean {
  return status === 'ACTIVE' || status === 'APPROVED' || status === 'VERIFIED';
}
