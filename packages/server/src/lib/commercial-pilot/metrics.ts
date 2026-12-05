import Decimal from 'decimal.js';
import type { FixedCostRecord, PilotTransaction } from './types.js';
import { unknownFields } from './types.js';

const D = (v: string | number) => new Decimal(v);

/**
 * What the pilot actually measured.
 *
 * Every figure is either MEASURED (it comes from a completed transaction) or it
 * is absent. There is no blending: a projected month is a separate object, and
 * the dashboard never shows it beside measured totals without a label.
 */

export interface ChannelSplit {
  channel: 'B2B' | 'B2C';
  count: number;
  gmv: string;
  commission: string;
  share: string;
}

export interface ScopeSplit {
  scope: 'DOMESTIC' | 'CROSS_BORDER';
  count: number;
  gmv: string;
  share: string;
}

export interface StatusSplit {
  status: PilotTransaction['status'];
  count: number;
  share: string;
}

export interface MissingField {
  field: string;
  records: number;
}

export interface PilotMetrics {
  currency: string;
  /** Records admitted to the store, whatever their status. */
  totalRecords: number;
  /** Real completed transactions. Synthetic records never enter this count. */
  completed: number;
  /**
   * Synthetic records are kept, audited and displayed, but they are excluded
   * from every measured figure and from gate sufficiency.
   */
  synthetic: { total: number; completed: number; excluded: boolean };
  gmv: string;
  averageBasket: string;
  commission: {
    seller: string;
    buyer: string;
    total: string;
    /** True when the seller + buyer amounts do not equal the total. */
    integrityOk: boolean;
  };
  payment: {
    fees: string;
    refundFees: string;
    settlementFees: string;
    /** Fees actually incurred on refunded orders: money moved, so it counts. */
    refundedFees: string;
    /** True when any completed transaction has an UNKNOWN payment fee. */
    hasUnknownFees: boolean;
  };
  costs: { acquisition: string; operations: string; support: string; compliance: string; total: string };
  /** Commission − (payment + costs), per completed transaction, summed. */
  netContribution: string;
  contributionPerOrder: string;
  /** Goods VAT seen in the data. Never revenue, never profit. */
  goodsVatPassThrough: string;
  statuses: StatusSplit[];
  channels: ChannelSplit[];
  scopes: ScopeSplit[];
  missing: MissingField[];
  /** How much of the picture is actually measured. */
  confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceReasons: string[];
  firstOccurredAt: string | null;
  lastOccurredAt: string | null;
  days: number;
  fixedCosts: {
    /** operationsMonthly + complianceMonthly + otherMonthly, summed once. */
    monthly: string;
    operations: string;
    compliance: string;
    other: string;
    period: string | null;
    evidenced: boolean;
  } | null;
}

function sum(list: string[]): Decimal {
  return list.reduce((acc, v) => acc.plus(D(v)), D(0));
}

function share(part: number, total: number): string {
  return total === 0 ? '0' : (part / total).toFixed(4);
}

const CONFIDENCE_ORDER = ['NONE', 'LOW', 'MEDIUM', 'HIGH'] as const;

/**
 * Confidence is a function of volume and coverage, not of how the numbers look.
 * 30 completed transactions over 14 days is the first point at which a pattern
 * can be called a pattern; 100 over 30 days is the point at which it can be
 * called a month.
 */
export function assessConfidence(metrics: {
  completed: number;
  days: number;
  missing: MissingField[];
  hasUnknownFees: boolean;
}): { level: PilotMetrics['confidence']; reasons: string[] } {
  const reasons: string[] = [];
  if (metrics.completed === 0) return { level: 'NONE', reasons: ['No completed transaction has been measured.'] };

  let index = 0;
  if (metrics.completed >= 30 && metrics.days >= 14) index = 1;
  else reasons.push(`Only ${metrics.completed} completed transactions over ${metrics.days} days (30 over 14 days is the first usable sample).`);

  if (metrics.completed >= 60 && metrics.days >= 21) index = Math.max(index, 1);
  if (metrics.completed >= 100 && metrics.days >= 30) index = 2;
  else if (index >= 1) reasons.push('Fewer than 100 completed transactions over 30 days: the month is still a sketch.');

  if (metrics.completed >= 300 && metrics.days >= 60) index = 3;

  if (metrics.hasUnknownFees) {
    index = Math.min(index, 1);
    reasons.push('At least one completed transaction has no measured payment fee.');
  }
  const critical = metrics.missing.filter((m) => m.field === 'payment.feeAmount' || m.field === 'goodsValue');
  if (critical.length > 0) {
    index = Math.min(index, 1);
    reasons.push('Critical fields (goods value or payment fee) are missing on some records.');
  }

  return { level: CONFIDENCE_ORDER[index], reasons };
}

export function computeMetrics(
  transactions: PilotTransaction[],
  fixedCosts: FixedCostRecord | null = null,
  currency = 'TND',
): PilotMetrics {
  const real = transactions.filter((t) => !t.synthetic);
  const completed = real.filter((t) => t.status === 'COMPLETED');
  // A refunded order earned no commission, but it did cost a payment fee and a
  // refund fee. Those are real money and belong in the cost side, not in GMV.
  const refunded = real.filter((t) => t.status === 'REFUNDED');
  const goods = completed.map((t) => t.goodsValue.value).filter((v): v is string => v !== null);
  const gmv = sum(goods);

  const seller = sum(completed.map((t) => t.commission.sellerAmount));
  const buyer = sum(completed.map((t) => t.commission.buyerAmount));
  const totalCommission = sum(completed.map((t) => t.commission.totalAmount));

  const feeValues = completed.map((t) => t.payment.feeAmount.value);
  const hasUnknownFees = feeValues.some((v) => v === null);
  const fees = sum(feeValues.filter((v): v is string => v !== null));

  const refundFees = sum(
    completed.map((t) => t.payment.refundFee.value).filter((v): v is string => v !== null),
  );
  const settlementFees = sum(
    completed.map((t) => t.payment.settlementFee.value).filter((v): v is string => v !== null),
  );
  const refundedFees = sum(
    refunded.flatMap((t) => [t.payment.feeAmount.value, t.payment.refundFee.value, t.payment.settlementFee.value])
      .filter((v): v is string => v !== null),
  );

  const costOf = (pick: (t: PilotTransaction) => string | null) =>
    sum(completed.map(pick).filter((v): v is string => v !== null));
  const acquisition = costOf((t) => t.costs.acquisition.value);
  const operations = costOf((t) => t.costs.operations.value);
  const support = costOf((t) => t.costs.support.value);
  const compliance = costOf((t) => t.costs.compliance.value);
  const costTotal = acquisition.plus(operations).plus(support).plus(compliance);

  const netContribution = totalCommission
    .minus(fees)
    .minus(refundFees)
    .minus(settlementFees)
    .minus(costTotal)
    .minus(refundedFees);
  const perOrder = completed.length > 0 ? netContribution.div(completed.length) : D(0);

  const goodsVat = sum(
    completed.map((t) => t.goodsVat.value).filter((v): v is string => v !== null),
  );

  const missingMap = new Map<string, number>();
  for (const t of real) {
    for (const field of unknownFields(t)) missingMap.set(field, (missingMap.get(field) ?? 0) + 1);
  }
  const missing = [...missingMap.entries()]
    .map(([field, records]) => ({ field, records }))
    .sort((a, b) => b.records - a.records);

  const dates = real.map((t) => t.occurredAt).sort();
  const first = dates[0] ?? null;
  const last = dates[dates.length - 1] ?? null;
  const days =
    first && last ? Math.max(1, Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1) : 0;

  const channelSplit: ChannelSplit[] = (['B2B', 'B2C'] as const).map((channel) => {
    const rows = completed.filter((t) => t.channel === channel);
    const cGmv = sum(rows.map((t) => t.goodsValue.value).filter((v): v is string => v !== null));
    return {
      channel,
      count: rows.length,
      gmv: cGmv.toFixed(2),
      commission: sum(rows.map((t) => t.commission.totalAmount)).toFixed(2),
      share: share(rows.length, completed.length),
    };
  });

  const scopeSplit: ScopeSplit[] = (['DOMESTIC', 'CROSS_BORDER'] as const).map((scope) => {
    const rows = completed.filter((t) => t.scope === scope);
    return {
      scope,
      count: rows.length,
      gmv: sum(rows.map((t) => t.goodsValue.value).filter((v): v is string => v !== null)).toFixed(2),
      share: share(rows.length, completed.length),
    };
  });

  const statusSplit: StatusSplit[] = (['COMPLETED', 'PENDING', 'CANCELLED', 'REFUNDED'] as const).map((status) => {
    const count = real.filter((t) => t.status === status).length;
    return { status, count, share: share(count, real.length) };
  });

  const confidence = assessConfidence({
    completed: completed.length,
    days,
    missing,
    hasUnknownFees,
  });

  const fixedMonthly = fixedCosts
    ? sum([
        fixedCosts.operationsMonthly.value ?? '0',
        fixedCosts.complianceMonthly.value ?? '0',
        fixedCosts.otherMonthly.value ?? '0',
      ])
    : null;

  const syntheticRows = transactions.filter((t) => t.synthetic);

  return {
    currency,
    totalRecords: real.length,
    completed: completed.length,
    synthetic: {
      total: syntheticRows.length,
      completed: syntheticRows.filter((t) => t.status === 'COMPLETED').length,
      excluded: syntheticRows.length > 0,
    },
    gmv: gmv.toFixed(2),
    averageBasket: completed.length > 0 ? gmv.div(completed.length).toFixed(2) : '0.00',
    commission: {
      seller: seller.toFixed(2),
      buyer: buyer.toFixed(2),
      total: totalCommission.toFixed(2),
      integrityOk: seller.plus(buyer).minus(totalCommission).abs().lte(0.05),
    },
    payment: {
      fees: fees.toFixed(2),
      refundFees: refundFees.toFixed(2),
      settlementFees: settlementFees.toFixed(2),
      refundedFees: refundedFees.toFixed(2),
      hasUnknownFees,
    },
    costs: {
      acquisition: acquisition.toFixed(2),
      operations: operations.toFixed(2),
      support: support.toFixed(2),
      compliance: compliance.toFixed(2),
      total: costTotal.toFixed(2),
    },
    netContribution: netContribution.toFixed(2),
    contributionPerOrder: perOrder.toFixed(2),
    goodsVatPassThrough: goodsVat.toFixed(2),
    statuses: statusSplit,
    channels: channelSplit,
    scopes: scopeSplit,
    missing,
    confidence: confidence.level,
    confidenceReasons: confidence.reasons,
    firstOccurredAt: first,
    lastOccurredAt: last,
    days,
    fixedCosts: fixedCosts
      ? {
          monthly: fixedMonthly!.toFixed(2),
          operations: D(fixedCosts.operationsMonthly.value ?? '0').toFixed(2),
          compliance: D(fixedCosts.complianceMonthly.value ?? '0').toFixed(2),
          other: D(fixedCosts.otherMonthly.value ?? '0').toFixed(2),
          period: fixedCosts.period,
          evidenced:
            fixedCosts.operationsMonthly.evidence === 'MEASURED' || fixedCosts.complianceMonthly.evidence === 'MEASURED',
        }
      : null,
  };
}
