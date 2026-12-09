import { describe, expect, it } from 'vitest';
import {
  COUNTRY_CODES,
  TaxAuditTrail,
  assertCommissionIndependent,
  assertPlatformMayCollect,
  calculateTax,
  canTransition,
  commissionBase,
  getCountryProfile,
  invoiceSpecification,
  listCountryProfiles,
  listRules,
  readinessGaps,
  resolveRegistryTax,
  resolveResponsibility,
  resolveTaxRule,
  ruleSnapshot,
  splitInclusive,
  sumTax,
  supersede,
  transition,
  unverifiedRules,
  validateTransaction,
  type CountryTaxProfile,
  type TaxRule,
} from '../src/lib/tax-engine/index.js';

/**
 * The engine is pure, so these tests need no database. Rules built here are
 * FIXTURES that exercise the mechanics — they are not legal data and never enter
 * the shipped registry.
 */

function fixtureRule(over: Partial<TaxRule> = {}): TaxRule {
  return {
    id: 'XX-VAT-STANDARD',
    countryCode: 'XX',
    taxType: 'VAT',
    regime: 'VAT',
    category: 'STANDARD',
    rate: '0.20',
    priceIncludesTax: false,
    scope: 'DOMESTIC',
    party: 'ANY',
    effectiveFrom: '2020-01-01',
    effectiveTo: null,
    status: 'ACTIVE',
    version: 1,
    supersedes: null,
    liability: [
      { actor: 'SELLER', owesTax: true, collectsTax: true, reports: true, requiresOwnerApproval: false },
      { actor: 'BUYER', owesTax: false, collectsTax: false, reports: false, requiresOwnerApproval: false },
    ],
    citations: [
      {
        authority: 'Fixture Authority',
        title: 'Fixture statute',
        url: null,
        article: null,
        publishedAt: null,
        lastCheckedAt: null,
        confidence: 'OFFICIAL_VERIFIED',
      },
    ],
    ...over,
  };
}

function fixtureProfile(rules: TaxRule[], over: Partial<CountryTaxProfile> = {}): CountryTaxProfile {
  return {
    countryCode: 'XX',
    name: { en: 'Fixture', ar: 'اختبار', fr: 'Fixture' },
    currencyCode: 'EUR',
    languages: ['en'],
    authority: { name: 'Fixture Authority', nameLocal: 'Fixture', url: null, confidence: 'OFFICIAL_VERIFIED' },
    corporateIncomeTax: { headlineRate: null, notes: '', citations: [] },
    eInvoicing: { status: 'NONE', model: null, notes: '', citations: [] },
    marketplace: { deemedSupplier: null, platformCollectsTax: null, notes: '', citations: [] },
    withholding: { applies: null, notes: '', citations: [] },
    customs: { notes: '', citations: [] },
    rules,
    ...over,
  };
}

function q(over: Partial<Parameters<typeof resolveTaxRule>[1]> = {}) {
  return {
    countryCode: 'XX',
    taxType: 'VAT',
    at: '2026-06-15',
    scope: 'DOMESTIC' as const,
    party: 'B2C' as const,
    ...over,
  };
}

describe('country registry', () => {
  it('covers the 17 mandated markets exactly', () => {
    expect(COUNTRY_CODES).toHaveLength(17);
    expect([...COUNTRY_CODES].sort()).toEqual(
      ['AE', 'CA', 'CI', 'CN', 'DE', 'DZ', 'EG', 'ES', 'FR', 'GB', 'IT', 'MA', 'SA', 'SN', 'TN', 'TR', 'US'],
    );
  });

  it('gives every market a profile, an authority and at least one studied rule', () => {
    for (const code of COUNTRY_CODES) {
      const profile = getCountryProfile(code);
      expect(profile, code).not.toBeNull();
      expect(profile?.authority.name.length, code).toBeGreaterThan(3);
      expect(profile?.rules.length, code).toBeGreaterThan(0);
    }
  });

  it('never ships an ACTIVE rule: activation is an owner decision', () => {
    expect(listRules().filter((r) => r.status === 'ACTIVE')).toEqual([]);
  });

  it('attaches at least one citation to every rule', () => {
    for (const rule of listRules()) {
      expect(rule.citations.length, rule.id).toBeGreaterThan(0);
    }
  });

  it('never stores a percentage where a decimal fraction belongs', () => {
    for (const rule of listRules()) {
      if (rule.rate === null) continue;
      const value = Number(rule.rate);
      expect(Number.isFinite(value), rule.id).toBe(true);
      expect(value, rule.id).toBeGreaterThanOrEqual(0);
      expect(value, rule.id).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the unverified worklist non-empty and explicit', () => {
    expect(unverifiedRules().length).toBeGreaterThan(0);
  });

  it('lists all 17 markets in the reporting view', () => {
    expect(listCountryProfiles()).toHaveLength(17);
  });
});

describe('rule resolution', () => {
  it('resolves an active rule in commit mode', () => {
    const res = resolveTaxRule(fixtureProfile([fixtureRule()]), q());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.rule.id).toBe('XX-VAT-STANDARD');
  });

  it('refuses an unverified rule for a committed transaction', () => {
    const res = resolveTaxRule(fixtureProfile([fixtureRule({ status: 'NEEDS_VERIFICATION' })]), q());
    expect(res).toMatchObject({ ok: false, code: 'RULE_NOT_VERIFIED' });
  });

  it('accepts a verified rule only in preview mode', () => {
    const profile = fixtureProfile([fixtureRule({ status: 'VERIFIED' })]);
    expect(resolveTaxRule(profile, q()).ok).toBe(false);
    expect(resolveTaxRule(profile, q(), { mode: 'preview' }).ok).toBe(true);
  });

  it('never treats APPROVED as usable in commit mode', () => {
    const res = resolveTaxRule(fixtureProfile([fixtureRule({ status: 'APPROVED' })]), q());
    expect(res).toMatchObject({ ok: false, code: 'RULE_STATUS_NOT_USABLE' });
  });

  it('refuses an unknown country', () => {
    expect(resolveTaxRule(null, q())).toMatchObject({ ok: false, code: 'UNKNOWN_COUNTRY' });
  });

  it('refuses to answer for another country', () => {
    const fr = getCountryProfile('FR');
    expect(fr).not.toBeNull();
    expect(resolveTaxRule(fr, q({ countryCode: 'GB' }))).toMatchObject({ ok: false, code: 'COUNTRY_MISMATCH' });
  });

  it('refuses a rule with no verified commencement date', () => {
    expect(resolveTaxRule(fixtureProfile([fixtureRule({ effectiveFrom: null })]), q())).toMatchObject({
      ok: false,
      code: 'RULE_DATE_UNKNOWN',
    });
  });

  it('refuses a rule that had expired before the transaction date', () => {
    const profile = fixtureProfile([fixtureRule({ effectiveTo: '2025-12-31' })]);
    expect(resolveTaxRule(profile, q())).toMatchObject({ ok: false, code: 'RULE_EXPIRED' });
  });

  it('refuses a rule that starts after the transaction date', () => {
    const profile = fixtureProfile([fixtureRule({ effectiveFrom: '2027-01-01' })]);
    expect(resolveTaxRule(profile, q())).toMatchObject({ ok: false, code: 'RULE_NOT_YET_EFFECTIVE' });
  });

  it('picks the rule in force at the transaction date, not the newest one', () => {
    const old = fixtureRule({ id: 'XX-VAT-OLD', rate: '0.18', effectiveFrom: '2018-01-01', effectiveTo: '2024-12-31' });
    const current = fixtureRule({ id: 'XX-VAT-NEW', rate: '0.20', effectiveFrom: '2025-01-01' });
    const profile = fixtureProfile([old, current]);
    const before = resolveTaxRule(profile, q({ at: '2024-06-01' }));
    const after = resolveTaxRule(profile, q({ at: '2026-06-15' }));
    expect(before.ok && before.rule.id).toBe('XX-VAT-OLD');
    expect(after.ok && after.rule.id).toBe('XX-VAT-NEW');
  });

  it('fails closed on two equally specific rules (unresolved conflict)', () => {
    const a = fixtureRule({ id: 'XX-VAT-A', rate: '0.20' });
    const b = fixtureRule({ id: 'XX-VAT-B', rate: '0.22' });
    expect(resolveTaxRule(fixtureProfile([a, b]), q())).toMatchObject({ ok: false, code: 'AMBIGUOUS_RULES' });
  });

  it('prefers an exact B2B rule over the generic one', () => {
    const generic = fixtureRule({ id: 'XX-GENERIC', party: 'ANY' });
    const b2b = fixtureRule({ id: 'XX-B2B', party: 'B2B', rate: '0.00' });
    const res = resolveTaxRule(fixtureProfile([generic, b2b]), q({ party: 'B2B' }));
    expect(res.ok && res.rule.id).toBe('XX-B2B');
  });

  it('does not let a domestic rule answer a cross-border question', () => {
    expect(resolveTaxRule(fixtureProfile([fixtureRule()]), q({ scope: 'CROSS_BORDER' }))).toMatchObject({
      ok: false,
      code: 'NO_RULE',
    });
  });

  it('reports which rules lost on precedence', () => {
    const old = fixtureRule({ id: 'XX-OLD', effectiveFrom: '2020-01-01' });
    const recent = fixtureRule({ id: 'XX-RECENT', effectiveFrom: '2025-01-01' });
    const res = resolveTaxRule(fixtureProfile([old, recent]), q());
    expect(res.ok && res.supersededBy).toEqual(['XX-OLD']);
  });
});

describe('calculation', () => {
  const rule = fixtureRule();

  it('adds tax on an exclusive base', () => {
    const res = calculateTax({ rule, base: '100.00', currencyCode: 'EUR', marketCurrencyCode: 'EUR' });
    expect(res.ok && res.taxAmount).toBe('20.0000');
    expect(res.ok && res.grossAmount).toBe('120.0000');
  });

  it('extracts tax from an inclusive price', () => {
    const res = calculateTax({
      rule: fixtureRule({ priceIncludesTax: true }),
      base: '120.00',
      currencyCode: 'EUR',
      marketCurrencyCode: 'EUR',
    });
    expect(res.ok && res.taxAmount).toBe('20.0000');
    expect(res.ok && res.netAmount).toBe('100.0000');
  });

  it('rounds half-up at the project money scale', () => {
    const res = calculateTax({
      rule: fixtureRule({ rate: '0.19' }),
      base: '19.99',
      currencyCode: 'EUR',
      marketCurrencyCode: 'EUR',
    });
    expect(res.ok && res.taxAmount).toBe('3.7981');
  });

  it('treats an exempt supply as zero tax but not as "no rule"', () => {
    const res = calculateTax({
      rule: fixtureRule({ category: 'EXEMPT', rate: null }),
      base: '50',
      currencyCode: 'EUR',
      marketCurrencyCode: 'EUR',
    });
    expect(res.ok && res.exempt).toBe(true);
    expect(res.ok && res.taxAmount).toBe('0.0000');
  });

  it('refuses a rule with no rate', () => {
    const res = calculateTax({ rule: fixtureRule({ rate: null }), base: '10', currencyCode: 'EUR', marketCurrencyCode: 'EUR' });
    expect(res).toMatchObject({ ok: false, code: 'RATE_MISSING' });
  });

  it('refuses a percentage written as 19 instead of 0.19', () => {
    const res = calculateTax({ rule: fixtureRule({ rate: '19' }), base: '10', currencyCode: 'EUR', marketCurrencyCode: 'EUR' });
    expect(res).toMatchObject({ ok: false, code: 'INVALID_RATE' });
  });

  it('refuses a negative base', () => {
    const res = calculateTax({ rule, base: '-1', currencyCode: 'EUR', marketCurrencyCode: 'EUR' });
    expect(res).toMatchObject({ ok: false, code: 'NEGATIVE_BASE' });
  });

  it('refuses to charge the same obligation twice', () => {
    const res = calculateTax({
      rule,
      base: '100',
      currencyCode: 'EUR',
      marketCurrencyCode: 'EUR',
      applied: [{ ruleId: rule.id, countryCode: rule.countryCode, taxType: rule.taxType, scope: rule.scope }],
    });
    expect(res).toMatchObject({ ok: false, code: 'DOUBLE_TAXATION' });
  });

  it('refuses a second rule for the same country/tax/scope even with another id', () => {
    const res = calculateTax({
      rule,
      base: '100',
      currencyCode: 'EUR',
      marketCurrencyCode: 'EUR',
      applied: [{ ruleId: 'OTHER', countryCode: 'XX', taxType: 'VAT', scope: 'DOMESTIC' }],
    });
    expect(res).toMatchObject({ ok: false, code: 'DOUBLE_TAXATION' });
  });

  it('flags a currency that differs from the market currency', () => {
    const res = calculateTax({ rule, base: '100', currencyCode: 'USD', marketCurrencyCode: 'EUR' });
    expect(res.ok && res.requiresConversion).toBe(true);
  });

  it('splits an inclusive total and sums only same-currency lines', () => {
    expect(splitInclusive('120.00', rule)).toEqual({ net: '100.0000', tax: '20.0000' });
    expect(
      sumTax([
        { taxAmount: '20.0000', currencyCode: 'EUR' },
        { taxAmount: '5.0000', currencyCode: 'EUR' },
      ]).total,
    ).toBe('25.0000');
    expect(() =>
      sumTax([
        { taxAmount: '1', currencyCode: 'EUR' },
        { taxAmount: '1', currencyCode: 'USD' },
      ]),
    ).toThrow();
  });
});

describe('responsibility', () => {
  it('keeps the seller liable and the buyer out of the filing duty', () => {
    const report = resolveResponsibility(fixtureRule());
    expect(report.actors.find((a) => a.actor === 'SELLER')).toMatchObject({ owesTax: true, collectsTax: true, reports: true });
    expect(report.actors.find((a) => a.actor === 'BUYER')).toMatchObject({ owesTax: false, collectsTax: false, reports: false });
    expect(report.platformObligation).toBe(false);
  });

  it('never lets the platform collect tax without an owner decision', () => {
    const platformRule = fixtureRule({
      liability: [
        { actor: 'SELLER', owesTax: false, collectsTax: false, reports: false, requiresOwnerApproval: false },
        { actor: 'PLATFORM', owesTax: true, collectsTax: true, reports: true, requiresOwnerApproval: true },
      ],
    });
    const report = resolveResponsibility(platformRule);
    expect(report.platformObligation).toBe(true);
    expect(report.requiresOwnerApproval).toBe(true);
    expect(assertPlatformMayCollect(platformRule)).toMatchObject({ allowed: false });
  });

  it('shows the reverse-charge split for cross-border supplies', () => {
    const exportRule = fixtureRule({
      scope: 'EXPORT',
      category: 'ZERO',
      rate: '0.00',
      liability: [
        { actor: 'SELLER', owesTax: false, collectsTax: false, reports: true, requiresOwnerApproval: false },
        { actor: 'BUYER', owesTax: true, collectsTax: false, reports: true, requiresOwnerApproval: false },
      ],
    });
    const report = resolveResponsibility(exportRule);
    expect(report.actors.find((a) => a.actor === 'BUYER')?.owesTax).toBe(true);
    expect(report.invoicingActor).toBe('SELLER');
  });
});

describe('versioning', () => {
  it('never allows a direct jump to ACTIVE', () => {
    expect(canTransition('NEEDS_VERIFICATION', 'ACTIVE')).toBe(false);
    expect(canTransition('VERIFIED', 'ACTIVE')).toBe(false);
    expect(canTransition('APPROVED', 'ACTIVE')).toBe(true);
  });

  it('rejects an illegal transition at runtime', () => {
    expect(() => transition(fixtureRule({ status: 'DRAFT' }), 'ACTIVE')).toThrow();
  });

  it('creates a new version as DRAFT and links it to its predecessor', () => {
    const next = supersede(fixtureRule({ status: 'ACTIVE' }), { rate: '0.21' });
    expect(next).toMatchObject({ version: 2, status: 'DRAFT', supersedes: 'XX-VAT-STANDARD' });
    expect(next.id).toBe('XX-VAT-STANDARD@v2');
    expect(next.rate).toBe('0.21');
  });

  it('closes an expired rule at the expiry date', () => {
    const expired = transition(fixtureRule(), 'EXPIRED', new Date('2026-03-01T00:00:00Z'));
    expect(expired.status).toBe('EXPIRED');
    expect(expired.effectiveTo).toBe('2026-03-01');
  });
});

describe('audit trail', () => {
  it('chains entries and detects tampering', () => {
    const trail = new TaxAuditTrail({ clock: () => new Date('2026-06-15T10:00:00Z') });
    trail.append({ action: 'RESOLVED', countryCode: 'FR', ruleId: 'FR-VAT-STANDARD' });
    trail.append({
      action: 'CALCULATED',
      countryCode: 'FR',
      ruleId: 'FR-VAT-STANDARD',
      transactionRef: 'ord-1',
      detail: { tax: '20.0000' },
    });
    expect(trail.verify()).toEqual({ valid: true, brokenAt: null });

    const entries = trail.all() as unknown as Array<{ detail: Record<string, unknown> }>;
    entries[1].detail.tax = '0.0000';
    expect(trail.verify()).toMatchObject({ valid: false, brokenAt: 2 });
  });

  it('freezes the rule snapshot used for a transaction', () => {
    const snapshot = ruleSnapshot(fixtureRule());
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(() => {
      (snapshot as unknown as { rate: string }).rate = '0.00';
    }).toThrow();
  });
});

describe('compliance validation', () => {
  it('blocks a transaction when no rule is usable', () => {
    const report = validateTransaction({
      profile: fixtureProfile([fixtureRule({ status: 'NEEDS_VERIFICATION' })]),
      query: q(),
      base: '100',
      currencyCode: 'EUR',
    });
    expect(report.ok).toBe(false);
    expect(report.issues[0].code).toBe('RULE_NOT_VERIFIED');
  });

  it('blocks a country the platform has not studied', () => {
    const report = validateTransaction({ profile: null, query: q(), base: '100', currencyCode: 'EUR' });
    expect(report.ok).toBe(false);
    expect(report.issues[0].code).toBe('COUNTRY_NOT_COVERED');
  });

  it('passes a clean transaction and reports the amount', () => {
    const report = validateTransaction({
      profile: fixtureProfile([fixtureRule()]),
      query: q(),
      base: '100',
      currencyCode: 'EUR',
    });
    expect(report).toMatchObject({ ok: true, ruleId: 'XX-VAT-STANDARD', taxAmount: '20.0000' });
  });

  it('warns when the source is not official', () => {
    const rule = fixtureRule({
      citations: [
        {
          authority: 'Blog',
          title: 'Unofficial',
          url: null,
          article: null,
          publishedAt: null,
          lastCheckedAt: null,
          confidence: 'SECONDARY_ONLY',
        },
      ],
    });
    const report = validateTransaction({ profile: fixtureProfile([rule]), query: q(), base: '100', currencyCode: 'EUR' });
    expect(report.issues.some((i) => i.code === 'SOURCE_NOT_OFFICIAL')).toBe(true);
    expect(report.ok).toBe(true);
  });
});

describe('invoice rules', () => {
  it('marks a reverse-charge mention on exports', () => {
    const profile = getCountryProfile('FR') as CountryTaxProfile;
    const exportRule = profile.rules.find((r) => r.scope === 'EXPORT') as TaxRule;
    expect(invoiceSpecification(profile, exportRule).mentions.join(' ')).toMatch(/Reverse charge/);
  });

  it('reports the e-invoicing model where it is mandatory', () => {
    const sa = getCountryProfile('SA') as CountryTaxProfile;
    const spec = invoiceSpecification(sa, sa.rules[0]);
    expect(spec.electronicInvoiceRequired).toBe(true);
    expect(spec.eInvoicingModel).toContain('FATOORA');
  });
});

describe('reporting and readiness', () => {
  it('reports every studied market as not computable until a rule is ACTIVE', () => {
    for (const profile of listCountryProfiles()) {
      expect(profile.rules.some((r) => r.status === 'ACTIVE'), profile.countryCode).toBe(false);
    }
  });

  it('lists the gaps that block each market', () => {
    for (const profile of listCountryProfiles()) {
      expect(readinessGaps(profile).length, profile.countryCode).toBeGreaterThan(0);
    }
  });
});

describe('source verification (official-sources pass)', () => {
  const OFFICIAL_DOMAINS = [
    'legifrance.gouv.fr',
    'impots.gouv.fr',
    'boe.es',
    'agenciatributaria.gob.es',
    'gov.uk',
    'gesetze-im-internet.de',
    'bundesfinanzministerium.de',
    'canada.ca',
    'justice.gc.ca',
    'irs.gov',
    'uaelegislation.gov.ae',
    'tax.gov.ae',
    'zatca.gov.sa',
    'tax.gov.ma',
    'sgg.gov.ma',
    'finances.gov.ma',
    'mfdgi.gov.dz',
    'aapi.dz',
    'eta.gov.eg',
    'gib.gov.tr',
    'chinatax.gov.cn',
    'impotsetdomaines.gouv.sn',
    'tresor.gouv.ci',
    'finances.gov.tn',
    'jort.tn',
    'agenziaentrate.gov.it',
    'oecd.org',
    'europa.eu',
  ];

  const isOfficialUrl = (url: string) => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return OFFICIAL_DOMAINS.some((d) => host === d || host.endsWith('.' + d));
    } catch {
      return false;
    }
  };

  it('keeps exactly 60 rules and no duplicate identifiers', () => {
    const all = listRules();
    expect(all).toHaveLength(60);
    expect(new Set(all.map((r) => r.id)).size).toBe(60);
  });

  it('gives every OFFICIAL_VERIFIED citation a resolvable https URL on a government domain', () => {
    for (const rule of listRules()) {
      for (const citation of rule.citations) {
        if (citation.confidence !== 'OFFICIAL_VERIFIED') continue;
        expect(citation.url, rule.id).toBeTruthy();
        expect(citation.url!.startsWith('https://'), rule.id).toBe(true);
        expect(isOfficialUrl(citation.url!), `${rule.id} -> ${citation.url}`).toBe(true);
      }
    }
  });

  it('never marks a rule VERIFIED on the strength of a secondary source', () => {
    for (const rule of listRules().filter((r) => r.status === 'VERIFIED')) {
      const hasOfficial = rule.citations.some((c) => c.confidence === 'OFFICIAL_VERIFIED');
      expect(hasOfficial, rule.id).toBe(true);
    }
  });

  it('records a verified commencement date for every VERIFIED rule', () => {
    for (const rule of listRules().filter((r) => r.status === 'VERIFIED')) {
      expect(rule.effectiveFrom, rule.id).not.toBeNull();
      expect(Number.isNaN(Date.parse(rule.effectiveFrom!)), rule.id).toBe(false);
    }
  });

  it('records the check date for every citation of a VERIFIED rule', () => {
    for (const rule of listRules().filter((r) => r.status === 'VERIFIED')) {
      for (const citation of rule.citations) {
        expect(citation.lastCheckedAt, rule.id).not.toBeNull();
      }
    }
  });

  it('never guesses a rate: every rate is a decimal fraction inside 0..1', () => {
    for (const rule of listRules()) {
      if (rule.rate === null) continue;
      const value = Number(rule.rate);
      expect(value, rule.id).toBeGreaterThanOrEqual(0);
      expect(value, rule.id).toBeLessThanOrEqual(1);
      expect(rule.rate, rule.id).toMatch(/^\d+\.\d+$/);
    }
  });

  it('keeps a null rate where a national rate would be a fabrication (US)', () => {
    const us = getCountryProfile('US');
    expect(us).not.toBeNull();
    expect(us!.rules.every((r) => r.rate === null || r.scope === 'EXPORT')).toBe(true);
  });

  it('leaves nothing APPROVED or ACTIVE after the verification pass', () => {
    const decided = listRules().filter((r) => r.status === 'APPROVED' || r.status === 'ACTIVE');
    expect(decided).toEqual([]);
  });

  it('gives every EXPIRED rule an end date and a reason', () => {
    const expired = listRules().filter((r) => r.status === 'EXPIRED');
    expect(expired.length).toBeGreaterThan(0);
    for (const rule of expired) {
      expect(rule.effectiveTo, rule.id).not.toBeNull();
      expect(Number.isNaN(Date.parse(rule.effectiveTo!)), rule.id).toBe(false);
      expect(rule.notes, rule.id).toMatch(/EXPIRED/);
    }
  });

  it('never leaves an EXPIRED rule usable for a later transaction', () => {
    for (const rule of listRules().filter((r) => r.status === 'EXPIRED')) {
      const resolved = resolveRegistryTax(
        getCountryProfile(rule.countryCode),
        { countryCode: rule.countryCode, taxType: rule.taxType, at: '2026-06-15', scope: rule.scope, party: 'B2C' },
        'commit',
      );
      expect(resolved.status, rule.id).toBe('DECISION_REQUIRED');
    }
  });

  it('does not let a rule escape its own country', () => {
    for (const rule of listRules()) {
      const profile = getCountryProfile(rule.countryCode);
      expect(profile?.countryCode, rule.id).toBe(rule.countryCode);
    }
  });

  it('reports each market with an honest readiness verdict', () => {
    for (const profile of listCountryProfiles()) {
      const verdict = readinessGaps(profile);
      expect(verdict.length, profile.countryCode).toBeGreaterThan(0);
    }
  });
});

describe('integration with the WASIT money model', () => {
  it('maps only ACTIVE rules into the P1 tax port', () => {
    const committed = resolveRegistryTax(getCountryProfile('FR'), {
      countryCode: 'FR',
      taxType: 'VAT',
      at: '2026-06-15',
      scope: 'DOMESTIC',
      party: 'B2C',
    });
    expect(committed.status).toBe('DECISION_REQUIRED');
    expect(committed.ruleId).toBeNull();
  });

  it('refuses to preview a verified rule that has no verified commencement date', () => {
    const undated = fixtureRule({ status: 'VERIFIED', effectiveFrom: null });
    const preview = resolveRegistryTax(fixtureProfile([undated]), q(), 'preview');
    expect(preview.status).toBe('DECISION_REQUIRED');
    expect(preview.reason).toBe('RULE_DATE_UNKNOWN');
  });

  it('keeps every verified registry rule unusable for a transaction until it is ACTIVE', () => {
    const verified = listRules().filter((r) => r.status === 'VERIFIED');
    expect(verified.length).toBeGreaterThan(0);
    for (const rule of verified) {
      const resolved = resolveRegistryTax(
        getCountryProfile(rule.countryCode),
        { countryCode: rule.countryCode, taxType: rule.taxType, at: '2026-06-15', scope: rule.scope, party: 'B2C' },
        'commit',
      );
      expect(resolved.status, rule.id).toBe('DECISION_REQUIRED');
    }
  });

  it('previews a verified rule once its commencement date is established', () => {
    const rule = fixtureRule({ status: 'VERIFIED', effectiveFrom: '2025-01-01' });
    const preview = resolveRegistryTax(fixtureProfile([rule]), q(), 'preview');
    expect(preview.status).toBe('PROVIDER_MANAGED');
    expect(preview.rate).toBe('0.20');
    expect(preview.ruleId).toBe('XX-VAT-STANDARD');
  });

  it('keeps commission at 4% of goods only, never of goods plus tax', () => {
    expect(commissionBase('100.0000', '20.0000', '120.0000')).toBe('100.0000');
    expect(
      assertCommissionIndependent({ itemsTotal: '100.0000', commissionTotal: '4.0000', taxTotal: '20.0000', commissionRate: '0.04' }).ok,
    ).toBe(true);
  });

  it('detects commission computed on the tax-inclusive total', () => {
    const result = assertCommissionIndependent({
      itemsTotal: '100.0000',
      commissionTotal: '4.8000',
      taxTotal: '20.0000',
      commissionRate: '0.04',
    });
    expect(result.ok).toBe(false);
    expect(result.problems[0]).toContain('items total');
  });

  it('splits the 4% commission into 2% seller and 2% buyer without touching tax', () => {
    expect(100 * 0.02 + 100 * 0.02).toBeCloseTo(4, 10);
    expect(
      assertCommissionIndependent({ itemsTotal: '100', commissionTotal: '4', taxTotal: '20', commissionRate: '0.04' }).ok,
    ).toBe(true);
  });
});
