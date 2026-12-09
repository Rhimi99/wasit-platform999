import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCENARIOS,
  HYPOTHESIS_PACKS,
  blankInput,
  evaluateAllEconomics,
  evaluateMarketEconomics,
  recommendFromEconomics,
  value,
  type MarketEconomicInput,
} from '../src/lib/market-economics/index.js';
import { MARKET_CODES } from '../src/lib/market-entry/types.js';
import { evaluateOne } from '../src/lib/market-entry/index.js';
import { commissionTaxGate } from '../src/lib/intermediary-tax/index.js';

/**
 * The economics engine makes one promise: the number it shows is the money that
 * is left, and it says so when it does not know. These tests hold it to that.
 */

const AT = '2026-11-20';
const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };

const measured = (code: (typeof MARKET_CODES)[number], over: Partial<Record<keyof MarketEconomicInput, string>> = {}): MarketEconomicInput => {
  const base = HYPOTHESIS_PACKS[code];
  const m = <T extends string>(v: T) => value(v, 'ESTIMATED', 'pilot measurement', AT);
  return {
    ...base,
    averageOrderValue: m(over.averageOrderValue ?? '300.00'),
    monthlyOrders: m(over.monthlyOrders ?? '500'),
    paymentFeeRate: m(over.paymentFeeRate ?? '0.019'),
    paymentFixedFee: m(over.paymentFixedFee ?? '0.25'),
    fxSpreadRate: m(over.fxSpreadRate ?? '0.005'),
    complianceCostPerOrder: m(over.complianceCostPerOrder ?? '0.10'),
    complianceCostMonthly: m(over.complianceCostMonthly ?? '300'),
    operatingCostMonthly: m(over.operatingCostMonthly ?? '1200'),
    invoicingCostMonthly: m(over.invoicingCostMonthly ?? '100'),
  };
};

const base = (code: (typeof MARKET_CODES)[number]) => evaluateMarketEconomics(code, { at: AT, policy: POLICY })!.scenarios.find((s) => s.name === 'base')!;

describe('the 17 markets, three scenarios each', () => {
  const all = evaluateAllEconomics({ at: AT, policy: POLICY });

  it('evaluates every market exactly once', () => {
    expect(all).toHaveLength(17);
    expect(all.map((e) => e.market).sort()).toEqual([...MARKET_CODES].sort());
  });

  it('produces three named scenarios per market', () => {
    for (const e of all) {
      expect(e.scenarios.map((s) => s.name), e.market).toEqual(['conservative', 'base', 'optimistic']);
      expect(DEFAULT_SCENARIOS).toHaveLength(3);
    }
  });

  it('labels everything built on the hypothesis pack as HYPOTHESIS', () => {
    for (const e of all) {
      expect(e.basis, e.market).toBe('HYPOTHESIS');
      expect(e.dataQuality, e.market).toBe('ASSUMED');
      expect(e.caveats.join(' '), e.market).toMatch(/hypothesis/i);
    }
  });
});

describe('the 2% + 2% commission', () => {
  it('splits the revenue exactly in half and totals 4% of GMV', () => {
    const b = base('DE');
    expect(b.gmv).toBe('150000.00');
    expect(b.sellerCommission).toBe('3000.00');
    expect(b.buyerCommission).toBe('3000.00');
    expect(b.totalRevenue).toBe('6000.00');
    expect(Number(b.sellerCommission) + Number(b.buyerCommission)).toBe(Number(b.totalRevenue));
    expect(Number(b.totalRevenue)).toBe(Number(b.gmv) * 0.04);
  });

  it('reads the split from policy, so a different policy changes the halves', () => {
    const e = evaluateMarketEconomics('DE', {
      at: AT,
      policy: { sellerRate: '0.03', buyerRate: '0.01', policyRef: 'test' },
    })!;
    const b = e.scenarios.find((s) => s.name === 'base')!;
    expect(b.totalRevenue).toBe('6000.00');
    expect(b.sellerCommission).toBe('4500.00');
    expect(b.buyerCommission).toBe('1500.00');
  });

  it('never lets tax enter the commission base', () => {
    // Same basket, same policy, different goods-tax rates: the commission is identical.
    const de = base('DE');
    const tn = base('TN');
    expect(de.totalRevenue).toBe(tn.totalRevenue);
    expect(de.gmv).toBe(tn.gmv);
  });
});

describe('goods tax and commission tax are separate lines', () => {
  it('reports the goods tax as a pass-through, outside revenue', () => {
    const de = base('DE');
    expect(de.goodsTaxPassThrough).toBe('28500.00'); // 300 * 500 * 19%
    expect(de.totalRevenue).toBe('6000.00'); // untouched by the 19%
  });

  it('charges the commission tax on the commission only', () => {
    const de = base('DE');
    expect(de.commissionTax).toBe('1140.00'); // 6000 * 19%
  });

  it('keeps the goods tax out of the profit', () => {
    const de = base('DE');
    const profit = Number(de.netProfit);
    const rebuilt =
      Number(de.totalRevenue) -
      Number(de.paymentCost) -
      Number(de.fxCost) -
      Number(de.customsCost) -
      Number(de.complianceCost) -
      Number(de.operatingCost) -
      Number(de.commissionTax);
    expect(Math.abs(profit - rebuilt)).toBeLessThan(0.02);
    expect(profit).toBeGreaterThan(-Number(de.goodsTaxPassThrough)); // the pass-through is not a loss
  });

  it('leaves the commission untaxed where the treatment is unresolved', () => {
    const fr = base('FR');
    expect(fr.commissionTax).toBe('0.00');
    const econ = evaluateMarketEconomics('FR', { at: AT, policy: POLICY })!;
    expect(econ.includesCommissionTax).toBe(false);
    expect(econ.caveats.join(' ')).toMatch(/excluded/i);
  });
});

describe('unknown is a state, not a zero', () => {
  it('computes nothing when the inputs are missing', () => {
    const e = evaluateMarketEconomics('TN', { at: AT, policy: POLICY, input: blankInput('TN') })!;
    expect(e.basis).toBe('INSUFFICIENT');
    expect(e.scenarios).toEqual([]);
    expect(e.missingInputs).toContain('averageOrderValue');
    expect(e.missingInputs).toContain('monthlyOrders');
    expect(e.caveats.join(' ')).toMatch(/Cannot compute/);
  });

  it('never emits NaN or a fabricated zero', () => {
    const e = evaluateMarketEconomics('TN', { at: AT, policy: POLICY, input: blankInput('TN') })!;
    expect(JSON.stringify(e.scenarios)).toBe('[]');
    expect(e.missingInputs.length).toBeGreaterThan(0);
  });

  it('refuses a market it does not know', () => {
    expect(evaluateMarketEconomics('ZZ', { at: AT, policy: POLICY })).toBeNull();
  });
});

describe('the recommendation follows the rules, not the mood', () => {
  it('never says GO on a hypothesis', () => {
    for (const e of evaluateAllEconomics({ at: AT, policy: POLICY })) {
      const gate = commissionTaxGate(e.market)!;
      expect(recommendFromEconomics(e, gate.settled).recommendation, e.market).not.toBe('GO');
    }
  });

  it('never says NO-GO on a hypothesis, however bad the numbers look', () => {
    for (const e of evaluateAllEconomics({ at: AT, policy: POLICY })) {
      const gate = commissionTaxGate(e.market)!;
      expect(recommendFromEconomics(e, gate.settled).recommendation, e.market).not.toBe('NO-GO');
    }
  });

  it('does not treat a high tax on goods as a reason to refuse a market', () => {
    // France charges 20% on goods; that is the buyer's tax, not WASIT's cost.
    const fr = evaluateMarketEconomics('FR', { at: AT, policy: POLICY, input: measured('FR') })!;
    expect(Number(base('FR').goodsTaxPassThrough)).toBeGreaterThan(0);
    expect(recommendFromEconomics(fr, commissionTaxGate('FR')!.settled).recommendation).toBe('REVIEW');
  });

  it('says NO-GO when evidenced costs exceed the revenue', () => {
    const loss = evaluateMarketEconomics('DE', {
      at: AT,
      policy: POLICY,
      input: measured('DE', { paymentFeeRate: '0.12', operatingCostMonthly: '9000' }),
    })!;
    const rec = recommendFromEconomics(loss, true);
    expect(rec.recommendation).toBe('NO-GO');
    expect(rec.reasons.join(' ')).toMatch(/loses/i);
  });

  it('says GO only with evidenced inputs, a settled tax and a profitable stress case', () => {
    const win = evaluateMarketEconomics('DE', {
      at: AT,
      policy: POLICY,
      input: measured('DE', { averageOrderValue: '1200', monthlyOrders: '4000' }),
    })!;
    const rec = recommendFromEconomics(win, true);
    expect(rec.recommendation).toBe('GO');
  });

  it('stays at REVIEW while the commission tax is open, even with a strong margin', () => {
    const strong = evaluateMarketEconomics('TN', {
      at: AT,
      policy: POLICY,
      input: measured('TN', { averageOrderValue: '1200', monthlyOrders: '4000' }),
    })!;
    expect(Number(strong.scenarios.find((s) => s.name === 'base')!.netProfit)).toBeGreaterThan(0);
    const rec = recommendFromEconomics(strong, false);
    expect(rec.recommendation).toBe('REVIEW');
    expect(rec.reasons.join(' ')).toMatch(/Commission VAT/);
  });
});

describe('break-even and the margin ceiling', () => {
  it('breaks even at the volume it reports', () => {
    const b = base('TN');
    expect(b.breakEvenOrders).toBe(385);
    const atBreakEven = evaluateMarketEconomics('TN', {
      at: AT,
      policy: POLICY,
      input: measured('TN', { monthlyOrders: '385' }),
    })!;
    const profit = Number(atBreakEven.scenarios.find((s) => s.name === 'base')!.netProfit);
    // `ceil` overshoots by at most one order's contribution, never by a month's cost.
    expect(profit).toBeGreaterThanOrEqual(0);
    expect(profit).toBeLessThan(5);
  });

  it('reports a ceiling that no volume can exceed', () => {
    const b = base('TN');
    expect(Number(b.ceilingMarginRate)).toBeGreaterThan(0.3);
    const huge = evaluateMarketEconomics('TN', {
      at: AT,
      policy: POLICY,
      input: measured('TN', { monthlyOrders: '500000' }),
    })!;
    const h = huge.scenarios.find((s) => s.name === 'base')!;
    expect(Number(h.marginRate)).toBeLessThanOrEqual(Number(b.ceilingMarginRate));
  });

  it('says the target is unreachable when the ceiling sits below it', () => {
    const gb = base('GB'); // 20% commission tax leaves a 14.7% ceiling
    expect(Number(gb.ceilingMarginRate)).toBeLessThan(0.15);
    expect(gb.minViableOrders).toBeNull();
  });

  it('returns no break-even at all when contribution is negative', () => {
    const dead = evaluateMarketEconomics('DE', {
      at: AT,
      policy: POLICY,
      input: measured('DE', { paymentFeeRate: '0.5' }),
    })!;
    const b = dead.scenarios.find((s) => s.name === 'base')!;
    expect(b.breakEvenOrders).toBeNull();
  });
});

describe('the assumptions are editable and their effect is visible', () => {
  it('echoes the scenario deltas it used', () => {
    const e = evaluateMarketEconomics('TN', {
      at: AT,
      policy: POLICY,
      input: { ...HYPOTHESIS_PACKS.TN, scenarios: [
        { name: 'conservative', aovDelta: '-0.50', volumeDelta: '-0.50', costDelta: '0.25' },
        { name: 'base', aovDelta: '0', volumeDelta: '0', costDelta: '0' },
        { name: 'optimistic', aovDelta: '0.50', volumeDelta: '0.50', costDelta: '-0.25' },
      ] },
    })!;
    expect(e.scenarioDefinition[0].volumeDelta).toBe('-0.50');
  });

  it('changes the result when a delta changes', () => {
    const deep = evaluateMarketEconomics('TN', {
      at: AT,
      policy: POLICY,
      input: { ...HYPOTHESIS_PACKS.TN, scenarios: [
        { name: 'conservative', aovDelta: '-0.50', volumeDelta: '-0.50', costDelta: '0.25' },
        { name: 'base', aovDelta: '0', volumeDelta: '0', costDelta: '0' },
        { name: 'optimistic', aovDelta: '0.50', volumeDelta: '0.50', costDelta: '-0.25' },
      ] },
    })!;
    const deepConservative = deep.scenarios.find((s) => s.name === 'conservative')!;
    const defaultConservative = base('TN');
    expect(Number(deepConservative.netProfit)).toBeLessThan(Number(defaultConservative.netProfit));
    expect(Number(deepConservative.gmv)).toBeLessThan(Number(defaultConservative.gmv));
  });

  it('reaches EVIDENCE when the analyst supplies measured values', () => {
    const e = evaluateMarketEconomics('TN', { at: AT, policy: POLICY, input: measured('TN') })!;
    expect(e.basis).toBe('EVIDENCE');
    expect(e.assumedInputs).toEqual([]);
    expect(e.dataQuality).toBe('ESTIMATED');
  });

  it('names who registers, files and pays for the commission tax', () => {
    const de = evaluateMarketEconomics('DE', { at: AT, policy: POLICY })!;
    expect(de.responsible).not.toBeNull();
    expect(de.responsible!.filer).toMatch(/customer/i);
    expect(de.responsible!.registrant.length).toBeGreaterThan(0);
    expect(de.responsible!.invoiceIssuer).toMatch(/WASIT/);
  });
});

describe('the engine cannot act', () => {
  it('exports nothing that opens, closes or activates a market', async () => {
    const mod = await import('../src/lib/market-economics/index.js');
    const forbidden = Object.keys(mod).filter((k) => /^(activate|deactivate|open|close|enable|disable)/i.test(k));
    expect(forbidden).toEqual([]);
  });

  it('keeps the recommendation a string, not a state change', () => {
    const e = evaluateAllEconomics({ at: AT, policy: POLICY })[0];
    const rec = recommendFromEconomics(e, false);
    expect(Object.keys(rec).sort()).toEqual(['market', 'reasons', 'recommendation']);
  });
});

describe('what the gate does with the scenarios', () => {
  const summary = (code: (typeof MARKET_CODES)[number]) => {
    const e = evaluateMarketEconomics(code, { at: AT, policy: POLICY })!;
    const b = e.scenarios.find((s) => s.name === 'base')!;
    const c = e.scenarios.find((s) => s.name === 'conservative')!;
    return {
      basis: e.basis,
      dataQuality: e.dataQuality,
      currencyCode: e.currencyCode,
      base: { totalRevenue: b.totalRevenue, netProfit: b.netProfit, marginRate: b.marginRate, breakEvenOrders: b.breakEvenOrders, ceilingMarginRate: b.ceilingMarginRate },
      conservativeNetProfit: c.netProfit,
      caveats: e.caveats,
    };
  };

  it('marks a hypothesis-based market as illustrative, never GO', () => {
    const e = evaluateOne('TN', { at: AT, commissionPolicy: POLICY, economics: summary('TN') });
    expect(e.decision).not.toBe('GO');
    expect(e.blockers.some((b) => b.code === 'ECONOMICS_ILLUSTRATIVE_ONLY')).toBe(true);
    expect(e.economics?.basis).toBe('HYPOTHESIS');
  });

  it('refuses a market whose evidenced economics lose money', () => {
    const lossy = evaluateMarketEconomics('DE', {
      at: AT,
      policy: POLICY,
      input: measured('DE', { paymentFeeRate: '0.3' }),
    })!;
    const b = lossy.scenarios.find((s) => s.name === 'base')!;
    const e = evaluateOne('DE', {
      at: AT,
      commissionPolicy: POLICY,
      economics: {
        basis: 'EVIDENCE',
        dataQuality: 'ESTIMATED',
        currencyCode: 'EUR',
        base: { totalRevenue: b.totalRevenue, netProfit: b.netProfit, marginRate: b.marginRate, breakEvenOrders: b.breakEvenOrders, ceilingMarginRate: b.ceilingMarginRate },
        conservativeNetProfit: b.netProfit,
        caveats: lossy.caveats,
      },
    });
    expect(e.decision).toBe('NO-GO');
    expect(e.blockers.some((x) => x.code === 'ECONOMICS_NEGATIVE_PROFIT_EVIDENCED')).toBe(true);
  });

  it('says nothing about economics when none were supplied', () => {
    const e = evaluateOne('TN', { at: AT, commissionPolicy: POLICY });
    expect(e.economics).toBeNull();
    expect(e.blockers.some((b) => b.code.startsWith('ECONOMICS_'))).toBe(false);
  });
});
