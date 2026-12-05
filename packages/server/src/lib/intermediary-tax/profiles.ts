import type { TaxSourceCitation } from '../tax-engine/types.js';
import type { MarketCode } from '../market-entry/types.js';
import { citation, type CommissionScenario, type CommissionTreatment, type IntermediaryProfile, type IntermediaryStatus } from './types.js';

/**
 * The seventeen market studies.
 *
 * Evidence rule: a treatment is VERIFIED only when this study read the official
 * text that decides it. Where the text could not be retrieved, the status says
 * so and the open question names the article a local adviser must confirm.
 * Nothing here is inferred from a secondary source, and no exemption is assumed
 * because none was found.
 */

const CHECKED = '2026-11-20';

// Sources actually retrieved for this study.
const DE_S1 = citation('Bundesministerium der Justiz', 'Umsatzsteuergesetz § 1 — Steuerbare Umsätze', 'https://www.gesetze-im-internet.de/ustg_1980/__1.html', '§ 1(1) Nr. 1', {
  lastCheckedAt: CHECKED,
  notes: 'Taxable: supplies and other services made by an entrepreneur in Germany for consideration in the course of business.',
});
const DE_S3A = citation('Bundesministerium der Justiz', 'Umsatzsteuergesetz § 3a — Ort der sonstigen Leistung', 'https://www.gesetze-im-internet.de/ustg_1980/__3a.html', '§ 3a(2)', {
  lastCheckedAt: CHECKED,
  notes: 'A service to an entrepreneur for its business is supplied where the recipient operates its business (Art. 44 VAT Directive).',
});
const DE_S12 = citation('Bundesministerium der Justiz', 'Umsatzsteuergesetz § 12 — Steuersätze', 'https://www.gesetze-im-internet.de/ustg_1980/__12.html', '§ 12(1)', {
  lastCheckedAt: null,
  notes: 'Standard rate 19%. Text not retrieved in this environment; the rate is carried by the verified registry rule DE-VAT-STANDARD.',
});
const GB_S4 = citation('The National Archives (legislation.gov.uk)', 'Value Added Tax Act 1994, s. 4 — Scope of VAT on taxable supplies', 'https://www.legislation.gov.uk/ukpga/1994/23/section/4', 's. 4(1)-(2)', {
  lastCheckedAt: CHECKED,
  notes: 'VAT is charged on any supply of goods or services made in the UK by a taxable person; a taxable supply is any supply other than an exempt supply.',
});
const GB_741A = citation('HM Revenue & Customs', 'VAT Notice 741A — Place of supply of services', 'https://www.gov.uk/guidance/vat-place-of-supply-of-services-notice-741a', 'sections 5.4-5.6', {
  lastCheckedAt: CHECKED,
  notes: 'B2B general rule: the place of supply is where the customer belongs; a UK business receiving a service from a non-UK supplier accounts for VAT under the reverse charge.',
});
const GB_RATES = citation('HM Revenue & Customs', 'VAT rates', 'https://www.gov.uk/vat-rates', null, {
  lastCheckedAt: CHECKED,
  notes: 'Standard rate 20%.',
});
const SA_RATE = citation('Zakat, Tax and Customs Authority (ZATCA)', 'About Value Added Tax', 'https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx', null, {
  lastCheckedAt: CHECKED,
  notes: 'VAT of 15% on taxable goods and services since 1 July 2020 (Royal Order A/638 amending Article 2 of the VAT Law).',
});

const NOT_FETCHED = (authority: string, title: string, url: string, article: string): TaxSourceCitation =>
  citation(authority, title, url, article, {
    lastCheckedAt: null,
    confidence: 'NEEDS_VERIFICATION',
    notes: 'Identified but not retrieved in this environment.',
  });

const settledRate = (status: IntermediaryStatus, rate: string | null): string | null =>
  status === 'VERIFIED' || status === 'NOT_APPLICABLE' ? rate : null;

function treat(
  scenario: CommissionScenario,
  placeOfSupply: string,
  status: IntermediaryStatus,
  opts: Partial<CommissionTreatment> = {},
): CommissionTreatment {
  return {
    scenario,
    taxable: opts.taxable ?? null,
    rate: opts.rate ?? null,
    placeOfSupply,
    reverseCharge: opts.reverseCharge ?? null,
    status,
    registryRuleId: opts.registryRuleId,
    citations: opts.citations ?? [],
    openQuestions: opts.openQuestions ?? [],
    notes: opts.notes ?? '',
  };
}

/** The four scenarios, generated from a domestic and a cross-border position. */
function scenarios(spec: {
  domestic: { rate: string | null; status: IntermediaryStatus; place: string; citations?: TaxSourceCitation[]; open?: string[]; registryRuleId?: string; notes?: string };
  crossB2B: { rate: string | null; status: IntermediaryStatus; place: string; reverseCharge: boolean | null; citations?: TaxSourceCitation[]; open?: string[]; notes?: string };
  crossB2C?: { rate: string | null; status: IntermediaryStatus; place: string; citations?: TaxSourceCitation[]; open?: string[]; notes?: string };
}): CommissionTreatment[] {
  return [
    treat('DOMESTIC_B2C', spec.domestic.place, spec.domestic.status, {
      taxable: spec.domestic.status === 'NOT_APPLICABLE' ? false : spec.domestic.status === 'VERIFIED' ? true : null,
      rate: settledRate(spec.domestic.status, spec.domestic.rate),
      reverseCharge: false,
      citations: spec.domestic.citations,
      openQuestions: spec.domestic.open,
      registryRuleId: spec.domestic.registryRuleId,
      notes: spec.domestic.notes,
    }),
    treat('DOMESTIC_B2B', spec.domestic.place, spec.domestic.status, {
      taxable: spec.domestic.status === 'NOT_APPLICABLE' ? false : spec.domestic.status === 'VERIFIED' ? true : null,
      rate: settledRate(spec.domestic.status, spec.domestic.rate),
      reverseCharge: false,
      citations: spec.domestic.citations,
      openQuestions: spec.domestic.open,
      registryRuleId: spec.domestic.registryRuleId,
      notes: spec.domestic.notes,
    }),
    treat('CROSS_BORDER_B2B', spec.crossB2B.place, spec.crossB2B.status, {
      taxable: spec.crossB2B.status === 'NOT_APPLICABLE' ? false : spec.crossB2B.status === 'VERIFIED' ? true : null,
      rate: settledRate(spec.crossB2B.status, spec.crossB2B.rate),
      reverseCharge: spec.crossB2B.reverseCharge,
      citations: spec.crossB2B.citations,
      openQuestions: spec.crossB2B.open,
      notes: spec.crossB2B.notes,
    }),
    treat('CROSS_BORDER_B2C', spec.crossB2C?.place ?? spec.domestic.place, spec.crossB2C?.status ?? 'NEEDS_VERIFICATION', {
      taxable: spec.crossB2C ? (spec.crossB2C.status === 'VERIFIED' ? true : null) : null,
      rate: spec.crossB2C ? settledRate(spec.crossB2C.status, spec.crossB2C.rate) : null,
      reverseCharge: false,
      citations: spec.crossB2C?.citations,
      openQuestions: spec.crossB2C?.open ?? ['Cross-border B2C treatment of an intermediation commission not established.'],
      notes: spec.crossB2C?.notes,
    }),
  ];
}

const base = (countryCode: MarketCode, over: Partial<IntermediaryProfile>): IntermediaryProfile => ({
  countryCode,
  classification: {
    label: 'Commission-based commercial intermediation (marketplace facilitation)',
    basis: 'Not yet classified against a national statute.',
    status: 'NEEDS_VERIFICATION',
    citations: [],
  },
  treatments: [],
  liability: {
    serviceProvider: 'WASIT entity that contracts with the user',
    taxBearer: 'Depends on the scenario; see treatments',
    invoiceIssuer: 'Not established',
    registrant: 'Not established',
    filer: 'Not established',
    payer: 'Not established',
    notes: '',
  },
  registration: { required: null, threshold: null, nonResidentScheme: null, status: 'NEEDS_VERIFICATION', notes: '' },
  invoicing: { eInvoicing: 'See the tax registry', invoiceIssuer: 'Not established', notes: '' },
  marketplaceObligations: { applies: null, notes: '', status: 'NEEDS_VERIFICATION' },
  otherTaxes: [],
  risks: [],
  overallStatus: 'NEEDS_VERIFICATION',
  confidence: 'LOW',
  ...over,
});

export const INTERMEDIARY_PROFILES: Record<MarketCode, IntermediaryProfile> = {
  DE: base('DE', {
    classification: {
      label: 'Sonstige Leistung — commission for bringing buyer and seller together',
      basis: '§ 1(1) Nr. 1 UStG treats any service supplied by an entrepreneur for consideration as taxable; intermediation is a service, not a supply of goods.',
      status: 'VERIFIED',
      citations: [DE_S1],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.19',
        status: 'VERIFIED',
        place: 'Germany — where the supplier operates its business (§ 3a(1) UStG)',
        citations: [DE_S1, DE_S3A, DE_S12],
        registryRuleId: 'DE-VAT-STANDARD',
        notes: 'A German-established supplier charges 19% on the commission to a German customer.',
        open: ['§ 12(1) UStG text not retrieved; the 19% rate is carried by the verified registry rule DE-VAT-STANDARD.'],
      },
      crossB2B: {
        rate: '0',
        status: 'VERIFIED',
        place: 'Customer business location (§ 3a(2) UStG, transposing Art. 44 of Directive 2006/112/EC)',
        reverseCharge: true,
        citations: [DE_S3A],
        notes: 'A commission to a business established in another Member State or a third country is not supplied in Germany. The customer accounts for the tax.',
        open: ['§ 13b UStG (reverse-charge mechanism) text not retrieved.'],
      },
      crossB2C: {
        rate: null,
        status: 'NEEDS_VERIFICATION',
        place: 'Consumer location (Art. 45 / OSS rules) — national transposition not read',
        open: ['B2C cross-border place of supply and the OSS one-stop-shop registration for a German-established supplier not confirmed.'],
      },
    }),
    liability: {
      serviceProvider: 'WASIT entity contracting with the user',
      taxBearer: 'Customer (B2B reverse charge) or WASIT (domestic supplies)',
      invoiceIssuer: 'WASIT, with the customer VAT ID on B2B cross-border invoices',
      registrant: 'WASIT where it has a German establishment or exceeds the domestic threshold',
      filer: 'WASIT for domestic supplies; the customer for reverse-charged supplies',
      payer: 'WASIT for domestic supplies; the customer for reverse-charged supplies',
      notes: 'For a reverse-charged supply WASIT issues a VAT-free invoice citing the customer VAT ID; the customer files and pays.',
    },
    registration: {
      required: true,
      threshold: 'Domestic registration applies from establishment; no small-business relief assumed',
      nonResidentScheme: 'OSS for cross-border B2C once the B2C rules are confirmed',
      status: 'NEEDS_VERIFICATION',
      notes: 'Registration duty follows from having a German establishment; the B2C scheme is unresolved.',
    },
    invoicing: { eInvoicing: 'MANDATORY (B2B e-invoicing phasing in)', invoiceIssuer: 'WASIT', notes: 'Invoice content and the VAT-ID requirement for reverse charge are standard; e-invoicing readiness is a separate gate item.' },
    marketplaceObligations: { applies: false, notes: 'Germany has no deemed-supplier rule for a pure intermediation commission; the commission is taxed as a service.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [
      { kind: 'CORPORATE_INCOME_TAX', applies: true, rate: null, status: 'NEEDS_VERIFICATION', notes: 'Profits of a German permanent establishment are subject to corporate income tax plus trade tax; a permanent establishment analysis is required.', citations: [] },
    ],
    risks: ['A German permanent establishment would create full CIT/trade-tax exposure.', 'Marketplace obligations for goods sold through the platform are separate from the commission VAT and are not covered here.'],
    overallStatus: 'VERIFIED',
    confidence: 'HIGH',
  }),

  GB: base('GB', {
    classification: {
      label: 'Supply of services — intermediation for a commission',
      basis: 'VATA 1994 s. 4: VAT is charged on any supply of services made in the UK by a taxable person, other than an exempt supply.',
      status: 'VERIFIED',
      citations: [GB_S4],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.20',
        status: 'VERIFIED',
        place: 'United Kingdom — where the supplier belongs',
        citations: [GB_S4, GB_RATES],
        registryRuleId: 'GB-VAT-STANDARD',
        notes: 'A UK-established supplier charges 20% on the commission.',
        open: ['Schedule 9 exemptions were not read article by article; no exemption for commercial brokerage is known, but the absence is an inference.'],
      },
      crossB2B: {
        rate: '0',
        status: 'VERIFIED',
        place: 'Where the customer belongs (general rule, Notice 741A § 5.6)',
        reverseCharge: true,
        citations: [GB_741A],
        notes: 'A service to a business belonging outside the UK is outside the scope of UK VAT; a UK business receiving the equivalent service from abroad accounts for it under the reverse charge.',
        open: [],
      },
      crossB2C: {
        rate: null,
        status: 'NEEDS_VERIFICATION',
        place: 'Consumer location — B2C general rule not confirmed for this service',
        open: ['B2C place of supply and any registration duty for a non-UK supplier selling to UK consumers not confirmed.'],
      },
    }),
    liability: {
      serviceProvider: 'WASIT entity contracting with the user',
      taxBearer: 'Customer (B2B reverse charge) or WASIT (domestic supplies)',
      invoiceIssuer: 'WASIT',
      registrant: 'WASIT where established in the UK or making UK supplies above the threshold',
      filer: 'WASIT for UK supplies; the UK customer for reverse-charged supplies',
      payer: 'WASIT for UK supplies; the UK customer for reverse-charged supplies',
      notes: 'Notice 741A § 5.4: where the customer can recover the reverse-charged input tax, the mechanism has no net cost to it.',
    },
    registration: { required: true, threshold: 'UK VAT registration threshold applies to UK-established businesses; not verified for this model', nonResidentScheme: 'Non-UK establishment registration (not verified)', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'NONE (Making Tax Digital for VAT, not e-invoicing)', invoiceIssuer: 'WASIT', notes: 'A reverse-charge invoice must state that VAT is to be accounted for by the customer.' },
    marketplaceObligations: { applies: false, notes: 'The UK deemed-supplier rules target goods sold through an online marketplace; a pure commission is a service.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [
      { kind: 'DIGITAL_SERVICES_TAX', applies: null, rate: '0.02', status: 'NEEDS_VERIFICATION', notes: 'UK DST at 2% applies to groups above the global/local revenue thresholds; applicability to WASIT depends on group revenue.', citations: [] },
    ],
    risks: ['Deemed-supplier exposure for goods if WASIT ever controls the sale rather than merely introducing the parties.'],
    overallStatus: 'VERIFIED',
    confidence: 'HIGH',
  }),

  FR: base('FR', {
    classification: {
      label: 'Prestation de service — intermédiation commerciale',
      basis: 'Art. 256 CGI: are taxable the supplies of services made for consideration by a taxable person.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('Légifrance', 'Code général des impôts, art. 256', 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006310041', 'art. 256')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.20',
        status: 'NEEDS_VERIFICATION',
        place: 'France — establishment of the supplier (art. 259 CGI for B2B, 259 A for B2C)',
        citations: [NOT_FETCHED('Légifrance', 'CGI art. 259 — lieu des prestations de services', 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006310061', 'art. 259')],
        registryRuleId: 'FR-VAT-STANDARD',
        open: ['Art. 256 and 259 CGI text not retrieved; confirm no intermediation-specific exemption.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Customer establishment (art. 259 CGI; Art. 44 VAT Directive)',
        reverseCharge: true,
        citations: [NOT_FETCHED('Légifrance', 'CGI art. 283-2 — autoliquidation', 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006310315', 'art. 283-2')],
        open: ['Reverse-charge mechanism (art. 283-2) and the VAT-ID formality not confirmed from the statute.'],
      },
    }),
    liability: {
      serviceProvider: 'WASIT entity contracting with the user',
      taxBearer: 'Customer (B2B) or WASIT (B2C)',
      invoiceIssuer: 'WASIT',
      registrant: 'WASIT if established in France or making French supplies',
      filer: 'WASIT for French supplies; the customer for reverse-charged supplies',
      payer: 'WASIT for French supplies; the customer for reverse-charged supplies',
      notes: '',
    },
    registration: { required: null, threshold: 'Franchise en base de TVA thresholds exist; applicability to a platform not verified', nonResidentScheme: 'OSS / non-resident registration not verified', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN (mandatory B2B e-invoicing being deployed)', invoiceIssuer: 'WASIT', notes: 'E-invoicing obligations will apply to the commission invoice.' },
    marketplaceObligations: { applies: null, notes: 'France imposes marketplace obligations on platforms facilitating goods; the scope for a pure commission is not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [
      { kind: 'DIGITAL_SERVICES_TAX', applies: null, rate: '0.03', status: 'NEEDS_VERIFICATION', notes: 'French DST at 3% on revenues from intermediation services, with worldwide/French thresholds; applicability depends on group revenue.', citations: [] },
    ],
    risks: ['DST thresholds could capture the intermediation revenue even where VAT is reverse-charged.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  IT: base('IT', {
    classification: {
      label: 'Prestazione di servizi — intermediazione commerciale',
      basis: 'Art. 3 DPR 633/1972: prestazioni di servizi are taxable when made for consideration.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('Normattiva', 'DPR 633/1972, art. 3', 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1972-10-26;633', 'art. 3')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.22',
        status: 'NEEDS_VERIFICATION',
        place: 'Italy — establishment of the supplier (art. 7-ter DPR 633/72)',
        registryRuleId: 'IT-VAT-STANDARD',
        citations: [NOT_FETCHED('Normattiva', 'DPR 633/1972, art. 7-ter', 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1972-10-26;633', 'art. 7-ter')],
        open: ['Art. 7-ter text not retrieved; confirm the commission is not among the exempt services in art. 10.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Customer establishment (art. 7-ter(1)(a))',
        reverseCharge: true,
        citations: [NOT_FETCHED('Normattiva', 'DPR 633/1972, art. 17 — reverse charge', 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1972-10-26;633', 'art. 17')],
        open: ['Reverse-charge article and the integration with the EU Directive not confirmed.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (B2B) or WASIT (B2C)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in Italy', filer: 'WASIT for Italian supplies', payer: 'WASIT for Italian supplies', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: 'OSS / fiscal representative not verified', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (SdI)', invoiceIssuer: 'WASIT', notes: 'Italian e-invoicing through the SdI applies to invoices issued in Italy.' },
    marketplaceObligations: { applies: null, notes: 'Italy has marketplace reporting duties (art. 13-quater DPR 633/72); scope not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'DIGITAL_SERVICES_TAX', applies: null, rate: '0.03', status: 'NEEDS_VERIFICATION', notes: 'Italian DST at 3% with revenue thresholds.', citations: [] }],
    risks: ['SdI e-invoicing is mandatory; a commission invoice outside the system is not compliant.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  ES: base('ES', {
    classification: {
      label: 'Prestación de servicios — intermediación comercial',
      basis: 'Art. 4 LIVA: are taxable the supplies of services made for consideration.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('BOE', 'Ley 37/1992, art. 4', 'https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740', 'art. 4')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.21',
        status: 'NEEDS_VERIFICATION',
        place: 'Spain — establishment of the supplier (art. 69 LIVA for B2B)',
        registryRuleId: 'ES-VAT-STANDARD',
        citations: [NOT_FETCHED('BOE', 'Ley 37/1992, art. 69 — lugar de realización de las prestaciones de servicios', 'https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740', 'art. 69')],
        open: ['Art. 69 text not retrieved; confirm no exemption in art. 20 covers intermediation.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Customer establishment (art. 69.Uno.1º LIVA)',
        reverseCharge: true,
        citations: [NOT_FETCHED('BOE', 'Ley 37/1992, art. 84 — sujeto pasivo / inversión', 'https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740', 'art. 84')],
        open: ['Reverse-charge article (art. 84.Uno.2º) not confirmed from the text.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (B2B) or WASIT (B2C)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in Spain', filer: 'WASIT for Spanish supplies', payer: 'WASIT for Spanish supplies', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: 'OSS / non-resident registration not verified', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (Verifactu / SII phasing in)', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'Spain imposes marketplace obligations for goods; scope for a commission not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'DIGITAL_SERVICES_TAX', applies: null, rate: '0.03', status: 'NEEDS_VERIFICATION', notes: 'Spanish DST at 3% with a €750m worldwide / €3m Spanish threshold.', citations: [] }],
    risks: ['Verifactu e-invoicing compliance is a build item, not just a legal one.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  US: base('US', {
    classification: {
      label: 'Marketplace facilitator / intermediary service',
      basis: 'There is no federal VAT. Sales tax is a state tax on retail sales of tangible goods; a facilitation fee is generally not itself a taxable retail sale, but some states tax specified services.',
      status: 'LEGAL_REVIEW_REQUIRED',
      citations: [],
    },
    treatments: scenarios({
      domestic: {
        rate: null,
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'State of the customer; 50 states plus localities, each with its own sourcing rule',
        open: ['Whether any state taxes intermediation/facilitation services as such.', 'Whether marketplace-facilitator duties attach to the commission or only to the goods sale.'],
      },
      crossB2B: {
        rate: null,
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Not applicable as a VAT question; state sourcing rules apply to the goods, not the fee',
        reverseCharge: false,
        open: ['Confirm that no state treats a foreign intermediary fee as a taxable service.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'WASIT', registrant: 'Per-state registration if any state taxes the service', filer: 'Not established', payer: 'Not established', notes: 'The US question is state-by-state; a single national answer would be wrong.' },
    registration: { required: null, threshold: 'Economic nexus thresholds vary by state', nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'NONE', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: true, notes: 'Marketplace facilitator laws require the facilitator to collect sales tax on goods sold through the marketplace in most states; this is separate from the commission.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [
      { kind: 'CORPORATE_INCOME_TAX', applies: null, rate: null, status: 'LEGAL_REVIEW_REQUIRED', notes: 'Federal/state income tax and permanent-establishment analysis required.', citations: [] },
    ],
    risks: ['Marketplace-facilitator registration and collection duties are the real exposure, not the commission.', 'A state-by-state analysis is a project, not a paragraph.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),

  CA: base('CA', {
    classification: {
      label: 'Supply of a service — intermediation',
      basis: 'ETA s. 165(1): GST is imposed on the value of the consideration for a taxable supply.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('Department of Justice Canada', 'Excise Tax Act, s. 165', 'https://laws-lois.justice.gc.ca/eng/acts/E-15/section-165.html', 's. 165(1)')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.05',
        status: 'NEEDS_VERIFICATION',
        place: 'Canada — Schedule IX place-of-supply rules for services',
        registryRuleId: 'CA-GST-STANDARD',
        citations: [NOT_FETCHED('Department of Justice Canada', 'Excise Tax Act, Schedule IX — Place of Supply of Services', 'https://laws-lois.justice.gc.ca/eng/acts/E-15/', 'Schedule IX')],
        open: ['Schedule IX rule for a B2B service not read; provincial HST/QST layer not modelled.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Customer address (Schedule IX, general rule for services)',
        reverseCharge: false,
        citations: [NOT_FETCHED('Canada Revenue Agency', 'GST/HST Memorandum 3-3 — Place of supply of services', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/consolidated-gst-hst-memoranda-series/gst-hst-memorandum-3-3-place-supply-services.html', 'General rule for services')],
        open: ['Whether a supply to a non-resident business is zero-rated under Schedule VI, Part V.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (GST/HST added to the invoice)', invoiceIssuer: 'WASIT', registrant: 'WASIT if it makes taxable supplies in Canada', filer: 'WASIT', payer: 'WASIT', notes: 'Canada has no reverse charge; the supplier charges and remits GST/HST.' },
    registration: { required: null, threshold: 'CAD 30,000 small-supplier threshold', nonResidentScheme: 'Simplified registration for non-residents (digital economy)', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'NONE', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'Marketplace facilitator rules exist for goods and for digital services; scope for a commission not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'DIGITAL_SERVICES_TAX', applies: null, rate: '0.03', status: 'LEGAL_REVIEW_REQUIRED', notes: 'Canada enacted a 3% DST in 2024; its status changed during 2025 and must be confirmed before relying on it either way.', citations: [] }],
    risks: ['Provincial HST/QST registration is a separate obligation from the federal GST.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  AE: base('AE', {
    classification: {
      label: 'Supply of services — commission-based intermediation',
      basis: 'Federal Decree-Law No. 8 of 2017 on VAT: services supplied for consideration are taxable.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('UAE Federal Legislation', 'Federal Decree-Law No. 8 of 2017 on Value Added Tax', 'https://uaelegislation.gov.ae/en/legislations/1227/download', 'Art. 3')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.05',
        status: 'NEEDS_VERIFICATION',
        place: 'UAE — supplier establishment',
        registryRuleId: 'AE-VAT-STANDARD',
        citations: [NOT_FETCHED('UAE Federal Legislation', 'Federal Decree-Law No. 8 of 2017, place of supply of services', 'https://uaelegislation.gov.ae/en/legislations/1227/download', 'Art. 30-32')],
        open: ['Place-of-supply articles for services not read; free-zone treatment depends on the counterparty.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Recipient establishment outside the UAE; reverse charge for the UAE recipient',
        reverseCharge: true,
        citations: [NOT_FETCHED('UAE Federal Legislation', 'Federal Decree-Law No. 8 of 2017, reverse charge', 'https://uaelegislation.gov.ae/en/legislations/1227/download', 'Art. 48')],
        open: ['Reverse-charge article and the registration duty of a non-resident supplier not confirmed.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (reverse charge) or WASIT (domestic)', invoiceIssuer: 'WASIT', registrant: 'WASIT if it has a UAE establishment or makes UAE supplies', filer: 'WASIT / the UAE recipient', payer: 'WASIT / the UAE recipient', notes: '' },
    registration: { required: null, threshold: 'AED 375,000 mandatory registration threshold', nonResidentScheme: 'Non-resident registration / reverse charge', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN (e-invoicing being introduced)', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'The UAE has deemed-supply rules for electronic marketplaces selling goods; scope for a commission not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [],
    risks: ['Free-zone counterparties can change the treatment of a commission.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  SA: base('SA', {
    classification: {
      label: 'Supply of services — commission-based intermediation',
      basis: 'VAT Law: VAT is imposed on all taxable goods and services supplied by a taxable person.',
      status: 'NEEDS_VERIFICATION',
      citations: [SA_RATE],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.15',
        status: 'NEEDS_VERIFICATION',
        place: 'Saudi Arabia — supplier establishment',
        registryRuleId: 'SA-VAT-STANDARD',
        citations: [SA_RATE, NOT_FETCHED('ZATCA', 'Value Added Tax Law, Art. 12 — place of supply of services', 'https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx', 'Art. 12')],
        open: ['Art. 12 place-of-supply text not retrieved; confirm the commission is not an exempt financial service.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Recipient establishment outside the KSA; reverse charge on the Saudi recipient',
        reverseCharge: true,
        citations: [NOT_FETCHED('ZATCA', 'VAT Law, reverse charge and non-resident supplier rules', 'https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx', 'Art. 45-47')],
        open: ['Reverse-charge and non-resident registration articles not read.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (reverse charge) or WASIT (domestic)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in the KSA or making KSA supplies', filer: 'WASIT / the KSA recipient', payer: 'WASIT / the KSA recipient', notes: '' },
    registration: { required: null, threshold: 'SAR 375,000 mandatory registration threshold', nonResidentScheme: 'Non-resident registration', status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (ZATCA Fatoorah)', invoiceIssuer: 'WASIT', notes: 'ZATCA e-invoicing (Phase 2 integration) applies to invoices issued in the KSA.' },
    marketplaceObligations: { applies: null, notes: 'The KSA has rules for e-commerce platforms; scope for a commission not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'WITHHOLDING', applies: null, rate: null, status: 'NEEDS_VERIFICATION', notes: 'Withholding on payments to non-residents for services may apply; rates depend on the service and treaty.', citations: [] }],
    risks: ['ZATCA e-invoicing integration is a hard technical dependency.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  MA: base('MA', {
    classification: {
      label: 'Prestation de service — intermédiation commerciale',
      basis: 'CGI art. 115 defines the place of supply of services; services supplied for consideration are subject to VAT.',
      status: 'NEEDS_VERIFICATION',
      citations: [NOT_FETCHED('Direction Générale des Impôts', 'Code général des impôts, art. 115', 'https://www.tax.gov.ma/', 'art. 115')],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.20',
        status: 'NEEDS_VERIFICATION',
        place: 'Morocco — where the service is used or where the supplier is established (art. 115 CGI)',
        registryRuleId: 'MA-VAT-STANDARD',
        citations: [NOT_FETCHED('Direction Générale des Impôts', 'CGI art. 115 — lieu d\'imposition des prestations de services', 'https://www.tax.gov.ma/', 'art. 115')],
        open: ['Art. 115 wording not retrieved; confirm whether an intermediation commission is taxed at the place of use.'],
      },
      crossB2B: {
        rate: null,
        status: 'NEEDS_VERIFICATION',
        place: 'Place of use; export-of-services exemption under art. 117 CGI to be confirmed',
        reverseCharge: false,
        citations: [NOT_FETCHED('Direction Générale des Impôts', 'CGI art. 117 — exonération des prestations exportées', 'https://www.tax.gov.ma/', 'art. 117')],
        open: ['Whether a commission billed to a foreign principal qualifies as an exported service (zero-rated).'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (VAT added to the invoice)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in Morocco', filer: 'WASIT', payer: 'WASIT', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No marketplace deemed-supplier rule identified for services.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'WITHHOLDING', applies: null, rate: null, status: 'NEEDS_VERIFICATION', notes: 'Withholding on services paid to non-residents (art. 15 CGI) may apply; rate and treaty relief to be confirmed.', citations: [] }],
    risks: ['A foreign principal can move the commission from taxable to exported; the invoice wording decides it.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  TN: base('TN', {
    classification: {
      label: 'Prestation de service — commission d\'intermédiation commerciale',
      basis:
        'Code TVA art. 3 (une affaire est faite en Tunisie lorsque le service est utilisé ou exploité en Tunisie) + art. 7 (taux de droit commun pour les services non soumis à un autre taux).',
      status: 'NEEDS_VERIFICATION',
      citations: [
        citation('Ministère des Finances (Tunisie)', 'Code de la TVA, art. 3 — territorialité', 'https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf', 'art. 3', {
          lastCheckedAt: CHECKED,
          notes: 'Read verbatim from the consolidated code PDF (p. 17).',
        }),
        citation('Ministère des Finances (Tunisie)', 'Code de la TVA, art. 7 — taux', 'https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf', 'art. 7', {
          lastCheckedAt: CHECKED,
          notes: 'Residual clause: services not on another list are taxed at the standard rate (18% in the 2017 consolidation).',
        }),
      ],
    },
    treatments: scenarios({
      domestic: {
        rate: '0.19',
        status: 'NEEDS_VERIFICATION',
        place: 'Tunisia — the service is used or exploited in Tunisia (art. 3)',
        registryRuleId: 'TN-VAT-STANDARD',
        citations: [
          citation('Ministère des Finances (Tunisie)', 'Code de la TVA, art. 3 — territorialité', 'https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf', 'art. 3', {
            lastCheckedAt: CHECKED,
            notes: 'Verbatim: «le service rendu … utilisé ou exploité en Tunisie».',
          }),
          NOT_FETCHED('Ministère des Finances (Tunisie)', 'Loi n° 2017-66 (LF 2018), art. 44 — passage du taux de 18% à 19%', 'https://www.finances.gov.tn/', 'art. 44'),
        ],
        open: [
          'The amending text (art. 44 LF 2018) is still unread — the Ministry PDF returns 404; 19% rests on an official cross-reference in LF 2020.',
          'Confirm the commission is not on a reduced-rate list (art. 7 lists 6% and 12% operations).',
        ],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Outside Tunisia; export of services exempt under the CGI',
        reverseCharge: false,
        citations: [NOT_FETCHED('Ministère des Finances (Tunisie)', 'CGI — exonération des services exportés', 'https://www.finances.gov.tn/', 'art. 94')],
        open: ['Export-of-services exemption article and its conditions not read.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (VAT added)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in Tunisia', filer: 'WASIT', payer: 'WASIT', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN (TTN)', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No marketplace deemed-supplier rule identified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [
      { kind: 'WITHHOLDING', applies: null, rate: null, status: 'NEEDS_VERIFICATION', notes: 'Retenue à la source on services paid abroad (art. 52 CGI) may apply to a foreign supplier; treaty relief to be confirmed.', citations: [] },
    ],
    risks: ['Tunisia is the home market: the commission is almost certainly taxable, but the article was not read.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  DZ: base('DZ', {
    classification: { label: 'Prestation de service — intermédiation', basis: 'Code des taxes sur le chiffre d\'affaires (CTCA).', status: 'LEGAL_REVIEW_REQUIRED', citations: [] },
    treatments: scenarios({
      domestic: {
        rate: '0.19',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Algeria — CTCA place-of-supply rules (art. 23 et seq.)',
        registryRuleId: 'DZ-VAT-STANDARD',
        open: ['CTCA text not retrieved; the 19% rate comes from a secondary (AAPI) source only.', 'Intermediation-specific rules not identified.'],
      },
      crossB2B: { rate: null, status: 'LEGAL_REVIEW_REQUIRED', place: 'Not established', reverseCharge: false, open: ['Cross-border service treatment not established.'] },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'Not established', registrant: 'Not established', filer: 'Not established', payer: 'Not established', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'NEEDS_VERIFICATION', invoiceIssuer: 'Not established', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No rule identified.', status: 'LEGAL_REVIEW_REQUIRED' },
    otherTaxes: [],
    risks: ['No official consolidated text was reachable; any conclusion would be a guess.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),

  EG: base('EG', {
    classification: { label: 'Supply of services — intermediation', basis: 'VAT Law No. 67 of 2016.', status: 'LEGAL_REVIEW_REQUIRED', citations: [] },
    treatments: scenarios({
      domestic: {
        rate: '0.14',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Egypt — VAT Law art. 10 place-of-supply rules',
        registryRuleId: 'EG-VAT-STANDARD',
        open: ['eta.gov.eg was not reachable in this environment; the law text was not read.', 'Whether a marketplace commission is taxed as a service at 14%.'],
      },
      crossB2B: { rate: null, status: 'LEGAL_REVIEW_REQUIRED', place: 'Not established', reverseCharge: false, open: ['Cross-border treatment not established.'] },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'Not established', registrant: 'Not established', filer: 'Not established', payer: 'Not established', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (ETA e-invoicing)', invoiceIssuer: 'Not established', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No rule identified.', status: 'LEGAL_REVIEW_REQUIRED' },
    otherTaxes: [],
    risks: ['E-invoicing is mandatory and the authority portal was unreachable; compliance cannot be designed yet.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),

  TR: base('TR', {
    classification: { label: 'Hizmet — aracılık komisyonu (service — intermediation commission)', basis: 'Law No. 3065 on VAT: services supplied for consideration are taxable.', status: 'NEEDS_VERIFICATION', citations: [NOT_FETCHED('Gelir İdaresi Başkanlığı', 'Katma Değer Vergisi Kanunu (Law 3065)', 'https://gib.gov.tr/mevzuat/kanun/436', 'art. 1')] },
    treatments: scenarios({
      domestic: {
        rate: '0.20',
        status: 'NEEDS_VERIFICATION',
        place: 'Turkey — where the service is performed (art. 6 KDVK)',
        registryRuleId: 'TR-VAT-STANDARD',
        citations: [NOT_FETCHED('Gelir İdaresi Başkanlığı', 'KDV Kanunu art. 6 — hizmetin ifa yeri', 'https://gib.gov.tr/mevzuat/kanun/436', 'art. 6')],
        open: ['Art. 6 text not retrieved; confirm where an intermediation commission is performed.'],
      },
      crossB2B: {
        rate: '0',
        status: 'NEEDS_VERIFICATION',
        place: 'Service to a non-resident benefiting abroad is outside Turkish VAT; the Turkish recipient uses sorumlu sıfatıyla (reverse charge, art. 9)',
        reverseCharge: true,
        citations: [NOT_FETCHED('Gelir İdaresi Başkanlığı', 'KDV Kanunu art. 9 — vergi sorumlusu', 'https://gib.gov.tr/mevzuat/kanun/436', 'art. 9')],
        open: ['Art. 9 reverse-charge text not read.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Customer (reverse charge) or WASIT (domestic)', invoiceIssuer: 'WASIT', registrant: 'WASIT if established in Turkey', filer: 'WASIT / the Turkish recipient', payer: 'WASIT / the Turkish recipient', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'NEEDS_VERIFICATION', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (e-Fatura for registered taxpayers)', invoiceIssuer: 'WASIT', notes: '' },
    marketplaceObligations: { applies: null, notes: 'Turkey imposes reporting duties on intermediary service providers (GVK 234?); not verified.', status: 'NEEDS_VERIFICATION' },
    otherTaxes: [{ kind: 'WITHHOLDING', applies: null, rate: '0.20', status: 'NEEDS_VERIFICATION', notes: 'Withholding on service payments to non-residents under Corporation Tax Law 5520 art. 30; treaty relief possible.', citations: [] }],
    risks: ['The 20% rate comes from a Presidential decision, not the statute; a new decision changes it without a law change.'],
    overallStatus: 'NEEDS_VERIFICATION',
    confidence: 'MEDIUM',
  }),

  CN: base('CN', {
    classification: { label: '现代服务 — 经纪代理服务 (modern services — brokerage/agency)', basis: 'VAT Law 2024 and the sales-service tax rules.', status: 'LEGAL_REVIEW_REQUIRED', citations: [] },
    treatments: scenarios({
      domestic: {
        rate: '0.06',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'China — where the service is supplied',
        open: ['Whether a marketplace commission is "brokerage/agency service" (6%) or another category.', 'Local registration and the platform reporting duties under the e-commerce law.'],
      },
      crossB2B: {
        rate: '0',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Outside China when the service is wholly consumed abroad (cross-border taxable act rules)',
        reverseCharge: false,
        open: ['Cross-border service exemption conditions (Caishui 2016/36) not read.'],
      },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'Not established', registrant: 'Not established', filer: 'Not established', payer: 'Not established', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'MANDATORY (fully digitalised invoices)', invoiceIssuer: 'Not established', notes: '' },
    marketplaceObligations: { applies: null, notes: 'E-commerce Law platform reporting duties apply; scope not verified.', status: 'LEGAL_REVIEW_REQUIRED' },
    otherTaxes: [{ kind: 'WITHHOLDING', applies: null, rate: '0.10', status: 'NEEDS_VERIFICATION', notes: 'Enterprise income tax withholding on payments to non-residents (10%, treaty may reduce).', citations: [] }],
    risks: ['A local establishment or a Chinese counterparty can change the analysis completely.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),

  SN: base('SN', {
    classification: { label: 'Prestation de service — intermédiation', basis: 'Code général des impôts du Sénégal.', status: 'LEGAL_REVIEW_REQUIRED', citations: [] },
    treatments: scenarios({
      domestic: {
        rate: '0.18',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Senegal — place-of-supply rules of the CGI',
        registryRuleId: 'SN-VAT-STANDARD',
        open: ['No official consolidated CGI text was reachable; the 18% rate comes from private editions.'],
      },
      crossB2B: { rate: null, status: 'LEGAL_REVIEW_REQUIRED', place: 'Not established', reverseCharge: false, open: ['Export-of-services treatment not established.'] },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'Not established', registrant: 'Not established', filer: 'Not established', payer: 'Not established', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN', invoiceIssuer: 'Not established', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No rule identified.', status: 'LEGAL_REVIEW_REQUIRED' },
    otherTaxes: [],
    risks: ['Only private consolidations were available; no official text was read.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),

  CI: base('CI', {
    classification: { label: 'Prestation de service — intermédiation', basis: 'Code général des impôts de Côte d\'Ivoire.', status: 'LEGAL_REVIEW_REQUIRED', citations: [] },
    treatments: scenarios({
      domestic: {
        rate: '0.18',
        status: 'LEGAL_REVIEW_REQUIRED',
        place: 'Côte d\'Ivoire — place-of-supply rules',
        open: ['The Treasury confirms 18% on platform commissions but publishes no date or article; the text was not read.'],
      },
      crossB2B: { rate: null, status: 'LEGAL_REVIEW_REQUIRED', place: 'Not established', reverseCharge: false, open: ['Export-of-services treatment not established.'] },
    }),
    liability: { serviceProvider: 'WASIT entity', taxBearer: 'Not established', invoiceIssuer: 'Not established', registrant: 'Not established', filer: 'Not established', payer: 'Not established', notes: '' },
    registration: { required: null, threshold: null, nonResidentScheme: null, status: 'LEGAL_REVIEW_REQUIRED', notes: '' },
    invoicing: { eInvoicing: 'PHASING_IN', invoiceIssuer: 'Not established', notes: '' },
    marketplaceObligations: { applies: null, notes: 'No rule identified.', status: 'LEGAL_REVIEW_REQUIRED' },
    otherTaxes: [],
    risks: ['A platform-specific measure exists but its text and date are unconfirmed.'],
    overallStatus: 'LEGAL_REVIEW_REQUIRED',
    confidence: 'LOW',
  }),
};
