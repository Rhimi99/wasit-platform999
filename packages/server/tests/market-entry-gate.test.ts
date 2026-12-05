import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DecisionJournal,
  MARKET_CODES,
  baselineInput,
  buildTaxEvidence,
  commissionRate,
  computeScenario,
  decisionCounts,
  evaluateAll,
  evaluateMarket,
  evaluateOne,
  evidenceHash,
  assertDecisionAllowed,
  DecisionNotAllowedError,
  inputFor,
  rankEvaluations,
  resolveCommissionTax,
  riskLevel,
  sourced,
  unknownValue,
  verdict,
  type CommissionPolicy,
  type MarketEntryInput,
} from '../src/lib/market-entry/index.js';
import type { CountryTaxProfile, TaxRule } from '../src/lib/tax-engine/types.js';

/**
 * The gate is pure: these tests need no database, no HTTP and no clock.
 * They prove the decision policy, not the market data — the market data is
 * deliberately UNKNOWN, and that is itself asserted.
 */

const POLICY: CommissionPolicy = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };
const AT = '2026-11-20';

function rule(over: Partial<TaxRule> = {}): TaxRule {
  return {
    id: 'XX-VAT-STANDARD',
    countryCode: 'FR',
    taxType: 'VAT',
    regime: 'VAT',
    category: 'STANDARD',
    rate: '0.20',
    priceIncludesTax: false,
    scope: 'DOMESTIC',
    party: 'ANY',
    effectiveFrom: '2014-01-01',
    effectiveTo: null,
    status: 'VERIFIED',
    version: 1,
    supersedes: null,
    liability: [],
    citations: [
      {
        authority: 'Authority',
        title: 'Law',
        url: 'https://example.gov/law',
        article: 'art. 1',
        publishedAt: '2014-01-01',
        lastCheckedAt: AT,
        confidence: 'OFFICIAL_VERIFIED',
      },
    ],
    ...over,
  };
}

function profile(rules: TaxRule[], over: Partial<CountryTaxProfile> = {}): CountryTaxProfile {
  return {
    countryCode: 'FR',
    name: { en: 'France', ar: 'فرنسا', fr: 'France' },
    currencyCode: 'EUR',
    languages: ['fr'],
    authority: { name: 'DGFiP', nameLocal: 'DGFiP', url: null, confidence: 'OFFICIAL_VERIFIED' },
    corporateIncomeTax: { headlineRate: null, notes: '', citations: [] },
    eInvoicing: { status: 'MANDATORY', model: null, notes: '', citations: [] },
    marketplace: { deemedSupplier: null, platformCollectsTax: null, notes: '', citations: [] },
    withholding: { applies: null, notes: '', citations: [] },
    customs: { notes: '', citations: [] },
    rules,
    ...over,
  };
}

function completeInput(over: Partial<MarketEntryInput> = {}): MarketEntryInput {
  return {
    ...baselineInput(),
    averageOrderValue: sourced('400.00', 'ESTIMATE', 'pilot basket', AT),
    monthlyOrders: sourced('2000', 'ESTIMATE', 'pilot volume', AT),
    paymentFeeRate: sourced('0.015', 'OFFICIAL', 'provider tariff', AT),
    paymentFixedFee: sourced('0.10', 'OFFICIAL', 'provider tariff', AT),
    fxSpreadRate: sourced('0.005', 'ESTIMATE', 'treasury quote', AT),
    customsDutyRate: sourced('0', 'OFFICIAL', 'tariff schedule', AT),
    complianceCostPerOrder: sourced('0.05', 'ESTIMATE', 'compliance study', AT),
    complianceCostMonthly: sourced('300', 'ESTIMATE', 'compliance study', AT),
    operatingCostMonthly: sourced('1200', 'ESTIMATE', 'operating plan', AT),
    commissionTax: sourced({ rate: '0.20', treatment: 'STANDARD_RATE' as const }, 'OFFICIAL', 'https://example.gov/commission', AT),
    compliancePrograms: sourced(['KYC', 'AML', 'e-invoicing'], 'OFFICIAL', 'authority page', AT),
    paymentProviders: sourced(['provider-a'], 'OFFICIAL', 'provider list', AT),
    platformAbsorbsCustoms: false,
    ...over,
  };
}

describe('the 17-market baseline', () => {
  const evaluations = evaluateAll({ at: AT, commissionPolicy: POLICY });

  it('covers exactly the 17 declared markets, once each', () => {
    expect(evaluations).toHaveLength(17);
    expect(new Set(evaluations.map((e) => e.market)).size).toBe(17);
    expect(evaluations.map((e) => e.market).sort()).toEqual([...MARKET_CODES].sort());
  });

  it('never returns GO while the commercial inputs are unknown', () => {
    for (const e of evaluations) {
      expect(e.decision, e.market).not.toBe('GO');
      expect(e.missingInputs.length, e.market).toBeGreaterThan(0);
      expect(e.blockers.length, e.market).toBeGreaterThan(0);
    }
  });

  it('never turns an unknown input into a zero-cost scenario', () => {
    for (const e of evaluations) {
      expect(e.scenarios, e.market).toEqual([]);
    }
  });

  it('reports every market as REVIEW, not NO-GO, when only data is missing', () => {
    for (const e of evaluations) {
      expect(e.decision, e.market).toBe('REVIEW');
    }
  });

  it('shows the tax evidence it relied on, with its rule ids', () => {
    const tn = evaluations.find((e) => e.market === 'TN')!;
    expect(tn.tax.standardRate).toBe('0.19');
    expect(tn.tax.standardRuleId).toBe('TN-VAT-STANDARD');
    expect(tn.tax.standardEffectiveFrom).toBe('2018-01-01');
    expect(tn.sources.length).toBeGreaterThan(0);
  });

  it('marks the US as having no computable national rate', () => {
    const us = evaluations.find((e) => e.market === 'US')!;
    expect(us.tax.standardRate).toBeNull();
    expect(us.blockers.some((b) => b.code === 'TAX_NO_VERIFIED_STANDARD_RATE')).toBe(true);
  });

  it('reports the expired Moroccan 7% band as expired, never as usable', () => {
    const ma = evaluations.find((e) => e.market === 'MA')!;
    expect(ma.tax.expiredRules).toContain('MA-VAT-REDUCED-7');
    expect(ma.tax.standardRate).toBe('0.20');
  });

  it('counts the verdicts and ranks without using the tax rate', () => {
    const counts = decisionCounts(evaluations);
    expect(counts.GO).toBe(0);
    expect(counts.REVIEW + counts['NO-GO']).toBe(17);
    const ranked = rankEvaluations(evaluations);
    expect(ranked).toHaveLength(17);
  });
});

describe('tax evidence', () => {
  it('ignores a NEEDS_VERIFICATION standard rule', () => {
    const tax = buildTaxEvidence(profile([rule({ status: 'NEEDS_VERIFICATION' })]), AT);
    expect(tax.standardRate).toBeNull();
    expect(tax.unusableRules).toContain('XX-VAT-STANDARD');
  });

  it('ignores an EXPIRED standard rule and lists it', () => {
    const tax = buildTaxEvidence(profile([rule({ status: 'EXPIRED', effectiveTo: '2025-12-31' })]), AT);
    expect(tax.standardRate).toBeNull();
    expect(tax.expiredRules).toContain('XX-VAT-STANDARD');
  });

  it('ignores a rule that has not started yet', () => {
    const tax = buildTaxEvidence(profile([rule({ effectiveFrom: '2027-01-01' })]), AT);
    expect(tax.standardRate).toBeNull();
  });

  it('ignores a VERIFIED rule with no commencement date', () => {
    const tax = buildTaxEvidence(profile([rule({ effectiveFrom: null })]), AT);
    expect(tax.standardRate).toBeNull();
  });

  it('uses the VERIFIED commission rule when one exists', () => {
    const tax = buildTaxEvidence(
      profile([rule(), rule({ id: 'XX-VAT-PLATFORM-COMMISSION', rate: '0.18' })]),
      AT,
    );
    const resolved = resolveCommissionTax(tax, baselineInput());
    expect(resolved?.rate.toString()).toBe('0.18');
    expect(resolved?.source).toContain('PLATFORM-COMMISSION');
  });

  it('does not accept a secondary-source commission treatment', () => {
    const tax = buildTaxEvidence(profile([rule()]), AT);
    const input = completeInput({
      commissionTax: sourced({ rate: '0.20', treatment: 'STANDARD_RATE' as const }, 'ESTIMATE', 'guess', AT),
    });
    expect(resolveCommissionTax(tax, input)).toBeNull();
  });
});

describe('the verdict', () => {
  const base = profile([rule()]);

  it('returns GO only when every input is present and the stress case is profitable', () => {
    const e = evaluateMarket(base, completeInput(), AT, POLICY);
    expect(e.blockers).toEqual([]);
    expect(e.decision).toBe('GO');
    expect(riskLevel(e)).toBe('LOW');
  });

  it('blocks GO on a documented legal prohibition', () => {
    const e = evaluateMarket(
      base,
      completeInput({ legalBlockers: [{ code: 'BAN', message: 'Marketplace model prohibited.', source: 'https://example.gov/ban', asOf: AT }] }),
      AT,
      POLICY,
    );
    expect(e.decision).toBe('NO-GO');
    expect(e.blockers.some((b) => b.category === 'LEGAL')).toBe(true);
    expect(riskLevel(e)).toBe('HIGH');
  });

  it('blocks GO when a mandatory input is missing', () => {
    const e = evaluateMarket(base, completeInput({ monthlyOrders: unknownValue('not measured') }), AT, POLICY);
    expect(e.decision).toBe('REVIEW');
    expect(e.missingInputs).toContain('monthlyOrders');
  });

  it('blocks GO when the commission treatment is unknown', () => {
    const e = evaluateMarket(base, completeInput({ commissionTax: unknownValue('unknown') }), AT, POLICY);
    expect(e.decision).toBe('REVIEW');
    expect(e.blockers.some((b) => b.code.startsWith('TAX_COMMISSION_TREATMENT_'))).toBe(true);
  });

  it('blocks GO when no payment provider is confirmed', () => {
    const e = evaluateMarket(base, completeInput({ paymentProviders: unknownValue('none') }), AT, POLICY);
    expect(e.blockers.some((b) => b.code === 'PAYMENT_PROVIDERS_UNKNOWN')).toBe(true);
    expect(e.decision).toBe('REVIEW');
  });

  it('returns NO-GO when the conservative scenario loses money', () => {
    const thin = completeInput({
      averageOrderValue: sourced('20.00', 'ESTIMATE', 'pilot', AT),
      paymentFixedFee: sourced('1.00', 'OFFICIAL', 'tariff', AT),
      operatingCostMonthly: sourced('9000', 'ESTIMATE', 'plan', AT),
    });
    const e = evaluateMarket(base, thin, AT, POLICY);
    expect(e.decision).toBe('NO-GO');
    expect(e.blockers.some((b) => b.code === 'ECONOMIC_NEGATIVE_MARGIN_CONSERVATIVE')).toBe(true);
  });

  it('keeps a market with no tax basis at REVIEW, never GO', () => {
    const e = evaluateMarket(profile([rule({ status: 'NEEDS_VERIFICATION' })]), completeInput(), AT, POLICY);
    expect(e.decision).toBe('REVIEW');
    expect(e.tax.standardRate).toBeNull();
  });

  it('treats an empty blocker list as GO and any blocker as not-GO', () => {
    expect(verdict([])).toBe('GO');
    expect(verdict([{ code: 'X', category: 'DATA', message: 'x' }])).toBe('REVIEW');
    expect(verdict([{ code: 'X', category: 'LEGAL', message: 'x' }])).toBe('NO-GO');
  });
});

describe('the money model', () => {
  const base = profile([rule()]);

  it('computes the commission from the goods value only', () => {
    const e = evaluateMarket(base, completeInput(), AT, POLICY);
    const s = e.scenarios.find((x) => x.name === 'base')!;
    // 400 * (2% + 2%) = 16.00, whatever the VAT is
    expect(s.commission).toBe('16.00');
  });

  it('keeps the commission identical when the goods VAT changes', () => {
    const low = evaluateMarket(profile([rule({ rate: '0.05' })]), completeInput(), AT, POLICY);
    const high = evaluateMarket(profile([rule({ rate: '0.25' })]), completeInput(), AT, POLICY);
    expect(low.scenarios.find((s) => s.name === 'base')!.commission).toBe(
      high.scenarios.find((s) => s.name === 'base')!.commission,
    );
    expect(low.scenarios.find((s) => s.name === 'base')!.goodsTax).not.toBe(
      high.scenarios.find((s) => s.name === 'base')!.goodsTax,
    );
  });

  it('keeps the margin identical when the goods VAT changes (pass-through)', () => {
    const low = evaluateMarket(profile([rule({ rate: '0.05' })]), completeInput(), AT, POLICY);
    const high = evaluateMarket(profile([rule({ rate: '0.25' })]), completeInput(), AT, POLICY);
    expect(low.scenarios.find((s) => s.name === 'base')!.marginPerOrder).toBe(
      high.scenarios.find((s) => s.name === 'base')!.marginPerOrder,
    );
  });

  it('lets the tax on the commission reduce the margin', () => {
    const taxed = evaluateMarket(base, completeInput(), AT, POLICY);
    const exempt = evaluateMarket(
      base,
      completeInput({
        commissionTax: sourced({ rate: '0.20', treatment: 'EXEMPT' as const }, 'OFFICIAL', 'https://example.gov/x', AT),
      }),
      AT,
      POLICY,
    );
    const taxedMargin = Number(taxed.scenarios.find((s) => s.name === 'base')!.marginPerOrder);
    const exemptMargin = Number(exempt.scenarios.find((s) => s.name === 'base')!.marginPerOrder);
    expect(exemptMargin).toBeGreaterThan(taxedMargin);
    expect(taxed.scenarios.find((s) => s.name === 'base')!.commissionTax).toBe('3.20');
  });

  it('takes the commission policy from the caller, not from a constant', () => {
    const five = { ...POLICY, sellerRate: '0.03', buyerRate: '0.02' };
    const e = evaluateMarket(base, completeInput(), AT, five);
    expect(e.scenarios.find((s) => s.name === 'base')!.commission).toBe('20.00');
    expect(commissionRate(five).toString()).toBe('0.05');
  });

  it('refuses a rate expressed as a percentage', () => {
    expect(() => commissionRate({ ...POLICY, sellerRate: '2' })).toThrow(/fraction/);
    expect(() => evaluateMarket(base, completeInput({ paymentFeeRate: sourced('2.9', 'ESTIMATE', 'x', AT) }), AT, POLICY)).toThrow();
  });

  it('orders the scenarios conservative <= base <= optimistic', () => {
    const e = evaluateMarket(base, completeInput(), AT, POLICY);
    const [c, b, o] = ['conservative', 'base', 'optimistic'].map(
      (n) => Number(e.scenarios.find((s) => s.name === n)!.marginPerOrder),
    );
    expect(c).toBeLessThanOrEqual(b);
    expect(b).toBeLessThanOrEqual(o);
  });

  it('computes a break-even only when the contribution is positive', () => {
    const good = evaluateMarket(base, completeInput(), AT, POLICY);
    expect(good.scenarios.find((s) => s.name === 'base')!.breakEvenOrders).toBeGreaterThan(0);
    const bad = evaluateMarket(
      base,
      completeInput({ paymentFeeRate: sourced('0.50', 'OFFICIAL', 'tariff', AT) }),
      AT,
      POLICY,
    );
    expect(bad.scenarios.find((s) => s.name === 'base')!.breakEvenOrders).toBeNull();
  });

  it('charges customs to WASIT only when the quote is DDP', () => {
    const ddp = evaluateMarket(
      base,
      completeInput({ customsDutyRate: sourced('0.10', 'OFFICIAL', 'tariff', AT), platformAbsorbsCustoms: true }),
      AT,
      POLICY,
    );
    const fob = evaluateMarket(
      base,
      completeInput({ customsDutyRate: sourced('0.10', 'OFFICIAL', 'tariff', AT), platformAbsorbsCustoms: false }),
      AT,
      POLICY,
    );
    expect(Number(ddp.scenarios[1].marginPerOrder)).toBeLessThan(Number(fob.scenarios[1].marginPerOrder));
    expect(ddp.scenarios[1].customsDuty).toBe('40.00');
  });

  it('spreads fixed costs over the scenario volume', () => {
    const s = computeScenario('base', completeInput(), buildTaxEvidence(base, AT), POLICY, commissionRate(POLICY).mul('0.20'));
    expect(s.complianceCost).toBe('0.20'); // 0.05 + 300/2000
    expect(s.operatingCost).toBe('0.60'); // 1200/2000
  });
});

describe('the decision journal', () => {
  const evaluation = evaluateMarket(profile([rule()]), completeInput(), AT, POLICY);

  it('records a decision and verifies the chain', () => {
    const j = new DecisionJournal();
    j.append(
      { actorId: 'owner-1', market: 'FR', decision: 'GO', reason: 'All evidence present and margin positive.', evidenceHash: evidenceHash(evaluation), rulesVersion: evaluation.rulesVersion, evaluatedAt: AT },
      '2026-11-20T10:00:00.000Z',
    );
    expect(j.verify().ok).toBe(true);
    expect(j.list()[0].seq).toBe(1);
    expect(j.list()[0].prevHash).toBeNull();
  });

  it('detects a tampered record', () => {
    const j = new DecisionJournal();
    j.append(
      { actorId: 'owner-1', market: 'FR', decision: 'GO', reason: 'All evidence present and margin positive.', evidenceHash: evidenceHash(evaluation), rulesVersion: evaluation.rulesVersion, evaluatedAt: AT },
      '2026-11-20T10:00:00.000Z',
    );
    const record = j.list()[0];
    (record as { decision: string }).decision = 'NO-GO';
    expect(j.verify()).toEqual({ ok: false, brokenAt: 1 });
  });

  it('refuses a short reason, an unknown market, a missing actor and a fake hash', () => {
    const j = new DecisionJournal();
    const base = { actorId: 'owner-1', market: 'FR' as const, decision: 'GO' as const, reason: 'A sufficiently long reason for the record.', evidenceHash: evidenceHash(evaluation), rulesVersion: 'v', evaluatedAt: AT };
    expect(() => j.append({ ...base, reason: 'too short' })).toThrow(/reason/);
    expect(() => j.append({ ...base, market: 'XX' as never })).toThrow(/Unknown market/);
    expect(() => j.append({ ...base, actorId: '' })).toThrow(/actor/);
    expect(() => j.append({ ...base, evidenceHash: 'abc' })).toThrow(/hash/);
  });

  it('changes the evidence hash when the tax rule version changes', () => {
    const other = evaluateMarket(profile([rule({ version: 2 })]), completeInput(), AT, POLICY);
    expect(evidenceHash(other)).not.toBe(evidenceHash(evaluation));
  });
});

describe('governance boundaries', () => {
  it('exposes no function that could open, close or activate a market', async () => {
    const gate = await import('../src/lib/market-entry/index.js');
    const suspicious = Object.keys(gate).filter((k) => /activate|enable|disable|closeMarket|setMarket|approve/i.test(k));
    expect(suspicious).toEqual([]);
  });

  it('never returns an activation flag on an evaluation', () => {
    const e = evaluateOne('FR', { at: AT, commissionPolicy: POLICY });
    expect(Object.keys(e)).not.toContain('active');
    expect(Object.keys(e)).not.toContain('tradeEnabled');
  });

  it('keeps a per-market input merge honest', () => {
    const merged = inputFor('FR', { averageOrderValue: sourced('100', 'ESTIMATE', 'pilot', AT) });
    expect(merged.averageOrderValue.value).toBe('100');
    expect(merged.monthlyOrders.value).toBeNull();
    expect(merged.legalBlockers).toEqual([]);
  });
});

describe('decision governance', () => {
  it('lets a decider be more cautious than the gate', () => {
    expect(() => assertDecisionAllowed('GO', 'REVIEW')).not.toThrow();
    expect(() => assertDecisionAllowed('GO', 'NO-GO')).not.toThrow();
    expect(() => assertDecisionAllowed('REVIEW', 'NO-GO')).not.toThrow();
  });

  it('refuses to upgrade a REVIEW or a NO-GO into a GO', () => {
    expect(() => assertDecisionAllowed('REVIEW', 'GO')).toThrow(DecisionNotAllowedError);
    expect(() => assertDecisionAllowed('NO-GO', 'GO')).toThrow(/cannot be recorded/);
  });

  it('refuses to soften a NO-GO into a REVIEW', () => {
    expect(() => assertDecisionAllowed('NO-GO', 'REVIEW')).toThrow(/cannot be downgraded/);
  });
});

describe('route wiring (structural)', () => {
  // The route layer needs a live database to exercise end to end, and this task
  // may not create one. These assertions guard the wiring that a unit test
  // cannot reach: a dropped guard fails the build, not a review.
  const routes = readFileSync(
    fileURLToPath(new URL('../src/modules/market-entry/routes.ts', import.meta.url)),
    'utf8',
  );
  const service = readFileSync(
    fileURLToPath(new URL('../src/modules/market-entry/service.ts', import.meta.url)),
    'utf8',
  );

  it('guards every route with authentication and the policy permission', () => {
    expect(routes).toMatch(/marketEntryRoutes\.use\('\*', requireAuth, requirePermission\(PERMISSIONS\.ADMIN_POLICIES\)\)/);
  });

  it('narrows decision recording to the owner role', () => {
    expect(routes).toMatch(/'\/:code\/decision',\s*\n?\s*requireRole\('SUPER_ADMIN'\)/);
  });

  it('writes an audit entry for every recorded decision', () => {
    expect(service).toMatch(/action: 'MARKET_ENTRY\.DECISION_RECORDED'/);
    expect(service).toMatch(/writeAudit\(/);
  });

  it('re-checks the gate before accepting a decision', () => {
    expect(service).toMatch(/assertDecisionAllowed\(evaluation\.decision, args\.decision\)/);
  });

  it('takes the commission from configuration, not from a literal', () => {
    expect(service).toMatch(/from\(commissionPolicies\)/);
    expect(service).not.toMatch(/'0\.02'/);
    expect(service).not.toMatch(/'0\.04'/);
  });
});
