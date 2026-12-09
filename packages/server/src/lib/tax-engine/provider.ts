import type { TaxRule as LegacyTaxRule, TaxRuleProvider, TaxRuleRequest } from '../tax.js';
import type { CountryTaxProfile } from './types.js';
import { getCountryProfile } from './registry/index.js';
import { resolveTaxRule } from './rules-engine.js';
import { toLegacyRule } from './integration.js';

/**
 * Adapters that let the GLOBAL TAX ENGINE answer the P1 port in `lib/tax.ts`.
 *
 * The layering is deliberate and one-directional:
 *
 *   resolveTax (P1, decides and persists)
 *     → PolicyThenRegistryProvider
 *         → ConfiguredTaxRuleProvider   (operator/legal configuration, wins)
 *         → RegistryTaxRuleProvider     (the 17-market study, ACTIVE rules only)
 *
 * The registry never overrides a configured rule, and it never supplies a rate
 * the owner has not activated: `resolveTaxRule(..., { mode: 'commit' })` rejects
 * everything but `ACTIVE`, and `toLegacyRule` rejects a null rate. A market the
 * study knows about but has not activated therefore resolves to
 * `DECISION_REQUIRED`, not to a guessed percentage.
 */

export interface RegistryProviderOptions {
  /** Transaction date the rule must be in force on. Defaults to "now". */
  at?: string | Date;
  /** Seam for tests and for a future DB-backed registry. */
  profileFor?: (countryCode: string) => CountryTaxProfile | null;
}

/** What a provider found, or why it found nothing. */
export interface ProviderRule {
  rule: LegacyTaxRule | null;
  providerId: string | null;
  /** Machine reason when nothing was found; recorded with the policy gap. */
  reason: string | null;
}

/** P1 provider backed by the in-process country registry. */
export class RegistryTaxRuleProvider implements TaxRuleProvider {
  readonly id = 'tax-engine-registry';
  private readonly at: string | Date;
  private readonly profileFor: (countryCode: string) => CountryTaxProfile | null;

  constructor(options: RegistryProviderOptions = {}) {
    this.at = options.at ?? new Date();
    this.profileFor = options.profileFor ?? getCountryProfile;
  }

  isAvailable(): boolean {
    return true;
  }

  async resolveRule(input: TaxRuleRequest): Promise<LegacyTaxRule | null> {
    return (await this.resolveRuleWithSource(input)).rule;
  }

  async resolveRuleWithSource(input: TaxRuleRequest): Promise<ProviderRule> {
    try {
      const profile = this.profileFor(input.countryCode);
      const resolution = resolveTaxRule(
        profile,
        {
          countryCode: input.countryCode.toUpperCase(),
          taxType: input.taxType,
          at: input.at ?? this.at,
          // P1 does not model scope/party today; a caller that knows better
          // passes them, otherwise the domestic default applies.
          scope: input.scope ?? 'DOMESTIC',
          party: input.party ?? 'ANY',
          regionCode: input.regionCode ?? null,
        },
        { mode: 'commit' },
      );
      if (!resolution.ok) {
        return { rule: null, providerId: null, reason: resolution.code };
      }
      // Second gate: ACTIVE and a concrete rate, or nothing crosses.
      const rule = toLegacyRule(resolution.rule);
      return rule
        ? { rule, providerId: this.id, reason: null }
        : { rule: null, providerId: null, reason: 'RULE_NOT_ACTIVE' };
    } catch {
      // A registry fault must not stop the marketplace from trading: P1 turns
      // a null into DECISION_REQUIRED, which is the honest, fail-closed answer.
      return { rule: null, providerId: null, reason: 'REGISTRY_UNAVAILABLE' };
    }
  }
}

/**
 * Tries the configured policy first, then the registry. The order is the whole
 * point: an operator-configured rule is a decision, and a decision beats a study.
 */
export class PolicyThenRegistryProvider implements TaxRuleProvider {
  readonly id = 'policy+tax-engine';

  constructor(
    private readonly policy: TaxRuleProvider,
    private readonly registry: TaxRuleProvider,
  ) {}

  isAvailable(): boolean {
    return this.policy.isAvailable() || this.registry.isAvailable();
  }

  async resolveRule(input: TaxRuleRequest): Promise<LegacyTaxRule | null> {
    return (await this.resolveRuleWithSource(input)).rule;
  }

  async resolveRuleWithSource(input: TaxRuleRequest): Promise<ProviderRule> {
    const policy = await this.ask(this.policy, input);
    if (policy.rule) return policy;
    const registry = await this.ask(this.registry, input);
    if (registry.rule) return registry;
    return { rule: null, providerId: null, reason: registry.reason ?? policy.reason };
  }

  private async ask(provider: TaxRuleProvider, input: TaxRuleRequest): Promise<ProviderRule> {
    if (!provider.isAvailable()) return { rule: null, providerId: null, reason: 'PROVIDER_UNAVAILABLE' };
    if (provider.resolveRuleWithSource) return provider.resolveRuleWithSource(input);
    const rule = await provider.resolveRule(input);
    return { rule, providerId: rule ? provider.id : null, reason: rule ? null : 'NO_RULE' };
  }
}
