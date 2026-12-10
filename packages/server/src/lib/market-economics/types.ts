/**
 * WASIT MARKET ECONOMIC SCENARIOS — contracts.
 *
 * The question is narrow and hard: after tax, payment, FX, customs, compliance
 * and operating cost, what is actually left for WASIT in this market?
 *
 * Two rules run through every type here:
 *   1. A number carries its provenance. `UNKNOWN` is a state, not a zero.
 *   2. Tax collected for someone else is never revenue. Goods tax is a
 *      pass-through and is reported beside the profit, never inside it.
 */

import type { MarketCode } from '../market-entry/types.js';

/** How much a number can be trusted. Ordered from strongest to weakest. */
export const DATA_QUALITIES = ['VERIFIED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN'] as const;
export type DataQuality = (typeof DATA_QUALITIES)[number];

export function qualityRank(q: DataQuality): number {
  return DATA_QUALITIES.indexOf(q);
}

/** The weakest quality among a set — a chain is as strong as its weakest input. */
export function weakest(qualities: DataQuality[]): DataQuality {
  if (qualities.length === 0) return 'UNKNOWN';
  return qualities.reduce((acc, q) => (qualityRank(q) > qualityRank(acc) ? q : acc), 'VERIFIED');
}

export interface EconomicValue<T> {
  value: T | null;
  quality: DataQuality;
  /** Where the number comes from, in words or a URL. */
  source: string | null;
  /** When the source was read (ISO date). */
  asOf: string | null;
  note?: string;
}

export function value<T>(v: T, quality: Exclude<DataQuality, 'UNKNOWN'>, source: string, asOf: string, note?: string): EconomicValue<T> {
  return { value: v, quality, source, asOf, note };
}

export function missing<T>(note: string): EconomicValue<T> {
  return { value: null, quality: 'UNKNOWN', source: null, asOf: null, note };
}

export function isUsable<T>(v: EconomicValue<T>): v is EconomicValue<T> & { value: T } {
  return v.value !== null && v.quality !== 'UNKNOWN';
}

/** The editable scenario parameters. All are fractions, all are explicit. */
export interface ScenarioDefinition {
  name: 'conservative' | 'base' | 'optimistic';
  /** How far the basket falls (conservative) or rises (optimistic). */
  aovDelta: string;
  /** How far the volume falls or rises. */
  volumeDelta: string;
  /** How far the variable costs rise or fall. */
  costDelta: string;
}

/**
 * Default stress: −15% basket, −30% volume, +10% cost. A modelling convention,
 * not market data, and shown in every output.
 */
export const DEFAULT_SCENARIOS: ScenarioDefinition[] = [
  { name: 'conservative', aovDelta: '-0.15', volumeDelta: '-0.30', costDelta: '0.10' },
  { name: 'base', aovDelta: '0', volumeDelta: '0', costDelta: '0' },
  { name: 'optimistic', aovDelta: '0.15', volumeDelta: '0.30', costDelta: '-0.10' },
];

/** Everything the engine needs for one market. */
export interface MarketEconomicInput {
  market: MarketCode;
  currencyCode: string;
  /** Basket value in the market currency. */
  averageOrderValue: EconomicValue<string>;
  /** Transactions per month. */
  monthlyOrders: EconomicValue<string>;
  /** Payment provider ad valorem fee. */
  paymentFeeRate: EconomicValue<string>;
  /** Payment provider fixed fee per transaction. */
  paymentFixedFee: EconomicValue<string>;
  /** FX conversion spread borne by WASIT. */
  fxSpreadRate: EconomicValue<string>;
  /** Customs duty on the typical basket (only charged to WASIT under DDP). */
  customsDutyRate: EconomicValue<string>;
  /** Compliance cost per transaction (KYC, screening, reporting). */
  complianceCostPerOrder: EconomicValue<string>;
  /** Fixed monthly compliance cost (registrations, filings, audits). */
  complianceCostMonthly: EconomicValue<string>;
  /** Fixed monthly operating cost (support, infrastructure, local presence). */
  operatingCostMonthly: EconomicValue<string>;
  /** Fixed monthly invoicing/reporting cost. */
  invoicingCostMonthly: EconomicValue<string>;
  /** True when WASIT quotes delivered-duty-paid and bears the duty. */
  platformAbsorbsCustoms: boolean;
  scenarios?: ScenarioDefinition[];
}

/**
 * `EVIDENCE` — every driving input is VERIFIED or ESTIMATED.
 * `HYPOTHESIS` — at least one driving input is ASSUMED (illustrative sizing).
 * `INSUFFICIENT` — a required input is UNKNOWN; nothing is computed.
 */
export type EconomicBasis = 'EVIDENCE' | 'HYPOTHESIS' | 'INSUFFICIENT';

export interface ScenarioEconomics {
  name: 'conservative' | 'base' | 'optimistic';
  /** Total value traded through WASIT in the month. */
  gmv: string;
  /** WASIT revenue from the seller-side 2%. */
  sellerCommission: string;
  /** WASIT revenue from the buyer-side 2%. */
  buyerCommission: string;
  /** sellerCommission + buyerCommission. */
  totalRevenue: string;
  /** Payment provider cost. */
  paymentCost: string;
  /** FX conversion cost. */
  fxCost: string;
  /** Customs duty, only when WASIT bears it (DDP). */
  customsCost: string;
  /** Compliance cost, variable + fixed share. */
  complianceCost: string;
  /** Operating cost, including invoicing/reporting. */
  operatingCost: string;
  /** VAT on the WASIT commission, when the study settled it. */
  commissionTax: string;
  /** VAT on the goods — the buyer pays it; never WASIT revenue. */
  goodsTaxPassThrough: string;
  /** Revenue − (payment + fx + customs + compliance + operating + commissionTax). */
  netProfit: string;
  /** netProfit / totalRevenue, as a fraction. */
  marginRate: string;
  /** Orders per month needed to cover the fixed costs. */
  breakEvenOrders: number | null;
  /**
   * Contribution margin per order (revenue minus variable cost) over revenue.
   * It is the ceiling: no volume can push the net margin above this, because
   * fixed costs only dilute towards zero.
   */
  ceilingMarginRate: string;
  /** Orders needed to reach a target margin (default 15%), or null. */
  minViableOrders: number | null;
}

export interface MarketEconomics {
  market: MarketCode;
  currencyCode: string;
  evaluatedAt: string;
  basis: EconomicBasis;
  /** The weakest quality among the inputs that drive the result. */
  dataQuality: DataQuality;
  scenarios: ScenarioEconomics[];
  /** Inputs whose value is still missing, by field name. */
  missingInputs: string[];
  /** Inputs that are ASSUMED, with the note the analyst must replace. */
  assumedInputs: { field: string; note: string }[];
  /** True when the commission VAT is included in the numbers. */
  includesCommissionTax: boolean;
  commissionTaxStatus: string;
  /** Plain-language reasons the numbers cannot be relied on. */
  caveats: string[];
  inputs: Record<string, EconomicValue<unknown>>;
  /** Total fixed cost per month (compliance + operating + invoicing). */
  fixedMonthlyCost: string;
  /** The scenario parameters actually used, so a reader can reproduce them. */
  scenarioDefinition: ScenarioDefinition[];
  /**
   * Who is legally responsible for the commission tax, from the legal study.
   * "Bears the cost" and "must file" are different people in a reverse charge.
   */
  responsible: { registrant: string; filer: string; payer: string; invoiceIssuer: string } | null;
  sources: string[];
}

/** The recommendation this engine may offer the gate. It never acts on it. */
export interface EconomicRecommendation {
  market: MarketCode;
  recommendation: 'GO' | 'REVIEW' | 'NO-GO';
  reasons: string[];
}
