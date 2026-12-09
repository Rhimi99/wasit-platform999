import Decimal from 'decimal.js';
import { conventionComparison, type ConventionRow } from '../tn-pilot/conventions.js';
import type { PilotMetrics } from './metrics.js';
import type { PilotTransaction } from './types.js';

const D = (v: string | number) => new Decimal(v);

/**
 * Per-transaction profitability, computed from the record — not from a template.
 *
 * The engine never decides how the commission VAT is borne. It prices all three
 * readings side by side and leaves the choice where it belongs: with the owner.
 */

export interface TransactionEconomics {
  id: string;
  gmv: string;
  commission: string;
  paymentFees: string;
  costs: string;
  /** commission − payment − costs. Before any commission VAT. */
  contribution: string;
  contributionRate: string;
  goodsVatPassThrough: string;
  /** True when the commission VAT is still UNKNOWN: profit is stated before it. */
  taxPositionOpen: boolean;
}

export function transactionEconomics(tx: PilotTransaction): TransactionEconomics {
  const goods = D(tx.goodsValue.value ?? '0');
  const commission = D(tx.commission.totalAmount);
  const payment = D(tx.payment.feeAmount.value ?? '0')
    .plus(tx.payment.refundFee.value ?? '0')
    .plus(tx.payment.settlementFee.value ?? '0');
  const costs = D(tx.costs.acquisition.value ?? '0')
    .plus(tx.costs.operations.value ?? '0')
    .plus(tx.costs.support.value ?? '0')
    .plus(tx.costs.compliance.value ?? '0');
  const contribution = commission.minus(payment).minus(costs);

  return {
    id: tx.id,
    gmv: goods.toFixed(2),
    commission: commission.toFixed(2),
    paymentFees: payment.toFixed(2),
    costs: costs.toFixed(2),
    contribution: contribution.toFixed(2),
    contributionRate: commission.gt(0) ? contribution.div(commission).toFixed(4) : '0',
    goodsVatPassThrough: D(tx.goodsVat.value ?? '0').toFixed(2),
    taxPositionOpen: tx.commission.taxTreatment === 'UNKNOWN',
  };
}

export interface ConventionScenario {
  convention: ConventionRow['convention'];
  label: string;
  /** Measured contribution, after the VAT treatment this reading implies. */
  contribution: string;
  contributionRate: string;
  vatRemitted: string;
  /** Never a recommendation — the owner decides. */
  note: string;
}

export interface FeasibilityReport {
  currency: string;
  /** Measured totals only. */
  measured: {
    completed: number;
    gmv: string;
    commission: string;
    paymentFees: string;
    costs: string;
    contribution: string;
    contributionPerOrder: string;
    goodsVatPassThrough: string;
  };
  /** The three readings applied to the measured commission. No default. */
  conventions: ConventionScenario[];
  /**
   * Extrapolation from the measured average to a month and a year. Labelled a
   * projection because a pilot is not a month, however tidy the arithmetic.
   */
  projection: {
    basis: 'MEASURED_AVERAGE';
    ordersPerMonth: number;
    monthly: { revenue: string; paymentFees: string; costs: string; contribution: string };
    annual: { revenue: string; paymentFees: string; costs: string; contribution: string };
    fixedMonthly: string | null;
    /** Contribution after fixed costs, at the projected volume. */
    monthlyAfterFixed: string | null;
    breakEvenOrders: number | null;
    caveat: string;
  };
}

export function feasibilityReport(metrics: PilotMetrics): FeasibilityReport {
  const completed = metrics.completed;
  const commission = D(metrics.commission.total);
  const payment = D(metrics.payment.fees).plus(metrics.payment.refundFees).plus(metrics.payment.settlementFees);
  const costs = D(metrics.costs.total);
  const contribution = D(metrics.netContribution);

  const rows = conventionComparison(commission.toFixed(2), '0.19');
  const conventions: ConventionScenario[] = rows.map((row) => {
    const vat = D(row.vatRemitted);
    const adjusted = contribution.minus(row.convention === 'TTC' ? vat : 0);
    return {
      convention: row.convention,
      label: row.label,
      contribution: adjusted.toFixed(2),
      contributionRate: commission.gt(0) ? adjusted.div(commission).toFixed(4) : '0',
      vatRemitted: vat.toFixed(2),
      note: row.note,
    };
  });

  // A month from a pilot: use the measured per-order figures and the measured
  // pace, never a market guess.
  const ordersPerMonth = metrics.days > 0 ? Math.round((completed / metrics.days) * 30) : 0;
  const perOrder = {
    revenue: completed > 0 ? commission.div(completed) : D(0),
    payment: completed > 0 ? payment.div(completed) : D(0),
    costs: completed > 0 ? costs.div(completed) : D(0),
    contribution: completed > 0 ? contribution.div(completed) : D(0),
  };
  const fixedMonthly = metrics.fixedCosts ? D(metrics.fixedCosts.monthly) : null;
  const monthlyContribution = perOrder.contribution.mul(ordersPerMonth);
  const breakEvenOrders =
    fixedMonthly && perOrder.contribution.gt(0)
      ? Math.ceil(fixedMonthly.div(perOrder.contribution).toNumber())
      : null;

  return {
    currency: metrics.currency,
    measured: {
      completed,
      gmv: metrics.gmv,
      commission: metrics.commission.total,
      paymentFees: payment.toFixed(2),
      costs: costs.toFixed(2),
      contribution: contribution.toFixed(2),
      contributionPerOrder: metrics.contributionPerOrder,
      goodsVatPassThrough: metrics.goodsVatPassThrough,
    },
    conventions,
    projection: {
      basis: 'MEASURED_AVERAGE',
      ordersPerMonth,
      monthly: {
        revenue: perOrder.revenue.mul(ordersPerMonth).toFixed(2),
        paymentFees: perOrder.payment.mul(ordersPerMonth).toFixed(2),
        costs: perOrder.costs.mul(ordersPerMonth).toFixed(2),
        contribution: monthlyContribution.toFixed(2),
      },
      annual: {
        revenue: perOrder.revenue.mul(ordersPerMonth).mul(12).toFixed(2),
        paymentFees: perOrder.payment.mul(ordersPerMonth).mul(12).toFixed(2),
        costs: perOrder.costs.mul(ordersPerMonth).mul(12).toFixed(2),
        contribution: monthlyContribution.mul(12).toFixed(2),
      },
      fixedMonthly: fixedMonthly ? fixedMonthly.toFixed(2) : null,
      monthlyAfterFixed: fixedMonthly ? monthlyContribution.minus(fixedMonthly).toFixed(2) : null,
      breakEvenOrders,
      caveat:
        'Projection from the measured average, not a forecast: it assumes the pilot pace continues and that no fixed cost is missing.',
    },
  };
}
