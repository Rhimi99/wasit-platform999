import type { TaxSourceCitation } from '../tax-engine/types.js';
import type { MarketCode } from '../market-entry/types.js';

/**
 * WASIT INTERMEDIARY COMMISSION TAX — contracts.
 *
 * One question, seventeen answers: when WASIT charges a 4% commission for
 * bringing a buyer and a seller together, does that commission bear VAT/GST,
 * at what rate, and who is legally obliged to register, invoice, file and pay?
 *
 * The model refuses to assume. A market where the statute was not read is not
 * "probably taxable" — it is NEEDS_VERIFICATION, and the Market Entry Gate will
 * refuse to call that market GO.
 */

export type IntermediaryStatus =
  | 'VERIFIED'
  | 'NEEDS_VERIFICATION'
  | 'LEGAL_REVIEW_REQUIRED'
  | 'NOT_APPLICABLE';

/** The four fact patterns a commission can fall into. */
export type CommissionScenario =
  | 'DOMESTIC_B2C'
  | 'DOMESTIC_B2B'
  | 'CROSS_BORDER_B2B'
  | 'CROSS_BORDER_B2C';

/**
 * How one scenario is taxed. `taxable: null` means the statute did not answer;
 * it is never read as `false`.
 */
export interface CommissionTreatment {
  scenario: CommissionScenario;
  taxable: boolean | null;
  /** Decimal fraction ("0.20"), or null when the rate is not established. */
  rate: string | null;
  /** The place-of-supply rule applied, in plain language. */
  placeOfSupply: string;
  /** True when the customer accounts for the tax instead of the supplier. */
  reverseCharge: boolean | null;
  status: IntermediaryStatus;
  /**
   * Registry rule that supplies the rate, when the rate comes from the tax
   * engine rather than from a second citation here.
   */
  registryRuleId?: string;
  citations: TaxSourceCitation[];
  openQuestions: string[];
  notes: string;
}

/**
 * The seven legal questions, answered separately on purpose. "Who bears the
 * cost" and "who is liable to the authority" are different people in a reverse
 * charge, and conflating them is how a platform files the wrong return.
 */
export interface LiabilitySplit {
  /** Who supplies the intermediation service to the customer. */
  serviceProvider: string;
  /** Who bears the tax economically. */
  taxBearer: string;
  /** Who must issue the invoice. */
  invoiceIssuer: string;
  /** Who must hold a tax registration. */
  registrant: string;
  /** Who files the return. */
  filer: string;
  /** Who pays the authority. */
  payer: string;
  notes: string;
}

export interface RegistrationPosition {
  required: boolean | null;
  threshold: string | null;
  /** Non-resident scheme (OSS, simplified registration, fiscal representative). */
  nonResidentScheme: string | null;
  status: IntermediaryStatus;
  notes: string;
}

export interface IntermediaryProfile {
  countryCode: MarketCode;
  /** How the law would classify WASIT's service, not how WASIT describes itself. */
  classification: {
    label: string;
    basis: string;
    status: IntermediaryStatus;
    citations: TaxSourceCitation[];
  };
  treatments: CommissionTreatment[];
  liability: LiabilitySplit;
  registration: RegistrationPosition;
  invoicing: {
    eInvoicing: string;
    invoiceIssuer: string;
    notes: string;
  };
  marketplaceObligations: {
    applies: boolean | null;
    notes: string;
    status: IntermediaryStatus;
  };
  /** Withholding, DST, CIT and platform levies — kept apart from the commission VAT. */
  otherTaxes: {
    kind: 'WITHHOLDING' | 'DIGITAL_SERVICES_TAX' | 'CORPORATE_INCOME_TAX' | 'PLATFORM_LEVY';
    applies: boolean | null;
    rate: string | null;
    status: IntermediaryStatus;
    notes: string;
    citations: TaxSourceCitation[];
  }[];
  risks: string[];
  overallStatus: IntermediaryStatus;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

/** The gate's view of one market's commission-tax position. */
export interface CommissionTaxGate {
  countryCode: MarketCode;
  status: IntermediaryStatus;
  /** Rate the gate may use for the cost model, or null when unresolved. */
  rate: string | null;
  taxable: boolean | null;
  scenario: CommissionScenario;
  /** Who registers, files and pays — for the dashboard and the audit trail. */
  responsible: { registrant: string; filer: string; payer: string; invoiceIssuer: string };
  reverseCharge: boolean | null;
  openQuestions: string[];
  /** True only when the question is settled for the modelled scenario. */
  settled: boolean;
  citations: string[];
}

export function citation(
  authority: string,
  title: string,
  url: string | null,
  article: string | null,
  opts: { publishedAt?: string | null; lastCheckedAt?: string | null; confidence?: TaxSourceCitation['confidence']; notes?: string } = {},
): TaxSourceCitation {
  return {
    authority,
    title,
    url,
    article,
    publishedAt: opts.publishedAt ?? null,
    lastCheckedAt: opts.lastCheckedAt ?? null,
    confidence: opts.confidence ?? (url && opts.lastCheckedAt ? 'OFFICIAL_VERIFIED' : 'NEEDS_VERIFICATION'),
    notes: opts.notes,
  };
}

