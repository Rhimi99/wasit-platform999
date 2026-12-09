import type { CountryTaxProfile } from '../../types.js';
import { cite, exemptSupply, official, reverseCharge, rule, sellerVat } from './_helpers.js';

const SECONDARY = 'Reported by secondary sources; the authority page was not retrieved in this environment, so this entry is not usable for computation.';

export const us: CountryTaxProfile = {
  countryCode: 'US',
  name: { en: 'United States', ar: 'الولايات المتحدة', fr: 'États-Unis' },
  currencyCode: 'USD',
  languages: ['en'],
  authority: {
    name: 'Internal Revenue Service (IRS) + state departments of revenue',
    nameLocal: 'Internal Revenue Service',
    url: 'https://www.irs.gov',
    confidence: 'NEEDS_VERIFICATION',
  },
  corporateIncomeTax: {
    headlineRate: '0.21',
    notes: 'Federal corporate income tax 21%; state corporate taxes apply on top.',
    citations: [cite({ authority: 'IRS', title: 'Corporate income tax', notes: SECONDARY })],
  },
  eInvoicing: {
    status: 'NEEDS_VERIFICATION',
    model: null,
    notes: 'No federal e-invoicing mandate; state and B2G rules vary.',
    citations: [cite({ authority: 'IRS', title: 'E-invoicing', notes: SECONDARY })],
  },
  marketplace: {
    deemedSupplier: null,
    platformCollectsTax: null,
    notes: 'Marketplace facilitator laws are state-level and make the platform collect sales tax in many states; that rule set is not modelled here.',
    citations: [cite({ authority: 'State departments of revenue', title: 'Marketplace facilitator laws', notes: SECONDARY })],
  },
  withholding: {
    applies: null,
    notes: 'Federal withholding on certain payments to non-residents (chapter 3/4); fact-specific.',
    citations: [cite({ authority: 'IRS', title: 'Withholding of tax on nonresident aliens', notes: SECONDARY })],
  },
  customs: {
    notes: 'No federal VAT; imports may attract duties and state use tax.',
    citations: [cite({ authority: 'U.S. Customs and Border Protection', title: 'Duties and import taxes', notes: SECONDARY })],
  },
  rules: [
    rule({
      id: 'US-SALES-TAX-STATE',
      countryCode: 'US',
      taxType: 'SALES_TAX',
      regime: 'SALES_TAX',
      category: 'STANDARD',
      rate: null,
      scope: 'DOMESTIC',
      party: 'ANY',
      effectiveFrom: null,
      status: 'NEEDS_VERIFICATION',
      liability: sellerVat(),
      citations: [cite({ authority: 'State departments of revenue', title: 'State sales and use tax', notes: 'Rates are set per state and locality; no national rate exists. A per-state registry is required before any computation.' })],
      notes: "There is no federal sales tax; rates are state and local and marketplace-facilitator duties differ per state. A single national rule would be a fabricated average, so the rate stays null.",
    }),
    rule({
      id: 'US-EXPORT-ZERO',
      countryCode: 'US',
      taxType: 'SALES_TAX',
      regime: 'SALES_TAX',
      category: 'ZERO',
      rate: '0.00',
      scope: 'EXPORT',
      party: 'ANY',
      effectiveFrom: null,
      status: 'NEEDS_VERIFICATION',
      liability: reverseCharge(),
      citations: [cite({ authority: 'State departments of revenue', title: 'Export sales', notes: SECONDARY })],
      notes: 'Export sales are generally outside state sales tax when the documentation requirements are met.',
    }),
  ],
};
