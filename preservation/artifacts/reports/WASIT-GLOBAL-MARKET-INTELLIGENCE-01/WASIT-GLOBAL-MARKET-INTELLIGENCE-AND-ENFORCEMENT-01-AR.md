# WASIT — الاستخبارات السوقية العالمية وتطبيق قيود الأسواق
## WASIT-GLOBAL-MARKET-INTELLIGENCE-AND-ENFORCEMENT-01

| البند | القيمة |
| --- | --- |
| التاريخ | 2026-12-04 |
| الفرع | `feature/global-market-intelligence-01` (من `ae46d85`) |
| `master` | `aa573e7` — **لم يُلمس** |
| الدفع إلى GitHub | **لا** (لم يُطلب) |
| قاعدة البيانات | **غير متاحة** في هذه الجلسة (`/workspace/pgdata` فارغة، لا `psql`) |
| المخرجات | 17 ملف سوق + جدول مقارنة + هذا التقرير + كود تنفيذي |

---

## 1. ملخص تنفيذي

1. **لا يوجد سوق واحد جاهز للتجارة (A)** من بين 17 سوقًا. سوقان فقط (تونس، المغرب) جاهزان تقنيًا مع فجوات تجارية قابلة للإغلاق (B). عشرة أسواق تصفح فقط (C)، وخمسة غير جاهزة بنيويًا (D).
2. **السبب المشترك في كل الأسواق ليس تقنيًا**: لا مزوّد دفع حقيقي، لا فحص AML/عقوبات، لا قاعدة ضريبية مُعرَّفة، لا بائع موثّق، لا عقد وسيط. أي فتح تجارة اليوم سيكون مخالفة لا ميزة.
3. **أُنشئ تطبيق حقيقي لقيود السوق في الـBackend** (لا واجهة فقط): الطلبات والمنتجات والمدفوعات تُرفض الآن إذا كان السوق غير نشط أو في وضع `browse`، برموز خطأ مخصّصة (`MARKET_BROWSE_ONLY`, `MARKET_INACTIVE`, `MARKET_MIXED_BASKET`, `MARKET_UNRESOLVED`, `MARKET_READINESS_INCOMPLETE`).
4. **لوحة إدارة مركزية للأسواق** أُضيفت كـAPI محمي: القراءة لـ`admin:policies`، وتغيير وضع السوق **لـSUPER_ADMIN فقط**، مع سبب إلزامي وتدقيق كامل، و**بوابة جاهزية** تمنع فتح أي سوق قبل استيفاء شروطه.
5. **لم يُفتح أي سوق**. كل الأسواق (عدا تونس المزروعة سابقًا) بقيت `browse`، ولم تُعدَّل أي بيانات إنتاج.

---

## 2. المنهجية والقيود

### ما تم فعله
- **مراجعة كود فعلية** لكل مسار تجاري: `orders`, `products`, `payments`, `geo`, `admin/country-routes`, `seed-global-markets.ts`.
- **بحث مصدري** لكل سوق (17 سوقًا) مع توثيق الروابط والتواريخ، وتمييز صريح بين «مؤكد» و**NEEDS VERIFICATION**.
- **تنفيذ كود** ثم `tsc --noEmit` = 0 أخطاء، واختبار بناء التطبيق (`createApp`) للتأكد من تسجيل المسارات.
- **16 فحصًا منطقيًا** نُفِّذت فعليًا على الوحدة الجديدة (كلها PASS).

### ما لم يُمكن فعله
- **لا قاعدة بيانات**: تعذّر تشغيل `vitest` (يتطلب PostgreSQL على `127.0.0.1:5434/wasit_test`)، وتعذّر التحقق من صفوف `countries`/`tax_jurisdictions` الفعلية.
- لذلك كل ما يخص **حالة البيانات** (من هو `trade` فعلًا، هل توجد قاعدة ضريبية) موصوف بأنه «يُتحقق عند توفر DB».
- **لا E2E** ولا لقطات شاشة في هذه الجلسة.

### قاعدة الأدلة
كل رقم في ملفات الأسواق مرفق بمصدر. حيث تعارضت المصادر (مثال: تقويم الفوترة الإلكترونية في المغرب، وحجم سوق مصر) ذُكر التعارض ولم يُختَر رقم واحد.

---

## 3. المرحلة 1 — جرد الأسواق (17)

### مصدر الحقيقة
`packages/server/src/scripts/seed-global-markets.ts` — يُنشئ/يحدّث 17 سوقًا في `countries` مع `policy_config.market = { mode, tradeEnabled, isDefault }`.

| # | السوق | العملة | اللغة | الوضع في الكود |
| --- | --- | --- | --- | --- |
| 1 | TN | TND | ar | trade |
| 2 | FR | EUR | fr | browse |
| 3 | DE | EUR | en | browse |
| 4 | IT | EUR | en | browse |
| 5 | ES | EUR | en | browse |
| 6 | GB | GBP | en | browse |
| 7 | US | USD | en | browse |
| 8 | CA | CAD | en | browse |
| 9 | AE | AED | ar | browse |
| 10 | SA | SAR | ar | browse |
| 11 | MA | MAD | ar | browse |
| 12 | DZ | DZD | ar | browse |
| 13 | EG | EGP | ar | browse |
| 14 | TR | TRY | en | browse |
| 15 | CN | CNY | en | browse |
| 16 | SN | XOF | fr | browse |
| 17 | CI | XOF | fr | browse |

### ملاحظات جرد مهمة
- **`defaultLanguage` غير واقعي** لـDE/IT/ES/TR (كلها `en`) وSA/AE (`ar` صحيح). ألمانيا وإيطاليا وإسبانيا وتركيا تحتاج لغاتها للامتثال التجاري، لا للترجمة.
- **العملات**: لا يوجد تحويل عملات في WASIT — كل سوق يجب أن يسعّر بعملته، وإلا رُفض.
- **`orders` لا تحمل عمود `country_id`** — لذلك أُضيفت لقطة السوق في `orders.metadata.market` (انظر §5).

---

## 4. المرحلة 2 — ملفات الاستخبارات السوقية

المسار: `/workspace/reports/WASIT-GLOBAL-MARKET-INTELLIGENCE-01/markets/<CODE>.md`

كل ملف يغطي 14 بندًا: حجم السوق، القطاعات، الشركاء التجاريون، التأسيس، الضرائب/الفوترة، حماية المستهلك، KYC/AML، الخصوصية، الدفع، الصرف، الجمارك، اللغات/العملة، المنافسون، المخاطر والحكم.

### خلاصة التصنيف

| التصنيف | العدد | الأسواق |
| --- | --- | --- |
| **A** جاهز للتجارة | **0** | — |
| **B** جاهز تقنيًا | **2** | TN، MA |
| **C** تصفح فقط | **10** | FR، DE، IT، ES، GB، AE، SA، TR، SN، CI |
| **D** غير جاهز | **5** | US، CA، DZ، EG، CN |

### أبرز الاستنتاجات لكل سوق

- **TN (B)**: VAT 19%، INPDP بتصريح وترخيص نقل بيانات، CTAF، مجلة صرف تقيّد التحويل. الفرصة: بوابة تصدير B2B.
- **MA (B)**: الأقرب ثقافيًا وتنظيميًا؛ SARL بلا حد أدنى، ملكية أجنبية 100%، لكن **الدفع عند الاستلام 84%** والفوترة الإلكترونية غير محسومة.
- **FR/DE/IT/ES (C)**: DSA Art. 30/31 + GPSR Art. 22 إلزاميان، وفوترة إلكترونية (FR 2026، IT SdI، ES VeriFactu/Crea y Crece، DE 2027/2028).
- **GB (C)**: مسؤولية VAT للمنصة على الشحنات ≤£135 — تصميم دفع/فوترة خاص.
- **AE/SA (C)**: فوترة إلكترونية 2027 (AE، B2B فقط) وFatoorah clearance فوري (SA)؛ SA تتطلب رأس مال 30 مليون ريال لترخيص التجارة.
- **TR (C)**: MASAK يفرض التزامات على وسيط التجارة الإلكترونية **تجاه البائعين**؛ 35% من عائدات التصدير تُباع للبنك.
- **SN/CI (C)**: النقود الإلكترونية هي 98% من المدفوعات؛ تحصيل 100% من عائدات التصدير وبيع 80% لـBCEAO؛ **ARTCI يشترط ترخيصًا لأي نقل بيانات خارج CEDEAO**.
- **US (D)**: 50 نظام ضريبي، تراخيص نقل أموال ولاية-بولاية، de minimis موقوفة منذ 2025-08-29.
- **CA (D)**: RPAA + FINTRAC + Loi 25 (كيبيك) — ثلاثة أنظمة في وقت واحد.
- **DZ (D)**: 51/49 على الاستيراد لإعادة البيع، وموقع `.com.dz` إلزامي للدفع.
- **EG (D)**: clearance ضريبي فوري، PDPC بترخيص وDPO، تقلّب عملة.
- **CN (D)**: سقف 50% على خدمات ICP، قائمة CBEC إيجابية، حدود 5,000/26,000 يوان.

---

## 5. المرحلة 3 — تطبيق قيود السوق في الـBackend

### 5.1 الوحدة المركزية: `packages/server/src/lib/market-policy.ts` (جديد)

| الوظيفة | السلوك |
| --- | --- |
| `parseMarketPolicy(raw)` | يقرأ `policy_config.market`؛ **أي خطأ أو غياب ⇒ `browse`** (فشل مغلق) |
| `isTradeEnabled(m)` | `isActive && tradeEnabled` — لا يكفي أحد الشرطين |
| `loadMarketByCountryId/ByCode` | تحميل سوق واحد |
| `listMarkets` | كل الأسواق (للإدارة) |
| `tradeEnabledCountryIds` | نطاق التغذية العامة |
| `resolveSellerCountryId` | SUPPLIER/MERCHANT/COMPANY → بلد الكيان |
| `resolveBuyerCountryId` | من `profiles` |
| `resolveOrderMarket` | يحدد سوق الطلب: المنتج ← البائع ← المشتري ← السوق التجاري الوحيد؛ **ويرفض السلة المختلطة** |
| `assertMarketTradeEnabled` | يرفض بـ`MARKET_NOT_FOUND` / `MARKET_INACTIVE` / `MARKET_BROWSE_ONLY` |
| `evaluateMarketReadiness` | 7 فحوص إلزامية + فحص كتالوج غير إلزامي؛ **بلا نقاط جزئية** |
| `getMarketReadiness` | يجمع الأدلة من DB + env |
| `assertMarketReadyForTrade` | يمنع الفتح وينتج قائمة النواقص |
| `applyMarketMode` | يكتب الوضع الجديد **مع الحفاظ على بقية مفاتيح السياسة**، ويرفض JSON غير صالح |

### 5.2 نقاط التطبيق (كلها في service layer، لا واجهة)

| الملف | التغيير |
| --- | --- |
| `modules/orders/service.ts` | `resolveOrderMarket` قبل أي كتابة؛ رفض السلة المختلطة؛ لقطة `metadata.market` (code, countryId, mode, tradeEnabled, source, resolvedAt) |
| `modules/products/service.ts` | تحديد بلد المنتج (مدخل ← كيان البائع ← السوق الوحيد) **وتخزينه**؛ رفض النشر في سوق browse؛ التحقق عند تغيير البلد؛ **التغذية العامة تستثني أسواق browse** |
| `modules/payments/service.ts` | `assertMarketTradeEnabled` قبل إنشاء نية الدفع، من لقطة الطلب ← بلد المنتجات ← البائع ← السوق الوحيد |
| `modules/geo/service.ts` | إزالة محلّل مكرر واستخدام `parseMarketPolicy` (مصدر واحد للحقيقة) |
| `modules/admin/country-routes.ts` | **`PUT /:id/activation` → SUPER_ADMIN فقط** |
| `modules/admin/market-routes.ts` (جديد) | لوحة الإدارة المركزية |
| `app.ts` | `app.route('/api/admin/markets', adminMarketRoutes)` |
| `shared/errors/api-error.ts` | 7 رموز خطأ سوقية |
| `lib/env.ts` | `AML_PROVIDER` (بوابة AML، ليست ادعاء امتثال) |

### 5.3 لوحة الإدارة المركزية (API)

| المسار | الصلاحية | السلوك |
| --- | --- | --- |
| `GET /api/admin/markets` | `admin:policies` | كل سوق + الوضع + الجاهزية + النواقص |
| `GET /api/admin/markets/:code` | `admin:policies` | تفصيل سوق واحد |
| `PUT /api/admin/markets/:code/mode` | **SUPER_ADMIN** | `{mode, reason(≥20), confirm:true}` — يفتح التجارة فقط إذا نجحت كل الفحوص، ويُدقّق `MARKET.TRADE_ENABLED/DISABLED` ويُبطل كاش `geo:` |

**لماذا هذا التقسيم؟** ADMIN يحتاج قراءة قائمة الدول في صفحات السياسات، لكن **فتح سوق قرار قانوني/تجاري** لا تشغيلي — ولذلك `requireRole('SUPER_ADMIN')` على الكتابة فقط.

### 5.4 الفحوص السبعة لفتح التجارة

| # | الفحص | كيف يُستوفى |
| --- | --- | --- |
| 1 | السوق نشط | `countries.is_active = true` |
| 2 | الوضع trade | `policy_config.market.mode = 'trade'` |
| 3 | قاعدة ضريبية | صف `tax_jurisdictions` بحالة `CONFIGURED` |
| 4 | قناة دفع حقيقية | مزوّد غير `demo` وغير `noop` |
| 5 | قناة تسوية حقيقية | مزوّد payout غير `demo` وغير `noop` |
| 6 | بائع موثّق واحد على الأقل | `verified = true` في suppliers/merchants/companies |
| 7 | مزوّد AML/عقوبات | `AML_PROVIDER` غير فارغ |

> الفحص 2 لا يمنع ترقيته نفسها (يُستثنى عند الفتح)، وإلا لاستحال الفتح أبدًا.

### 5.5 سلوك قابل للاختبار (نُفِّذ فعليًا)

- سياسة مفقودة أو JSON تالف ⇒ `browse` (لا فتح بالخطأ).
- `mode: trade` بدون `tradeEnabled: true` ⇒ مغلق.
- `mode: browse` مع `tradeEnabled: true` ⇒ مغلق.
- سوق غير نشط ⇒ مغلق حتى لو سياسته تقول trade.
- سلة من سوقين ⇒ `409 MARKET_MIXED_BASKET`.
- سوق browse ⇒ `409 MARKET_BROWSE_ONLY` على الطلب/الدفع/النشر.
- طلب بلا سوق محدد وسوقان تجاريان ⇒ `409 MARKET_UNRESOLVED` (لا تخمين).

---

## 6. المرحلة 4 — ما لم يُنفَّذ (بصراحة)

| البند | الحالة | السبب |
| --- | --- | --- |
| **RLS على مستوى PostgreSQL** | **لم يُنفَّذ** | يتطلب migrations + DB، والعزل الحالي على مستوى الخدمة فقط |
| **واجهة React للوحة الأسواق** | **لم تُنفَّذ** | الـAPI جاهز؛ الواجهة تحتاج بناء+تحقق بصري غير متاح |
| **اختبارات تكامل DB** | **لم تُشغَّل** | لا PostgreSQL |
| **تشغيل `vitest`** | **فشل متوقع** | `ECONNREFUSED 127.0.0.1:5434` |
| **فتح أي سوق** | **لم يحدث** | ممنوع قبل استيفاء الشروط |
| **مزوّد دفع/AML** | **لم يُتعاقد** | قرار مالك |

ملف الاختبار `packages/server/tests/market-policy.test.ts` أُضيف (14 حالة نقية) وسيعمل عند توفر DB.

---

## 7. المرحلة 5 — التحقق المنفَّذ

| التحقق | النتيجة |
| --- | --- |
| `npx tsc --noEmit` (server) | **0 أخطاء** |
| `createApp()` | يبني بنجاح؛ المسارات مسجلة: `/api/admin/markets`, `/:code`, `/:code/mode` |
| 16 فحصًا منطقيًا على `market-policy` | **ALL PASS** |
| `master` | `aa573e7` — لم يُلمس |
| أسرار في الكود | لا شيء (AML_PROVIDER من env فقط) |

> تحذير: عدم تشغيل الاختبارات التكاملية يعني أن **سلوك SQL** في `resolveOrderMarket`/`getMarketReadiness` لم يُنفَّذ فعليًا. هذا حدّ معروف، وليس ادعاء نجاح.

---

## 8. المرحلة 6 — الخطوات التالية (بالترتيب)

1. **تشغيل DB** ثم `npm test` للتأكد من عدم كسر 408 اختبارًا (أعلى خطر: تغيير `listProducts` و`createProduct`).
2. **إضافة migration** لعمود `orders.country_id` (أو الاعتماد على لقطة `metadata.market`) + فهارس.
3. **RLS**: سياسات على `orders`, `products`, `inventory` بـ`current_setting('wasit.country_id')`.
4. **واجهة `AdminMarketsPage`**: جدول الأسواق + شارة التصنيف + قائمة النواقص + زر تفعيل مع سبب إلزامي وحوار تأكيد.
5. **مزوّد دفع حقيقي** لسوق واحد (TN أولًا) + `PAYOUT_PROVIDER` حقيقي.
6. **مزوّد AML/عقوبات** (env) ثم إعادة تقييم الجاهزية.
7. **قاعدة ضريبية** لكل سوق من مصدر رسمي (لا تقدير).
8. **عقود وسيط/بائع** وشروط خدمة معتمدة.

---

## 9. قرارات مطلوبة (DECISION REQUIRED)

| # | القرار | الخيارات | الأثر |
| --- | --- | --- | --- |
| D1 | هل يُسمح بنشر منتجات في سوق `browse` للعرض فقط؟ | لا (الافتراضي) / نعم عبر `allowListingsInBrowse` | يحدد ما إذا كان الكتالوج يُبنى قبل الفتح |
| D2 | هل تُقبل السلة متعددة الأسواق مستقبلًا؟ | رفض (الحالي) / تقسيم تلقائي لطلبات | الضريبة والتسوية |
| D3 | مصدر `AML_PROVIDER` | مزوّد عالمي / مزوّد محلي لكل سوق | تكلفة وزمن |
| D4 | من يملك فتح السوق؟ | SUPER_ADMIN فقط (الحالي) / لجنة | حوكمة |
| D5 | أول سوق للتفعيل | TN / MA | TN لديها بيانات، MA لديها تنظيم أبسط |

---

## 10. فهرس المخرجات

```
/workspace/reports/WASIT-GLOBAL-MARKET-INTELLIGENCE-01/
├── WASIT-GLOBAL-MARKET-INTELLIGENCE-AND-ENFORCEMENT-01-AR.md  (هذا التقرير)
├── 00-COMPARISON.md
└── markets/
    ├── TN.md  FR.md  DE.md  IT.md  ES.md  GB.md
    ├── US.md  CA.md  AE.md  SA.md  MA.md  DZ.md
    └── EG.md  TR.md  CN.md  SN.md  CI.md
```

الكود المعدّل: `src/lib/market-policy.ts` (جديد)، `src/modules/admin/market-routes.ts` (جديد)، `src/modules/orders/service.ts`، `src/modules/products/service.ts`، `src/modules/payments/service.ts`، `src/modules/geo/service.ts`، `src/modules/admin/country-routes.ts`، `src/app.ts`، `src/lib/env.ts`، `shared/errors/api-error.ts`، `tests/market-policy.test.ts`.
