# سجل الأدلة — تونس (WASIT-TN-MEASURED-ECONOMIC-PILOT-01)

تاريخ القراءة: 2026-11-20

**الملخص:** 33 مدخلاً — 11 MEASURED · 7 ESTIMATED · 9 ASSUMED · 6 UNKNOWN (منها 8 من مصدر رسمي).

## السجل

| المعرّف | المدخل | القيمة | الوحدة | النوع | الجهة | المصدر | تاريخ المصدر | تاريخ التحقق | الثقة |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `market.ecommerce.value.2024` | قيمة مدفوعات التجارة الإلكترونية في تونس (2024) | `412000000` | USD | **MEASURED** | SECONDARY | [www.trade.gov](https://www.trade.gov/country-commercial-guides/tunisia-ecommerce) | 2025 | 2026-11-20 | MEDIUM |
| `market.ecommerce.transactions.2024` | عدد عمليات الدفع الإلكتروني في تونس (2024) | `20200000` | count | **MEASURED** | SECONDARY | [www.trade.gov](https://www.trade.gov/country-commercial-guides/tunisia-ecommerce) | 2025 | 2026-11-20 | MEDIUM |
| `market.merchantSites.2024` | عدد المواقع التجارية النشطة (2024) | `1126` | count | **MEASURED** | SECONDARY | [www.trade.gov](https://www.trade.gov/country-commercial-guides/tunisia-ecommerce) | 2025 | 2026-11-20 | MEDIUM |
| `market.merchantSites.2025q3` | عدد المواقع التجارية النشطة (30/09/2025) | `1148` | count | **MEASURED** | OFFICIAL | [www.tustex.com](https://www.tustex.com/sites/default/files//Bulletin_des_paiements_014_fr.pdf) | 2025-09-30 | 2026-11-20 | MEDIUM |
| `market.avgBasket.2024` | متوسط سلة الدفع الإلكتروني (مشتق) | `20.40` | USD | **ESTIMATED** | SECONDARY | [www.trade.gov](https://www.trade.gov/country-commercial-guides/tunisia-ecommerce) | 2025 | 2026-11-20 | LOW |
| `fx.tndPerUsd` | سعر صرف الدولار مقابل الدينار | `—` | TND | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `fx.planningTndPerUsd` | سعر الصرف المستخدم للتحويل (افتراض تخطيطي) | `3.10` | TND | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |
| `activity.monthlyOrders` | عدد العمليات الشهرية المفترض لـWASIT | `500` | count | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |
| `commission.sellerRate` | عمولة البائع | `0.02` | percent | **ASSUMED** | NONE | — | — | 2026-11-20 | HIGH |
| `commission.buyerRate` | عمولة المشتري | `0.02` | percent | **ASSUMED** | NONE | — | — | 2026-11-20 | HIGH |
| `vat.art3.territoriality` | المادة 3 من مجلة الضريبة على القيمة المضافة — إقليمية الخدمة | `Une affaire est réputée faite en Tunisie : s'il s'agit de toute autre opération, lorsque le service rendu, le droit cédé ou l'objet loué sont utilisés ou exploités en Tunisie.` | text | **MEASURED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf) | 2017 | 2026-11-20 | HIGH |
| `vat.art7.residualRate` | المادة 7 — المعدل المطبق على الخدمات غير المذكورة في قائمة أخرى | `Sont soumis à la taxe sur la valeur ajoutée au taux de 18%, les opérations portant sur les biens et les services non soumis à un autre taux.` | text | **MEASURED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/sites/default/files/CODE%20TVA%202017%20FR.pdf) | 2017 | 2026-11-20 | HIGH |
| `vat.rate19.amendment` | المعدل 19% — القانون المعدّل | `19% standard rate introduced by art. 44 of loi n° 2017-66 (LF 2018)` | text | **ESTIMATED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/sites/default/files/2020-02/Loi_finances_2020_fr.pdf) | 2019-12-27 | 2026-11-20 | MEDIUM |
| `vat.ministerialOverview.stale` | صفحة الوزارة العامة للضريبة (متقادمة) | `18% general / 6% reduced` | text | **MEASURED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/fr/apercu-general-sur-la-fiscalite) | n.d. | 2026-11-20 | LOW |
| `vat.standardRate` | المعدل العام للضريبة على القيمة المضافة | `0.19` | percent | **ESTIMATED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/sites/default/files/2020-02/Loi_finances_2020_fr.pdf) | 2019-12-27 | 2026-11-20 | MEDIUM |
| `vat.goods.standard` | ضريبة السلعة (المعدل العام) | `0.19` | percent | **ESTIMATED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/sites/default/files/2020-02/Loi_finances_2020_fr.pdf) | 2019-12-27 | 2026-11-20 | MEDIUM |
| `tax.commissionTreatment` | معالجة ضريبة خدمة الوساطة | `TAXABLE_IN_TN_RATE_UNCONFIRMED` | text | **ESTIMATED** | OFFICIAL | [www.finances.gov.tn](https://www.finances.gov.tn/fr/node/886) | — | 2026-11-20 | MEDIUM |
| `tax.commissionPricingConvention` | هل العمولة 4% صافية أم شاملة الضريبة؟ | `—` | text | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `tax.registrationThreshold` | حد التسجيل في النظام الجبائي / نظام المؤسسات الصغرى | `—` | text | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `payment.rate.national` | نسبة رسوم الدفع بالبطاقات الوطنية | `0.019` | percent | **MEASURED** | PROVIDER | [www.paymee.tn](https://www.paymee.tn/tarifs) | 2022-10-28 | 2026-11-20 | MEDIUM |
| `payment.rate.international` | نسبة رسوم الدفع بالبطاقات الدولية | `0.029` | percent | **MEASURED** | PROVIDER | [www.paymee.tn](https://www.paymee.tn/tarifs) | 2022-10-28 | 2026-11-20 | MEDIUM |
| `payment.fixedFee` | رسم ثابت لكل عملية | `0` | TND | **MEASURED** | PROVIDER | [www.paymee.tn](https://www.paymee.tn/tarifs) | 2022-10-28 | 2026-11-20 | MEDIUM |
| `payment.tariff.rechecked` | حالة صفحة تعرفة Paymee عند إعادة الفحص | `live page, HTTP 200, last updated 2022-10-28, still states 1.9% / 2.9%` | text | **MEASURED** | PROVIDER | [www.paymee.tn](https://www.paymee.tn/tarifs) | 2022-10-28 | 2026-11-20 | MEDIUM |
| `payment.refundFee` | رسوم الاسترجاع (refund) | `—` | TND | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `payment.settlementTerms` | شروط التسوية ومدة التحويل | `—` | text | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `cost.commercialQuote` | عرض سعر تجاري حديث (دفع + تشغيل) | `—` | text | **UNKNOWN** | NONE | — | — | 2026-11-20 | NONE |
| `payment.provider` | مزود الدفع المفترض | `Paymee` | text | **ASSUMED** | NONE | [www.paymee.tn](https://www.paymee.tn/tarifs) | 2022-10-28 | 2026-11-20 | MEDIUM |
| `fx.spread.domestic` | تكلفة الصرف (نطاق محلي فقط) | `0` | percent | **ESTIMATED** | NONE | — | — | 2026-11-20 | HIGH |
| `customs.duty` | الرسوم الجمركية | `0` | percent | **ESTIMATED** | NONE | — | — | 2026-11-20 | HIGH |
| `cost.compliance.perOrder` | تكلفة الامتثال والتحقق لكل عملية | `0.10` | TND | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |
| `cost.compliance.monthly` | تكلفة الامتثال الشهرية الثابتة | `300` | TND/month | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |
| `cost.operating.monthly` | تكاليف التشغيل المحلية الشهرية | `1200` | TND/month | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |
| `cost.invoicing.monthly` | الفوترة والتقارير والالتزامات الإدارية | `100` | TND/month | **ASSUMED** | NONE | — | — | 2026-11-20 | LOW |

## ملاحظات التحقق للقيم غير المؤكدة

- **`fx.tndPerUsd`** — The basket derivation needs a conversion. It uses the planning rate below, clearly marked. A BCT daily rate would replace it in minutes.
- **`fx.planningTndPerUsd`** — Round planning rate. Every TND figure in this pilot inherits it; a 10% move shifts the basket by 10%.
- **`activity.monthlyOrders`** — 500 orders/month is 0.03% of the national monthly e-payment volume (20.2M ÷ 12 ≈ 1.68M). Small enough to be credible for a new entrant, large enough to matter. Not measured: WASIT has no operations.
- **`commission.sellerRate`** — A business decision, not a measurement — hence ASSUMED. It is read from policy at run time and never written into code. Confidence is HIGH because the owner set it deliberately.
- **`commission.buyerRate`** — Same as the seller side: 2% + 2% = 4%, read from policy.
- **`tax.commissionPricingConvention`** — If 4% is quoted excluding VAT, the 19% is added on top and remitted — no cost to WASIT. If 4% is quoted all-in, WASIT keeps 4 ÷ 1.19 = 3.36% and the rest leaves. The pilot models BOTH; the difference is the single largest lever on Tunisian profitability.
- **`tax.registrationThreshold`** — Determines whether WASIT invoices with VAT from day one or under a simplified regime.
- **`payment.refundFee`** — The page lists card percentages only. Refund handling, chargeback fees and settlement timing are contract terms and are not published anywhere I could read. A commercial quote is required before modelling returns.
- **`payment.settlementTerms`** — T+0/T+1/T+2 settlement, rolling reserve and payout fees are commercial terms. They do not change the margin, but they change cash timing — which matters for a platform that must not hold customer money.
- **`cost.commercialQuote`** — This is the single document that would move most of the model from ESTIMATED/ASSUMED to VERIFIED: one signed tariff from a PSP plus one quote for accounting and KYC. Until it exists, the payment line rests on a four-year-old web page and the cost lines rest on WASIT.
- **`payment.provider`** — Paymee is used because it publishes a tariff. Flouci publishes limits but not rates; ClicToPay sets fees per bank. No provider relationship exists.
- **`cost.compliance.perOrder`** — Covers identity checks on buyer and seller. Nobody has quoted this: it is the kind of number a KYC provider puts in writing in a week.
- **`cost.compliance.monthly`** — Monitoring, sanctions screening, record keeping.
- **`cost.operating.monthly`** — Support, hosting share and one part-time operator. No Tunisian rent or salary source was retrieved in this session.
- **`cost.invoicing.monthly`** — Accounting and filing support. A Tunisian accountant's quote would replace this.

## قواعد السجل (مفروضة بالكود والاختبارات)

1. **MEASURED** يتطلب رابطاً وتاريخاً للمصدر وتاريخ تحقق — وإلا رفض السجل نفسه.
2. **UNKNOWN** قيمته `null` حصراً؛ لا صفر، ولا ثقة.
3. **ASSUMED** لا يجوز أن ينسب لنفسه جهة رسمية.
4. النسب تُخزَّن كسوراً عشرية (`0.19`) لا كأعداد (`19`).
5. وجود رابط لا يكفي: المصدر يجب أن ينص على القيمة المحددة. المصدر الرسمي الذي يناقض نفسه (18% مقابل 19%) لا يُرقّى إلى VERIFIED.
