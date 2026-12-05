import Decimal from 'decimal.js';
import { buildTaxEvidence, computeScenario, DEFAULT_STRESS, type CommissionPolicy, type MarketEntryInput, type ScenarioName } from '../market-entry/index.js';
import { isMarketCode, type MarketCode } from '../market-entry/types.js';
import { getCountryProfile } from '../tax-engine/registry/index.js';
import { commissionTaxGate } from '../intermediary-tax/index.js';
import { HYPOTHESIS_PACKS } from './inputs.js';
import {
  DEFAULT_SCENARIOS,
  type ScenarioDefinition,
  isUsable,
  weakest,
  type DataQuality,
  type EconomicBasis,
  type EconomicRecommendation,
  type EconomicValue,
  type MarketEconomicInput,
  type MarketEconomics,
  type ScenarioEconomics,
} from './types.js';

const D = (v: Decimal.Value) => new Decimal(v);
const TARGET_MARGIN = '0.15';

/** Fields that must be present before any number is produced. */
const REQUIRED: (keyof MarketEconomicInput)[] = ['averageOrderValue', 'monthlyOrders', 'paymentFeeRate', 'paymentFixedFee', 'fxSpreadRate', 'complianceCostPerOrder', 'complianceCostMonthly', 'operatingCostMonthly', 'invoicingCostMonthly'];

function toEntryInput(input: MarketEconomicInput): MarketEntryInput {
  const s = (v: EconomicValue<string>) => ({
    value: v.value,
    confidence: v.quality === 'VERIFIED' ? ('OFFICIAL' as const) : v.quality === 'ESTIMATED' ? ('ESTIMATE' as const) : ('UNKNOWN' as const),
    source: v.source,
    asOf: v.asOf,
  });
  return {
    averageOrderValue: s(input.averageOrderValue),
    monthlyOrders: s(input.monthlyOrders),
    paymentFeeRate: s(input.paymentFeeRate),
    paymentFixedFee: s(input.paymentFixedFee),
    fxSpreadRate: s(input.fxSpreadRate),
    customsDutyRate: s(input.customsDutyRate),
    complianceCostPerOrder: s(input.complianceCostPerOrder),
    complianceCostMonthly: s(input.complianceCostMonthly),
    operatingCostMonthly: {
      ...s(input.operatingCostMonthly),
      value: input.operatingCostMonthly.value === null ? null : D(input.operatingCostMonthly.value).plus(input.invoicingCostMonthly.value ?? 0).toString(),
    },
    commissionTax: { value: null, confidence: 'UNKNOWN', source: null, asOf: null },
    legalBlockers: [],
    compliancePrograms: { value: null, confidence: 'UNKNOWN', source: null, asOf: null },
    paymentProviders: { value: null, confidence: 'UNKNOWN', source: null, asOf: null },
    platformAbsorbsCustoms: input.platformAbsorbsCustoms,
    stress: DEFAULT_STRESS,
  };
}

/**
 * Turns one market's inputs into three scenarios.
 *
 * The arithmetic is not re-implemented here: `computeScenario` in the market
 * entry gate already owns it, and two copies of a money formula drift apart.
 * This module adds what the gate does not compute — the GMV, the split between
 * the two commission halves, the fixed-cost base and the volume needed for a
 * sustainable margin.
 */
export function evaluateMarketEconomics(
  code: string,
  opts: { at: string; policy: CommissionPolicy; input?: MarketEconomicInput },
): MarketEconomics | null {
  if (!isMarketCode(code)) return null;
  const market = code as MarketCode;
  const profile = getCountryProfile(market);
  if (!profile) return null;

  const input = opts.input ?? HYPOTHESIS_PACKS[market];
  const tax = buildTaxEvidence(profile, opts.at);
  const gate = commissionTaxGate(market);

  const driving: EconomicValue<unknown>[] = [
    input.averageOrderValue,
    input.monthlyOrders,
    input.paymentFeeRate,
    input.paymentFixedFee,
    input.fxSpreadRate,
    input.complianceCostPerOrder,
    input.complianceCostMonthly,
    input.operatingCostMonthly,
    input.invoicingCostMonthly,
  ];

  const missingInputs = REQUIRED.filter((k) => !isUsable(input[k] as EconomicValue<unknown>)).map(String);
  const dataQuality: DataQuality = weakest(driving.map((v) => v.quality));
  const basis: EconomicBasis = missingInputs.length > 0 ? 'INSUFFICIENT' : dataQuality === 'ASSUMED' ? 'HYPOTHESIS' : 'EVIDENCE';

  const fixedMonthlyCost = fixedOf(input);

  const includesCommissionTax = gate?.settled === true;
  const commissionTaxRate = includesCommissionTax ? D(gate!.rate ?? '0') : D(0);

  const definitions = input.scenarios ?? DEFAULT_SCENARIOS;
  const scenarios: ScenarioEconomics[] = [];
  if (basis !== 'INSUFFICIENT') {
    for (const def of definitions) {
      const scaled = scaleInput(input, def);
      const entryInput = toEntryInput(scaled);
      const scenarioFixed = fixedOf(scaled);
      const r = computeScenario(def.name as ScenarioName, entryInput, tax, opts.policy, commissionTaxRate);
      const orders = D(r.monthlyOrders);
      const aov = D(r.averageOrderValue);
      const commission = D(r.commission);
      const sellerShare = D(opts.policy.sellerRate).div(D(opts.policy.sellerRate).plus(opts.policy.buyerRate));
      const revenuePerOrder = commission;
      const netPerOrder = D(r.marginPerOrder);
      // Break-even and ceiling are derived from the contribution per order, not
      // from the fully-loaded margin: the fixed share shrinks as volume grows,
      // so a fully-loaded figure cannot answer "how many orders cover the rent".
      const variablePerOrder = variableCostPerOrder(scaled, aov, commission, commissionTaxRate);
      const contribution = commission.minus(variablePerOrder);
      const targetPerOrder = D(TARGET_MARGIN).mul(revenuePerOrder);
      const denominator = contribution.minus(targetPerOrder);
      scenarios.push({
        name: def.name,
        gmv: orders.mul(aov).toFixed(2),
        sellerCommission: commission.mul(sellerShare).mul(orders).toFixed(2),
        buyerCommission: commission.minus(commission.mul(sellerShare)).mul(orders).toFixed(2),
        totalRevenue: commission.mul(orders).toFixed(2),
        paymentCost: D(r.paymentFee).mul(orders).toFixed(2),
        fxCost: D(r.fxCost).mul(orders).toFixed(2),
        customsCost: D(r.customsDuty).mul(orders).toFixed(2),
        complianceCost: D(r.complianceCost).mul(orders).toFixed(2),
        operatingCost: D(r.operatingCost).mul(orders).toFixed(2),
        commissionTax: D(r.commissionTax).mul(orders).toFixed(2),
        goodsTaxPassThrough: D(r.goodsTax).mul(orders).toFixed(2),
        netProfit: netPerOrder.mul(orders).toFixed(2),
        marginRate: r.marginRate,
        breakEvenOrders: contribution.gt(0) ? Math.ceil(scenarioFixed.div(contribution).toNumber()) : null,
        ceilingMarginRate: commission.gt(0) ? contribution.div(commission).toFixed(4) : '0',
        minViableOrders: denominator.gt(0) ? Math.ceil(scenarioFixed.div(denominator).toNumber()) : null,
      });
    }
  }

  const assumedInputs = driving
    .filter((v) => v.quality === 'ASSUMED')
    .map((v) => ({ field: fieldOf(input, v), note: v.note ?? 'Assumed value.' }));

  const caveats: string[] = [];
  if (basis === 'INSUFFICIENT') caveats.push(`Cannot compute: missing ${missingInputs.join(', ')}.`);
  if (basis === 'HYPOTHESIS') caveats.push('Computed on the WASIT hypothesis pack: illustrative sizing, not market evidence.');
  if (!includesCommissionTax) caveats.push(`Commission VAT is excluded: the position is ${gate?.status ?? 'NO_STUDY'}. Profit is shown before that tax.`);
  if (!input.platformAbsorbsCustoms) caveats.push('Customs duty is not a platform cost in this model: WASIT never takes title to the goods.');
  caveats.push('Tax on goods is a pass-through the buyer pays; it is reported beside the profit and never counted as revenue.');

  const sources = new Set<string>();
  for (const v of driving) if (v.source && v.source.startsWith('http')) sources.add(v.source);
  for (const c of gate?.citations ?? []) sources.add(c);

  return {
    market,
    currencyCode: input.currencyCode,
    evaluatedAt: opts.at,
    basis,
    dataQuality,
    scenarios,
    missingInputs,
    assumedInputs,
    includesCommissionTax,
    commissionTaxStatus: gate?.status ?? 'NO_STUDY',
    caveats,
    inputs: {
      averageOrderValue: input.averageOrderValue as EconomicValue<unknown>,
      monthlyOrders: input.monthlyOrders as EconomicValue<unknown>,
      paymentFeeRate: input.paymentFeeRate as EconomicValue<unknown>,
      paymentFixedFee: input.paymentFixedFee as EconomicValue<unknown>,
      fxSpreadRate: input.fxSpreadRate as EconomicValue<unknown>,
      complianceCostPerOrder: input.complianceCostPerOrder as EconomicValue<unknown>,
      complianceCostMonthly: input.complianceCostMonthly as EconomicValue<unknown>,
      operatingCostMonthly: input.operatingCostMonthly as EconomicValue<unknown>,
      invoicingCostMonthly: input.invoicingCostMonthly as EconomicValue<unknown>,
    },
    fixedMonthlyCost: fixedMonthlyCost.toFixed(2),
    scenarioDefinition: definitions,
    responsible: gate
      ? { registrant: gate.responsible.registrant, filer: gate.responsible.filer, payer: gate.responsible.payer, invoiceIssuer: gate.responsible.invoiceIssuer }
      : null,
    sources: [...sources],
  };
}

function fixedOf(input: MarketEconomicInput): Decimal {
  return D(input.complianceCostMonthly.value ?? 0)
    .plus(input.operatingCostMonthly.value ?? 0)
    .plus(input.invoicingCostMonthly.value ?? 0);
}

/** Applies one scenario's deltas to the basket, the volume and the cost base. */
function scaleInput(input: MarketEconomicInput, def: ScenarioDefinition): MarketEconomicInput {
  const aov = D(1).plus(def.aovDelta);
  const vol = D(1).plus(def.volumeDelta);
  const cost = D(1).plus(def.costDelta);
  const scale = (v: EconomicValue<string>, factor: Decimal): EconomicValue<string> =>
    v.value === null ? v : { ...v, value: D(v.value).mul(factor).toFixed(6) };
  return {
    ...input,
    averageOrderValue: scale(input.averageOrderValue, aov),
    monthlyOrders: scale(input.monthlyOrders, vol),
    paymentFeeRate: scale(input.paymentFeeRate, cost),
    paymentFixedFee: scale(input.paymentFixedFee, cost),
    fxSpreadRate: scale(input.fxSpreadRate, cost),
    complianceCostPerOrder: scale(input.complianceCostPerOrder, cost),
    complianceCostMonthly: scale(input.complianceCostMonthly, cost),
    operatingCostMonthly: scale(input.operatingCostMonthly, cost),
    invoicingCostMonthly: scale(input.invoicingCostMonthly, cost),
  };
}

/** Variable cost of one order, excluding any fixed-cost share. */
function variableCostPerOrder(
  input: MarketEconomicInput,
  aov: Decimal,
  commission: Decimal,
  commissionTaxRate: Decimal,
): Decimal {
  const base = aov.plus(commission);
  const payment = base.mul(input.paymentFeeRate.value ?? 0).plus(input.paymentFixedFee.value ?? 0);
  const fx = base.mul(input.fxSpreadRate.value ?? 0);
  const customs = input.platformAbsorbsCustoms ? aov.mul(input.customsDutyRate.value ?? 0) : D(0);
  const compliance = D(input.complianceCostPerOrder.value ?? 0);
  const commissionTax = commission.mul(commissionTaxRate);
  return payment.plus(fx).plus(customs).plus(compliance).plus(commissionTax);
}

function fieldOf(input: MarketEconomicInput, v: EconomicValue<unknown>): string {
  const entry = Object.entries(input).find(([, val]) => val === v);
  return entry ? entry[0] : 'unknown';
}

export function evaluateAllEconomics(opts: { at: string; policy: CommissionPolicy }): MarketEconomics[] {
  return Object.keys(HYPOTHESIS_PACKS)
    .map((code) => evaluateMarketEconomics(code, opts))
    .filter((x): x is MarketEconomics => x !== null);
}

/**
 * What the numbers suggest. It is advice, never an action: only the owner can
 * record a decision, and only the gate can change a market's verdict.
 *
 * Order of precedence matters. An unresolved tax question outranks a good
 * margin, and a hypothesis outranks nothing at all.
 */
export function recommendFromEconomics(
  econ: MarketEconomics,
  gateSettled: boolean,
): EconomicRecommendation {
  const reasons: string[] = [];
  const base = econ.scenarios.find((s) => s.name === 'base');
  const conservative = econ.scenarios.find((s) => s.name === 'conservative');

  if (econ.basis === 'INSUFFICIENT' || !base) {
    reasons.push(`No result: ${econ.missingInputs.join(', ') || 'inputs missing'}.`);
    return { market: econ.market, recommendation: 'REVIEW', reasons };
  }

  const baseProfit = D(base.netProfit);
  const stressProfit = conservative ? D(conservative.netProfit) : D(0);

  if (!gateSettled) {
    reasons.push(`Commission VAT is ${econ.commissionTaxStatus}; profit is shown before it.`);
    return { market: econ.market, recommendation: 'REVIEW', reasons };
  }
  if (econ.basis === 'HYPOTHESIS') {
    reasons.push('Numbers rest on the hypothesis pack, not on measured market data.');
    return { market: econ.market, recommendation: 'REVIEW', reasons };
  }
  if (baseProfit.lte(0)) {
    reasons.push(`Base scenario loses ${base.netProfit} ${econ.currencyCode} per month with evidenced inputs.`);
    return { market: econ.market, recommendation: 'NO-GO', reasons };
  }
  if (stressProfit.lte(0)) {
    reasons.push(`Base is profitable but the conservative scenario loses ${conservative!.netProfit}.`);
    return { market: econ.market, recommendation: 'REVIEW', reasons };
  }
  if (D(base.marginRate).lt(TARGET_MARGIN)) {
    reasons.push(`Margin ${D(base.marginRate).mul(100).toFixed(1)}% is below the ${D(TARGET_MARGIN).mul(100).toFixed(0)}% target.`);
    return { market: econ.market, recommendation: 'REVIEW', reasons };
  }
  reasons.push(`Base and conservative scenarios are profitable at a ${D(base.marginRate).mul(100).toFixed(1)}% margin on evidenced inputs.`);
  return { market: econ.market, recommendation: 'GO', reasons };
}
