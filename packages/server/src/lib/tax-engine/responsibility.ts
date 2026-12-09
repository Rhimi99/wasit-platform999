import type { CountryTaxProfile, TaxActor, TaxLiabilitySplit, TaxRule } from './types.js';

/**
 * Tax responsibility resolver.
 *
 * WASIT is an intermediary: it is neither the seller nor the buyer of the goods.
 * The engine therefore reports what the rule says about each party, and it never
 * promotes a platform obligation into an actual collection/remittance flow.
 * Anything that would make WASIT hold or move tax money is surfaced as a
 * decision that requires the owner's explicit approval.
 */
export interface ResponsibilityReport {
  ruleId: string;
  countryCode: string;
  actors: TaxLiabilitySplit[];
  /** The actor that must invoice the tax on the document. */
  invoicingActor: TaxActor | null;
  /** True when the rule would require WASIT itself to collect or remit tax. */
  platformObligation: boolean;
  /** True when carrying out the obligation needs an owner/legal decision. */
  requiresOwnerApproval: boolean;
  /** Plain-language summary suitable for a report or an admin screen. */
  summary: string;
}

const ORDER: TaxActor[] = ['SELLER', 'BUYER', 'PLATFORM', 'IMPORTER', 'EXPORTER'];

export function resolveResponsibility(rule: TaxRule): ResponsibilityReport {
  const actors = [...rule.liability].sort((a, b) => ORDER.indexOf(a.actor) - ORDER.indexOf(b.actor));
  const platform = actors.find((a) => a.actor === 'PLATFORM');
  // The supplier issues the document even when it charges nothing (zero-rated
  // export, exempt supply); only when the seller is absent does the duty move.
  const invoicing =
    actors.find((a) => a.collectsTax) ??
    actors.find((a) => a.actor === 'SELLER') ??
    actors.find((a) => a.owesTax) ??
    null;
  const requiresOwnerApproval = actors.some((a) => a.requiresOwnerApproval);

  return {
    ruleId: rule.id,
    countryCode: rule.countryCode,
    actors,
    invoicingActor: invoicing?.actor ?? null,
    platformObligation: Boolean(platform && (platform.collectsTax || platform.owesTax)),
    requiresOwnerApproval,
    summary: summarize(rule, actors),
  };
}

function summarize(rule: TaxRule, actors: TaxLiabilitySplit[]): string {
  const parts = actors.map((a) => {
    const duties = [
      a.owesTax ? 'owes the tax' : null,
      a.collectsTax ? 'collects it' : null,
      a.reports ? 'reports it' : null,
    ].filter(Boolean);
    return `${a.actor}: ${duties.length > 0 ? duties.join(', ') : 'no direct duty'}`;
  });
  return `${rule.id} — ${parts.join(' | ')}`;
}

/**
 * Guards the intermediary position: a rule that puts a collection duty on the
 * platform cannot be acted on until the owner approves it, whatever its status.
 */
export function assertPlatformMayCollect(rule: TaxRule): { allowed: boolean; reason: string } {
  const report = resolveResponsibility(rule);
  if (!report.platformObligation) {
    return { allowed: true, reason: 'The platform has no collection duty under this rule.' };
  }
  if (report.requiresOwnerApproval) {
    return {
      allowed: false,
      reason: 'This rule would make WASIT collect or remit tax. It requires an explicit owner/legal decision before any execution.',
    };
  }
  return { allowed: true, reason: 'The rule assigns a platform duty that is already approved.' };
}

/** Which party bears the economic cost, independent of who remits it. */
export function economicBearer(profile: CountryTaxProfile, rule: TaxRule): TaxActor {
  const buyer = rule.liability.find((a) => a.actor === 'BUYER');
  if (buyer) return 'BUYER';
  const seller = rule.liability.find((a) => a.actor === 'SELLER');
  if (seller) return 'SELLER';
  return rule.category === 'EXEMPT' ? 'SELLER' : 'BUYER';
}
