import { describe, it, expect } from 'vitest';
import type { TaxRule, CountryTaxProfile, TaxSourceCitation } from '../../src/lib/tax-engine/types.js';
import { PolicyThenRegistryProvider, RegistryTaxRuleProvider } from '../../src/lib/tax-engine/provider.js';
import type { TaxRule as LegacyTaxRule, TaxRuleProvider } from '../../src/lib/tax.js';

/**
 * The bridge is what lets the 17-market study answer P1's question — but only
 * with rules the owner has activated. These specs are pure: no database, no
 * network, so they pin the trust boundary itself rather than an integration.
 */

const citation: TaxSourceCitation = {
  authority: 'Direction Générale des Impôts',
  title: 'Code de la TVA',
  url: 'https://www.impots.finances.gov.tn/',
  article: 'Art. 6',
  publishedAt: '2024-01-01',
  lastCheckedAt: '2026-01-01',
  confidence: 'OFFICIAL_VERIFIED',
};

function rule(overrides: Partial<TaxRule> = {}): TaxRule {
  return {
    id: 'tn-vat-standard',
    countryCode: 'TN',
    taxType: 'VAT',
    regime: 'VAT',
    category: 'STANDARD',
    rate: '0.19',
    priceIncludesTax: false,
    scope: 'DOMESTIC',
    party: 'ANY',
    effectiveFrom: '2020-01-01',
    effectiveTo: null,
    status: 'ACTIVE',
    version: 1,
    supersedes: null,
    liability: [{ actor: 'SELLER', owesTax: true, collectsTax: true, reports: true, requiresOwnerApproval: false }],
    citations: [citation],
    ...overrides,
  };
}

function profile(rules: TaxRule[]): CountryTaxProfile {
  return {
    countryCode: 'TN',
    name: { en: 'Tunisia', ar: 'تونس', fr: 'Tunisie' },
    currencyCode: 'TND',
    languages: ['ar', 'fr'],
    authority: { name: 'DGI', nameLocal: 'المديرية العامة للضرائب', url: citation.url, confidence: 'OFFICIAL_VERIFIED' },
    corporateIncomeTax: { headlineRate: null, notes: '', citations: [] },
    eInvoicing: { status: 'NEEDS_VERIFICATION', model: null, notes: '', citations: [] },
    marketplace: { deemedSupplier: null, platformCollectsTax: null, notes: '', citations: [] },
    withholding: { applies: null, notes: '', citations: [] },
    customs: { notes: '', citations: [] },
    rules,
  };
}

const providerFor = (rules: TaxRule[]) =>
  new RegistryTaxRuleProvider({ at: '2026-06-01', profileFor: () => profile(rules) });

const ask = (provider: RegistryTaxRuleProvider, overrides: Record<string, unknown> = {}) =>
  provider.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT', ...overrides });

describe('registry → P1 bridge: only an activated rule crosses', () => {
  it('passes an ACTIVE rule through with its cited rate and liability side', async () => {
    const result = await ask(providerFor([rule()]));
    expect(result.rule).not.toBeNull();
    expect(result.rule!.rate).toBe('0.19');
    expect(result.rule!.priceIncludesTax).toBe(false);
    expect(result.rule!.appliesTo).toBe('SELLER');
    expect(result.rule!.providerRef).toBe(citation.url);
    expect(result.providerId).toBe('tax-engine-registry');
    expect(result.reason).toBeNull();
  });

  it('reports the buyer as the liable side when the law says so', async () => {
    const result = await ask(
      providerFor([
        rule({
          liability: [
            { actor: 'BUYER', owesTax: true, collectsTax: false, reports: false, requiresOwnerApproval: false },
            { actor: 'SELLER', owesTax: false, collectsTax: true, reports: true, requiresOwnerApproval: false },
          ],
        }),
      ]),
    );
    expect(result.rule!.appliesTo).toBe('BUYER');
  });

  it.each([
    ['VERIFIED', 'RULE_STATUS_NOT_USABLE'],
    ['APPROVED', 'RULE_STATUS_NOT_USABLE'],
    ['NEEDS_VERIFICATION', 'RULE_NOT_VERIFIED'],
    ['DRAFT', 'RULE_NOT_VERIFIED'],
    ['SUSPENDED', 'RULE_NOT_VERIFIED'],
    ['EXPIRED', 'RULE_NOT_VERIFIED'],
  ] as const)('refuses a %s rule and names the reason (%s)', async (status, reason) => {
    const result = await ask(providerFor([rule({ status })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe(reason);
  });

  it('refuses an ACTIVE rule that carries no rate (an EXEMPT rule is not a zero rate)', async () => {
    const result = await ask(providerFor([rule({ category: 'EXEMPT', rate: null })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('RULE_NOT_ACTIVE');
  });

  it('refuses a rule with no verified commencement date', async () => {
    const result = await ask(providerFor([rule({ effectiveFrom: null })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('RULE_DATE_UNKNOWN');
  });

  it('refuses a rule that had expired before the transaction date', async () => {
    const result = await ask(providerFor([rule({ effectiveTo: '2026-05-31' })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('RULE_EXPIRED');
  });

  it('refuses a rule that starts after the transaction date', async () => {
    const result = await ask(providerFor([rule({ effectiveFrom: '2026-07-01' })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('RULE_NOT_YET_EFFECTIVE');
  });

  it('refuses two equally specific rules rather than picking one', async () => {
    const result = await ask(providerFor([rule(), rule({ id: 'tn-vat-standard-2' })]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('AMBIGUOUS_RULES');
  });

  it('answers NO_RULE for an unknown market', async () => {
    const result = await ask(providerFor([]));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('NO_RULE');
  });

  it('answers UNKNOWN_COUNTRY when the registry has no profile', async () => {
    const result = await ask(new RegistryTaxRuleProvider({ at: '2026-06-01', profileFor: () => null }));
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('UNKNOWN_COUNTRY');
  });

  it('honours the transaction scope: a domestic rule cannot answer a cross-border query', async () => {
    const domestic = await ask(providerFor([rule()]), { scope: 'CROSS_BORDER' });
    expect(domestic.rule).toBeNull();
    expect(domestic.reason).toBe('NO_RULE');
    const crossBorder = await ask(providerFor([rule({ scope: 'CROSS_BORDER' })]), { scope: 'CROSS_BORDER' });
    expect(crossBorder.rule).not.toBeNull();
  });

  it('never throws when the registry itself fails', async () => {
    const provider = new RegistryTaxRuleProvider({
      profileFor: () => {
        throw new Error('registry exploded');
      },
    });
    const result = await provider.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('REGISTRY_UNAVAILABLE');
  });

  it('invents nothing today: no market has an ACTIVE rule yet', async () => {
    const result = await new RegistryTaxRuleProvider({ at: '2026-06-01' }).resolveRuleWithSource({
      countryCode: 'TN',
      taxType: 'VAT',
    });
    expect(result.rule).toBeNull();
  });
});

describe('policy → registry chain: a human decision outranks a study', () => {
  const policyRule: LegacyTaxRule = {
    taxType: 'VAT',
    rate: '0.13',
    priceIncludesTax: true,
    appliesTo: 'BUYER',
    providerRef: 'admin-configured',
  };

  const policyProvider = (ruleOrNull: LegacyTaxRule | null, available = true): TaxRuleProvider => ({
    id: 'configured',
    isAvailable: () => available,
    resolveRule: async () => ruleOrNull,
  });

  it('returns the configured rule when both layers have one', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(policyRule), providerFor([rule()]));
    const result = await chain.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule!.rate).toBe('0.13');
    expect(result.providerId).toBe('configured');
  });

  it('falls back to an ACTIVE registry rule when nothing is configured', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(null), providerFor([rule()]));
    const result = await chain.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule!.rate).toBe('0.19');
    expect(result.providerId).toBe('tax-engine-registry');
  });

  it('falls back to the registry when the policy layer cannot be reached', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(null, false), providerFor([rule()]));
    const result = await chain.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule!.rate).toBe('0.19');
  });

  it('keeps the platform usable when no tax provider answers at all', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(null, false), providerFor([]));
    const result = await chain.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule).toBeNull();
    expect(chain.isAvailable()).toBe(true);
  });

  it('reports the registry reason when neither layer found a rule', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(null), providerFor([rule({ status: 'VERIFIED' })]));
    const result = await chain.resolveRuleWithSource({ countryCode: 'TN', taxType: 'VAT' });
    expect(result.rule).toBeNull();
    expect(result.reason).toBe('RULE_STATUS_NOT_USABLE');
  });

  it('resolveRule() mirrors resolveRuleWithSource()', async () => {
    const chain = new PolicyThenRegistryProvider(policyProvider(null), providerFor([rule()]));
    const legacy = await chain.resolveRule({ countryCode: 'TN', taxType: 'VAT' });
    expect(legacy!.rate).toBe('0.19');
  });
});
