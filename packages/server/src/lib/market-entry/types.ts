/**
 * WASIT TAX & MARKET ENTRY GATE — contracts.
 *
 * The gate answers one question per market: should WASIT trade there? It does
 * not answer it by intuition. Every number it uses is either
 *   - read from the tax registry (with its citation), or
 *   - supplied by an analyst with an explicit source and confidence, or
 *   - absent, in which case the market can never be GO.
 *
 * Three outcomes only: GO, REVIEW, NO-GO. `REVIEW` is the correct answer for a
 * market nobody has measured yet — it is not a failure of the model.
 */

/** The 17 markets WASIT studies. Adding a market is a separate, approved task. */
export const MARKET_CODES = [
  'TN',
  'FR',
  'DE',
  'IT',
  'ES',
  'GB',
  'US',
  'CA',
  'AE',
  'SA',
  'MA',
  'DZ',
  'EG',
  'TR',
  'CN',
  'SN',
  'CI',
] as const;

export type MarketCode = (typeof MARKET_CODES)[number];

export function isMarketCode(value: string): value is MarketCode {
  return (MARKET_CODES as readonly string[]).includes(value);
}

/** How much a value can be trusted. `UNKNOWN` is a first-class state, not null. */
export type Confidence = 'OFFICIAL' | 'ESTIMATE' | 'UNKNOWN';

/**
 * A value plus its provenance. `value` is null exactly when the confidence is
 * UNKNOWN, so a missing number can never be read as zero.
 */
export interface SourcedValue<T> {
  value: T | null;
  confidence: Confidence;
  /** Where the value comes from: a law, a tariff schedule, a provider page. */
  source: string | null;
  /** When the source was read (ISO date). */
  asOf: string | null;
  note?: string;
}

export function unknownValue<T>(note?: string): SourcedValue<T> {
  return { value: null, confidence: 'UNKNOWN', source: null, asOf: null, note };
}

export function sourced<T>(
  value: T,
  confidence: Exclude<Confidence, 'UNKNOWN'>,
  source: string,
  asOf: string,
  note?: string,
): SourcedValue<T> {
  return { value, confidence, source, asOf, note };
}

export function isKnown<T>(v: SourcedValue<T>): v is SourcedValue<T> & { value: T } {
  return v.value !== null && v.confidence !== 'UNKNOWN';
}

/** The cost blocks the gate must keep separate. */
export const COST_CATEGORIES = [
  'GOODS_TAX',
  'COMMISSION_TAX',
  'PAYMENT_FX',
  'CUSTOMS',
  'COMPLIANCE',
  'OPERATING',
] as const;

export type CostCategory = (typeof COST_CATEGORIES)[number];

/**
 * The platform commission policy, injected by the caller.
 *
 * It is never written into this engine: the rates live in the approved
 * commission configuration. The gate only reads them so it can show what the
 * commission is worth — and so a test can prove no tax enters its base.
 */
export interface CommissionPolicy {
  sellerRate: string;
  buyerRate: string;
  /** Reference to the approved policy row, for the audit trail. */
  policyRef: string;
}

/** How far the stress scenarios move away from the base case. */
export interface ScenarioStress {
  aovDown: string;
  volumeDown: string;
  costUp: string;
  source: string;
}

/**
 * A modelling convention, not a market fact. Applied to the analyst's base case
 * and always shown in the output.
 */
export const DEFAULT_STRESS: ScenarioStress = {
  aovDown: '0.15',
  volumeDown: '0.30',
  costUp: '0.10',
  source: 'WASIT modelling convention (not market data)',
};

export interface LegalBlocker {
  code: string;
  message: string;
  source: string | null;
  asOf: string | null;
}

/** Everything the analyst must supply before a market can be judged. */
export interface MarketEntryInput {
  /** Average order value in the market currency. */
  averageOrderValue: SourcedValue<string>;
  /** Orders per month the market is expected to produce. */
  monthlyOrders: SourcedValue<string>;
  /** Payment provider ad valorem fee. */
  paymentFeeRate: SourcedValue<string>;
  /** Payment provider fixed fee per transaction. */
  paymentFixedFee: SourcedValue<string>;
  /** FX conversion spread borne by WASIT. */
  fxSpreadRate: SourcedValue<string>;
  /** Customs duty rate for the typical basket. */
  customsDutyRate: SourcedValue<string>;
  /** Compliance cost attributable to one order (KYC, screening, reporting). */
  complianceCostPerOrder: SourcedValue<string>;
  /** Fixed monthly compliance cost (registrations, filings, audits). */
  complianceCostMonthly: SourcedValue<string>;
  /** Fixed monthly operating cost (support, infrastructure, local presence). */
  operatingCostMonthly: SourcedValue<string>;
  /**
   * How VAT treats the WASIT commission itself. When the tax registry carries a
   * VERIFIED platform-commission rule, that rule wins and this value is ignored.
   */
  commissionTax: SourcedValue<{ rate: string; treatment: 'STANDARD_RATE' | 'EXEMPT' | 'OUT_OF_SCOPE' }>;
  /** Documented legal prohibitions. An empty list means "none found". */
  legalBlockers: LegalBlocker[];
  /** Compliance obligations the market imposes (KYC, e-invoicing, filings). */
  compliancePrograms: SourcedValue<string[]>;
  /** Licensed payment providers actually available to WASIT in the market. */
  paymentProviders: SourcedValue<string[]>;
  /** True when WASIT quotes delivered-duty-paid and therefore bears the duty. */
  platformAbsorbsCustoms: boolean;
  stress?: ScenarioStress;
}

/** Inputs a GO decision cannot exist without. */
export const MANDATORY_INPUTS = [
  'averageOrderValue',
  'monthlyOrders',
  'paymentFeeRate',
  'fxSpreadRate',
  'complianceCostMonthly',
  'operatingCostMonthly',
] as const;

export type ScenarioName = 'conservative' | 'base' | 'optimistic';

export interface ScenarioResult {
  name: ScenarioName;
  monthlyOrders: string;
  averageOrderValue: string;
  /** WASIT revenue from the commission. */
  commission: string;
  /** Tax on the goods — a pass-through the buyer pays, shown separately. */
  goodsTax: string;
  /** Tax on the WASIT commission — this one reduces WASIT revenue. */
  commissionTax: string;
  paymentFee: string;
  fxCost: string;
  customsDuty: string;
  complianceCost: string;
  operatingCost: string;
  /** Commission minus everything WASIT actually bears, per order. */
  marginPerOrder: string;
  marginRate: string;
  monthlyMargin: string;
  /** Orders per month needed to cover fixed costs, or null when margin <= 0. */
  breakEvenOrders: number | null;
}

export type Decision = 'GO' | 'REVIEW' | 'NO-GO';

export type BlockerCategory = 'LEGAL' | 'DATA' | 'TAX' | 'ECONOMIC' | 'COMPLIANCE';

export interface DecisionBlocker {
  code: string;
  category: BlockerCategory;
  message: string;
}

/** What the tax registry says about one market, at a given date. */
export interface TaxEvidence {
  countryCode: MarketCode;
  standardRate: string | null;
  standardRuleId: string | null;
  standardEffectiveFrom: string | null;
  commissionRuleId: string | null;
  commissionRate: string | null;
  verifiedRules: number;
  needsVerificationRules: number;
  expiredRules: string[];
  /** Rules that are neither VERIFIED nor usable at the evaluation date. */
  unusableRules: string[];
  eInvoicing: string;
  /** Intermediary-commission study: does the WASIT fee bear tax, and is it settled? */
  commissionTaxStatus: 'VERIFIED' | 'NEEDS_VERIFICATION' | 'LEGAL_REVIEW_REQUIRED' | 'NOT_APPLICABLE' | 'NO_STUDY';
  commissionTaxRate: string | null;
  commissionTaxSettled: boolean;
  commissionTaxResponsible: { registrant: string; filer: string; payer: string } | null;
  marketplaceCollectsTax: boolean | null;
  withholdingApplies: boolean | null;
  citations: string[];
  notes: string[];
}

export interface MarketEvaluation {
  market: MarketCode;
  countryName: string;
  currencyCode: string;
  evaluatedAt: string;
  decision: Decision;
  /** One-line explanation of the verdict. */
  headline: string;
  blockers: DecisionBlocker[];
  /** Mandatory inputs that are still missing, by field name. */
  missingInputs: string[];
  tax: TaxEvidence;
  scenarios: ScenarioResult[];
  assumptions: {
    commissionPolicy: CommissionPolicy;
    stress: ScenarioStress;
    inputs: Record<string, SourcedValue<unknown>>;
  };
  /** The economic scenarios, when the caller supplied them. */
  economics: {
    basis: 'EVIDENCE' | 'HYPOTHESIS' | 'INSUFFICIENT';
    dataQuality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';
    currencyCode: string;
    base: { totalRevenue: string; netProfit: string; marginRate: string; breakEvenOrders: number | null; ceilingMarginRate: string } | null;
    conservativeNetProfit: string | null;
    caveats: string[];
  } | null;
  /** The commission-tax position, as studied, with who is responsible. */
  commissionTax: {
    status: 'VERIFIED' | 'NEEDS_VERIFICATION' | 'LEGAL_REVIEW_REQUIRED' | 'NOT_APPLICABLE' | 'NO_STUDY';
    rate: string | null;
    settled: boolean;
    responsible: { registrant: string; filer: string; payer: string; invoiceIssuer: string } | null;
    reverseCharge: boolean | null;
    openQuestions: string[];
    citations: string[];
  } | null;
  /** Every citation used, deduplicated. */
  sources: string[];
  /** Version of the registry the evaluation ran against. */
  rulesVersion: string;
}
