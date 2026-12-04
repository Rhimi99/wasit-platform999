import type {
  RateCategory,
  SourceConfidence,
  TaxActor,
  TaxLiabilitySplit,
  TaxRegime,
  TaxRule,
  TaxSourceCitation,
  TransactionScope,
} from '../../types.js';

/**
 * Builders for the country registry.
 *
 * Every rule starts as NEEDS_VERIFICATION unless the author passes an explicit
 * status, so a half-studied jurisdiction can never be mistaken for decided law.
 */

export function cite(
  input: Pick<TaxSourceCitation, 'authority' | 'title'> & Partial<TaxSourceCitation>,
): TaxSourceCitation {
  return {
    url: null,
    article: null,
    publishedAt: null,
    lastCheckedAt: null,
    confidence: 'NEEDS_VERIFICATION',
    ...input,
  };
}

export function official(input: Pick<TaxSourceCitation, 'authority' | 'title' | 'url'> & Partial<TaxSourceCitation>): TaxSourceCitation {
  return {
    article: null,
    publishedAt: null,
    lastCheckedAt: null,
    confidence: 'OFFICIAL_VERIFIED',
    ...input,
  };
}

export function split(parts: Array<Partial<TaxLiabilitySplit> & { actor: TaxActor }>): TaxLiabilitySplit[] {
  return parts.map((p) => ({
    owesTax: false,
    collectsTax: false,
    reports: false,
    requiresOwnerApproval: false,
    ...p,
  }));
}

export interface RuleInput {
  id: string;
  countryCode: string;
  taxType: string;
  regime: TaxRegime;
  category: RateCategory;
  rate: string | null;
  scope: TransactionScope;
  effectiveFrom: string | null;
  liability: TaxLiabilitySplit[];
  citations: TaxSourceCitation[];
  status?: TaxRule['status'];
  party?: TaxRule['party'];
  priceIncludesTax?: boolean;
  effectiveTo?: string | null;
  version?: number;
  supersedes?: string | null;
  notes?: string;
}

export function rule(input: RuleInput): TaxRule {
  return {
    party: 'ANY',
    priceIncludesTax: false,
    effectiveTo: null,
    version: 1,
    supersedes: null,
    status: 'NEEDS_VERIFICATION',
    ...input,
  };
}

/** Seller-charged VAT: the seller remits, the buyer bears the price. */
export function sellerVat(extra?: { platformCollects?: boolean }): TaxLiabilitySplit[] {
  return split([
    { actor: 'SELLER', owesTax: true, collectsTax: true, reports: true },
    { actor: 'BUYER', notes: 'Bears the tax in the price; no filing duty.' },
    ...(extra?.platformCollects
      ? [
          {
            actor: 'PLATFORM' as TaxActor,
            owesTax: true,
            collectsTax: true,
            reports: true,
            requiresOwnerApproval: true,
            notes: 'Marketplace collection would move tax money through WASIT — owner decision required.',
          },
        ]
      : []),
  ]);
}

/** A supply the law exempts: no rate, no collection, but often a reporting duty. */
export function exemptSupply(): TaxLiabilitySplit[] {
  return split([
    { actor: 'SELLER', reports: true, notes: 'Exempt supply: report it, charge nothing.' },
    { actor: 'BUYER' },
  ]);
}

/** A cross-border supply where the buyer self-assesses (reverse charge). */
export function reverseCharge(): TaxLiabilitySplit[] {
  return split([
    { actor: 'SELLER', reports: true, notes: 'Zero-rated for the seller; invoice must carry the reverse-charge mention.' },
    { actor: 'BUYER', owesTax: true, collectsTax: false, reports: true, notes: 'Self-assesses the tax in its own jurisdiction.' },
  ]);
}

export const CONFIDENCE_RANK: Record<SourceConfidence, number> = {
  OFFICIAL_VERIFIED: 3,
  SECONDARY_ONLY: 2,
  NEEDS_VERIFICATION: 1,
};

export function bestConfidence(citations: TaxSourceCitation[]): SourceConfidence {
  if (citations.length === 0) return 'NEEDS_VERIFICATION';
  return citations.reduce<SourceConfidence>(
    (acc, c) => (CONFIDENCE_RANK[c.confidence] > CONFIDENCE_RANK[acc] ? c.confidence : acc),
    'NEEDS_VERIFICATION',
  );
}
