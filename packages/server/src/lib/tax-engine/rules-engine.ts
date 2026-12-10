import type { CountryTaxProfile, PartyType, TaxQuery, TaxResolution, TaxRule, TransactionScope } from './types.js';
import { isUsableForCommit, isUsableForPreview } from './versioning.js';

export type ResolutionMode = 'commit' | 'preview';

export interface ResolveOptions {
  /** `commit` only accepts ACTIVE rules; `preview` also accepts VERIFIED/APPROVED. */
  mode?: ResolutionMode;
}

function toDay(value: string | Date): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

/** Scopes a rule can serve. A DOMESTIC rule never answers a cross-border query. */
function scopeMatches(rule: TaxRule, scope: TransactionScope): boolean {
  if (rule.scope === scope) return true;
  // A zero-rated export rule is the cross-border face of a domestic VAT rule.
  return rule.scope === 'EXPORT' && (scope === 'CROSS_BORDER' || scope === 'EXPORT');
}

function partyMatches(rule: TaxRule, party: PartyType): boolean {
  return rule.party === 'ANY' || rule.party === party;
}

/** Exact party rules beat `ANY`; then the most recent commencement wins. */
function compareSpecificity(a: TaxRule, b: TaxRule): number {
  const partyScore = (r: TaxRule) => (r.party === 'ANY' ? 0 : 1);
  if (partyScore(a) !== partyScore(b)) return partyScore(b) - partyScore(a);
  const aFrom = a.effectiveFrom ?? '';
  const bFrom = b.effectiveFrom ?? '';
  if (aFrom !== bFrom) return bFrom.localeCompare(aFrom);
  return b.version - a.version;
}

/**
 * Resolves the rule that governs one tax question.
 *
 * Fails closed on every uncertainty: unknown country, no matching rule, a rule
 * with no verified commencement date, a rule whose status is not usable, or two
 * rules that match equally (an unresolved conflict). Callers must not compute a
 * tax amount without a successful resolution.
 */
export function resolveTaxRule(
  profile: CountryTaxProfile | null | undefined,
  query: TaxQuery,
  options: ResolveOptions = {},
): TaxResolution {
  if (!profile) {
    return {
      ok: false,
      code: 'UNKNOWN_COUNTRY',
      message: `No tax profile exists for ${query.countryCode}.`,
      considered: [],
    };
  }
  if (profile.countryCode !== query.countryCode) {
    return {
      ok: false,
      code: 'COUNTRY_MISMATCH',
      message: `Profile ${profile.countryCode} cannot answer a ${query.countryCode} question.`,
      considered: [],
    };
  }

  const mode: ResolutionMode = options.mode ?? 'commit';
  const usable = mode === 'commit' ? isUsableForCommit : isUsableForPreview;
  const at = toDay(query.at);

  const matching = profile.rules.filter(
    (r) => r.taxType === query.taxType && scopeMatches(r, query.scope) && partyMatches(r, query.party),
  );
  const considered = matching.map((r) => r.id);

  if (matching.length === 0) {
    return {
      ok: false,
      code: 'NO_RULE',
      message: `No ${query.taxType} rule for ${query.countryCode} (${query.scope}, ${query.party}).`,
      considered,
    };
  }

  const dated = matching.filter((r) => r.effectiveFrom !== null);
  if (dated.length === 0) {
    return {
      ok: false,
      code: 'RULE_DATE_UNKNOWN',
      message: `The ${query.taxType} rules for ${query.countryCode} have no verified commencement date.`,
      considered,
    };
  }

  const inForce = dated.filter((r) => {
    const from = r.effectiveFrom as string;
    if (from > at) return false;
    return r.effectiveTo === null || r.effectiveTo >= at;
  });
  if (inForce.length === 0) {
    const startedLater = dated.some((r) => (r.effectiveFrom as string) > at);
    return {
      ok: false,
      code: startedLater ? 'RULE_NOT_YET_EFFECTIVE' : 'RULE_EXPIRED',
      message: startedLater
        ? `No ${query.taxType} rule for ${query.countryCode} was in force on ${at} yet.`
        : `Every ${query.taxType} rule for ${query.countryCode} had expired by ${at}.`,
      considered,
    };
  }

  const usableRules = inForce.filter((r) => usable(r.status));
  if (usableRules.length === 0) {
    const anyVerified = inForce.some((r) => r.status === 'VERIFIED' || r.status === 'APPROVED');
    return {
      ok: false,
      code: anyVerified ? 'RULE_STATUS_NOT_USABLE' : 'RULE_NOT_VERIFIED',
      message:
        mode === 'commit'
          ? `No ACTIVE ${query.taxType} rule for ${query.countryCode}; the rule set is ${inForce.map((r) => r.status).join(', ')}.`
          : `No verified ${query.taxType} rule for ${query.countryCode}.`,
      considered,
    };
  }

  const ranked = [...usableRules].sort(compareSpecificity);
  const best = ranked[0];
  // Two rules of the same specificity that start on the same day are a real
  // conflict, whether or not they carry the same rate: the engine cannot know
  // which one the law intends, so it refuses instead of picking one.
  const tied = ranked.filter(
    (r) => r.id !== best.id && (r.party === 'ANY') === (best.party === 'ANY') && r.effectiveFrom === best.effectiveFrom,
  );
  if (tied.length > 0) {
    return {
      ok: false,
      code: 'AMBIGUOUS_RULES',
      message: `Conflicting ${query.taxType} rules for ${query.countryCode} on ${at}: ${[best.id, ...tied.map((r) => r.id)].join(', ')}.`,
      considered,
    };
  }

  return { ok: true, rule: best, supersededBy: ranked.slice(1).map((r) => r.id) };
}

/** All rules that overlap the window, for reporting and drift checks. */
export function rulesInForce(profile: CountryTaxProfile, at: string | Date): TaxRule[] {
  const day = toDay(at);
  return profile.rules.filter(
    (r) => r.effectiveFrom !== null && r.effectiveFrom <= day && (r.effectiveTo === null || r.effectiveTo >= day),
  );
}
