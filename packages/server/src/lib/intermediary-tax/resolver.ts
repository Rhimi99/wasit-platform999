import { getCountryProfile } from '../tax-engine/registry/index.js';
import { isMarketCode, type MarketCode } from '../market-entry/types.js';
import { INTERMEDIARY_PROFILES } from './profiles.js';
import type { CommissionScenario, CommissionTaxGate, IntermediaryProfile, IntermediaryStatus, CommissionTreatment } from './types.js';

/**
 * Reads the study, and turns it into the one thing the Market Entry Gate needs:
 * a rate it may use, or an explicit "unresolved" that blocks a GO.
 *
 * The modelled scenario is `DOMESTIC_B2C` — the case where the customer cannot
 * self-account and the platform must charge the tax itself. It is the
 * conservative assumption for costing, not a legal conclusion about the market.
 */

export const MODELLED_SCENARIO: CommissionScenario = 'DOMESTIC_B2C';

export function getIntermediaryProfile(code: string): IntermediaryProfile | null {
  if (!isMarketCode(code)) return null;
  return INTERMEDIARY_PROFILES[code] ?? null;
}

export function listIntermediaryProfiles(): IntermediaryProfile[] {
  return Object.values(INTERMEDIARY_PROFILES);
}

/** A question is settled only when it is answered, or proven not to apply. */
export function isSettled(status: IntermediaryStatus): boolean {
  return status === 'VERIFIED' || status === 'NOT_APPLICABLE';
}

export function treatmentFor(profile: IntermediaryProfile, scenario: CommissionScenario): CommissionTreatment | null {
  return profile.treatments.find((t) => t.scenario === scenario) ?? null;
}

/**
 * The rate the gate may cost with. A treatment that names a registry rule
 * inherits that rule's rate, so the two engines cannot drift apart.
 */
export function rateFor(profile: IntermediaryProfile, treatment: CommissionTreatment): string | null {
  // An unsettled treatment never yields a rate, even when one is recorded for
  // context: a number that cannot be relied on must not reach the cost model.
  if (!isSettled(treatment.status)) return null;
  if (treatment.rate !== null) return treatment.rate;
  if (!treatment.registryRuleId) return null;
  const country = getCountryProfile(profile.countryCode);
  const rule = country?.rules.find((r) => r.id === treatment.registryRuleId);
  if (!rule || rule.status !== 'VERIFIED' || !rule.rate) return null;
  return rule.rate;
}

/** The gate's view: status, rate, who is responsible, and what is still open. */
export function commissionTaxGate(code: string): CommissionTaxGate | null {
  const profile = getIntermediaryProfile(code);
  if (!profile) return null;
  const treatment = treatmentFor(profile, MODELLED_SCENARIO);
  if (!treatment) return null;

  const settled = isSettled(treatment.status);
  const rate = settled ? rateFor(profile, treatment) : null;
  const citations = new Set<string>();
  for (const c of treatment.citations) if (c.url) citations.add(c.url);
  for (const c of profile.classification.citations) if (c.url) citations.add(c.url);

  return {
    countryCode: profile.countryCode as MarketCode,
    status: treatment.status,
    rate,
    taxable: treatment.taxable,
    scenario: MODELLED_SCENARIO,
    responsible: {
      registrant: profile.liability.registrant,
      filer: profile.liability.filer,
      payer: profile.liability.payer,
      invoiceIssuer: profile.liability.invoiceIssuer,
    },
    reverseCharge: treatment.reverseCharge,
    openQuestions: [...treatment.openQuestions, ...(profile.registration.status !== 'VERIFIED' ? [profile.registration.notes].filter(Boolean) : [])],
    settled,
    citations: [...citations],
  };
}

/** Counts for the report and the dashboard header. */
export function statusCounts(): Record<IntermediaryStatus, number> {
  return listIntermediaryProfiles().reduce(
    (acc, p) => {
      acc[p.overallStatus] += 1;
      return acc;
    },
    { VERIFIED: 0, NEEDS_VERIFICATION: 0, LEGAL_REVIEW_REQUIRED: 0, NOT_APPLICABLE: 0 } as Record<IntermediaryStatus, number>,
  );
}

/** Markets where a local adviser is required before any entry decision. */
export function marketsNeedingLocalCounsel(): MarketCode[] {
  return listIntermediaryProfiles()
    .filter((p) => p.overallStatus === 'LEGAL_REVIEW_REQUIRED' || p.overallStatus === 'NEEDS_VERIFICATION')
    .map((p) => p.countryCode as MarketCode);
}
