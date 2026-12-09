import Decimal from 'decimal.js';

const D = (v: string | number) => new Decimal(v);

/**
 * HT, TTC, and the split invoice — the same 4% read three ways.
 *
 * The owner has not chosen a convention, so the pilot refuses to choose one for
 * them. What it can do is price the choice.
 *
 *   HT   — the 4% is net of VAT. Each party pays 2% plus 19% on that 2%.
 *          WASIT keeps 4% of GMV and remits the VAT it collected.
 *   TTC  — the 4% is all-in. WASIT keeps 4 ÷ 1.19 = 3.3613% and remits the rest.
 *          The loss is 19/119 = 15.9664% of revenue.
 *   SPLIT— identical arithmetic to HT, but it shows the invoice each party
 *          receives, because who can deduct the VAT decides who really pays it.
 */

export type Convention = 'HT' | 'TTC' | 'SPLIT';

/** 19/119 — the share of an all-in price that belongs to the tax office. */
export const TTC_SHARE = '0.1596638655';

export interface ConventionRow {
  convention: Convention;
  label: string;
  /** What WASIT keeps, in currency units, for a given gross commission. */
  netRevenue: string;
  /** What WASIT collects and remits on behalf of the tax office. */
  vatRemitted: string;
  /** What the seller is invoiced, all-in, when it pays a 2% commission. */
  sellerInvoice: string;
  /** What the buyer is invoiced, all-in, when it pays a 2% commission. */
  buyerInvoice: string;
  /** Whether a B2B buyer can deduct the VAT it pays on the commission. */
  buyerCanDeduct: boolean;
  /** Who ultimately bears the tax. */
  borneBy: string;
  note: string;
}

/**
 * @param grossCommission WASIT's 4% for the period, before any VAT.
 * @param vatRate 0.19 in Tunisia.
 */
export function conventionComparison(grossCommission: string, vatRate = '0.19'): ConventionRow[] {
  const gross = D(grossCommission);
  const rate = D(vatRate);
  const half = gross.div(2);
  const vatOnHalf = half.mul(rate);

  const htVat = gross.mul(rate);
  const ttcVat = gross.mul(TTC_SHARE);
  const ttcNet = gross.minus(ttcVat);

  return [
    {
      convention: 'HT',
      label: '4% HT — الضريبة تُضاف على العمولة وتُورَّد',
      netRevenue: gross.toFixed(2),
      vatRemitted: htVat.toFixed(2),
      sellerInvoice: half.plus(vatOnHalf).toFixed(2),
      buyerInvoice: half.plus(vatOnHalf).toFixed(2),
      buyerCanDeduct: true,
      borneBy: 'المشتري/البائع (كضريبة على مدخلاتهم، قابلة للخصم لمن هو مسجّل)',
      note: 'المنصة لا تتحمل الضريبة: تحصّلها وتورّدها. إيرادها يبقى 4% كاملاً.',
    },
    {
      convention: 'TTC',
      label: '4% TTC — الضريبة داخل العمولة وتتحملها المنصة',
      netRevenue: ttcNet.toFixed(2),
      vatRemitted: ttcVat.toFixed(2),
      sellerInvoice: half.toFixed(2),
      buyerInvoice: half.toFixed(2),
      buyerCanDeduct: false,
      borneBy: 'WASIT',
      note: 'العمولة المعلنة 4% تشمل الضريبة، فتبقى للمنصة 3.3613% فقط من GMV.',
    },
    {
      convention: 'SPLIT',
      label: '2% + 2% بفاتورتين منفصلتين مع بيان الضريبة',
      netRevenue: gross.toFixed(2),
      vatRemitted: htVat.toFixed(2),
      sellerInvoice: half.plus(vatOnHalf).toFixed(2),
      buyerInvoice: half.plus(vatOnHalf).toFixed(2),
      buyerCanDeduct: true,
      borneBy: 'كل طرف على فاتورته (B2B يخصم، B2C لا يخصم)',
      note: 'حسابياً مثل HT، لكنه يوضّح أن مشتري B2C لا يخصم الضريبة — فيصبح 2% فعلياً 2.38% عليه.',
    },
  ];
}

export interface MatrixRow {
  basketTnd: string;
  paymentRate: string;
  convention: Convention;
  gmv: string;
  grossRevenue: string;
  netRevenue: string;
  vatRemitted: string;
  paymentCost: string;
  complianceCost: string;
  /** Revenue minus variable cost, per order — what each extra order contributes. */
  contributionPerOrder: string;
  contributionMarginRate: string;
  breakEvenOrders: number | null;
  netProfitAt500: string;
  marginAt500: string;
}

export interface MatrixInput {
  baskets: string[];
  paymentRates: string[];
  conventions: Convention[];
  /** Per-order and monthly figures the engine already computed for TN. */
  engine: {
    orders: string;
    fixedMonthlyCost: string;
    compliancePerOrder: string;
    operatingMonthly: string;
    /** Engine rows keyed by `${basket}|${paymentRate}`. */
    byKey: Record<string, { revenue: string; paymentCost: string; complianceCost: string; netProfit: string; ceilingMarginRate: string }>;
  };
}

/**
 * Builds the sensitivity matrix. It reuses the engine's numbers rather than
 * recomputing the money formula, so a change in the engine moves the matrix too.
 */
export function buildMatrix(input: MatrixInput): MatrixRow[] {
  const rows: MatrixRow[] = [];
  const fixed = D(input.engine.fixedMonthlyCost);
  const orders = D(input.engine.orders);

  for (const basket of input.baskets) {
    for (const paymentRate of input.paymentRates) {
      const engineRow = input.engine.byKey[`${basket}|${paymentRate}`];
      if (!engineRow) continue;
      const revenue = D(engineRow.revenue);
      const commissionPerOrder = revenue.div(orders);
      const contributionPerOrder = commissionPerOrder.mul(engineRow.ceilingMarginRate);

      for (const convention of input.conventions) {
        const vatRemitted = convention === 'TTC' ? revenue.mul(TTC_SHARE) : D(0);
        const netRevenue = revenue.minus(vatRemitted);
        const netProfit = D(engineRow.netProfit).minus(vatRemitted);
        // Under TTC the VAT leaves before anything else, so each order contributes
        // less and break-even moves further away.
        const contribution = contributionPerOrder.minus(vatRemitted.div(orders));
        rows.push({
          basketTnd: basket,
          paymentRate,
          convention,
          gmv: D(basket).mul(orders).toFixed(2),
          grossRevenue: revenue.toFixed(2),
          netRevenue: netRevenue.toFixed(2),
          vatRemitted: vatRemitted.toFixed(2),
          paymentCost: engineRow.paymentCost,
          complianceCost: engineRow.complianceCost,
          contributionPerOrder: contribution.toFixed(2),
          contributionMarginRate: netRevenue.gt(0) ? contribution.mul(orders).div(netRevenue).toFixed(4) : '0',
          breakEvenOrders: contribution.gt(0) ? Math.ceil(fixed.div(contribution).toNumber()) : null,
          netProfitAt500: netProfit.toFixed(2),
          marginAt500: netRevenue.gt(0) ? netProfit.div(netRevenue).toFixed(4) : '0',
        });
      }
    }
  }
  return rows;
}
