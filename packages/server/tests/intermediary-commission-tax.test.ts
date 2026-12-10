import { describe, expect, it } from 'vitest';
import {
  INTERMEDIARY_PROFILES,
  commissionTaxGate,
  getIntermediaryProfile,
  isSettled,
  listIntermediaryProfiles,
  marketsNeedingLocalCounsel,
  rateFor,
  statusCounts,
  treatmentFor,
  type IntermediaryStatus,
} from '../src/lib/intermediary-tax/index.js';
import { MARKET_CODES } from '../src/lib/market-entry/types.js';
import { baselineInput, evaluateOne, sourced, unknownValue } from '../src/lib/market-entry/index.js';
import { getCountryProfile } from '../src/lib/tax-engine/registry/index.js';

/**
 * The commission study is a legal document expressed as data. These tests do
 * not check that the law is right — a test cannot. They check that the study
 * cannot lie about what it knows: no VERIFIED without a source, no rate without
 * a settled status, no silent zero, and no GO over an open question.
 */

const AT = '2026-11-20';
const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };
const SETTLED: IntermediaryStatus[] = ['VERIFIED', 'NOT_APPLICABLE'];

describe('the study covers the 17 markets', () => {
  const profiles = listIntermediaryProfiles();

  it('has exactly one profile per market, and no extra market', () => {
    expect(profiles).toHaveLength(17);
    expect(profiles.map((p) => p.countryCode).sort()).toEqual([...MARKET_CODES].sort());
  });

  it('answers all four fact patterns for every market', () => {
    for (const p of profiles) {
      expect(p.treatments.map((t) => t.scenario).sort(), p.countryCode).toEqual([
        'CROSS_BORDER_B2B',
        'CROSS_BORDER_B2C',
        'DOMESTIC_B2B',
        'DOMESTIC_B2C',
      ]);
    }
  });

  it('counts two verified markets and no NOT_APPLICABLE claim', () => {
    const counts = statusCounts();
    expect(counts.VERIFIED).toBe(2);
    expect(counts.NOT_APPLICABLE).toBe(0);
    expect(counts.VERIFIED + counts.NEEDS_VERIFICATION + counts.LEGAL_REVIEW_REQUIRED).toBe(17);
    expect(counts.NEEDS_VERIFICATION).toBe(9);
    expect(counts.LEGAL_REVIEW_REQUIRED).toBe(6);
  });

  it('never uses APPROVED or ACTIVE', () => {
    const statuses = new Set(profiles.flatMap((p) => [p.overallStatus, ...p.treatments.map((t) => t.status)]));
    expect([...statuses].some((s) => (s as string) === 'APPROVED' || (s as string) === 'ACTIVE')).toBe(false);
  });
});

describe('what a VERIFIED claim must carry', () => {
  const profiles = listIntermediaryProfiles();

  it('always has an official citation with a URL', () => {
    for (const p of profiles) {
      for (const t of p.treatments.filter((x) => x.status === 'VERIFIED')) {
        expect(t.citations.length, `${p.countryCode}/${t.scenario}`).toBeGreaterThan(0);
        expect(t.citations.every((c) => typeof c.url === 'string' && c.url.startsWith('https://')), `${p.countryCode}/${t.scenario}`).toBe(true);
      }
    }
  });

  it('always has a rate: its own, or one inherited from a VERIFIED registry rule', () => {
    for (const p of profiles) {
      for (const t of p.treatments.filter((x) => x.status === 'VERIFIED')) {
        const rate = rateFor(p, t);
        expect(rate, `${p.countryCode}/${t.scenario}`).not.toBeNull();
        expect(Number(rate), `${p.countryCode}/${t.scenario}`).toBeGreaterThanOrEqual(0);
        expect(Number(rate), `${p.countryCode}/${t.scenario}`).toBeLessThan(1);
      }
    }
  });

  it('never claims VERIFIED for a market whose standard tax rule is unverified', () => {
    for (const p of profiles) {
      const country = getCountryProfile(p.countryCode);
      const hasVerifiedStandard = country?.rules.some((r) => r.category === 'STANDARD' && r.status === 'VERIFIED') ?? false;
      if (!hasVerifiedStandard) {
        expect(p.treatments.some((t) => t.status === 'VERIFIED'), p.countryCode).toBe(false);
      }
    }
  });

  it('records at least one open question wherever the answer is not settled', () => {
    for (const p of profiles) {
      for (const t of p.treatments.filter((x) => !SETTLED.includes(x.status))) {
        expect(t.openQuestions.length, `${p.countryCode}/${t.scenario}`).toBeGreaterThan(0);
      }
    }
  });

  it('never makes a rate usable on an unresolved treatment', () => {
    for (const p of profiles) {
      for (const t of p.treatments.filter((x) => !SETTLED.includes(x.status))) {
        // An indicative rate may be recorded for context, but it must come from a
        // registry rule and it must not be usable: rateFor refuses it.
        if (t.rate !== null) expect(t.registryRuleId, `${p.countryCode}/${t.scenario}`).toBeDefined();
        expect(rateFor(p, t), `${p.countryCode}/${t.scenario}`).toBeNull();
      }
    }
  });
});

describe('the German and UK findings', () => {
  it('Germany: 19% domestic, reverse charge for cross-border B2B', () => {
    const de = getIntermediaryProfile('DE')!;
    expect(de.overallStatus).toBe('VERIFIED');
    const domestic = treatmentFor(de, 'DOMESTIC_B2C')!;
    expect(domestic.taxable).toBe(true);
    expect(domestic.rate).toBe('0.19');
    expect(domestic.reverseCharge).toBe(false);
    const cross = treatmentFor(de, 'CROSS_BORDER_B2B')!;
    expect(cross.status).toBe('VERIFIED');
    expect(cross.reverseCharge).toBe(true);
    expect(cross.placeOfSupply).toMatch(/§ 3a\(2\)/);
    expect(cross.citations.some((c) => c.url?.includes('gesetze-im-internet.de'))).toBe(true);
  });

  it('United Kingdom: 20% domestic, reverse charge under Notice 741A', () => {
    const gb = getIntermediaryProfile('GB')!;
    expect(gb.overallStatus).toBe('VERIFIED');
    expect(treatmentFor(gb, 'DOMESTIC_B2C')!.rate).toBe('0.20');
    const cross = treatmentFor(gb, 'CROSS_BORDER_B2B')!;
    expect(cross.reverseCharge).toBe(true);
    expect(cross.citations.some((c) => c.url?.includes('gov.uk/guidance/vat-place-of-supply'))).toBe(true);
  });

  it('separates who bears the tax from who files it', () => {
    const de = getIntermediaryProfile('DE')!;
    expect(de.liability.taxBearer).not.toBe(de.liability.filer);
    expect(de.liability.filer).toMatch(/customer/i);
    expect(de.liability.payer).toMatch(/customer/i);
  });

  it('names a responsible party for every market, even when unresolved', () => {
    for (const p of listIntermediaryProfiles()) {
      for (const key of ['serviceProvider', 'invoiceIssuer', 'registrant', 'filer', 'payer'] as const) {
        expect(p.liability[key].length, `${p.countryCode}/${key}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('the gate reads the study', () => {
  it('exposes a settled rate where the study is settled', () => {
    const gate = commissionTaxGate('DE')!;
    expect(gate.settled).toBe(true);
    expect(gate.rate).toBe('0.19');
    expect(gate.responsible.filer.length).toBeGreaterThan(0);
  });

  it('exposes no rate where the study is unresolved', () => {
    for (const code of ['FR', 'TN', 'US', 'CN', 'EG'] as const) {
      const gate = commissionTaxGate(code)!;
      expect(gate.settled, code).toBe(false);
      expect(gate.rate, code).toBeNull();
      expect(gate.openQuestions.length, code).toBeGreaterThan(0);
    }
  });

  it('returns null for a market with no study', () => {
    expect(commissionTaxGate('ZZ')).toBeNull();
    expect(getIntermediaryProfile('ZZ')).toBeNull();
  });

  it('treats only VERIFIED and NOT_APPLICABLE as settled', () => {
    expect(isSettled('VERIFIED')).toBe(true);
    expect(isSettled('NOT_APPLICABLE')).toBe(true);
    expect(isSettled('NEEDS_VERIFICATION')).toBe(false);
    expect(isSettled('LEGAL_REVIEW_REQUIRED')).toBe(false);
  });

  it('lists the markets that need a local adviser', () => {
    const counsel = marketsNeedingLocalCounsel();
    expect(counsel).toContain('US');
    expect(counsel).toContain('CN');
    expect(counsel).toContain('TN');
    expect(counsel).not.toContain('DE');
    expect(counsel).not.toContain('GB');
  });
});

describe('effect on the market entry verdict', () => {
  const complete = {
    averageOrderValue: sourced('400.00', 'ESTIMATE', 'pilot basket', AT),
    monthlyOrders: sourced('2000', 'ESTIMATE', 'pilot volume', AT),
    paymentFeeRate: sourced('0.015', 'OFFICIAL', 'provider tariff', AT),
    paymentFixedFee: sourced('0.10', 'OFFICIAL', 'provider tariff', AT),
    fxSpreadRate: sourced('0.005', 'ESTIMATE', 'treasury quote', AT),
    customsDutyRate: sourced('0', 'OFFICIAL', 'tariff schedule', AT),
    complianceCostPerOrder: sourced('0.05', 'ESTIMATE', 'compliance study', AT),
    complianceCostMonthly: sourced('300', 'ESTIMATE', 'compliance study', AT),
    operatingCostMonthly: sourced('1200', 'ESTIMATE', 'operating plan', AT),
    compliancePrograms: sourced(['KYC', 'AML'], 'OFFICIAL', 'authority page', AT),
    paymentProviders: sourced(['provider-a'], 'OFFICIAL', 'provider list', AT),
  };

  it('reports the commission-tax position on every market', () => {
    for (const code of MARKET_CODES) {
      const e = evaluateOne(code, { at: AT, commissionPolicy: POLICY });
      expect(e.tax.commissionTaxStatus, code).not.toBe('NO_STUDY');
      expect(e.commissionTax, code).not.toBeNull();
      expect(e.commissionTax!.responsible, code).not.toBeNull();
    }
  });

  it('refuses GO while the commission question is open, even with every other input', () => {
    for (const code of ['FR', 'TN', 'IT', 'ES', 'US', 'CN'] as const) {
      const e = evaluateOne(code, { at: AT, commissionPolicy: POLICY, input: complete });
      expect(e.decision, code).not.toBe('GO');
      expect(
        e.blockers.some((b) => b.code === 'TAX_COMMISSION_TREATMENT_UNRESOLVED'),
        code,
      ).toBe(true);
    }
  });

  it('does not block a market whose commission position is settled', () => {
    for (const code of ['DE', 'GB'] as const) {
      const e = evaluateOne(code, { at: AT, commissionPolicy: POLICY, input: complete });
      expect(e.blockers.some((b) => b.code === 'TAX_COMMISSION_TREATMENT_UNRESOLVED'), code).toBe(false);
      expect(e.commissionTax!.settled, code).toBe(true);
    }
  });

  it('uses the settled rate for the commission cost, never for the goods', () => {
    const de = evaluateOne('DE', { at: AT, commissionPolicy: POLICY, input: complete });
    const base = de.scenarios.find((s) => s.name === 'base')!;
    // commission 16.00 at 4%, taxed at 19% = 3.04; the goods tax is 400 * 0.19 = 76.00
    expect(base.commissionTax).toBe('3.04');
    expect(base.goodsTax).toBe('76.00');
    expect(base.commission).toBe('16.00');
  });

  it('does not let an unknown commission answer become a zero cost', () => {
    const fr = evaluateOne('FR', { at: AT, commissionPolicy: POLICY, input: { ...complete, commissionTax: unknownValue('unresolved') } });
    expect(fr.scenarios).toEqual([]);
    expect(fr.commissionTax!.rate).toBeNull();
  });
});
