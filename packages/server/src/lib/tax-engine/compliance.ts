import type { CountryTaxProfile, TaxQuery } from './types.js';
import { resolveTaxRule, type ResolveOptions } from './rules-engine.js';
import { calculateTax, type AppliedTax } from './calculation.js';

export type ComplianceSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface ComplianceIssue {
  code: string;
  severity: ComplianceSeverity;
  message: string;
}

export interface ComplianceReport {
  ok: boolean;
  issues: ComplianceIssue[];
  /** Rule the engine would use, when resolution succeeded. */
  ruleId: string | null;
  taxAmount: string | null;
}

export interface ComplianceInput {
  profile: CountryTaxProfile | null | undefined;
  query: TaxQuery;
  base: string;
  currencyCode: string;
  applied?: AppliedTax[];
  options?: ResolveOptions;
}

/**
 * Validates a prospective transaction against the tax registry.
 *
 * Anything that would make the platform apply an amount it cannot defend — an
 * unknown country, an unverified or missing rule, an expired rule, an unresolved
 * conflict, or a second application of the same obligation — is an ERROR and the
 * caller must not complete the transaction.
 */
export function validateTransaction(input: ComplianceInput): ComplianceReport {
  const issues: ComplianceIssue[] = [];
  const { profile } = input;

  if (!profile) {
    return {
      ok: false,
      ruleId: null,
      taxAmount: null,
      issues: [
        {
          code: 'COUNTRY_NOT_COVERED',
          severity: 'ERROR',
          message: `No tax profile is registered for ${input.query.countryCode}; the transaction cannot be taxed.`,
        },
      ],
    };
  }

  const resolution = resolveTaxRule(profile, input.query, input.options);
  if (!resolution.ok) {
    issues.push({ code: resolution.code, severity: 'ERROR', message: resolution.message });
    return { ok: false, ruleId: null, taxAmount: null, issues };
  }

  const rule = resolution.rule;
  if (rule.citations.length === 0) {
    issues.push({
      code: 'NO_CITATION',
      severity: 'ERROR',
      message: `Rule ${rule.id} has no legal citation.`,
    });
  } else if (rule.citations.every((c) => c.confidence !== 'OFFICIAL_VERIFIED')) {
    issues.push({
      code: 'SOURCE_NOT_OFFICIAL',
      severity: 'WARNING',
      message: `Rule ${rule.id} is only backed by non-official sources.`,
    });
  }

  const calc = calculateTax({
    rule,
    base: input.base,
    currencyCode: input.currencyCode,
    marketCurrencyCode: profile.currencyCode,
    applied: input.applied,
  });
  if (!calc.ok) {
    issues.push({ code: calc.code, severity: 'ERROR', message: calc.message });
    return { ok: false, ruleId: rule.id, taxAmount: null, issues };
  }

  if (calc.requiresConversion) {
    issues.push({
      code: 'CURRENCY_CONVERSION_REQUIRED',
      severity: 'WARNING',
      message: `The line is in ${calc.currencyCode} but the market prices in ${profile.currencyCode}; no FX conversion is performed by the engine.`,
    });
  }

  if (profile.eInvoicing.status === 'MANDATORY') {
    issues.push({
      code: 'E_INVOICING_REQUIRED',
      severity: 'INFO',
      message: `A structured e-invoice is required in ${profile.countryCode} (${profile.eInvoicing.model ?? 'model not recorded'}).`,
    });
  }

  return {
    ok: issues.every((i) => i.severity !== 'ERROR'),
    ruleId: rule.id,
    taxAmount: calc.taxAmount,
    issues,
  };
}
