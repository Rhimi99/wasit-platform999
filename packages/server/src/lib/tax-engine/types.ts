/**
 * WASIT GLOBAL TAX ENGINE — core contracts.
 *
 * The engine is deliberately data-driven: no rate, threshold or jurisdiction is
 * written into logic. A rule that is not backed by an official source is stored
 * as NEEDS_VERIFICATION and can never be used to compute a tax amount, so the
 * platform fails closed instead of guessing law.
 */

/** Lifecycle of a tax rule. Only `ACTIVE` may be used in production paths. */
export const TAX_RULE_STATUSES = [
  'DRAFT',
  'NEEDS_VERIFICATION',
  'VERIFIED',
  'APPROVED',
  'ACTIVE',
  'SUSPENDED',
  'EXPIRED',
] as const;

export type TaxRuleStatus = (typeof TAX_RULE_STATUSES)[number];

/** How trustworthy the citation behind a rule currently is. */
export type SourceConfidence = 'OFFICIAL_VERIFIED' | 'SECONDARY_ONLY' | 'NEEDS_VERIFICATION';

/** The kind of indirect tax a rule describes. */
export type TaxRegime = 'VAT' | 'GST' | 'SALES_TAX' | 'CONSUMPTION_TAX' | 'WITHHOLDING' | 'CUSTOMS_DUTY' | 'NONE';

/** Where the supply takes place relative to the market. */
export type TransactionScope = 'DOMESTIC' | 'CROSS_BORDER' | 'IMPORT' | 'EXPORT' | 'DIGITAL';

/** Who the customer is. `ANY` is used only when the law makes no distinction. */
export type PartyType = 'B2B' | 'B2C' | 'ANY';

/** Rate band, as the jurisdiction labels it. */
export type RateCategory = 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';

/** The economic actor an obligation falls on. */
export type TaxActor = 'SELLER' | 'BUYER' | 'PLATFORM' | 'IMPORTER' | 'EXPORTER';

/**
 * A citation to a legal or administrative source. `url` is null when the source
 * could not be retrieved in this environment — never a guessed link.
 */
export interface TaxSourceCitation {
  /** Issuing body, e.g. "Direction Générale des Impôts". */
  authority: string;
  /** Title of the law, page or section. */
  title: string;
  /** Direct link, or null when unverified. */
  url: string | null;
  /** Article / section reference when the source exposes one. */
  article: string | null;
  /** Publication date (ISO), when known. */
  publishedAt: string | null;
  /** When this engine last checked the source (ISO date), or null. */
  lastCheckedAt: string | null;
  confidence: SourceConfidence;
  notes?: string;
}

/** Per-actor legal position for one rule. */
export interface TaxLiabilitySplit {
  actor: TaxActor;
  /** The actor legally owes the tax to the authority. */
  owesTax: boolean;
  /** The actor must collect the tax from the counterparty (platform duties included). */
  collectsTax: boolean;
  /** The actor files a return / reports the transaction. */
  reports: boolean;
  /**
   * True when the obligation would require WASIT to move or hold tax money.
   * Such a rule is a legal decision for the owner, never an automatic switch.
   */
  requiresOwnerApproval: boolean;
  notes?: string;
}

/** One tax rule. Immutable once ACTIVE; changes create a new version. */
export interface TaxRule {
  id: string;
  countryCode: string;
  taxType: string;
  regime: TaxRegime;
  category: RateCategory;
  /** Decimal fraction ("0.19"), or null for EXEMPT rules that carry no rate. */
  rate: string | null;
  priceIncludesTax: boolean;
  scope: TransactionScope;
  party: PartyType;
  /**
   * Date the rule starts to apply (ISO date), or null when the study could not
   * establish a commencement date from an official source. A rule without a
   * commencement date is never used to compute tax.
   */
  effectiveFrom: string | null;
  /** Date it stops applying, or null when open-ended. */
  effectiveTo: string | null;
  status: TaxRuleStatus;
  version: number;
  /** Id of the rule this version replaces, when it is a re-issue. */
  supersedes: string | null;
  liability: TaxLiabilitySplit[];
  citations: TaxSourceCitation[];
  notes?: string;
}

/** A country's tax profile: the study, the authorities and its rules. */
export interface CountryTaxProfile {
  countryCode: string;
  name: { en: string; ar: string; fr: string };
  currencyCode: string;
  languages: string[];
  /** Primary tax administration. */
  authority: {
    name: string;
    nameLocal: string;
    url: string | null;
    confidence: SourceConfidence;
  };
  /** Corporate / profits tax framework, when studied. */
  corporateIncomeTax: {
    headlineRate: string | null;
    notes: string;
    citations: TaxSourceCitation[];
  };
  /** Electronic invoicing regime. */
  eInvoicing: {
    status: 'MANDATORY' | 'PHASING_IN' | 'VOLUNTARY' | 'NONE' | 'NEEDS_VERIFICATION';
    model: string | null;
    notes: string;
    citations: TaxSourceCitation[];
  };
  /** Marketplace / deemed-supplier position for the platform. */
  marketplace: {
    deemedSupplier: boolean | null;
    platformCollectsTax: boolean | null;
    notes: string;
    citations: TaxSourceCitation[];
  };
  /** Withholding obligations that can attach to a marketplace payment. */
  withholding: {
    applies: boolean | null;
    notes: string;
    citations: TaxSourceCitation[];
  };
  /** Customs posture for imports/exports. */
  customs: {
    notes: string;
    citations: TaxSourceCitation[];
  };
  rules: TaxRule[];
}

/** What the caller is asking the engine to resolve. */
export interface TaxQuery {
  countryCode: string;
  taxType: string;
  /** The date the tax position must be evaluated for (transaction date). */
  at: string | Date;
  scope: TransactionScope;
  party: PartyType;
  /** Optional sub-country scope (state / province / VAT region). */
  regionCode?: string | null;
}

export type TaxResolutionErrorCode =
  | 'COUNTRY_MISMATCH'
  | 'NO_RULE'
  | 'RULE_EXPIRED'
  | 'RULE_NOT_YET_EFFECTIVE'
  | 'RULE_NOT_VERIFIED'
  | 'RULE_STATUS_NOT_USABLE'
  | 'RULE_DATE_UNKNOWN'
  | 'AMBIGUOUS_RULES'
  | 'UNKNOWN_COUNTRY';

export interface TaxResolutionFailure {
  ok: false;
  code: TaxResolutionErrorCode;
  message: string;
  /** Candidate rules that were rejected, for the audit trail. */
  considered: string[];
}

export interface TaxResolutionSuccess {
  ok: true;
  rule: TaxRule;
  /** Rules that also matched but lost on precedence, for traceability. */
  supersededBy: string[];
}

export type TaxResolution = TaxResolutionSuccess | TaxResolutionFailure;
