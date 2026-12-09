import type { CountryTaxProfile, TaxRuleStatus } from './types.js';

/**
 * Reporting view of the registry: what each market obliges, and what is still
 * undecided. This is the surface an admin/legal desk reads before opening a
 * market — it is deliberately explicit about gaps instead of filling them.
 */
export interface CountryReportLine {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  taxTypes: string[];
  rules: number;
  byStatus: Record<TaxRuleStatus, number>;
  eInvoicing: CountryTaxProfile['eInvoicing']['status'];
  platformCollectsTax: boolean | null;
  requiresOwnerApproval: boolean;
  /** True when the market has at least one ACTIVE rule that can be used today. */
  computable: boolean;
}

const EMPTY_STATUS: Record<TaxRuleStatus, number> = {
  DRAFT: 0,
  NEEDS_VERIFICATION: 0,
  VERIFIED: 0,
  APPROVED: 0,
  ACTIVE: 0,
  SUSPENDED: 0,
  EXPIRED: 0,
};

export function countryReportLine(profile: CountryTaxProfile): CountryReportLine {
  const byStatus = { ...EMPTY_STATUS };
  for (const rule of profile.rules) byStatus[rule.status] += 1;
  return {
    countryCode: profile.countryCode,
    countryName: profile.name.en,
    currencyCode: profile.currencyCode,
    taxTypes: [...new Set(profile.rules.map((r) => r.taxType))].sort(),
    rules: profile.rules.length,
    byStatus,
    eInvoicing: profile.eInvoicing.status,
    platformCollectsTax: profile.marketplace.platformCollectsTax,
    requiresOwnerApproval: profile.rules.some((r) => r.liability.some((l) => l.requiresOwnerApproval)),
    computable: byStatus.ACTIVE > 0,
  };
}

export function buildReport(profiles: CountryTaxProfile[]): CountryReportLine[] {
  return profiles.map(countryReportLine).sort((a, b) => a.countryCode.localeCompare(b.countryCode));
}

/** Gaps the owner must close before a market can be switched on. */
export function readinessGaps(profile: CountryTaxProfile): string[] {
  const gaps: string[] = [];
  if (profile.authority.confidence !== 'OFFICIAL_VERIFIED') {
    gaps.push('Tax authority page has not been verified against an official source.');
  }
  if (profile.rules.length === 0) gaps.push('No tax rule has been studied for this market.');
  const unverified = profile.rules.filter((r) => r.status === 'NEEDS_VERIFICATION' || r.status === 'DRAFT');
  if (unverified.length > 0) gaps.push(`${unverified.length} rule(s) still need verification.`);
  const noDate = profile.rules.filter((r) => r.effectiveFrom === null);
  if (noDate.length > 0) gaps.push(`${noDate.length} rule(s) have no verified commencement date.`);
  if (profile.eInvoicing.status === 'NEEDS_VERIFICATION') gaps.push('E-invoicing regime is not established.');
  if (profile.marketplace.platformCollectsTax === null) {
    gaps.push('Whether the platform must collect tax has not been decided.');
  }
  if (profile.rules.some((r) => r.liability.some((l) => l.requiresOwnerApproval))) {
    gaps.push('At least one rule would put a collection/remittance duty on WASIT: owner approval required.');
  }
  return gaps;
}
