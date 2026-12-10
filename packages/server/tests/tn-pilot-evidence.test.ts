import { describe, expect, it } from 'vitest';
import {
  TN_EVIDENCE,
  derivedBasketTnd,
  evidenceSummary,
  runTnB2bSensitivity,
  runTnPilot,
  tnGateInput,
  tnGateSummary,
  validateEvidenceRegister,
  type EvidenceRecord,
} from '../src/lib/tn-pilot/index.js';
import { evaluateOne } from '../src/lib/market-entry/index.js';
import { TTC_VAT_SHARE } from '../src/lib/tn-pilot/analysis.js';

/**
 * The pilot's whole value is that it does not flatter the numbers. These tests
 * hold the register, the derivation and the gate to that.
 */

const AT = '2026-11-20';
const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };
const clone = (): EvidenceRecord[] => TN_EVIDENCE.map((r) => ({ ...r }));

describe('the evidence register enforces its own rules', () => {
  it('is internally sound', () => {
    expect(validateEvidenceRegister(TN_EVIDENCE)).toEqual([]);
  });

  it('refuses a MEASURED value with no link', () => {
    const records = clone();
    records[0].url = null;
    expect(validateEvidenceRegister(records).join(' ')).toMatch(/MEASURED needs a url/);
  });

  it('refuses a MEASURED value with no date on the source', () => {
    const records = clone();
    records[0].sourceDate = null;
    expect(validateEvidenceRegister(records).join(' ')).toMatch(/needs the source's own date/);
  });

  it('refuses an UNKNOWN that carries a number', () => {
    const records = clone();
    const unknown = records.find((r) => r.id === 'fx.tndPerUsd')!;
    unknown.value = '0';
    expect(validateEvidenceRegister(records).join(' ')).toMatch(/UNKNOWN must carry null/);
  });

  it('refuses an assumption that claims an authority', () => {
    const records = clone();
    records.find((r) => r.id === 'activity.monthlyOrders')!.authority = 'OFFICIAL';
    expect(validateEvidenceRegister(records).join(' ')).toMatch(/cannot claim an authority/);
  });

  it('stores percentages as decimal fractions, not as "19"', () => {
    const records = clone();
    records.find((r) => r.id === 'payment.rate.national')!.value = '1.9';
    expect(validateEvidenceRegister(records).join(' ')).toMatch(/decimal fraction/);
  });
});

describe('what is measured, what is estimated, what nobody knows', () => {
  const summary = evidenceSummary(TN_EVIDENCE);

  it('counts the register honestly', () => {
    expect(summary.total).toBe(33);
    expect(summary.measured).toBe(11);
    expect(summary.estimated).toBe(7);
    expect(summary.assumed).toBe(9);
    expect(summary.unknown).toBe(6);
  });

  it('names every unknown', () => {
    expect(summary.unknownIds.sort()).toEqual([
      'cost.commercialQuote',
      'fx.tndPerUsd',
      'payment.refundFee',
      'payment.settlementTerms',
      'tax.commissionPricingConvention',
      'tax.registrationThreshold',
    ]);
  });

  it('never turns an unknown into a zero', () => {
    for (const r of TN_EVIDENCE.filter((x) => x.type === 'UNKNOWN')) {
      expect(r.value, r.id).toBeNull();
    }
  });

  it('does not call the Ministry page VERIFIED when it contradicts itself', () => {
    const rate = TN_EVIDENCE.find((r) => r.id === 'vat.standardRate')!;
    expect(rate.type).toBe('ESTIMATED');
  });

  it('records the stale ministerial page as a conflict, not as a rate', () => {
    const stale = TN_EVIDENCE.find((r) => r.id === 'vat.ministerialOverview.stale')!;
    expect(stale.value).toContain('18%');
    expect(stale.confidence).toBe('LOW');
    expect(stale.notes).toMatch(/CONFLICT/);
  });

  it('keeps the provider tariff below official status', () => {
    const pay = TN_EVIDENCE.find((r) => r.id === 'payment.rate.national')!;
    expect(pay.type).toBe('MEASURED');
    expect(pay.authority).toBe('PROVIDER');
    expect(pay.confidence).toBe('MEDIUM');
  });
});

describe('the basket is derived, and says so', () => {
  it('does the arithmetic in the open', () => {
    const basket = derivedBasketTnd();
    expect(basket.amount).toBe('63.23');
    expect(basket.derivation).toContain('412000000');
    expect(basket.derivation).toContain('20200000');
  });

  it('is ESTIMATED, never VERIFIED — it rests on an assumed FX rate', () => {
    expect(derivedBasketTnd().quality).toBe('ESTIMATED');
    const fx = TN_EVIDENCE.find((r) => r.id === 'fx.planningTndPerUsd')!;
    expect(fx.type).toBe('ASSUMED');
  });
});

describe('the three scenarios', () => {
  const pilot = runTnPilot({ at: AT, policy: POLICY });
  const base = pilot.cases[0].economics.scenarios.find((s) => s.name === 'base')!;

  it('computes all three', () => {
    expect(pilot.cases[0].economics.scenarios.map((s) => s.name)).toEqual(['conservative', 'base', 'optimistic']);
  });

  it('charges 2% + 2% on the basket and nothing else', () => {
    expect(base.gmv).toBe('31615.00');
    expect(base.sellerCommission).toBe('632.50');
    expect(base.buyerCommission).toBe('632.50');
    expect(base.totalRevenue).toBe('1265.00');
    // The commission is rounded to 2 decimals per order, so the monthly total
    // can differ from 4% of GMV by a few piastres — never by a meaningful sum.
    expect(Number(base.totalRevenue)).toBeCloseTo(Number(base.gmv) * 0.04, 0);
  });

  it('reads the commission from policy, so a different policy moves the revenue', () => {
    const other = runTnPilot({ at: AT, policy: { sellerRate: '0.03', buyerRate: '0.01', policyRef: 'test' } });
    const b = other.cases[0].economics.scenarios.find((s) => s.name === 'base')!;
    expect(b.sellerCommission).toBe('948.75');
    expect(b.buyerCommission).toBe('316.25');
    expect(b.totalRevenue).toBe('1265.00');
  });

  it('keeps the goods VAT out of revenue and out of profit', () => {
    expect(base.goodsTaxPassThrough).toBe('6005.00'); // 19% of GMV
    const rebuilt =
      Number(base.totalRevenue) -
      Number(base.paymentCost) -
      Number(base.fxCost) -
      Number(base.complianceCost) -
      Number(base.operatingCost) -
      Number(base.commissionTax);
    expect(Math.abs(Number(base.netProfit) - rebuilt)).toBeLessThan(0.02);
  });

  it('loses money at 500 orders and says at what volume it stops', () => {
    expect(Number(base.netProfit)).toBeLessThan(0);
    expect(base.breakEvenOrders).toBe(1356);
    expect(base.breakEvenOrders!).toBeGreaterThan(500);
  });

  it('shows a ceiling that the small basket caps', () => {
    expect(Number(base.ceilingMarginRate)).toBeGreaterThan(0.4);
    expect(Number(base.ceilingMarginRate)).toBeLessThan(0.5);
  });
});

describe('the two VAT conventions are not the same business', () => {
  const pilot = runTnPilot({ at: AT, policy: POLICY });
  const ht = pilot.cases.find((c) => c.convention === 'HT')!;
  const ttc = pilot.cases.find((c) => c.convention === 'TTC')!;

  it('collects the VAT without touching profit when the commission is quoted HT', () => {
    expect(ht.commissionVatCost).toBe('0.00');
    expect(ht.commissionVatCollected).toBe('240.35'); // 1265 × 19%
  });

  it('pays 19/119 of the revenue when the commission is quoted all-in', () => {
    expect(ttc.commissionVatCost).toBe('201.97');
    expect(Number(ttc.commissionVatCost)).toBeCloseTo(1265 * Number(TTC_VAT_SHARE), 2);
    expect(ttc.commissionVatCollected).toBe('0.00');
  });

  it('loses exactly the VAT share more under the all-in reading', () => {
    expect(Number(ttc.netProfitAfterCommissionVat) - Number(ht.netProfitAfterCommissionVat)).toBeCloseTo(-201.97, 2);
    expect(Number(ttc.marginAfterCommissionVat)).toBeLessThan(Number(ht.marginAfterCommissionVat));
  });

  it('never counts collected VAT as revenue', () => {
    const base = ht.economics.scenarios.find((s) => s.name === 'base')!;
    expect(Number(base.totalRevenue)).toBe(1265);
    expect(Number(base.totalRevenue) + Number(ht.commissionVatCollected)).toBeGreaterThan(Number(base.totalRevenue));
  });
});

describe('the gate', () => {
  const pilot = runTnPilot({ at: AT, policy: POLICY });
  const evaluation = evaluateOne('TN', {
    at: AT,
    commissionPolicy: POLICY,
    economics: tnGateSummary(pilot),
    input: tnGateInput() as never,
  });

  it('stays at REVIEW', () => {
    expect(evaluation.decision).toBe('REVIEW');
  });

  it('never says GO while the commission treatment is open', () => {
    expect(evaluation.blockers.some((b) => b.code === 'TAX_COMMISSION_TREATMENT_UNRESOLVED')).toBe(true);
    expect(evaluation.decision).not.toBe('GO');
  });

  it('does not refuse Tunisia for its tax rate', () => {
    expect(evaluation.decision).not.toBe('NO-GO');
    expect(evaluation.blockers.every((b) => b.code !== 'ECONOMICS_NEGATIVE_PROFIT_EVIDENCED')).toBe(true);
  });

  it('reports the economics as illustrative, not as evidence', () => {
    expect(evaluation.blockers.some((b) => b.code === 'ECONOMICS_ILLUSTRATIVE_ONLY')).toBe(true);
    expect(evaluation.economics?.basis).toBe('HYPOTHESIS');
  });

  it('does not launder an assumption into data', () => {
    const input = tnGateInput();
    expect(input.monthlyOrders.confidence).toBe('UNKNOWN');
    expect(input.monthlyOrders.source).toBeNull();
    expect(input.averageOrderValue.confidence).toBe('ESTIMATE');
    expect(input.paymentFeeRate.confidence).toBe('ESTIMATE');
  });

  it('lists exactly the evidence still missing', () => {
    const codes = evaluation.blockers.map((b) => b.code).sort();
    expect(codes).toEqual([
      'COMPLIANCE_PROGRAMS_UNKNOWN',
      'ECONOMICS_ILLUSTRATIVE_ONLY',
      'PAYMENT_PROVIDERS_UNKNOWN',
      'TAX_COMMISSION_TREATMENT_UNRESOLVED',
    ]);
  });
});

describe('the basket, not the tax, decides Tunisia', () => {
  it('turns profitable on a B2B basket, and is labelled a sensitivity', () => {
    const b2b = runTnB2bSensitivity({ at: AT, policy: POLICY });
    expect(Number(b2b.base!.netProfit)).toBeGreaterThan(0);
    expect(Number(b2b.base!.marginRate)).toBeGreaterThan(0.4);
    expect(b2b.base!.breakEvenOrders).toBe(80);
    expect(b2b.note).toMatch(/Sensitivity/);
  });

  it('same costs, same tax, opposite conclusion — so the basket is the lever', () => {
    const b2c = runTnPilot({ at: AT, policy: POLICY }).cases[0].economics.scenarios.find((s) => s.name === 'base')!;
    const b2b = runTnB2bSensitivity({ at: AT, policy: POLICY }).base!;
    expect(Number(b2c.netProfit)).toBeLessThan(0);
    expect(Number(b2b.netProfit)).toBeGreaterThan(0);
    expect(b2c.goodsTaxPassThrough).not.toBe(b2b.goodsTaxPassThrough);
  });
});

describe('the pilot cannot act', () => {
  it('exports nothing that opens, closes or activates a market', async () => {
    const mod = await import('../src/lib/tn-pilot/index.js');
    const forbidden = Object.keys(mod).filter((k) => /^(activate|deactivate|open|close|enable|disable|launch)/i.test(k));
    expect(forbidden).toEqual([]);
  });

  it('names the open questions instead of resolving them by guessing', () => {
    const pilot = runTnPilot({ at: AT, policy: POLICY });
    const ids = pilot.openQuestions.map((q) => q.id);
    expect(ids).toContain('tax.commissionTreatment');
    expect(ids).toContain('tax.commissionPricingConvention');
    expect(ids).toContain('tax.registrationThreshold');
    expect(ids).toContain('fx.tndPerUsd');
  });
});
