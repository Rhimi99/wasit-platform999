import Decimal from 'decimal.js';

const D = (v: string | number) => new Decimal(v);
import { evaluateMarketEconomics, type MarketEconomics } from '../market-economics/index.js';
import type { CommissionPolicy } from '../market-entry/index.js';
import { TN_EVIDENCE, evidenceSummary, type EvidenceRecord } from './evidence.js';
import { derivedBasketTnd, tnPilotInput } from './inputs.js';
import { value } from '../market-economics/types.js';
import { buildMatrix, conventionComparison } from './conventions.js';
export { conventionComparison } from './conventions.js';

/**
 * The Tunisian pilot: one market, two VAT conventions, three scenarios.
 *
 * The engine answers "what is left after cost". It deliberately does NOT decide
 * how the 19% on the commission is borne, because that is a pricing decision and
 * a legal question, not an arithmetic one. This module runs both readings:
 *
 *   HT  — the 4% is quoted excluding VAT. WASIT adds 19% on top, collects it and
 *         remits it. The VAT never touches profit; it is not revenue either.
 *   TTC — the 4% is quoted all-in. WASIT keeps 4 ÷ 1.19 = 3.36% and the rest
 *         leaves. The cost is 19/119 of the commission = 15.97% of revenue.
 *
 * Presenting one without the other would hide the single largest lever on
 * Tunisian profitability.
 */

export type VatConvention = 'HT' | 'TTC';

/** 19/119 — the share of an all-in price that belongs to the tax office. */
export const TTC_VAT_SHARE = '0.1596638655';

export interface TnCase {
  convention: VatConvention;
  /** What the VAT on the commission costs WASIT under this convention. */
  commissionVatCost: string;
  /** What WASIT collects and remits — never revenue, never profit. */
  commissionVatCollected: string;
  economics: MarketEconomics;
  /** Engine net profit, adjusted for the commission VAT. */
  netProfitAfterCommissionVat: string;
  marginAfterCommissionVat: string;
}

export interface TnPilotResult {
  at: string;
  currencyCode: string;
  basket: { amount: string; derivation: string };
  cases: TnCase[];
  evidence: ReturnType<typeof evidenceSummary>;
  /** Everything the pilot could not settle, in plain terms. */
  openQuestions: { id: string; question: string }[];
  /** Inputs still resting on an assumption. */
  assumedInputs: string[];
}

export const TN_OPEN_QUESTIONS: { id: string; question: string }[] = [
  {
    id: 'tax.commissionTreatment',
    question:
      'هل تؤكد المادة 10 من مجلة الضريبة على القيمة المضافة أن عمولة الوساطة تخضع للمعدل العام 19%؟ القاعدة العامة (مكان الاستعمال) مقروءة من مصدر رسمي، لكن نص المادة نفسها لم يُقرأ بعد.',
  },
  {
    id: 'tax.commissionPricingConvention',
    question:
      'هل تُعلن عمولة 4% صافية من الضريبة (HT) أم شاملة لها (TTC)؟ الفرق بين القراءتين يبلغ 15.97% من إيراد المنصة — وهو أكبر عامل منفرد في ربحية تونس.',
  },
  {
    id: 'tax.registrationThreshold',
    question:
      'ما حد التسجيل الفعلي المطبق على WASIT (النظام العادي أم نظام المؤسسات الصغرى)؟ يحدد ما إذا كانت الفاتورة تصدر بالضريبة من اليوم الأول.',
  },
  {
    id: 'fx.tndPerUsd',
    question:
      'سعر الصرف الرسمي المستخدم لتحويل متوسط السلة من الدولار إلى الدينار — لم يُقرأ من مصدر رسمي، والرقم الحالي افتراض تخطيطي (3.10).',
  },
  {
    id: 'cost.operating.monthly',
    question:
      'عرض سعر فعلي للتشغيل المحلي (إيجار/أجر/استضافة) — كل أرقام التشغيل والامتثال في هذا الملف افتراضات داخلية غير مسعّرة.',
  },
];

function commissionVat(convention: VatConvention, revenue: string): { cost: string; collected: string } {
  const gross = D(revenue);
  if (convention === 'HT') {
    return { cost: '0.00', collected: gross.mul('0.19').toFixed(2) };
  }
  const cost = gross.mul(TTC_VAT_SHARE);
  return { cost: cost.toFixed(2), collected: '0.00' };
}

export function runTnPilot(options: {
  at: string;
  policy: CommissionPolicy;
  records?: EvidenceRecord[];
}): TnPilotResult {
  const records = options.records ?? TN_EVIDENCE;
  const input = tnPilotInput(records);
  const economics = evaluateMarketEconomics('TN', { at: options.at, policy: options.policy, input });
  if (!economics) throw new Error('TN is not a known market');

  const cases: TnCase[] = (['HT', 'TTC'] as VatConvention[]).map((convention) => {
    const base = economics.scenarios.find((s) => s.name === 'base');
    if (!base) throw new Error('The pilot produced no base scenario');
    const { cost, collected } = commissionVat(convention, base.totalRevenue);
    const net = D(base.netProfit).minus(cost);
    const margin = D(base.totalRevenue).gt(0) ? net.div(base.totalRevenue) : D(0);
    return {
      convention,
      commissionVatCost: cost,
      commissionVatCollected: collected,
      economics,
      netProfitAfterCommissionVat: net.toFixed(2),
      marginAfterCommissionVat: margin.toFixed(4),
    };
  });

  return {
    at: options.at,
    currencyCode: economics.currencyCode,
    basket: { amount: derivedBasketTnd(records).amount, derivation: derivedBasketTnd(records).derivation },
    cases,
    evidence: evidenceSummary(records),
    openQuestions: TN_OPEN_QUESTIONS,
    assumedInputs: economics.assumedInputs.map((a) => a.field),
  };
}

/**
 * The gate re-checks data quality on its own inputs, so the pilot hands it the
 * same values it used. An ASSUMED input becomes UNKNOWN there on purpose: the
 * gate must see "nobody measured this", not "WASIT thinks so".
 */
export function tnGateInput(records: EvidenceRecord[] = TN_EVIDENCE) {
  const input = tnPilotInput(records);
  const toSourced = (v: { value: string | null; quality: string; source: string | null; asOf: string | null; note?: string }) => ({
    value: v.value,
    confidence: v.quality === 'VERIFIED' ? ('OFFICIAL' as const) : v.quality === 'ESTIMATED' ? ('ESTIMATE' as const) : ('UNKNOWN' as const),
    source: v.quality === 'ASSUMED' ? null : v.source,
    asOf: v.quality === 'ASSUMED' ? null : v.asOf,
    note: v.note,
  });
  return {
    averageOrderValue: toSourced(input.averageOrderValue),
    monthlyOrders: toSourced(input.monthlyOrders),
    paymentFeeRate: toSourced(input.paymentFeeRate),
    paymentFixedFee: toSourced(input.paymentFixedFee),
    fxSpreadRate: toSourced(input.fxSpreadRate),
    complianceCostPerOrder: toSourced(input.complianceCostPerOrder),
    complianceCostMonthly: toSourced(input.complianceCostMonthly),
    operatingCostMonthly: toSourced(input.operatingCostMonthly),
    invoicingCostMonthly: toSourced(input.invoicingCostMonthly),
  };
}

/**
 * A B2B reading of the same market: same costs, a larger basket. The basket is
 * an ASSUMED business-mix choice, so the result is a sensitivity, not a finding.
 */
export function runTnB2bSensitivity(options: { at: string; policy: CommissionPolicy; basketTnd?: string; records?: EvidenceRecord[] }) {
  const records = options.records ?? TN_EVIDENCE;
  const input = tnPilotInput(records);
  const basket = options.basketTnd ?? '1000.00';
  const economics = evaluateMarketEconomics('TN', {
    at: options.at,
    policy: options.policy,
    input: {
      ...input,
      averageOrderValue: value(basket, 'ASSUMED', 'WASIT B2B basket assumption — not measured', '2026-11-20', 'Sensitivity only: a B2B basket is larger than the market-wide e-payment average.'),
    },
  });
  const base = economics?.scenarios.find((s) => s.name === 'base') ?? null;
  return {
    basketTnd: basket,
    base,
    note: 'Sensitivity, not evidence: the basket is chosen, not measured.',
  };
}

/**
 * The sensitivity matrix: four baskets × two payment rates × two conventions.
 * Every row comes from the engine, so the matrix cannot disagree with the pilot.
 */
export function buildTnMatrix(options: {
  at: string;
  policy: CommissionPolicy;
  baskets?: string[];
  paymentRates?: string[];
  conventions?: ('HT' | 'TTC' | 'SPLIT')[];
  records?: EvidenceRecord[];
}) {
  const records = options.records ?? TN_EVIDENCE;
  const base = tnPilotInput(records);
  const baskets = options.baskets ?? ['63.23', '150', '250', '1000'];
  const paymentRates = options.paymentRates ?? ['0.019', '0.029'];
  const conventions = options.conventions ?? ['HT', 'TTC'];

  const byKey: Record<string, { revenue: string; paymentCost: string; complianceCost: string; netProfit: string; ceilingMarginRate: string }> = {};
  for (const basket of baskets) {
    for (const rate of paymentRates) {
      const economics = evaluateMarketEconomics('TN', {
        at: options.at,
        policy: options.policy,
        input: {
          ...base,
          averageOrderValue: value(basket, 'ASSUMED', 'Basket sensitivity — chosen, not measured', '2026-11-20'),
          paymentFeeRate: value(rate, 'ASSUMED', 'Payment-rate sensitivity — published tariff applied as a range', '2026-11-20'),
        },
      });
      const b = economics?.scenarios.find((s) => s.name === 'base');
      if (!b) continue;
      byKey[`${basket}|${rate}`] = {
        revenue: b.totalRevenue,
        paymentCost: b.paymentCost,
        complianceCost: b.complianceCost,
        netProfit: b.netProfit,
        ceilingMarginRate: b.ceilingMarginRate,
      };
    }
  }

  return buildMatrix({
    baskets,
    paymentRates,
    conventions,
    engine: {
      orders: '500',
      fixedMonthlyCost: '1600',
      compliancePerOrder: '0.10',
      operatingMonthly: '1200',
      byKey,
    },
  });
}

/** The summary the Market Entry Gate consumes, taken from the recommended convention. */
export function tnGateSummary(result: TnPilotResult) {
  const chosen = result.cases.find((c) => c.convention === 'HT')!;
  const base = chosen.economics.scenarios.find((s) => s.name === 'base')!;
  const conservative = chosen.economics.scenarios.find((s) => s.name === 'conservative')!;
  return {
    basis: chosen.economics.basis,
    dataQuality: chosen.economics.dataQuality,
    currencyCode: chosen.economics.currencyCode,
    base: {
      totalRevenue: base.totalRevenue,
      netProfit: base.netProfit,
      marginRate: base.marginRate,
      breakEvenOrders: base.breakEvenOrders,
      ceilingMarginRate: base.ceilingMarginRate,
    },
    conservativeNetProfit: conservative.netProfit,
    caveats: chosen.economics.caveats,
  };
}
