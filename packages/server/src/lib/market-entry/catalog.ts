import { getCountryProfile, listCountryProfiles } from '../tax-engine/registry/index.js';
import type { CountryTaxProfile } from '../tax-engine/types.js';
import { evaluateMarket, rankEvaluations, type EconomicSummary } from './engine.js';
import {
  MARKET_CODES,
  unknownValue,
  type CommissionPolicy,
  type Decision,
  type MarketCode,
  type MarketEntryInput,
  type MarketEvaluation,
} from './types.js';

/**
 * The 17-market baseline.
 *
 * Every commercial field starts UNKNOWN. That is not an omission: WASIT has not
 * measured order values, payment fees or operating costs in these markets, and
 * inventing them would produce a confident, wrong verdict. The gate therefore
 * returns REVIEW with a precise list of what is missing, and an analyst fills
 * the inputs one by one — each with a source — until a market can be decided.
 */

export function baselineInput(): MarketEntryInput {
  return {
    averageOrderValue: unknownValue('No market measurement yet.'),
    monthlyOrders: unknownValue('No market measurement yet.'),
    paymentFeeRate: unknownValue('No signed payment provider in this market.'),
    paymentFixedFee: unknownValue('No signed payment provider in this market.'),
    fxSpreadRate: unknownValue('No treasury/FX quote for this corridor.'),
    customsDutyRate: unknownValue('No tariff classification for the typical basket.'),
    complianceCostPerOrder: unknownValue('No compliance cost study.'),
    complianceCostMonthly: unknownValue('No compliance cost study.'),
    operatingCostMonthly: unknownValue('No local operating cost study.'),
    commissionTax: unknownValue('How VAT treats the WASIT commission has not been established.'),
    legalBlockers: [],
    compliancePrograms: unknownValue('Compliance obligations not yet catalogued for this market.'),
    paymentProviders: unknownValue('No licensed provider confirmed.'),
    platformAbsorbsCustoms: false,
  };
}

/** Documented legal prohibitions, if any. Empty today: none has been found. */
export const LEGAL_BLOCKERS: Partial<Record<MarketCode, MarketEntryInput['legalBlockers']>> = {};

/** Deep-merges analyst overrides onto the baseline for one market. */
export function inputFor(code: MarketCode, overrides: Partial<MarketEntryInput> = {}): MarketEntryInput {
  return { ...baselineInput(), ...overrides, legalBlockers: overrides.legalBlockers ?? LEGAL_BLOCKERS[code] ?? [] };
}

export interface EvaluateAllOptions {
  /** The date the tax position is evaluated for (ISO date). */
  at: string;
  commissionPolicy: CommissionPolicy;
  /** Per-market analyst inputs; anything omitted stays UNKNOWN. */
  inputs?: Partial<Record<MarketCode, Partial<MarketEntryInput>>>;
}

function profileOrThrow(code: MarketCode): CountryTaxProfile {
  const profile = getCountryProfile(code);
  if (!profile) throw new Error(`No tax profile for market ${code}`);
  return profile;
}

/** Evaluates one market with the baseline plus any analyst overrides. */
export function evaluateOne(
  code: MarketCode,
  options: Omit<EvaluateAllOptions, 'inputs'> & { input?: Partial<MarketEntryInput>; economics?: EconomicSummary | null },
): MarketEvaluation {
  return evaluateMarket(
    profileOrThrow(code),
    inputFor(code, options.input),
    options.at,
    options.commissionPolicy,
    options.economics ?? null,
  );
}

/** Evaluates all 17 markets and ranks them by viability (never by tax rate). */
export function evaluateAll(options: EvaluateAllOptions): MarketEvaluation[] {
  const evaluations = MARKET_CODES.map((code) =>
    evaluateMarket(
      profileOrThrow(code),
      inputFor(code, options.inputs?.[code]),
      options.at,
      options.commissionPolicy,
    ),
  );
  return rankEvaluations(evaluations);
}

/** Coarse risk label for the dashboard. Derived from the verdict and the gaps. */
export function riskLevel(evaluation: MarketEvaluation): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (evaluation.decision === 'NO-GO') return 'HIGH';
  const taxGaps = evaluation.tax.needsVerificationRules + evaluation.tax.expiredRules.length;
  if (evaluation.decision === 'REVIEW' && (evaluation.missingInputs.length > 0 || taxGaps > 0)) return 'HIGH';
  if (evaluation.decision === 'GO') return 'LOW';
  return 'MEDIUM';
}

/** Summary counts for the dashboard header. */
export function decisionCounts(evaluations: MarketEvaluation[]): Record<Decision, number> {
  return evaluations.reduce(
    (acc, e) => {
      acc[e.decision] += 1;
      return acc;
    },
    { GO: 0, REVIEW: 0, 'NO-GO': 0 } as Record<Decision, number>,
  );
}

/** Lists the markets the gate knows about, without evaluating them. */
export function marketsWithProfiles(): { code: MarketCode; name: string; currency: string }[] {
  return listCountryProfiles().map((p) => ({
    code: p.countryCode as MarketCode,
    name: p.name.en,
    currency: p.currencyCode,
  }));
}
