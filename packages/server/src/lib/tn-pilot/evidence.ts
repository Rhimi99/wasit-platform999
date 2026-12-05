/**
 * Evidence register for the Tunisian pilot.
 *
 * Every figure the pilot uses lives here, with the source that supports it and
 * the date it was checked. The register is deliberately strict:
 *
 *   - MEASURED means read from a document that states this exact figure.
 *     A page that merely mentions the topic does not qualify.
 *   - ESTIMATED means derived by arithmetic from measured figures, or supported
 *     indirectly. The derivation is written down.
 *   - ASSUMED means WASIT chose it. No source can be cited because none exists.
 *   - UNKNOWN means nobody knows yet. The value is `null` — never 0, because a
 *     zero cost is indistinguishable from a free one and would flatter the result.
 *
 * `authority` matters as much as `type`: a published provider tariff is a real
 * measurement, but it is not an official text, and the engine treats the two
 * differently.
 */

export type EvidenceType = 'MEASURED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';
export type Authority = 'OFFICIAL' | 'PROVIDER' | 'SECONDARY' | 'NONE';
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
export type EvidenceUnit = 'percent' | 'TND' | 'TND/month' | 'count' | 'USD' | 'text';

export interface EvidenceRecord {
  id: string;
  label: string;
  /** `null` for UNKNOWN. Numbers are decimal strings, never floats. */
  value: string | null;
  unit: EvidenceUnit;
  currency: string | null;
  type: EvidenceType;
  authority: Authority;
  source: string;
  url: string | null;
  /** Publication or last-update date of the source itself. */
  sourceDate: string | null;
  /** When this session actually read the source. */
  checkedAt: string;
  /** Period during which the value is stated to hold, when the source says so. */
  validity: string | null;
  confidence: Confidence;
  notes: string;
  /** Engine input this record feeds, if any. */
  feeds: string[];
}

const CHECKED = '2026-11-20';

const MOF_FAQ_SERVICES = 'https://www.finances.gov.tn/fr/node/886';
const CODE_TVA_PDF = 'https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf';
const MOF_LF2020 = 'https://www.finances.gov.tn/sites/default/files/2020-02/Loi_finances_2020_fr.pdf';
const PAYMEE_TARIFS = 'https://www.paymee.tn/tarifs';
const TRADE_GOV_TN = 'https://www.trade.gov/country-commercial-guides/tunisia-ecommerce';
const BCT_BULLETIN_14 = 'https://www.tustex.com/sites/default/files//Bulletin_des_paiements_014_fr.pdf';

export const TN_EVIDENCE: EvidenceRecord[] = [
  // ---------- market activity ----------
  {
    id: 'market.ecommerce.value.2024',
    label: 'قيمة مدفوعات التجارة الإلكترونية في تونس (2024)',
    value: '412000000',
    unit: 'USD',
    currency: 'USD',
    type: 'MEASURED',
    authority: 'SECONDARY',
    source: 'US International Trade Administration, Tunisia — eCommerce country guide (citing the Central Bank of Tunisia)',
    url: TRADE_GOV_TN,
    sourceDate: '2025',
    checkedAt: CHECKED,
    validity: 'calendar year 2024',
    confidence: 'MEDIUM',
    notes:
      'Secondary source quoting BCT figures. It says "approximately $412 million" — a rounded figure, an order of magnitude rather than an exact total.',
    feeds: ['averageOrderValue (derivation)'],
  },
  {
    id: 'market.ecommerce.transactions.2024',
    label: 'عدد عمليات الدفع الإلكتروني في تونس (2024)',
    value: '20200000',
    unit: 'count',
    currency: null,
    type: 'MEASURED',
    authority: 'SECONDARY',
    source: 'US International Trade Administration, Tunisia — eCommerce country guide (citing the Central Bank of Tunisia)',
    url: TRADE_GOV_TN,
    sourceDate: '2025',
    checkedAt: CHECKED,
    validity: 'calendar year 2024',
    confidence: 'MEDIUM',
    notes: 'Reported as 20.2 million e-payment transactions, +13.4% year on year.',
    feeds: ['averageOrderValue (derivation)', 'monthlyOrders (market anchor)'],
  },
  {
    id: 'market.merchantSites.2024',
    label: 'عدد المواقع التجارية النشطة (2024)',
    value: '1126',
    unit: 'count',
    currency: null,
    type: 'MEASURED',
    authority: 'SECONDARY',
    source: 'US International Trade Administration, Tunisia — eCommerce country guide (citing the Central Bank of Tunisia)',
    url: TRADE_GOV_TN,
    sourceDate: '2025',
    checkedAt: CHECKED,
    validity: 'calendar year 2024',
    confidence: 'MEDIUM',
    notes:
      'The whole Tunisian e-commerce market is roughly 1,100 active merchant sites. WASIT would enter a small, crowded field.',
    feeds: ['monthlyOrders (market anchor)'],
  },
  {
    id: 'market.merchantSites.2025q3',
    label: 'عدد المواقع التجارية النشطة (30/09/2025)',
    value: '1148',
    unit: 'count',
    currency: null,
    type: 'MEASURED',
    authority: 'OFFICIAL',
    source: 'Banque Centrale de Tunisie — Bulletin des paiements N°14, «Paiements en chiffres» (au 30/09/2025)',
    url: BCT_BULLETIN_14,
    sourceDate: '2025-09-30',
    checkedAt: CHECKED,
    validity: 'as at 2025-09-30',
    confidence: 'MEDIUM',
    notes:
      'An "active" site has at least one transaction in the trailing year, per the bulletin\'s own footnote. Confirms the 2024 figure is not a one-off.',
    feeds: ['monthlyOrders (market anchor)'],
  },
  {
    id: 'market.avgBasket.2024',
    label: 'متوسط سلة الدفع الإلكتروني (مشتق)',
    value: '20.40',
    unit: 'USD',
    currency: 'USD',
    type: 'ESTIMATED',
    authority: 'SECONDARY',
    source: 'Derived: market.ecommerce.value.2024 ÷ market.ecommerce.transactions.2024 (412,000,000 ÷ 20,200,000)',
    url: TRADE_GOV_TN,
    sourceDate: '2025',
    checkedAt: CHECKED,
    validity: 'calendar year 2024',
    confidence: 'LOW',
    notes:
      'Derived, not published. It averages every e-payment, including bill payments and top-ups, so a pure-goods basket is probably higher. No official figure exists for e-commerce baskets alone.',
    feeds: ['averageOrderValue (derivation)'],
  },
  {
    id: 'fx.tndPerUsd',
    label: 'سعر صرف الدولار مقابل الدينار',
    value: null,
    unit: 'TND',
    currency: 'TND',
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'No official quote fetched in this session (BCT daily rate not retrieved)',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes:
      'The basket derivation needs a conversion. It uses the planning rate below, clearly marked. A BCT daily rate would replace it in minutes.',
    feeds: ['averageOrderValue (conversion)'],
  },
  {
    id: 'fx.planningTndPerUsd',
    label: 'سعر الصرف المستخدم للتحويل (افتراض تخطيطي)',
    value: '3.10',
    unit: 'TND',
    currency: 'TND',
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption — no official quote retrieved',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes:
      'Round planning rate. Every TND figure in this pilot inherits it; a 10% move shifts the basket by 10%.',
    feeds: ['averageOrderValue (conversion)'],
  },
  {
    id: 'activity.monthlyOrders',
    label: 'عدد العمليات الشهرية المفترض لـWASIT',
    value: '500',
    unit: 'count',
    currency: null,
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption, anchored to the measured national volume',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes:
      '500 orders/month is 0.03% of the national monthly e-payment volume (20.2M ÷ 12 ≈ 1.68M). Small enough to be credible for a new entrant, large enough to matter. Not measured: WASIT has no operations.',
    feeds: ['monthlyOrders'],
  },

  // ---------- commission ----------
  {
    id: 'commission.sellerRate',
    label: 'عمولة البائع',
    value: '0.02',
    unit: 'percent',
    currency: null,
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT BASE commission policy (policy engine / commission_policies)',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'HIGH',
    notes:
      'A business decision, not a measurement — hence ASSUMED. It is read from policy at run time and never written into code. Confidence is HIGH because the owner set it deliberately.',
    feeds: ['policy.sellerRate'],
  },
  {
    id: 'commission.buyerRate',
    label: 'عمولة المشتري',
    value: '0.02',
    unit: 'percent',
    currency: null,
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT BASE commission policy (policy engine / commission_policies)',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'HIGH',
    notes: 'Same as the seller side: 2% + 2% = 4%, read from policy.',
    feeds: ['policy.buyerRate'],
  },

  // ---------- tax ----------
  {
    id: 'vat.art3.territoriality',
    label: 'المادة 3 من مجلة الضريبة على القيمة المضافة — إقليمية الخدمة',
    value:
      "Une affaire est réputée faite en Tunisie : s'il s'agit de toute autre opération, lorsque le service rendu, le droit cédé ou l'objet loué sont utilisés ou exploités en Tunisie.",
    unit: 'text',
    currency: null,
    type: 'MEASURED',
    authority: 'OFFICIAL',
    source: 'Code de la TVA (loi n° 88-61 du 2 juin 1988), article 3 — texte consolidé publié par le Ministère des Finances',
    url: CODE_TVA_PDF,
    sourceDate: '2017',
    checkedAt: CHECKED,
    validity: 'in force; art. 3 not amended by the later laws read',
    confidence: 'HIGH',
    notes:
      "Read verbatim from the official consolidated code PDF (page 17). This is the real place-of-supply article — the earlier pilot cited art. 10, which is about non-deductible VAT and says nothing about territoriality. Correction recorded, not hidden.",
    feeds: ['tax.commissionTreatment'],
  },
  {
    id: 'vat.art7.residualRate',
    label: 'المادة 7 — المعدل المطبق على الخدمات غير المذكورة في قائمة أخرى',
    value:
      "Sont soumis à la taxe sur la valeur ajoutée au taux de 18%, les opérations portant sur les biens et les services non soumis à un autre taux.",
    unit: 'text',
    currency: null,
    type: 'MEASURED',
    authority: 'OFFICIAL',
    source: 'Code de la TVA, article 7 (tel que modifié par art. 25 LF 97-88) — texte consolidé 2017',
    url: CODE_TVA_PDF,
    sourceDate: '2017',
    checkedAt: CHECKED,
    validity: 'as consolidated in 2017; the rate itself was changed in 2018',
    confidence: 'HIGH',
    notes:
      "Read verbatim (page 22). The structure matters more than the number: a service that is not on the 6% or 12% lists falls under the residual clause, so an intermediation commission is taxed at the standard rate. In the 2017 consolidation that standard rate reads 18%.",
    feeds: ['tax.commissionTreatment'],
  },
  {
    id: 'vat.rate19.amendment',
    label: 'المعدل 19% — القانون المعدّل',
    value: '19% standard rate introduced by art. 44 of loi n° 2017-66 (LF 2018)',
    unit: 'text',
    currency: null,
    type: 'ESTIMATED',
    authority: 'OFFICIAL',
    source:
      'Loi de finances 2020 (loi n° 2019-78), art. 31, which cross-references «le taux de la TVA de 19% … prévue au paragraphe 3 de l’article 44 de la loi n° 2017-66 du 18 décembre 2017»',
    url: MOF_LF2020,
    sourceDate: '2019-12-27',
    checkedAt: CHECKED,
    validity: 'from 2018-01-01',
    confidence: 'MEDIUM',
    notes:
      "The amending text itself (art. 44 LF 2018) could not be downloaded: the Ministry's PDF links for that law return 404. The 19% is therefore supported by an official cross-reference, not by the amending article. ESTIMATED, not VERIFIED — this is exactly the distinction the register exists to make.",
    feeds: ['tax.commissionVatRate', 'tax.goodsVat'],
  },
  {
    id: 'vat.ministerialOverview.stale',
    label: 'صفحة الوزارة العامة للضريبة (متقادمة)',
    value: '18% general / 6% reduced',
    unit: 'text',
    currency: null,
    type: 'MEASURED',
    authority: 'OFFICIAL',
    source: 'Ministère des Finances — «Aperçu général sur la fiscalité»',
    url: 'https://www.finances.gov.tn/fr/apercu-general-sur-la-fiscalite',
    sourceDate: 'n.d.',
    checkedAt: CHECKED,
    validity: 'pre-2018 content, still online',
    confidence: 'LOW',
    notes:
      "The page states 18% general and 6% reduced, and lists only two rates — it predates both the 2018 rise to 19% and the 7%/12%/13% structure. It is recorded as evidence of a CONFLICT, not as a rate: an official page that is four rate-changes out of date must not win over a legal text.",
    feeds: [],
  },
  {
    id: 'vat.standardRate',
    label: 'المعدل العام للضريبة على القيمة المضافة',
    value: '0.19',
    unit: 'percent',
    currency: null,
    type: 'ESTIMATED',
    authority: 'OFFICIAL',
    source: 'Loi de finances 2020 (référence au taux de 19%) — finances.gov.tn',
    url: MOF_LF2020,
    sourceDate: '2019-12-27',
    checkedAt: CHECKED,
    validity: 'from 2018-01-01',
    confidence: 'MEDIUM',
    notes:
      "CONFLICT FOUND, and it matters: the Ministry's own «aperçu général sur la fiscalité» page still states 18% general / 6% reduced — a pre-2018 text. The LF 2020 PDF refers to «le taux de la TVA de 19%». The legal text wins, but CGI art. 10 itself was not read, so this register refuses to call 19% VERIFIED.",
    feeds: ['tax.goodsVat', 'tax.commissionVatRate'],
  },
  {
    id: 'vat.goods.standard',
    label: 'ضريبة السلعة (المعدل العام)',
    value: '0.19',
    unit: 'percent',
    currency: null,
    type: 'ESTIMATED',
    authority: 'OFFICIAL',
    source: 'Art. 7 residual clause (verbatim) + 19% amendment; the applicable rate depends on the product mix (7% / 13% / 19%)',
    url: MOF_LF2020,
    sourceDate: '2019-12-27',
    checkedAt: CHECKED,
    validity: 'from 2018-01-01',
    confidence: 'MEDIUM',
    notes:
      'The pilot basket is modelled at the standard rate. A real catalogue mixes bands, and the goods VAT is a pass-through paid by the buyer in any case.',
    feeds: ['tax.goodsVat'],
  },
  {
    id: 'tax.commissionTreatment',
    label: 'معالجة ضريبة خدمة الوساطة',
    value: 'TAXABLE_IN_TN_RATE_UNCONFIRMED',
    unit: 'text',
    currency: null,
    type: 'ESTIMATED',
    authority: 'OFFICIAL',
    source: 'Code TVA art. 3 and art. 7 (verbatim, consolidated 2017) + LF 2020 cross-reference to art. 44 LF 2018',
    url: MOF_FAQ_SERVICES,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'MEDIUM',
    notes:
      'The service is used in Tunisia (art. 3, verbatim), so it is in scope; art. 7\'s residual clause puts it at the standard rate, because an intermediation commission is on neither the 6% nor the 12% list. What is still missing is the amending text that sets the rate at 19% (art. 44 LF 2018) — the Ministry\'s PDF for that law is 404 — plus the registration and invoicing obligations. Status stays NEEDS_VERIFICATION; the earlier citation of art. 10 was wrong and is corrected here.',
    feeds: ['tax.commissionTreatment'],
  },
  {
    id: 'tax.commissionPricingConvention',
    label: 'هل العمولة 4% صافية أم شاملة الضريبة؟',
    value: null,
    unit: 'text',
    currency: null,
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'Owner decision, not a legal finding',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes:
      'If 4% is quoted excluding VAT, the 19% is added on top and remitted — no cost to WASIT. If 4% is quoted all-in, WASIT keeps 4 ÷ 1.19 = 3.36% and the rest leaves. The pilot models BOTH; the difference is the single largest lever on Tunisian profitability.',
    feeds: ['tax.commissionVatRate'],
  },
  {
    id: 'tax.registrationThreshold',
    label: 'حد التسجيل في النظام الجبائي / نظام المؤسسات الصغرى',
    value: null,
    unit: 'text',
    currency: null,
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'Not retrieved (CGI / loi de finances provisions)',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes: 'Determines whether WASIT invoices with VAT from day one or under a simplified regime.',
    feeds: [],
  },

  // ---------- payment ----------
  {
    id: 'payment.rate.national',
    label: 'نسبة رسوم الدفع بالبطاقات الوطنية',
    value: '0.019',
    unit: 'percent',
    currency: null,
    type: 'MEASURED',
    authority: 'PROVIDER',
    source: 'Paymee — page tarifs (Visa, Mastercard, e-dinar)',
    url: PAYMEE_TARIFS,
    sourceDate: '2022-10-28',
    checkedAt: CHECKED,
    validity: 'as published; no signed contract',
    confidence: 'MEDIUM',
    notes:
      'Published tariff, not a quote: 1.9% on national cards. The page stamp reads 11/03/2022, last updated 2022-10-28 — four years old. A signed contract must confirm it before anyone relies on it.',
    feeds: ['paymentFeeRate'],
  },
  {
    id: 'payment.rate.international',
    label: 'نسبة رسوم الدفع بالبطاقات الدولية',
    value: '0.029',
    unit: 'percent',
    currency: null,
    type: 'MEASURED',
    authority: 'PROVIDER',
    source: 'Paymee — page tarifs (Visa, Mastercard international)',
    url: PAYMEE_TARIFS,
    sourceDate: '2022-10-28',
    checkedAt: CHECKED,
    validity: 'as published; no signed contract',
    confidence: 'MEDIUM',
    notes: 'Not used by the domestic model; kept because a cross-border buyer would pay this rate.',
    feeds: [],
  },
  {
    id: 'payment.fixedFee',
    label: 'رسم ثابت لكل عملية',
    value: '0',
    unit: 'TND',
    currency: 'TND',
    type: 'MEASURED',
    authority: 'PROVIDER',
    source: "Paymee — page tarifs («Zéro frais d'abonnement, mensuels ou cachés»; percentage-only pricing)",
    url: PAYMEE_TARIFS,
    sourceDate: '2022-10-28',
    checkedAt: CHECKED,
    validity: 'as published; no signed contract',
    confidence: 'MEDIUM',
    notes:
      'The published tariff shows a percentage and no fixed component. That is a fact about the page, not a promise about the contract — a fixed fee may appear at signature. Flagged for verification.',
    feeds: ['paymentFixedFee'],
  },
  {
    id: 'payment.tariff.rechecked',
    label: 'حالة صفحة تعرفة Paymee عند إعادة الفحص',
    value: 'live page, HTTP 200, last updated 2022-10-28, still states 1.9% / 2.9%',
    unit: 'text',
    currency: null,
    type: 'MEASURED',
    authority: 'PROVIDER',
    source: 'Paymee — page tarifs, fetched directly on 2026-11-20 (HTTP 200, 170 KB)',
    url: PAYMEE_TARIFS,
    sourceDate: '2022-10-28',
    checkedAt: CHECKED,
    validity: 'as published at the time of reading',
    confidence: 'MEDIUM',
    notes:
      'The page is live and still shows 1.9% national / 2.9% international with no subscription fee, but its own timestamp says it has not been touched since 2022-10-28. A published tariff that is four years old is evidence of what was published, not evidence of what a merchant would be charged today.',
    feeds: [],
  },
  {
    id: 'payment.refundFee',
    label: 'رسوم الاسترجاع (refund)',
    value: null,
    unit: 'TND',
    currency: 'TND',
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'Not published on the Paymee tariff page',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes:
      'The page lists card percentages only. Refund handling, chargeback fees and settlement timing are contract terms and are not published anywhere I could read. A commercial quote is required before modelling returns.',
    feeds: [],
  },
  {
    id: 'payment.settlementTerms',
    label: 'شروط التسوية ومدة التحويل',
    value: null,
    unit: 'text',
    currency: null,
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'Not published on the Paymee tariff page',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes:
      'T+0/T+1/T+2 settlement, rolling reserve and payout fees are commercial terms. They do not change the margin, but they change cash timing — which matters for a platform that must not hold customer money.',
    feeds: [],
  },
  {
    id: 'cost.commercialQuote',
    label: 'عرض سعر تجاري حديث (دفع + تشغيل)',
    value: null,
    unit: 'text',
    currency: null,
    type: 'UNKNOWN',
    authority: 'NONE',
    source: 'Not requested — no commercial relationship exists',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'NONE',
    notes:
      'This is the single document that would move most of the model from ESTIMATED/ASSUMED to VERIFIED: one signed tariff from a PSP plus one quote for accounting and KYC. Until it exists, the payment line rests on a four-year-old web page and the cost lines rest on WASIT.',
    feeds: [],
  },
  {
    id: 'payment.provider',
    label: 'مزود الدفع المفترض',
    value: 'Paymee',
    unit: 'text',
    currency: null,
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'Choice of a provider legally available in Tunisia; no contract',
    url: PAYMEE_TARIFS,
    sourceDate: '2022-10-28',
    checkedAt: CHECKED,
    validity: null,
    confidence: 'MEDIUM',
    notes:
      'Paymee is used because it publishes a tariff. Flouci publishes limits but not rates; ClicToPay sets fees per bank. No provider relationship exists.',
    feeds: [],
  },

  // ---------- fx and customs ----------
  {
    id: 'fx.spread.domestic',
    label: 'تكلفة الصرف (نطاق محلي فقط)',
    value: '0',
    unit: 'percent',
    currency: null,
    type: 'ESTIMATED',
    authority: 'NONE',
    source: 'Pilot scope decision: Tunisian buyer, Tunisian seller, TND settlement',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'HIGH',
    notes:
      'No currency crosses a border in this scope, so there is no spread to pay. A cross-border pilot would need a BCT-compliant FX quote — deliberately out of scope here.',
    feeds: ['fxSpreadRate'],
  },
  {
    id: 'customs.duty',
    label: 'الرسوم الجمركية',
    value: '0',
    unit: 'percent',
    currency: null,
    type: 'ESTIMATED',
    authority: 'NONE',
    source: 'Model: WASIT never takes title to goods; domestic sales cross no border',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'HIGH',
    notes:
      'A structural zero, not a missing value. If WASIT ever sells DDP cross-border, this line stops being zero and the model changes.',
    feeds: ['customsDutyRate'],
  },

  // ---------- operating and compliance ----------
  {
    id: 'cost.compliance.perOrder',
    label: 'تكلفة الامتثال والتحقق لكل عملية',
    value: '0.10',
    unit: 'TND',
    currency: 'TND',
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption — no quote obtained',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes:
      'Covers identity checks on buyer and seller. Nobody has quoted this: it is the kind of number a KYC provider puts in writing in a week.',
    feeds: ['complianceCostPerOrder'],
  },
  {
    id: 'cost.compliance.monthly',
    label: 'تكلفة الامتثال الشهرية الثابتة',
    value: '300',
    unit: 'TND/month',
    currency: 'TND',
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption — no quote obtained',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes: 'Monitoring, sanctions screening, record keeping.',
    feeds: ['complianceCostMonthly'],
  },
  {
    id: 'cost.operating.monthly',
    label: 'تكاليف التشغيل المحلية الشهرية',
    value: '1200',
    unit: 'TND/month',
    currency: 'TND',
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption — no quote obtained',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes:
      'Support, hosting share and one part-time operator. No Tunisian rent or salary source was retrieved in this session.',
    feeds: ['operatingCostMonthly'],
  },
  {
    id: 'cost.invoicing.monthly',
    label: 'الفوترة والتقارير والالتزامات الإدارية',
    value: '100',
    unit: 'TND/month',
    currency: 'TND',
    type: 'ASSUMED',
    authority: 'NONE',
    source: 'WASIT planning assumption — no quote obtained',
    url: null,
    sourceDate: null,
    checkedAt: CHECKED,
    validity: null,
    confidence: 'LOW',
    notes: "Accounting and filing support. A Tunisian accountant's quote would replace this.",
    feeds: ['invoicingCostMonthly'],
  },
];

/** Returns the list of rule violations; empty means the register is sound. */
export function validateEvidenceRegister(records: EvidenceRecord[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  for (const r of records) {
    if (seen.has(r.id)) problems.push(`${r.id}: duplicate id`);
    seen.add(r.id);

    if (r.type === 'UNKNOWN') {
      if (r.value !== null) problems.push(`${r.id}: UNKNOWN must carry null, not ${r.value}`);
      if (r.confidence !== 'NONE') problems.push(`${r.id}: UNKNOWN must have confidence NONE`);
    } else if (r.value === null) {
      problems.push(`${r.id}: ${r.type} must carry a value`);
    }

    if (r.type === 'MEASURED') {
      if (!r.url) problems.push(`${r.id}: MEASURED needs a url`);
      if (!r.sourceDate) problems.push(`${r.id}: MEASURED needs the source's own date`);
      if (!r.checkedAt) problems.push(`${r.id}: MEASURED needs a checkedAt`);
    }

    if (r.type === 'ASSUMED' && r.authority !== 'NONE') {
      problems.push(`${r.id}: an assumption cannot claim an authority`);
    }

    if (r.unit === 'percent' && r.value !== null && !/^(0|0?\.\d+|1)$/.test(r.value)) {
      problems.push(`${r.id}: a percentage must be a decimal fraction, got ${r.value}`);
    }
  }

  return problems;
}

export function evidenceSummary(records: EvidenceRecord[]) {
  const count = (t: EvidenceType) => records.filter((r) => r.type === t).length;
  return {
    total: records.length,
    measured: count('MEASURED'),
    estimated: count('ESTIMATED'),
    assumed: count('ASSUMED'),
    unknown: count('UNKNOWN'),
    official: records.filter((r) => r.authority === 'OFFICIAL').length,
    unknownIds: records.filter((r) => r.type === 'UNKNOWN').map((r) => r.id),
  };
}

export function recordById(records: EvidenceRecord[], id: string): EvidenceRecord {
  const found = records.find((r) => r.id === id);
  if (!found) throw new Error(`Evidence record not found: ${id}`);
  return found;
}
