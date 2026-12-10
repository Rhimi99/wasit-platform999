import { MARKET_CODES, type MarketCode } from '../market-entry/types.js';
import { missing, value, type MarketEconomicInput } from './types.js';

/**
 * The hypothesis pack.
 *
 * WASIT has not measured a basket, a volume, an acquirer price or a local cost
 * base in any of the seventeen markets. Rather than invent seventeen different
 * sets of numbers — which would look like research and be fiction — the engine
 * ships ONE documented hypothesis, identical everywhere, in one reference
 * currency. Every output built on it is marked `HYPOTHESIS` and can never
 * produce a GO.
 *
 * What that buys: because the hypothesis is identical, any difference between
 * two markets in the results comes from the tax treatment alone. That is
 * exactly the question this engine exists to isolate.
 *
 * To replace a value: pass your own `MarketEconomicInput` to
 * `evaluateMarketEconomics` with `quality: 'ESTIMATED'` (or `VERIFIED`) and a
 * source. The market then moves from HYPOTHESIS to EVIDENCE.
 */

export const HYPOTHESIS = {
  currencyCode: 'EUR',
  averageOrderValue: '300.00',
  monthlyOrders: '500',
  paymentFeeRate: '0.019',
  paymentFixedFee: '0.25',
  fxSpreadRate: '0.005',
  customsDutyRate: '0',
  complianceCostPerOrder: '0.10',
  complianceCostMonthly: '300',
  operatingCostMonthly: '1200',
  invoicingCostMonthly: '100',
} as const;

const HYPOTHESIS_NOTE = 'WASIT sizing hypothesis — replace with a measured pilot before relying on the result.';

function hypothesisInput(market: MarketCode): MarketEconomicInput {
  return {
    market,
    currencyCode: HYPOTHESIS.currencyCode,
    averageOrderValue: value(HYPOTHESIS.averageOrderValue, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    monthlyOrders: value(HYPOTHESIS.monthlyOrders, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    paymentFeeRate: value(HYPOTHESIS.paymentFeeRate, 'ASSUMED', 'WASIT hypothesis pack (typical acquirer pricing)', '2026-11-20', 'No signed acquirer contract exists.'),
    paymentFixedFee: value(HYPOTHESIS.paymentFixedFee, 'ASSUMED', 'WASIT hypothesis pack (typical acquirer pricing)', '2026-11-20', 'No signed acquirer contract exists.'),
    fxSpreadRate: value(HYPOTHESIS.fxSpreadRate, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', 'No treasury quote obtained.'),
    customsDutyRate: value(HYPOTHESIS.customsDutyRate, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', 'WASIT does not take title to goods; duty is not modelled as a platform cost.'),
    complianceCostPerOrder: value(HYPOTHESIS.complianceCostPerOrder, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    complianceCostMonthly: value(HYPOTHESIS.complianceCostMonthly, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    operatingCostMonthly: value(HYPOTHESIS.operatingCostMonthly, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    invoicingCostMonthly: value(HYPOTHESIS.invoicingCostMonthly, 'ASSUMED', 'WASIT hypothesis pack', '2026-11-20', HYPOTHESIS_NOTE),
    platformAbsorbsCustoms: false,
  };
}

/** One identical hypothesis for every market, so only tax differs. */
export const HYPOTHESIS_PACKS: Record<MarketCode, MarketEconomicInput> = MARKET_CODES.reduce(
  (acc, code) => {
    acc[code] = hypothesisInput(code);
    return acc;
  },
  {} as Record<MarketCode, MarketEconomicInput>,
);

/** An input set with nothing measured — the state every market starts in. */
export function blankInput(market: MarketCode): MarketEconomicInput {
  return {
    market,
    currencyCode: HYPOTHESIS.currencyCode,
    averageOrderValue: missing('No measured basket for this market.'),
    monthlyOrders: missing('No measured volume for this market.'),
    paymentFeeRate: missing('No acquirer contract.'),
    paymentFixedFee: missing('No acquirer contract.'),
    fxSpreadRate: missing('No treasury quote.'),
    customsDutyRate: missing('Not modelled.'),
    complianceCostPerOrder: missing('No compliance catalogue.'),
    complianceCostMonthly: missing('No compliance catalogue.'),
    operatingCostMonthly: missing('No local operating plan.'),
    invoicingCostMonthly: missing('No local operating plan.'),
    platformAbsorbsCustoms: false,
  };
}
