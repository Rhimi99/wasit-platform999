import { describe, expect, it } from 'vitest';
import {
  TN_EVIDENCE,
  TTC_SHARE,
  buildTnMatrix,
  conventionComparison,
  runTnPilot,
  tnGateInput,
  tnGateSummary,
} from '../src/lib/tn-pilot/index.js';
import { evaluateOne } from '../src/lib/market-entry/index.js';

/**
 * The closure pass has one job: prove that the gaps were closed by evidence or
 * left open on purpose. Nothing here may turn an assumption into a fact.
 */

const AT = '2026-11-20';
const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };

describe('the tax articles were read, and the old citation was wrong', () => {
  const art3 = TN_EVIDENCE.find((r) => r.id === 'vat.art3.territoriality')!;
  const art7 = TN_EVIDENCE.find((r) => r.id === 'vat.art7.residualRate')!;

  it('quotes article 3 verbatim from the official consolidated code', () => {
    expect(art3.type).toBe('MEASURED');
    expect(art3.authority).toBe('OFFICIAL');
    expect(art3.value).toContain('utilisés ou exploités en Tunisie');
    expect(art3.url).toContain('finances.gov.tn');
  });

  it('records the correction instead of quietly deleting the mistake', () => {
    expect(art3.notes).toMatch(/art\. 10/);
    expect(art3.notes).toMatch(/non-deductible/);
  });

  it('shows that the rate comes from a residual clause, not a list', () => {
    expect(art7.value).toContain('non soumis à un autre taux');
    expect(art7.type).toBe('MEASURED');
  });

  it('keeps 19% at ESTIMATED because the amending text was not read', () => {
    const rate19 = TN_EVIDENCE.find((r) => r.id === 'vat.rate19.amendment')!;
    expect(rate19.type).toBe('ESTIMATED');
    expect(rate19.notes).toMatch(/404/);
    expect(rate19.notes).toMatch(/ESTIMATED, not VERIFIED/);
  });

  it('never promotes the whole commission treatment to VERIFIED', () => {
    const treatment = TN_EVIDENCE.find((r) => r.id === 'tax.commissionTreatment')!;
    expect(treatment.type).not.toBe('MEASURED');
    expect(treatment.confidence).toBe('MEDIUM');
  });

  it('keeps goods VAT and commission VAT as separate lines', () => {
    const goods = TN_EVIDENCE.find((r) => r.id === 'vat.goods.standard')!;
    const commission = TN_EVIDENCE.find((r) => r.id === 'tax.commissionTreatment')!;
    expect(goods.id).not.toBe(commission.id);
    expect(goods.feeds).toEqual(['tax.goodsVat']);
    expect(commission.feeds).toEqual(['tax.commissionTreatment']);
  });
});

describe('the payment tariff is current as a page, not as a contract', () => {
  const recheck = TN_EVIDENCE.find((r) => r.id === 'payment.tariff.rechecked')!;

  it('records today’s fetch and the page’s own last-update date', () => {
    expect(recheck.checkedAt).toBe(AT);
    expect(recheck.sourceDate).toBe('2022-10-28');
    expect(recheck.value).toContain('1.9');
  });

  it('leaves refund, settlement and quote as UNKNOWN rather than zero', () => {
    for (const id of ['payment.refundFee', 'payment.settlementTerms', 'cost.commercialQuote']) {
      const r = TN_EVIDENCE.find((x) => x.id === id)!;
      expect(r.type, id).toBe('UNKNOWN');
      expect(r.value, id).toBeNull();
    }
  });
});

describe('HT, TTC and the split invoice', () => {
  const rows = conventionComparison('1265.00');
  const [ht, ttc, split] = rows;

  it('offers exactly the three readings the owner must choose between', () => {
    expect(rows.map((r) => r.convention)).toEqual(['HT', 'TTC', 'SPLIT']);
  });

  it('HT keeps the full 4% and remits the VAT', () => {
    expect(ht.netRevenue).toBe('1265.00');
    expect(ht.vatRemitted).toBe('240.35');
    expect(ht.borneBy).not.toBe('WASIT');
  });

  it('TTC keeps 4/1.19 and loses 19/119', () => {
    expect(ttc.netRevenue).toBe('1063.03');
    expect(Number(ttc.vatRemitted)).toBeCloseTo(1265 * Number(TTC_SHARE), 2);
    expect(ttc.borneBy).toBe('WASIT');
  });

  it('shows each party’s invoice, VAT included', () => {
    // 2% of 31,615 = 632.50, plus 19% = 752.68
    expect(ht.sellerInvoice).toBe('752.68');
    expect(ht.buyerInvoice).toBe('752.68');
    expect(ttc.sellerInvoice).toBe('632.50');
  });

  it('says who can deduct, because that decides who really pays', () => {
    expect(ht.buyerCanDeduct).toBe(true);
    expect(ttc.buyerCanDeduct).toBe(false);
    expect(split.note).toMatch(/B2C/);
  });

  it('keeps the split reading arithmetically identical to HT but different in meaning', () => {
    expect(split.netRevenue).toBe(ht.netRevenue);
    expect(split.borneBy).not.toBe(ht.borneBy);
  });
});

describe('the sensitivity matrix', () => {
  const rows = buildTnMatrix({ at: AT, policy: POLICY });

  it('covers four baskets, two payment rates and two conventions', () => {
    expect(rows).toHaveLength(16);
    expect([...new Set(rows.map((r) => r.basketTnd))]).toEqual(['63.23', '150', '250', '1000']);
    expect([...new Set(rows.map((r) => r.paymentRate))]).toEqual(['0.019', '0.029']);
  });

  it('reproduces the pilot at the measured basket and 1.9%', () => {
    const row = rows.find((r) => r.basketTnd === '63.23' && r.paymentRate === '0.019' && r.convention === 'HT')!;
    expect(row.netProfitAt500).toBe('-1010.00');
    expect(row.breakEvenOrders).toBe(1356);
  });

  it('shows that international cards alone move break-even three-fold', () => {
    const domestic = rows.find((r) => r.basketTnd === '63.23' && r.paymentRate === '0.019' && r.convention === 'HT')!;
    const international = rows.find((r) => r.basketTnd === '63.23' && r.paymentRate === '0.029' && r.convention === 'HT')!;
    expect(international.breakEvenOrders!).toBeGreaterThan(domestic.breakEvenOrders! * 2);
    expect(Number(international.contributionPerOrder)).toBeLessThan(Number(domestic.contributionPerOrder) / 2);
  });

  it('shows that TTC moves break-even away at every basket', () => {
    for (const basket of ['63.23', '150', '250', '1000']) {
      const ht = rows.find((r) => r.basketTnd === basket && r.paymentRate === '0.019' && r.convention === 'HT')!;
      const ttc = rows.find((r) => r.basketTnd === basket && r.paymentRate === '0.019' && r.convention === 'TTC')!;
      expect(ttc.breakEvenOrders!, basket).toBeGreaterThan(ht.breakEvenOrders!);
      expect(Number(ttc.netRevenue)).toBeLessThan(Number(ht.netRevenue));
    }
  });

  it('shows the three factors combining: 1,000 TND basket at 2.9% all-in is barely positive', () => {
    const worst = rows.find((r) => r.basketTnd === '1000' && r.paymentRate === '0.029' && r.convention === 'TTC')!;
    expect(Number(worst.netProfitAt500)).toBeGreaterThan(0);
    expect(Number(worst.netProfitAt500)).toBeLessThan(100);
    expect(Number(worst.marginAt500)).toBeLessThan(0.01);
  });

  it('keeps the best case honest: 1,000 TND domestic HT still pays', () => {
    const best = rows.find((r) => r.basketTnd === '1000' && r.paymentRate === '0.019' && r.convention === 'HT')!;
    expect(best.netProfitAt500).toBe('8470.00');
    expect(best.breakEvenOrders).toBe(80);
  });
});

describe('the gate after the closure pass', () => {
  const pilot = runTnPilot({ at: AT, policy: POLICY });
  const evaluation = evaluateOne('TN', {
    at: AT,
    commissionPolicy: POLICY,
    economics: tnGateSummary(pilot),
    input: tnGateInput() as never,
  });

  it('is still REVIEW, because the rate text and the volume are still open', () => {
    expect(evaluation.decision).toBe('REVIEW');
    expect(evaluation.blockers.some((b) => b.code === 'TAX_COMMISSION_TREATMENT_UNRESOLVED')).toBe(true);
    expect(evaluation.blockers.some((b) => b.code === 'ECONOMICS_ILLUSTRATIVE_ONLY')).toBe(true);
  });

  it('is still not NO-GO: the loss rests on an assumed volume', () => {
    expect(evaluation.decision).not.toBe('NO-GO');
  });

  it('still refuses to treat 500 orders as a measured volume', () => {
    expect(tnGateInput().monthlyOrders.confidence).toBe('UNKNOWN');
  });
});

describe('nothing in the closure pass changes the business', () => {
  it('leaves the commission policy untouched', () => {
    const pilot = runTnPilot({ at: AT, policy: POLICY });
    const base = pilot.cases[0].economics.scenarios.find((s) => s.name === 'base')!;
    expect(base.totalRevenue).toBe('1265.00');
    expect(Number(base.sellerCommission) + Number(base.buyerCommission)).toBeCloseTo(Number(base.totalRevenue), 2);
  });

  it('exports no function that activates a market', async () => {
    const mod = await import('../src/lib/tn-pilot/index.js');
    expect(Object.keys(mod).filter((k) => /^(activate|deactivate|open|close|enable|launch)/i.test(k))).toEqual([]);
  });
});
