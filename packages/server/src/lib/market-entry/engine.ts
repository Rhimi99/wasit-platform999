import Decimal from 'decimal.js';
import type { CountryTaxProfile, TaxRule } from '../tax-engine/types.js';
import { commissionTaxGate } from '../intermediary-tax/resolver.js';
import type { CommissionTaxGate } from '../intermediary-tax/types.js';
import {
  DEFAULT_STRESS,
  MANDATORY_INPUTS,
  type CommissionPolicy,
  type Decision,
  type DecisionBlocker,
  type MarketCode,
  type MarketEntryInput,
  type MarketEvaluation,
  type ScenarioName,
  type ScenarioResult,
  type TaxEvidence,
} from './types.js';

/**
 * WASIT TAX & MARKET ENTRY GATE — the arithmetic and the verdict.
 *
 * Two rules shape everything here:
 *   1. A tax line is only produced by a rule the registry marks VERIFIED and
 *      whose commencement date has passed. NEEDS_VERIFICATION and EXPIRED rules
 *      produce nothing, and their presence is a blocker, not a default.
 *   2. The commission is computed from the goods value alone. Tax never enters
 *      its base, so a market with a 25% VAT and a market with 5% earn the same
 *      commission on the same basket.
 */

const D = (v: Decimal.Value): Decimal => new Decimal(v);
const money = (v: Decimal): string => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
const rate = (v: Decimal): string => v.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6);

/** A rate must be a fraction in [0,1]. A caller that passes 20 instead of 0.20 is stopped. */
export function assertRate(value: string, label: string): Decimal {
  const d = D(value);
  if (!d.isFinite() || d.isNegative() || d.gt(1)) {
    throw new Error(`${label} must be a decimal fraction in [0,1]; received ${value}`);
  }
  return d;
}

/** The commission rate is the sum of the two sides of the approved policy. */
export function commissionRate(policy: CommissionPolicy): Decimal {
  return assertRate(policy.sellerRate, 'commission.sellerRate').plus(
    assertRate(policy.buyerRate, 'commission.buyerRate'),
  );
}

function usableAt(rule: TaxRule, at: string): boolean {
  if (rule.status !== 'VERIFIED') return false;
  if (!rule.effectiveFrom) return false;
  if (rule.effectiveFrom > at) return false;
  if (rule.effectiveTo && rule.effectiveTo < at) return false;
  return true;
}

const TAX_TYPES = new Set(['VAT', 'GST', 'SALES_TAX', 'CONSUMPTION_TAX']);

/**
 * Reads the registry for one market. Nothing is inferred: a rule that is not
 * VERIFIED and dated is reported as unusable, with its id, so the reason a
 * market cannot be GO is visible in the output.
 */
export function buildTaxEvidence(profile: CountryTaxProfile, at: string): TaxEvidence {
  const rules = profile.rules;
  const standard = rules.find(
    (r) => r.category === 'STANDARD' && TAX_TYPES.has(r.regime) && usableAt(r, at),
  );
  const commissionRule = rules.find(
    (r) => r.id.endsWith('-PLATFORM-COMMISSION') && usableAt(r, at),
  );
  const expired = rules.filter((r) => r.status === 'EXPIRED' || (r.effectiveTo !== null && r.effectiveTo < at));
  const unusable = rules.filter((r) => !usableAt(r, at) && !expired.includes(r));

  const gate = commissionTaxGate(profile.countryCode);
  const citations = new Set<string>();
  for (const rule of rules) {
    for (const c of rule.citations) if (c.url) citations.add(c.url);
  }
  for (const c of profile.eInvoicing.citations) if (c.url) citations.add(c.url);

  const notes: string[] = [];
  if (!standard) {
    notes.push('No VERIFIED standard-rate rule is in force at the evaluation date.');
  }
  if (expired.length > 0) {
    notes.push(`Expired rules ignored: ${expired.map((r) => r.id).join(', ')}.`);
  }
  if (unusable.length > 0) {
    notes.push(`Unverified rules ignored: ${unusable.map((r) => r.id).join(', ')}.`);
  }

  return {
    countryCode: profile.countryCode as MarketCode,
    standardRate: standard?.rate ?? null,
    standardRuleId: standard?.id ?? null,
    standardEffectiveFrom: standard?.effectiveFrom ?? null,
    commissionRuleId: commissionRule?.id ?? null,
    commissionRate: commissionRule?.rate ?? null,
    verifiedRules: rules.filter((r) => r.status === 'VERIFIED').length,
    needsVerificationRules: rules.filter((r) => r.status === 'NEEDS_VERIFICATION').length,
    expiredRules: expired.map((r) => r.id),
    unusableRules: unusable.map((r) => r.id),
    eInvoicing: profile.eInvoicing.status,
    commissionTaxStatus: gate?.status ?? 'NO_STUDY',
    commissionTaxRate: gate?.rate ?? null,
    commissionTaxSettled: gate?.settled ?? false,
    commissionTaxResponsible: gate
      ? { registrant: gate.responsible.registrant, filer: gate.responsible.filer, payer: gate.responsible.payer }
      : null,
    marketplaceCollectsTax: profile.marketplace.platformCollectsTax,
    withholdingApplies: profile.withholding.applies,
    citations: [...citations],
    notes,
  };
}

/** The commission tax rate: a VERIFIED registry rule first, then a sourced analyst value. */
export function resolveCommissionTax(
  tax: TaxEvidence,
  input: MarketEntryInput,
): { rate: Decimal; source: string } | null {
  const gate = commissionTaxGate(tax.countryCode);
  if (gate?.settled && gate.rate !== null) {
    return { rate: assertRate(gate.rate, 'commission tax'), source: `intermediary-tax:${tax.countryCode}:${gate.status}` };
  }
  if (tax.commissionRuleId && tax.commissionRate) {
    return { rate: assertRate(tax.commissionRate, 'commission tax'), source: `registry:${tax.commissionRuleId}` };
  }
  const supplied = input.commissionTax;
  if (supplied.value && supplied.confidence === 'OFFICIAL' && supplied.source) {
    if (supplied.value.treatment === 'EXEMPT' || supplied.value.treatment === 'OUT_OF_SCOPE') {
      return { rate: D(0), source: supplied.source };
    }
    return { rate: assertRate(supplied.value.rate, 'commission tax'), source: supplied.source };
  }
  return null;
}

function costMultiplier(name: ScenarioName, stress: { aovDown: string; volumeDown: string; costUp: string }): Decimal {
  const up = assertRate(stress.costUp, 'stress.costUp');
  if (name === 'conservative') return D(1).plus(up);
  if (name === 'optimistic') return D(1).minus(up);
  return D(1);
}

/**
 * One scenario. `fixed` costs are spread over the scenario's order count so the
 * per-order margin is comparable across scenarios.
 */
export function computeScenario(
  name: ScenarioName,
  input: MarketEntryInput,
  tax: TaxEvidence,
  policy: CommissionPolicy,
  commissionTaxRate: Decimal,
): ScenarioResult {
  const stress = input.stress ?? DEFAULT_STRESS;
  const aov = D(input.averageOrderValue.value!);
  const orders = D(input.monthlyOrders.value!);
  const ordersInScenario =
    name === 'conservative'
      ? orders.mul(D(1).minus(assertRate(stress.volumeDown, 'stress.volumeDown')))
      : name === 'optimistic'
        ? orders.mul(D(1).plus(assertRate(stress.volumeDown, 'stress.volumeDown')))
        : orders;
  const aovInScenario =
    name === 'conservative'
      ? aov.mul(D(1).minus(assertRate(stress.aovDown, 'stress.aovDown')))
      : name === 'optimistic'
        ? aov.mul(D(1).plus(assertRate(stress.aovDown, 'stress.aovDown')))
        : aov;

  const multiplier = costMultiplier(name, stress);
  const safeOrders = ordersInScenario.lte(0) ? D(1) : ordersInScenario;

  const commission = aovInScenario.mul(commissionRate(policy));
  const goodsTax = tax.standardRate ? aovInScenario.mul(assertRate(tax.standardRate, 'standard rate')) : D(0);
  const commissionTax = commission.mul(commissionTaxRate);

  const feeRate = input.paymentFeeRate.value ? assertRate(input.paymentFeeRate.value, 'paymentFeeRate') : D(0);
  const fixedFee = input.paymentFixedFee.value ? D(input.paymentFixedFee.value) : D(0);
  const fxRate = input.fxSpreadRate.value ? assertRate(input.fxSpreadRate.value, 'fxSpreadRate') : D(0);
  const dutyRate = input.customsDutyRate.value ? assertRate(input.customsDutyRate.value, 'customsDutyRate') : D(0);

  const paymentFee = aovInScenario.plus(commission).mul(feeRate).plus(fixedFee).mul(multiplier);
  const fxCost = aovInScenario.plus(commission).mul(fxRate).mul(multiplier);
  const customsDuty = aovInScenario.mul(dutyRate);
  const compliancePerOrder = input.complianceCostPerOrder.value ? D(input.complianceCostPerOrder.value) : D(0);
  const complianceMonthly = input.complianceCostMonthly.value ? D(input.complianceCostMonthly.value) : D(0);
  const operatingMonthly = input.operatingCostMonthly.value ? D(input.operatingCostMonthly.value) : D(0);
  const complianceCost = compliancePerOrder.plus(complianceMonthly.div(safeOrders)).mul(multiplier);
  const operatingCost = operatingMonthly.div(safeOrders).mul(multiplier);

  const absorbedDuty = input.platformAbsorbsCustoms ? customsDuty : D(0);
  const variableCost = commissionTax.plus(paymentFee).plus(fxCost).plus(absorbedDuty).plus(complianceCost).plus(operatingCost);
  const marginPerOrder = commission.minus(variableCost);
  const marginRate = commission.isZero() ? D(0) : marginPerOrder.div(commission);
  const monthlyMargin = marginPerOrder.mul(ordersInScenario);
  const fixedMonthly = complianceMonthly.plus(operatingMonthly);
  const breakEvenOrders = marginPerOrder.gt(0)
    ? Math.ceil(fixedMonthly.div(marginPerOrder).toNumber())
    : null;

  return {
    name,
    monthlyOrders: ordersInScenario.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    averageOrderValue: money(aovInScenario),
    commission: money(commission),
    goodsTax: money(goodsTax),
    commissionTax: money(commissionTax),
    paymentFee: money(paymentFee),
    fxCost: money(fxCost),
    customsDuty: money(customsDuty),
    complianceCost: money(complianceCost),
    operatingCost: money(operatingCost),
    marginPerOrder: money(marginPerOrder),
    marginRate: rate(marginRate),
    monthlyMargin: money(monthlyMargin),
    breakEvenOrders,
  };
}

const INPUT_LABELS: Record<string, string> = {
  averageOrderValue: 'average order value',
  monthlyOrders: 'monthly order volume',
  paymentFeeRate: 'payment provider fee',
  fxSpreadRate: 'FX spread',
  complianceCostMonthly: 'monthly compliance cost',
  operatingCostMonthly: 'monthly operating cost',
};

/**
 * The verdict. Order matters: a legal prohibition outranks economics, and a
 * missing number outranks a positive margin — a GO built on a guess is worse
 * than a REVIEW.
 */
export function decide(input: MarketEntryInput, tax: TaxEvidence, scenarios: ScenarioResult[]): DecisionBlocker[] {
  const blockers: DecisionBlocker[] = [];

  for (const b of input.legalBlockers) {
    blockers.push({
      code: `LEGAL_${b.code}`,
      category: 'LEGAL',
      message: b.message,
    });
  }

  if (!tax.standardRate) {
    blockers.push({
      code: 'TAX_NO_VERIFIED_STANDARD_RATE',
      category: 'TAX',
      message: 'No VERIFIED standard-rate rule is in force, so the tax on the goods cannot be computed.',
    });
  }

  if (input.compliancePrograms.value === null) {
    blockers.push({
      code: 'COMPLIANCE_PROGRAMS_UNKNOWN',
      category: 'COMPLIANCE',
      message: 'The compliance obligations of this market have not been established.',
    });
  }

  if (input.paymentProviders.value === null) {
    blockers.push({
      code: 'PAYMENT_PROVIDERS_UNKNOWN',
      category: 'DATA',
      message: 'No licensed payment provider has been confirmed for this market.',
    });
  }

  for (const key of MANDATORY_INPUTS) {
    const field = input[key as keyof MarketEntryInput];
    const known = typeof field === 'object' && field !== null && 'value' in field && (field as { value: unknown }).value !== null;
    if (!known) {
      blockers.push({
        code: `DATA_MISSING_${key}`,
        category: 'DATA',
        message: `Missing mandatory input: ${INPUT_LABELS[key] ?? key}.`,
      });
    }
  }

  const base = scenarios.find((s) => s.name === 'base');
  const conservative = scenarios.find((s) => s.name === 'conservative');
  const complete = blockers.length === 0;

  if (base && D(base.marginPerOrder).lte(0)) {
    blockers.push({
      code: complete ? 'ECONOMIC_NEGATIVE_MARGIN' : 'ECONOMIC_MARGIN_UNPROVEN',
      category: 'ECONOMIC',
      message: complete
        ? 'The base scenario loses money on every order.'
        : 'The base scenario shows no margin, and the inputs behind it are incomplete.',
    });
  }

  if (complete && conservative && D(conservative.marginPerOrder).lte(0)) {
    blockers.push({
      code: 'ECONOMIC_NEGATIVE_MARGIN_CONSERVATIVE',
      category: 'ECONOMIC',
      message: 'The conservative scenario loses money, so the market is not viable under stress.',
    });
  }

  return blockers;
}

/** Turns blockers into the single verdict. */
export function verdict(blockers: DecisionBlocker[]): Decision {
  if (blockers.some((b) => b.category === 'LEGAL')) return 'NO-GO';
  if (blockers.some((b) => b.code === 'ECONOMIC_NEGATIVE_MARGIN_CONSERVATIVE')) return 'NO-GO';
  if (blockers.some((b) => b.code === 'ECONOMICS_NEGATIVE_PROFIT_EVIDENCED')) return 'NO-GO';
  if (blockers.some((b) => b.code === 'ECONOMIC_NEGATIVE_MARGIN')) return 'NO-GO';
  if (blockers.length > 0) return 'REVIEW';
  return 'GO';
}

function headlineFor(decision: Decision, blockers: DecisionBlocker[]): string {
  if (decision === 'GO') return 'All mandatory evidence is present and the conservative scenario stays profitable.';
  if (decision === 'NO-GO') {
    const first = blockers.find((b) => b.category === 'LEGAL') ?? blockers[0];
    return `Blocked: ${first.message}`;
  }
  const count = blockers.length;
  return `Review required: ${count} open item${count === 1 ? '' : 's'} before this market can be approved.`;
}

/** The single entry point: one market, one date, one verdict. */
export interface EconomicSummary {
  basis: 'EVIDENCE' | 'HYPOTHESIS' | 'INSUFFICIENT';
  dataQuality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';
  currencyCode: string;
  base: { totalRevenue: string; netProfit: string; marginRate: string; breakEvenOrders: number | null; ceilingMarginRate: string } | null;
  conservativeNetProfit: string | null;
  caveats: string[];
}

export function evaluateMarket(
  profile: CountryTaxProfile,
  input: MarketEntryInput,
  at: string,
  commissionPolicy: CommissionPolicy,
  economics?: EconomicSummary | null,
): MarketEvaluation {
  const tax = buildTaxEvidence(profile, at);
  const commissionTax = resolveCommissionTax(tax, input);
  const gate: CommissionTaxGate | null = commissionTaxGate(profile.countryCode);
  const stress = input.stress ?? DEFAULT_STRESS;

  const canCompute =
    tax.standardRate !== null &&
    input.averageOrderValue.value !== null &&
    input.monthlyOrders.value !== null;

  const scenarios: ScenarioResult[] = canCompute && commissionTax
    ? (['conservative', 'base', 'optimistic'] as const).map((name) =>
        computeScenario(name, input, tax, commissionPolicy, commissionTax.rate),
      )
    : [];

  const blockers = decide(input, tax, scenarios);
  if (!commissionTax) {
    blockers.push(
      gate
        ? {
            code: 'TAX_COMMISSION_TREATMENT_UNRESOLVED',
            category: 'TAX',
            message: `The commission-tax position is ${gate.status}: the rate cannot be used until it is settled.`,
          }
        : {
            code: 'TAX_COMMISSION_TREATMENT_UNKNOWN',
            category: 'TAX',
            message: 'How VAT treats the WASIT commission is not established for this market.',
          },
    );
  }

  if (economics) {
    if (economics.basis === 'INSUFFICIENT' || !economics.base) {
      blockers.push({
        code: 'ECONOMICS_NOT_COMPUTABLE',
        category: 'ECONOMIC',
        message: 'The economics cannot be computed: mandatory inputs are missing.',
      });
    } else if (economics.basis === 'HYPOTHESIS') {
      blockers.push({
        code: 'ECONOMICS_ILLUSTRATIVE_ONLY',
        category: 'ECONOMIC',
        message: 'The economics rest on the WASIT hypothesis pack, not on measured market data.',
      });
    } else if (D(economics.base.netProfit).lte(0)) {
      blockers.push({
        code: 'ECONOMICS_NEGATIVE_PROFIT_EVIDENCED',
        category: 'ECONOMIC',
        message: `The base scenario loses ${economics.base.netProfit} ${economics.currencyCode} per month on evidenced inputs.`,
      });
    } else if (economics.conservativeNetProfit !== null && D(economics.conservativeNetProfit).lte(0)) {
      blockers.push({
        code: 'ECONOMICS_STRESS_NEGATIVE',
        category: 'ECONOMIC',
        message: `Profitable at base but the conservative scenario loses ${economics.conservativeNetProfit} ${economics.currencyCode}.`,
      });
    }
  }

  const decision = verdict(blockers);
  const missingInputs = MANDATORY_INPUTS.filter((k) => {
    const field = input[k as keyof MarketEntryInput] as { value: unknown } | undefined;
    return !field || field.value === null;
  });

  const sources = new Set<string>(tax.citations);
  for (const url of gate?.citations ?? []) sources.add(url);
  for (const value of Object.values(input)) {
    if (value && typeof value === 'object' && 'source' in value) {
      const s = (value as { source: string | null }).source;
      if (s) sources.add(s);
    }
  }
  for (const b of input.legalBlockers) if (b.source) sources.add(b.source);

  return {
    market: profile.countryCode as MarketCode,
    countryName: profile.name.en,
    currencyCode: profile.currencyCode,
    evaluatedAt: at,
    decision,
    headline: headlineFor(decision, blockers),
    blockers,
    missingInputs: [...missingInputs],
    tax,
    economics: economics ?? null,
    commissionTax: gate
      ? {
          status: gate.status,
          rate: gate.rate,
          settled: gate.settled,
          responsible: gate.responsible,
          reverseCharge: gate.reverseCharge,
          openQuestions: gate.openQuestions,
          citations: gate.citations,
        }
      : null,
    scenarios,
    assumptions: {
      commissionPolicy,
      stress,
      inputs: {
        averageOrderValue: input.averageOrderValue,
        monthlyOrders: input.monthlyOrders,
        paymentFeeRate: input.paymentFeeRate,
        paymentFixedFee: input.paymentFixedFee,
        fxSpreadRate: input.fxSpreadRate,
        customsDutyRate: input.customsDutyRate,
        complianceCostPerOrder: input.complianceCostPerOrder,
        complianceCostMonthly: input.complianceCostMonthly,
        operatingCostMonthly: input.operatingCostMonthly,
        commissionTax: input.commissionTax as unknown as import('./types.js').SourcedValue<unknown>,
        compliancePrograms: input.compliancePrograms as unknown as import('./types.js').SourcedValue<unknown>,
        paymentProviders: input.paymentProviders as unknown as import('./types.js').SourcedValue<unknown>,
      },
    },
    sources: [...sources],
    rulesVersion: registryVersion(profile),
  };
}

/** A stable fingerprint of the rule set used, so a decision can be replayed. */
export function registryVersion(profile: CountryTaxProfile): string {
  return profile.rules
    .map((r) => `${r.id}@${r.version}:${r.status}:${r.rate ?? 'null'}:${r.effectiveFrom ?? 'null'}:${r.effectiveTo ?? 'null'}`)
    .sort()
    .join('|');
}

/** Ranks markets by conservative monthly margin, never by tax rate alone. */
export function rankEvaluations(evaluations: MarketEvaluation[]): MarketEvaluation[] {
  const order: Record<Decision, number> = { GO: 0, REVIEW: 1, 'NO-GO': 2 };
  return [...evaluations].sort((a, b) => {
    if (order[a.decision] !== order[b.decision]) return order[a.decision] - order[b.decision];
    const ma = a.scenarios.find((s) => s.name === 'conservative')?.monthlyMargin ?? null;
    const mb = b.scenarios.find((s) => s.name === 'conservative')?.monthlyMargin ?? null;
    if (ma === null && mb === null) return a.market.localeCompare(b.market);
    if (ma === null) return 1;
    if (mb === null) return -1;
    return new Decimal(mb).cmp(new Decimal(ma));
  });
}
