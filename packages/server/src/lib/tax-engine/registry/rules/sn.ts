import type { CountryTaxProfile } from '../../types.js';
import { cite, exemptSupply, official, reverseCharge, rule, sellerVat } from './_helpers.js';

const SECONDARY = 'Reported by secondary sources; the authority page was not retrieved in this environment, so this entry is not usable for computation.';

export const sn: CountryTaxProfile = {
  countryCode: 'SN',
  name: { en: 'Senegal', ar: 'السنغال', fr: 'Sénégal' },
  currencyCode: 'XOF',
  languages: ['fr'],
  authority: {
    name: 'Direction Générale des Impôts et des Domaines (DGID)',
    nameLocal: 'Direction Générale des Impôts et des Domaines',
    url: 'https://www.impotsetdomaines.gouv.sn',
    confidence: 'NEEDS_VERIFICATION',
  },
  corporateIncomeTax: {
    headlineRate: '0.25',
    notes: 'Corporate income tax 25%.',
    citations: [cite({ authority: 'DGID', title: 'Impôt sur les sociétés', notes: SECONDARY })],
  },
  eInvoicing: {
    status: 'PHASING_IN',
    model: 'e-Facturation (DGID)',
    notes: 'Electronic invoicing is being introduced; the scope must be confirmed with the DGID.',
    citations: [cite({ authority: 'DGID', title: 'Facturation électronique', notes: SECONDARY })],
  },
  marketplace: {
    deemedSupplier: null,
    platformCollectsTax: null,
    notes: 'Non-resident digital-service providers must register for VAT; no deemed-supplier rule for goods identified.',
    citations: [cite({ authority: 'DGID', title: 'TVA des services numériques', notes: SECONDARY })],
  },
  withholding: {
    applies: null,
    notes: 'Withholding applies to certain service payments; fact-specific.',
    citations: [cite({ authority: 'DGID', title: 'Retenue à la source', notes: SECONDARY })],
  },
  customs: {
    notes: 'Import VAT and duties at the border; exports zero-rated.',
    citations: [cite({ authority: 'Direction Générale des Douanes', title: 'Importation', notes: SECONDARY })],
  },
  rules: [
    rule({
      id: 'SN-VAT-STANDARD',
      countryCode: 'SN',
      taxType: 'VAT',
      regime: 'VAT',
      category: 'STANDARD',
      rate: '0.18',
      scope: 'DOMESTIC',
      party: 'ANY',
      effectiveFrom: null,
      status: 'NEEDS_VERIFICATION',
      liability: sellerVat(),
      citations: [cite({ authority: 'DGID', title: 'Code Général des Impôts — TVA taux normal', notes: SECONDARY })],
      notes: "CGI art. 369 sets 18% (Loi 2015-06 du 23 mars 2015). The text retrieved is a private consolidated edition, not the DGID publication, so the rule stays unusable. A 10% band exists for approved tourist accommodation and is not modelled.",
    }),
    rule({
      id: 'SN-VAT-EXPORT-ZERO',
      countryCode: 'SN',
      taxType: 'VAT',
      regime: 'VAT',
      category: 'ZERO',
      rate: '0.00',
      scope: 'EXPORT',
      party: 'ANY',
      effectiveFrom: null,
      status: 'NEEDS_VERIFICATION',
      liability: reverseCharge(),
      citations: [cite({ authority: 'DGID', title: 'CGI — exportations', notes: SECONDARY })],
      notes: 'Exports are zero-rated.',
    }),
  ],
};
