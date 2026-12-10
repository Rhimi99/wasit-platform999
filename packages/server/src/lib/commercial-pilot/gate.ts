import type { EconomicSummary } from '../market-entry/engine.js';
import type { PilotMetrics } from './metrics.js';
import type { FeasibilityReport } from './engine.js';

/**
 * Handing measured data to the Market Entry Gate.
 *
 * Two things this file refuses to do:
 *   1. Call a pilot an evidence base before the sample can carry it.
 *   2. Turn a complete sample into a GO. The gate's other blockers — the tax
 *      position, the payment provider, the compliance programme — are not
 *      economic, and no amount of measurement clears them.
 */

export const SUFFICIENCY = {
  completedTransactions: 30,
  days: 14,
} as const;

export interface EvidenceSufficiency {
  sufficient: boolean;
  reasons: string[];
  completed: number;
  days: number;
}

export function evidenceSufficiency(metrics: PilotMetrics): EvidenceSufficiency {
  const reasons: string[] = [];
  // Synthetic records never make a sample. They exist to exercise the
  // instrument, and counting them would let a test file clear the gate.
  if (metrics.synthetic.total > 0 && metrics.completed === 0) {
    reasons.push(`${metrics.synthetic.total} synthetic record(s) are excluded: they are not measurements.`);
  }
  if (metrics.completed < SUFFICIENCY.completedTransactions) {
    reasons.push(`${metrics.completed} completed transactions measured; ${SUFFICIENCY.completedTransactions} are needed.`);
  }
  if (metrics.days < SUFFICIENCY.days) {
    reasons.push(`${metrics.days} days covered; ${SUFFICIENCY.days} are needed to smooth a weekly cycle.`);
  }
  if (metrics.payment.hasUnknownFees) {
    reasons.push('At least one completed transaction has no measured payment fee.');
  }
  if (metrics.confidence === 'NONE') {
    reasons.push('Confidence is NONE: no completed transaction carries enough evidence.');
  }
  return {
    sufficient: reasons.length === 0,
    reasons,
    completed: metrics.completed,
    days: metrics.days,
  };
}

function asSourced(value: string | null, source: string, asOf: string | null) {
  return {
    value,
    confidence: value === null ? ('UNKNOWN' as const) : ('OFFICIAL' as const),
    source: value === null ? null : source,
    asOf: value === null ? null : asOf,
    note: 'WASIT pilot measurement, not an official statistic.',
  };
}

/**
 * Inputs the gate can use. Every value is either measured in the pilot or left
 * UNKNOWN; none of them is filled from the hypothesis pack.
 */
export function pilotGateInput(metrics: PilotMetrics) {
  const window =
    metrics.firstOccurredAt && metrics.lastOccurredAt
      ? `${metrics.firstOccurredAt}..${metrics.lastOccurredAt}`
      : 'no window';
  const source = `WASIT commercial pilot, ${metrics.completed} completed transactions, ${window}`;

  const ordersPerMonth = metrics.days > 0 ? Math.round((metrics.completed / metrics.days) * 30) : 0;
  const feeRate =
    metrics.completed > 0 && Number(metrics.gmv) > 0
      ? (Number(metrics.payment.fees) / Number(metrics.gmv)).toFixed(6)
      : null;

  return {
    averageOrderValue: asSourced(metrics.completed > 0 ? metrics.averageBasket : null, source, metrics.lastOccurredAt),
    monthlyOrders: asSourced(ordersPerMonth > 0 ? String(ordersPerMonth) : null, source, metrics.lastOccurredAt),
    paymentFeeRate: asSourced(feeRate, source, metrics.lastOccurredAt),
    // The pilot measures what was charged in total; it cannot split a fixed
    // component out of that, so the fixed fee stays UNKNOWN rather than 0.
    paymentFixedFee: asSourced(null, source, metrics.lastOccurredAt),
    fxSpreadRate: asSourced(metrics.scopes.every((s) => s.scope === 'DOMESTIC' || s.count === 0) ? '0' : null, source, metrics.lastOccurredAt),
    complianceCostPerOrder: asSourced(
      metrics.completed > 0 && metrics.costs.compliance !== '0' ? (Number(metrics.costs.compliance) / metrics.completed).toFixed(4) : null,
      source,
      metrics.lastOccurredAt,
    ),
    // Each fixed bucket is mapped to exactly one gate field. Sending the total
    // to both (as this did before) counted the same money twice.
    complianceCostMonthly: asSourced(
      metrics.fixedCosts?.compliance ?? null,
      'WASIT fixed-cost record (compliance)',
      metrics.fixedCosts?.period ?? null,
    ),
    operatingCostMonthly: asSourced(
      metrics.fixedCosts
        ? (Number(metrics.fixedCosts.operations) + Number(metrics.fixedCosts.other)).toFixed(2)
        : null,
      'WASIT fixed-cost record (operations + other)',
      metrics.fixedCosts?.period ?? null,
    ),
  };
}

/**
 * The economic summary. `basis` stays HYPOTHESIS until the sample can carry it,
 * which is what keeps `ECONOMICS_ILLUSTRATIVE_ONLY` on the gate.
 */
export function pilotGateSummary(metrics: PilotMetrics, report: FeasibilityReport): EconomicSummary {
  const sufficiency = evidenceSufficiency(metrics);
  const commission = Number(metrics.commission.total);
  const contribution = Number(metrics.netContribution);
  const conservative = report.conventions.find((c) => c.convention === 'TTC');

  if (!sufficiency.sufficient) {
    // With nothing measured there is no base at all. With a small sample the
    // numbers exist but stay illustrative — which is exactly the blocker the
    // gate must keep until the sample can carry a verdict.
    const hasSample = metrics.completed > 0;
    return {
      basis: hasSample ? 'HYPOTHESIS' : 'INSUFFICIENT',
      dataQuality: metrics.confidence === 'NONE' ? 'UNKNOWN' : 'ESTIMATED',
      currencyCode: metrics.currency,
      base: hasSample
        ? {
            totalRevenue: metrics.commission.total,
            netProfit: metrics.netContribution,
            marginRate: commission > 0 ? (contribution / commission).toFixed(4) : '0',
            breakEvenOrders: report.projection.breakEvenOrders,
            ceilingMarginRate: commission > 0 ? (contribution / commission).toFixed(4) : '0',
          }
        : null,
      conservativeNetProfit: hasSample && conservative ? conservative.contribution : null,
      caveats: [
        'The pilot sample cannot carry an economic verdict yet:',
        ...sufficiency.reasons,
        'Nothing here is a market result; it is a measurement in progress.',
        ...(metrics.synthetic.total > 0
          ? [`${metrics.synthetic.total} synthetic record(s) are stored but excluded from every figure here.`]
          : []),
      ],
    };
  }

  return {
    basis: 'EVIDENCE',
    dataQuality: 'VERIFIED',
    currencyCode: metrics.currency,
    base: {
      totalRevenue: metrics.commission.total,
      netProfit: metrics.netContribution,
      marginRate: commission > 0 ? (contribution / commission).toFixed(4) : '0',
      breakEvenOrders: report.projection.breakEvenOrders,
      // Contribution over revenue: the ceiling any volume can approach.
      ceilingMarginRate: commission > 0 ? (contribution / commission).toFixed(4) : '0',
    },
    conservativeNetProfit: conservative ? conservative.contribution : null,
    caveats: [
      `Measured on ${metrics.completed} completed transactions over ${metrics.days} days.`,
      ...(metrics.synthetic.total > 0
        ? [`${metrics.synthetic.total} synthetic record(s) are stored but excluded from every figure here.`]
        : []),
      'Commission VAT is still UNKNOWN: profit is stated before it, and the TTC reading is shown as the conservative case.',
      'Goods VAT is a pass-through paid by the buyer and is excluded from revenue and profit.',
    ],
  };
}
