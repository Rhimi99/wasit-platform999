import type { CountryTaxProfile, TaxRule } from './types.js';

/**
 * Invoice rules. These describe what a compliant document must carry; they do
 * not render an invoice and they never invent a legal requirement that the
 * country study did not record.
 */
export interface InvoiceRequirement {
  /** Human-readable requirement. */
  requirement: string;
  /** Where it comes from: the country's e-invoicing regime or the rule itself. */
  source: 'E_INVOICING' | 'RULE' | 'CUSTOMS';
  mandatory: boolean;
}

export interface InvoiceSpecification {
  countryCode: string;
  /** True when the jurisdiction mandates a structured/cleared e-invoice. */
  electronicInvoiceRequired: boolean;
  eInvoicingModel: string | null;
  /** Language(s) the document should be issued in, when the law requires one. */
  documentLanguages: string[];
  /** Mentions the invoice must display (reverse charge, exemption, export…). */
  mentions: string[];
  /** Currency the document must state. */
  currencyCode: string;
  requirements: InvoiceRequirement[];
  /** False when the country study could not establish the requirements. */
  complete: boolean;
}

export function invoiceSpecification(profile: CountryTaxProfile, rule: TaxRule): InvoiceSpecification {
  const mentions: string[] = [];
  const requirements: InvoiceRequirement[] = [];

  const buyer = rule.liability.find((a) => a.actor === 'BUYER');
  const seller = rule.liability.find((a) => a.actor === 'SELLER');
  if (buyer?.owesTax && !buyer.collectsTax) mentions.push('Reverse charge — the buyer self-assesses the tax');
  if (rule.category === 'EXEMPT') mentions.push('Exempt supply — no VAT charged');
  if (rule.category === 'ZERO') mentions.push('Zero-rated supply');
  if (rule.scope === 'EXPORT') mentions.push('Export — zero-rated, customs evidence required');
  if (rule.scope === 'IMPORT') mentions.push('Import — customs declaration required');

  if (rule.citations.every((c) => c.confidence === 'NEEDS_VERIFICATION')) {
    requirements.push({
      requirement: 'Invoice fields cannot be confirmed: the country study has no official citation for this rule.',
      source: 'RULE',
      mandatory: true,
    });
  }

  if (profile.eInvoicing.status === 'MANDATORY' || profile.eInvoicing.status === 'PHASING_IN') {
    requirements.push({
      requirement: `Electronic invoicing: ${profile.eInvoicing.model ?? 'structured e-invoice required'}.`,
      source: 'E_INVOICING',
      mandatory: profile.eInvoicing.status === 'MANDATORY',
    });
  }

  if (seller?.collectsTax) {
    requirements.push({
      requirement: 'The seller must show the tax rate and the tax amount separately on the invoice.',
      source: 'RULE',
      mandatory: true,
    });
  }

  return {
    countryCode: profile.countryCode,
    electronicInvoiceRequired: profile.eInvoicing.status === 'MANDATORY',
    eInvoicingModel: profile.eInvoicing.model,
    documentLanguages: profile.languages,
    mentions,
    currencyCode: profile.currencyCode,
    requirements,
    complete: profile.eInvoicing.status !== 'NEEDS_VERIFICATION' && rule.citations.length > 0,
  };
}
