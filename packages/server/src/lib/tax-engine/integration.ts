import { Decimal } from 'decimal.js';
import { toDecimal } from '../money.js';
import type { TaxResolution as LegacyTaxResolution, TaxRule as LegacyTaxRule } from '../tax.js';
import type { CountryTaxProfile, TaxQuery, TaxRule } from './types.js';
import { resolveTaxRule, type ResolutionMode } from './rules-engine.js';

/**
 * Bridge between the GLOBAL TAX ENGINE and the P1 tax abstraction in `lib/tax.ts`.
 *
 * P1 answers "is this obligation decided?" and persists the decision on the
 * order. The engine adds the country study, versioned rules and responsibility.
 * The bridge only exposes rules that are ACTIVE: a verified-but-unapproved rate
 * must never reach an order through this path.
 */
export function toLegacyRule(rule: TaxRule): LegacyTaxRule | null {
  if (rule.status !== 'ACTIVE' || rule.rate === null) return null;
  return {
    taxType: rule.taxType,
    rate: rule.rate,
    priceIncludesTax: rule.priceIncludesTax,
    appliesTo: rule.liability.some((l) => l.actor === 'BUYER') ? 'BUYER' : 'SELLER',
    providerRef: rule.citations[0]?.url ?? null,
  };
}

/**
 * Resolves a tax question against the registry and reports it in the shape P1
 * stores. `DECISION_REQUIRED` is returned for every unresolved case, so an
 * order keeps an honest marker instead of acquiring a guessed rate later.
 */
export function resolveRegistryTax(
  profile: CountryTaxProfile | null,
  query: TaxQuery,
  mode: ResolutionMode = 'commit',
): Pick<LegacyTaxResolution, 'status' | 'countryCode' | 'taxType' | 'rate' | 'appliesTo' | 'providerId'> & {
  ruleId: string | null;
  reason: string | null;
} {
  const resolution = resolveTaxRule(profile, query, { mode });
  if (!resolution.ok) {
    return {
      status: 'DECISION_REQUIRED',
      countryCode: query.countryCode,
      taxType: query.taxType,
      rate: null,
      appliesTo: null,
      providerId: 'wasit-global-tax-engine',
      ruleId: null,
      reason: resolution.code,
    };
  }
  return {
    status: 'PROVIDER_MANAGED',
    countryCode: query.countryCode,
    taxType: query.taxType,
    rate: resolution.rule.rate,
    appliesTo: resolution.rule.liability.some((l) => l.actor === 'BUYER') ? 'BUYER' : 'SELLER',
    providerId: 'wasit-global-tax-engine',
    ruleId: resolution.rule.id,
    reason: null,
  };
}

export interface CommissionTaxSeparation {
  itemsTotal: string;
  commissionTotal: string;
  taxTotal: string;
  /** Configured total commission rate, e.g. "0.04". */
  commissionRate: string;
}

export interface SeparationResult {
  ok: boolean;
  problems: string[];
}

/**
 * Proves that tax and commission are computed on different bases and never
 * compound: commission is a rate on the items total (goods only), and tax is a
 * rate on the taxable base. The engine does not compute commission — it checks
 * the invariant that the caller's numbers already respect.
 */
export function assertCommissionIndependent(input: CommissionTaxSeparation): SeparationResult {
  const problems: string[] = [];
  const items = toDecimal(input.itemsTotal);
  const commission = toDecimal(input.commissionTotal);
  const tax = toDecimal(input.taxTotal);
  const rate = toDecimal(input.commissionRate);

  const expected = items.times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (!commission.minus(expected).abs().lessThanOrEqualTo('0.0001')) {
    problems.push(
      `Commission ${input.commissionTotal} is not ${input.commissionRate} of the items total ${input.itemsTotal} (expected ${expected.toFixed(4)}).`,
    );
  }
  if (commission.greaterThan(items)) {
    problems.push('Commission cannot exceed the items total.');
  }
  if (tax.isNegative()) {
    problems.push('Tax total must not be negative.');
  }
  return { ok: problems.length === 0, problems };
}

/** Commission base for a line: the goods total, never goods + tax. */
export function commissionBase(itemsTotal: string, taxTotal: string, grossTotal: string): string {
  const items = toDecimal(itemsTotal);
  const tax = toDecimal(taxTotal);
  const gross = toDecimal(grossTotal);
  if (!items.plus(tax).minus(gross).abs().lessThanOrEqualTo('0.0001')) {
    throw new Error('Gross total must equal items total plus tax; the commission base cannot be derived.');
  }
  return items.toFixed(4);
}
