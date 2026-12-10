import { Decimal } from 'decimal.js';
import { roundMoney, toDecimal } from '../money.js';
import type { TaxRule } from './types.js';

export type CalculationErrorCode =
  | 'RULE_NOT_USABLE'
  | 'RATE_MISSING'
  | 'INVALID_RATE'
  | 'NEGATIVE_BASE'
  | 'DOUBLE_TAXATION'
  | 'CURRENCY_MISSING';

export interface AppliedTax {
  ruleId: string;
  countryCode: string;
  taxType: string;
  scope: string;
}

export interface CalculationInput {
  rule: TaxRule;
  /** Taxable base. Inclusive of tax when the rule says so. */
  base: string;
  currencyCode: string;
  /** Currency of the market the rule belongs to; no FX conversion is performed. */
  marketCurrencyCode: string;
  /** Taxes already applied to this line — the double-taxation guard. */
  applied?: AppliedTax[];
  precision?: number;
}

export interface CalculationSuccess {
  ok: true;
  ruleId: string;
  rate: string;
  currencyCode: string;
  /** Net (tax-exclusive) amount. */
  netAmount: string;
  taxAmount: string;
  grossAmount: string;
  priceIncludesTax: boolean;
  exempt: boolean;
  /** True when the line currency differs from the market currency (FX out of scope). */
  requiresConversion: boolean;
  rounding: { mode: 'HALF_UP'; precision: number };
}

export interface CalculationFailure {
  ok: false;
  code: CalculationErrorCode;
  message: string;
}

export type CalculationResult = CalculationSuccess | CalculationFailure;

/**
 * Computes a tax amount for one rule.
 *
 * The engine never guesses a rate: a rule without one is refused, and a rate
 * expressed as a percentage ("19") instead of a fraction ("0.19") is rejected
 * rather than silently interpreted. Amounts are rounded HALF_UP to the project's
 * money scale so tax never drifts from the ledger's arithmetic.
 */
export function calculateTax(input: CalculationInput): CalculationResult {
  const { rule } = input;
  if (!input.currencyCode) {
    return { ok: false, code: 'CURRENCY_MISSING', message: 'A tax calculation requires an explicit currency.' };
  }
  if (!input.marketCurrencyCode) {
    return { ok: false, code: 'CURRENCY_MISSING', message: 'The market currency is required to flag cross-currency lines.' };
  }
  if (rule.status !== 'ACTIVE' && rule.status !== 'APPROVED' && rule.status !== 'VERIFIED') {
    return {
      ok: false,
      code: 'RULE_NOT_USABLE',
      message: `Rule ${rule.id} is ${rule.status}; only verified rules may produce an amount.`,
    };
  }

  const precision = input.precision ?? 4;
  const base = toDecimal(input.base);
  if (base.isNegative()) {
    return { ok: false, code: 'NEGATIVE_BASE', message: 'The taxable base must not be negative.' };
  }

  const applied = input.applied ?? [];
  const duplicateRule = applied.some((a) => a.ruleId === rule.id);
  const duplicateObligation = applied.some(
    (a) => a.countryCode === rule.countryCode && a.taxType === rule.taxType && a.scope === rule.scope,
  );
  if (duplicateRule || duplicateObligation) {
    return {
      ok: false,
      code: 'DOUBLE_TAXATION',
      message: `Tax ${rule.taxType} for ${rule.countryCode} (${rule.scope}) is already applied to this line.`,
    };
  }

  const round = (value: Decimal) => value.toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toFixed(precision);

  if (rule.category === 'EXEMPT') {
    return {
      ok: true,
      ruleId: rule.id,
      rate: '0',
      currencyCode: input.currencyCode,
      netAmount: round(base),
      taxAmount: round(toDecimal(0)),
      grossAmount: round(base),
      priceIncludesTax: rule.priceIncludesTax,
      exempt: true,
      requiresConversion: input.currencyCode !== input.marketCurrencyCode,
      rounding: { mode: 'HALF_UP', precision },
    };
  }

  if (rule.rate === null) {
    return { ok: false, code: 'RATE_MISSING', message: `Rule ${rule.id} carries no rate.` };
  }
  const rate = toDecimal(rule.rate);
  if (rate.isNegative() || rate.greaterThan(1)) {
    return {
      ok: false,
      code: 'INVALID_RATE',
      message: `Rule ${rule.id} has rate ${rule.rate}; rates must be decimal fractions between 0 and 1.`,
    };
  }

  const tax = rule.priceIncludesTax ? base.minus(base.dividedBy(toDecimal(1).plus(rate))) : base.times(rate);
  const net = rule.priceIncludesTax ? base.minus(tax) : base;
  const gross = rule.priceIncludesTax ? base : base.plus(tax);

  return {
    ok: true,
    ruleId: rule.id,
    rate: rule.rate,
    currencyCode: input.currencyCode,
    netAmount: round(net),
    taxAmount: round(tax),
    grossAmount: round(gross),
    priceIncludesTax: rule.priceIncludesTax,
    exempt: false,
    requiresConversion: input.currencyCode !== input.marketCurrencyCode,
    rounding: { mode: 'HALF_UP', precision },
  };
}

/** Splits a tax-inclusive total into its net and tax parts using the rule's rate. */
export function splitInclusive(total: string, rule: TaxRule): { net: string; tax: string } {
  if (rule.rate === null) throw new Error(`Rule ${rule.id} carries no rate`);
  const rate = toDecimal(rule.rate);
  const gross = toDecimal(total);
  const net = gross.dividedBy(toDecimal(1).plus(rate));
  return { net: roundMoney(net).toFixed(4), tax: roundMoney(gross.minus(net)).toFixed(4) };
}

/** Sums per-line tax results, keeping the currency explicit. */
export function sumTax(lines: Array<{ taxAmount: string; currencyCode: string }>): { total: string; currencyCode: string } {
  if (lines.length === 0) return { total: '0.0000', currencyCode: '' };
  const currencyCode = lines[0].currencyCode;
  const mixed = lines.find((l) => l.currencyCode !== currencyCode);
  if (mixed) throw new Error('Cannot sum tax amounts across currencies');
  const total = lines.reduce((acc, l) => acc.plus(toDecimal(l.taxAmount)), toDecimal(0));
  return { total: roundMoney(total).toFixed(4), currencyCode };
}
