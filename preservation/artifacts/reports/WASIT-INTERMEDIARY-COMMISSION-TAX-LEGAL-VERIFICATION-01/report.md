# WASIT — تقرير WASIT-INTERMEDIARY-COMMISSION-TAX-LEGAL-VERIFICATION-01

**دراسة قانونية وضريبية لعمولة الوساطة التجارية في الأسواق الـ17**

- **التاريخ:** 2026-11-20
- **الفرع:** `feature/intermediary-commission-tax-legal-01`
- **Commit:** `1c663eee401c78dfb9bd413cb9f166fbbf6668f2`
- **نقطة الانطلاق:** `83a7d48` (فرع `feature/tax-market-entry-gate-01`)

---

## 1. ملخص الأسواق الـ17

السؤال المطروح ليس «هل تدفع WASIT ضريبة؟» بل: **هل خدمة الوساطة التي تبيعها
WASIT خاضعة لضريبة القيمة المضافة في هذا السوق، وبأي معدل، ومن الملزم قانوناً
بالتسجيل والفوترة والتصريح والسداد؟**

الدراسة تجيب على **أربع حالات** لكل سوق، لأن الجواب يختلف بينها:

| الحالة | ما يتغيّر |
| --- | --- |
| محلي B2C | المورّد والمستهلك في نفس الدولة؛ المورّد يحصّل |
| محلي B2B | نفس الدولة، عميل أعمال؛ عادةً نفس المعالجة |
| عابر للحدود B2B | مكان التوريد ينتقل عادةً إلى العميل (Reverse Charge) |
| عابر للحدود B2C | قواعد الوجهة / OSS |

**النتيجة الإجمالية: 2 VERIFIED · 9 NEEDS_VERIFICATION · 6 LEGAL_REVIEW_REQUIRED · 0 NOT_APPLICABLE.**
**لا يوجد APPROVED ولا ACTIVE في هذه الوحدة إطلاقاً.**

## 2. حكم ضريبة العمولة في كل سوق

| السوق | الحكم | المعدل القابل للاستخدام | الثقة | ما يلزم لإغلاق الملف |
| --- | --- | --- | --- | --- |
| **DE** | VERIFIED — خدمة خاضعة (§1(1) UStG) بـ19%، وعابر للحدود B2B ينتقل إلى العميل (§3a(2)) | **19%** | عالية | نص §12(1) وآلية §13b |
| **GB** | VERIFIED — VATA s.4 + معدل 20%، وعابر للحدود B2B بـReverse Charge (Notice 741A) | **20%** | عالية | مراجعة إعفاءات Schedule 9 |
| FR | NEEDS_VERIFICATION — الإطار الأوروبي معروف، النص الوطني لم يُقرأ | — | متوسطة | art. 256 / 259 / 283-2 CGI |
| IT | NEEDS_VERIFICATION | — | متوسطة | art. 7-ter / 17 DPR 633/72 |
| ES | NEEDS_VERIFICATION | — | متوسطة | art. 69 / 84 LIVA |
| CA | NEEDS_VERIFICATION | — | متوسطة | ETA Schedule IX + HST/QST الإقليمي |
| AE | NEEDS_VERIFICATION | — | متوسطة | مكان التوريد (art. 30-32) والـReverse Charge (art. 48) |
| SA | NEEDS_VERIFICATION — المعدل 15% مؤكد من ZATCA | — | متوسطة | مكان توريد الخدمات (art. 12) |
| MA | NEEDS_VERIFICATION | — | متوسطة | art. 115 مكان التوريد، art. 117 التصدير |
| TN | NEEDS_VERIFICATION | — | متوسطة | art. 10 CGI + إعفاء التصدير |
| TR | NEEDS_VERIFICATION | — | متوسطة | art. 6 مكان الأداء، art. 9 المسؤولية |
| US | LEGAL_REVIEW_REQUIRED — لا ضريبة فيدرالية؛ 50 نظاماً ولائياً | — | منخفضة | تحليل لكل ولاية |
| DZ | LEGAL_REVIEW_REQUIRED — النص الرسمي غير متاح | — | منخفضة | CTCA |
| EG | LEGAL_REVIEW_REQUIRED — موقع المصلحة غير متاح | — | منخفضة | قانون 67/2016 |
| CN | LEGAL_REVIEW_REQUIRED — تصنيف الخدمة والسياسة العابرة للحدود | — | منخفضة | تصنيف «خدمة وساطة» + استهلاك خارج الصين |
| SN | LEGAL_REVIEW_REQUIRED — نسخ تجارية فقط | — | منخفضة | CGI الرسمي |
| CI | LEGAL_REVIEW_REQUIRED — الخزانة تؤكد 18% بلا مادة أو تاريخ | — | منخفضة | نص الإجراء الخاص بالمنصات |

### لماذا اثنان فقط؟

لأن معيار VERIFIED هنا صارم: **قراءة النص الرسمي الذي يحسم المسألة**. قُرئ فعلياً:

- `§ 1(1) UStG` — كل توريد خدمة من مقاول مقابل عوض خاضع للضريبة.
- `§ 3a(2) UStG` — خدمة لمقاول تُقدَّم حيث يمارس المتلقي نشاطه (تطبيق Art. 44 من التوجيه 2006/112/EC).
- `VATA 1994 s. 4` — الضريبة على أي توريد خدمات في المملكة المتحدة ما لم يكن معفى.
- `VAT Notice 741A` — القاعدة العامة B2B وReverse Charge.
- `gov.uk/vat-rates` — 20%.
- `ZATCA` — 15% منذ 2020-07-01 (للمعدل فقط، لا لمكان التوريد).

أي سوق آخر بقي مفتوحاً **بقرار منهجي**، لا بسبب نقص جهد.

## 3. الأعداد

| الحالة | العدد | الأسواق |
| --- | --- | --- |
| VERIFIED | **2** | DE, GB |
| NEEDS_VERIFICATION | **9** | FR, IT, ES, CA, AE, SA, MA, TN, TR |
| LEGAL_REVIEW_REQUIRED | **6** | US, DZ, EG, CN, SN, CI |
| NOT_APPLICABLE | **0** | — |

**صفر NOT_APPLICABLE مقصود**: لم يُثبت رسمياً عدم انطباق الالتزام في أي سوق.
حتى الولايات المتحدة — التي لا تملك ضريبة قيمة مضافة فيدرالية — لم تُقرأ قواعدها
الولائية، فصُنّفت LEGAL_REVIEW_REQUIRED وليس «غير منطبقة».

## 4. من المسؤول عن التسجيل والتصريح والسداد

كل ملف يفصل **سبعة أسئلة** لأن الجواب يختلف بينها، خصوصاً في Reverse Charge:

| السؤال | DE (محلي) | DE (عابر للحدود B2B) |
| --- | --- | --- |
| من يقدّم الخدمة | WASIT | WASIT |
| من يتحمل العبء اقتصادياً | العميل | العميل |
| من يصدر الفاتورة | WASIT | WASIT بفاتورة دون ضريبة مع رقم VAT للعميل |
| من يجب أن يكون مسجلاً | WASIT | WASIT (لمنشأته) |
| من يقدّم الإقرار | WASIT | **العميل** |
| من يسدد للجهة | WASIT | **العميل** |
| Reverse Charge | لا | **نعم** |

هذا الجدول هو الفرق بين «من يدفع» و«من يصرّح»، وهو الخطأ الأكثر شيوعاً في
منصات الوساطة. البوابة تعرضه لكل سوق.

## 5. مصادر كل حكم

| السوق | المصدر | ما يثبته | تاريخ آخر تحقق |
| --- | --- | --- | --- |
| DE | https://www.gesetze-im-internet.de/ustg_1980/__1.html | الخضوع للضريبة | 2026-11-20 |
| DE | https://www.gesetze-im-internet.de/ustg_1980/__3a.html | مكان التوريد B2B | 2026-11-20 |
| GB | https://www.legislation.gov.uk/ukpga/1994/23/section/4 | نطاق الضريبة | 2026-11-20 |
| GB | https://www.gov.uk/guidance/vat-place-of-supply-of-services-notice-741a | مكان التوريد + Reverse Charge | 2026-11-20 |
| GB | https://www.gov.uk/vat-rates | المعدل 20% | 2026-11-20 |
| SA | https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx | المعدل 15% وتاريخه | 2026-11-20 |

بقية الأسواق تحمل روابط رسمية **مُحدَّدة لكن غير مُسترجَعة** في هذه البيئة
(`lastCheckedAt: null`، `confidence: NEEDS_VERIFICATION`)، وهذا مُعلن صراحة في
البيانات لا مخفيّ.

## 6. الالتزامات العابرة للحدود

| البند | الحالة |
| --- | --- |
| مكان التوريد B2B | مؤكد في DE وGB (انتقال إلى العميل)؛ مذكور بالمادة في الباقي |
| Reverse Charge | مؤكد في DE وGB؛ متوقع في AE, SA, TR؛ غير موجود كآلية في CA (المورّد يحصّل) |
| التسجيل لغير المقيمين | غير محسوم في أي سوق (OSS، التسجيل المبسّط، الممثل الضريبي) |
| العتبات | مسجّلة حيث عُرفت (CA 30,000 CAD · AE 375,000 AED · SA 375,000 SAR)؛ غير محسومة التطبيق على نموذج WASIT |
| OSS / IOSS | مذكور كسؤال مفتوح لـDE/FR/IT/ES؛ لا IOSS لأن WASIT لا تبيع سلعاً بنفسها |
| الفوترة الإلكترونية | إلزامية: IT (SdI), SA (Fatoorah), TR (e-Fatura), CN, EG · تدريجية: FR, ES, AE, MA, TN, SN, CI |
| التمثيل الضريبي المحلي | غير محسوم في أي سوق |
| اتفاقيات منع الازدواج | لم تُراجع؛ مذكورة كسؤال في ملفات WHT |

## 7. المخاطر القانونية

1. **الخلط بين «من يدفع» و«من يصرّح»** — في Reverse Charge هما شخصان مختلفان؛ الخطأ يعني إقراراً ناقصاً في دولة وتحصيلاً زائداً في أخرى.
2. **افتراض أن 2% + 2% = خدمتان** — قد تكون خدمة واحدة موزّعة على طرفين؛ التكييف الخاطئ يضاعف الوعاء أو يلغيه.
3. **غياب النص ≠ غياب الضريبة** — ستة أسواق بلا نص رسمي مقروء؛ لا يجوز تحويل ذلك إلى «معفى».
4. **Marketplace Facilitator ≠ ضريبة العمولة** — التزامات المنصات على بيع السلع (US, GB, AE, SA, FR) منفصلة تماماً عن ضريبة الوساطة، وخلطها ينتج تحصيلاً غير مستحق.
5. **المنشأة الدائمة** — دخول سوق قد يخلق منشأة دائمة (CIT + Trade Tax في DE، ضريبة دخل في الباقي)؛ عبؤها أكبر من ضريبة العمولة.
6. **DST على الإيراد لا على الربح** — 2–3% على إيراد الوساطة في FR/IT/ES/GB/CA تخضع لعتبات مجموعة؛ قد تنطبق حيث لا تنطبق الضريبة.
7. **الفوترة الإلكترونية الإلزامية** — في IT وSA وTR وCN وEG، فاتورة عمولة خارج النظام ليست فاتورة.
8. **الأسعار المعروضة للعميل** — إذا كانت العمولة «شاملة الضريبة» في واجهة المستخدم، فالعبء الفعلي قد يقع على WASIT لا على العميل.

## 8. أثر النتائج على Market Entry Gate

| القدرة المطلوبة | التنفيذ |
| --- | --- |
| عرض حالة ضريبة العمولة لكل سوق | `tax.commissionTaxStatus` + `commissionTax` في كل تقييم، وشارة في الواجهة |
| عرض المسؤول عن التسجيل/التصريح/السداد | `commissionTax.responsible.{registrant,filer,payer,invoiceIssuer}` |
| التكلفة الضريبية المحتملة على العمولة | سطر `commissionTax` مستقل في كل سيناريو (لا يُدمج مع ضريبة السلعة) |
| الالتزامات غير المحسومة | `commissionTax.openQuestions` معروضة في الواجهة |
| أثر عدم اليقين | مانع `TAX_COMMISSION_TREATMENT_UNRESOLVED` |

**قواعد القرار المطبّقة:**

- **لا GO** إذا كانت ضريبة العمولة غير محسومة — مُثبت باختبار على FR/TN/IT/ES/US/CN بكل المدخلات الأخرى كاملة.
- **REVIEW** عند الحاجة إلى تحقق أو رأي قانوني.
- **NO-GO** فقط عند مانع قانوني أو خسارة مثبتة ببيانات كافية.
- **لا** تحويل الغياب إلى صفر: عند غياب الجواب يبقى `scenarios` فارغاً.
- **لا** ترقية إلى APPROVED أو ACTIVE: غير موجودتين في الوحدة.

**قاعدة صلبة في الكود:** `rateFor()` يعيد `null` لأي معالجة غير محسومة، حتى لو
سُجّل معدل استرشادي. أي معدل استرشادي مسموح فقط إذا كان موروثاً من قاعدة سجل
(`registryRuleId`) وغير قابل للاستخدام.

## 9. الاختبارات ونتائجها

| الفحص | الأمر | النتيجة |
| --- | --- | --- |
| TypeScript (server) | `npx tsc --noEmit` | **0 أخطاء** |
| TypeScript (web) | `npx tsc --noEmit` | **0 أخطاء** |
| Build (web) | `npx vite build` | **PASS** (2.91s) |
| اختبارات الدراسة | `tests/intermediary-commission-tax.test.ts` | **23/23** |
| اختبارات البوابة | `tests/market-entry-gate.test.ts` | **47/47** |
| اختبارات محرك الضرائب | `tests/global-tax-engine.test.ts` | **68/68** |
| **الإجمالي** | | **138/138** |
| اختبارات DB/E2E | — | **NOT RUN** (ممنوع) |

### تغطية المتطلبات

| المطلوب | الاختبار |
| --- | --- |
| تصنيف القواعد | `has exactly one profile per market` + `never uses APPROVED or ACTIVE` |
| المصادر الرسمية | `always has an official citation with a URL` (https فقط) |
| Place of Supply | `Germany: … § 3a(2)` + `United Kingdom: … Notice 741A` |
| الفصل بين ضريبة السلعة والعمولة | `uses the settled rate for the commission cost, never for the goods` (76.00 سلعة مقابل 3.04 عمولة) |
| الفصل بين عمولة البائع والمشتري | `commission` = 16.00 على 400 بسعر 4%، والضريبة على الإجمالي مرة واحدة |
| منع GO مع مسألة جوهرية | `refuses GO while the commission question is open…` (6 أسواق) |
| سلامة تكامل البوابة | `reports the commission-tax position on every market` + `does not block a market whose commission position is settled` |
| عدم تحويل المجهول إلى صفر | `does not let an unknown commission answer become a zero cost` |
| RBAC/Audit | موروثة من البوابة (اختبارات بنيوية في `market-entry-gate.test.ts`) |

## 10. الملفات المتغيرة

```
AGENTS.md                                                   +11
docs/TAX-ENGINE/INTERMEDIARY-COMMISSION-TAX.md             +141 (جديد)
packages/server/src/lib/intermediary-tax/types.ts          +154 (جديد)
packages/server/src/lib/intermediary-tax/profiles.ts       +731 (جديد)
packages/server/src/lib/intermediary-tax/resolver.ts        +99 (جديد)
packages/server/src/lib/intermediary-tax/index.ts           +18 (جديد)
packages/server/src/lib/market-entry/engine.ts              +44/−6
packages/server/src/lib/market-entry/types.ts               +15
packages/server/tests/intermediary-commission-tax.test.ts  +252 (جديد)
packages/server/tests/market-entry-gate.test.ts              +1/−1
packages/web/src/lib/api.ts                                 +13
packages/web/src/lib/i18n.ts                                +36 (11 مفتاحاً × 3 لغات)
packages/web/src/pages/AdminMarketEntryPage.tsx             +29
```

13 ملفاً · **+1539 / −6**. لم يُعدَّل أي معدل ضريبي، ولا سياسة العمولة، ولا سجل
القواعد، ولا أي ملف من محرك الضرائب.

## 11. SHA قبل وبعد

| البند | القيمة |
| --- | --- |
| الفرع قبل | `feature/tax-market-entry-gate-01` |
| SHA قبل | `83a7d48ff5054503d9105cf6c8b3bf308fabebba` |
| الفرع بعد | `feature/intermediary-commission-tax-legal-01` |
| SHA بعد | `1c663eee401c78dfb9bd413cb9f166fbbf6668f2` |
| شجرة العمل | نظيفة (0) |
| Push / Merge / Deploy | **لم يُنفَّذ** |

**النسخة الاحتياطية:** `/workspace/backups/wasit-intermediary-commission-tax-20261204.bundle`
(22,624,026 بايت، SHA-256 `5b3c9745806f8590abce1a8edcc7a026c316cccd2792f578d65d620e11f2221a`).
`git bundle verify` = «records a complete history». استُرجعت فعلياً في
`/tmp/restore-ct/repo`: HEAD `1c663ee`، الفرع صحيح، 1233 ملفاً، `origin/master`
= `aa573e7`، ووحدة `intermediary-tax` كاملة (4 ملفات).
النسخ السابقة محفوظة كما هي (12 نسخة في `/workspace/backups/`).

## 12. تأكيد عدم تغيير master و origin/master

| المرجع | SHA |
| --- | --- |
| `master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |
| `origin/master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |

لا migrations، لا seeds، لا تعديل قاعدة بيانات، لا ربط بالطلبات أو المدفوعات، لا
تحصيل، لا محافظ، لا تغيير للعمولة (4% كما هي)، لا تفعيل أو إغلاق سوق، ولا لمس
لـAPPROVED أو ACTIVE (غير موجودتين في هذه الوحدة).

---

## الخلاصة: أين يحتاج WASIT محامياً أو مستشاراً ضريبياً محلياً؟

**قبل أي قرار دخول، هذه الأسواق الستة تحتاج رأياً قانونياً محلياً مكتوباً:**

| السوق | لماذا بالتحديد |
| --- | --- |
| **US** | 50 نظاماً؛ لا سؤال وطني واحد. يحتاج تحليلاً لكل ولاية + قواعد Facilitator. |
| **CN** | تصنيف الخدمة (6% وساطة أم غيرها) + قواعد الاستهلاك خارج الصين + التزامات المنصة. |
| **EG** | الموقع الرسمي غير متاح؛ لا نص مقروء. |
| **DZ** | لا نص رسمي متاح؛ لا يمكن تأكيد أي شيء. |
| **SN** | نسخ تجارية فقط؛ لا CGI رسمي. |
| **CI** | إجراء خاص بالمنصات مؤكد شفهياً بلا مادة أو تاريخ. |

**وتسعة أسواق تحتاج تحققاً موثقاً (لا رأياً كاملاً) قبل VERIFIED:**

FR, IT, ES (المادة الوطنية لـArt. 44 + الإعفاءات) · CA (Schedule IX + HST/QST) ·
AE, SA (مكان التوريد + Reverse Charge) · MA, TN (مكان التوريد + التصدير) ·
TR (مكان الأداء + المسؤولية).

**جاهزان للاعتماد الضريبي اليوم:** DE وGB فقط — وفقط للحالة المحلية وعابر
الحدود B2B؛ حالة B2C العابرة للحدود ما زالت مفتوحة فيهما أيضاً.
