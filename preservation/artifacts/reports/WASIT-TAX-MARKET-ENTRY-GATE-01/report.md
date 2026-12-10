# WASIT — تقرير WASIT-TAX-MARKET-ENTRY-GATE-01

**بوابة WASIT للضرائب ودخول الأسواق (WASIT TAX & MARKET ENTRY GATE)**

- **التاريخ:** 2026-11-20
- **الفرع:** `feature/tax-market-entry-gate-01`
- **Commit:** `83a7d48ff5054503d9105cf6c8b3bf308fabebba`
- **نقطة الانطلاق:** `cf20159` (فرع `feature/tax-remaining-51-verification-01`)

---

## 1. البنية التي أُنشئت

بوابة من طبقتين: نواة نقية قابلة للاختبار بلا قاعدة بيانات، وطبقة HTTP رقيقة تحمل
الصلاحيات والتدقيق.

### أ. النواة النقية — `packages/server/src/lib/market-entry/`

| الملف | الدور |
| --- | --- |
| `types.ts` | العقود: `SourcedValue<T>` (قيمة + ثقة + مصدر + تاريخ)، `MarketEntryInput`، `ScenarioResult`، `Decision`، `TaxEvidence`. |
| `engine.ts` | الحساب (`computeScenario`)، قراءة الدليل الضريبي (`buildTaxEvidence`)، سياسة القرار (`decide` / `verdict`)، الترتيب (`rankEvaluations`). |
| `catalog.ts` | خط أساس الأسواق الـ17 (كل المدخلات `UNKNOWN`)، والتقييم الجماعي، ومستوى المخاطر. |
| `journal.ts` | سجل قرارات مربوط بالـhash (`DecisionJournal` + `verify()`)، وبصمة الأدلة (`evidenceHash`). |
| `governance.ts` | `assertDecisionAllowed`: يرفض ترقية الحكم (لا GO فوق مانع، ولا تليين NO-GO). |

### ب. طبقة HTTP — `packages/server/src/modules/market-entry/`

| المسار | الصلاحية | الوظيفة |
| --- | --- | --- |
| `GET /api/admin/market-entry` | `admin:policies` | تقييم الـ17 مرتّباً حسب الجدوى |
| `GET /api/admin/market-entry/:code` | `admin:policies` | سوق واحد |
| `GET /api/admin/market-entry/decisions` | `admin:policies` | سجل القرارات + فحص السلسلة |
| `POST /api/admin/market-entry/:code/evaluate` | `admin:policies` | إعادة حساب بمدخلات محلّل (لا يُسجّل قراراً) |
| `POST /api/admin/market-entry/:code/decision` | `admin:policies` + **`SUPER_ADMIN`** | تسجيل قرار المالك + Audit |

### ج. الواجهة — `packages/web/src/pages/AdminMarketEntryPage.tsx`

`/admin/market-entry`، بالعربية عبر مفاتيح `marketEntry.*` (أُضيفت في ar/en/fr مع
fallback إلى الإنجليزية). تعرض: الترتيب حسب الجدوى، حكم كل سوق، الموانع بأسمائها،
البيانات الناقصة، الدليل الضريبي (قاعدة المعدل، قاعدة العمولة، الفوترة الإلكترونية،
القواعد المنتهية)، المصادر كروابط، جدول السيناريوهات الثلاثة، ونموذج تسجيل القرار
لـSUPER_ADMIN وحده.

---

## 2. طريقة حساب الجدوى

لكل طلب، بعملة السوق:

```
العمولة       = AOV × (نسبة البائع + نسبة المشتري)      ← من commission_policies
ضريبة السلعة  = AOV × المعدل القياسي                    ← pass-through يدفعها المشتري
ضريبة العمولة = العمولة × معدل ضريبة العمولة            ← تُخصم من إيراد WASIT
رسوم الدفع    = (AOV + العمولة) × النسبة + رسم ثابت
تكلفة الصرف   = (AOV + العمولة) × هامش الصرف
الجمارك       = AOV × نسبة الرسم                       ← تُحمّل على WASIT فقط في وضع DDP
الامتثال      = لكل طلب + الشهري ÷ عدد الطلبات
التشغيل       = الشهري ÷ عدد الطلبات
الهامش/طلب    = العمولة − (ضريبة العمولة + الدفع + الصرف + الجمارك المحمّلة + الامتثال + التشغيل)
نقطة التعادل  = ⌈(الامتثال الشهري + التشغيل الشهري) ÷ الهامش/طلب⌉
```

**السيناريوهات الثلاثة:** متحفظ (AOV −15%، الحجم −30%، التكاليف +10%) · أساسي ·
متفائل (العكس). معاملات الضغط مُعلنة في المخرجات كمصدرها «اصطلاح نمذجة WASIT، لا
بيانات سوق».

**مبدآن مُثبتان باختبار:**

1. **الضريبة لا تدخل أساس العمولة**: سوق بـ5% وسوق بـ25% يعطيان العمولة نفسها على
   نفس السلة (اختباران: العمولة متطابقة، والهامش متطابق).
2. **لا نسبة مكتوبة في الكود**: العمولة تُقرأ من `commission_policies`، وكل معدل
   ضريبي من السجل. اختبار بنيوي يرفض وجود `'0.02'` أو `'0.04'` في `service.ts`.

**حدود الثقة:** كل قيمة تحمل `confidence` (OFFICIAL / ESTIMATE / UNKNOWN) و`source`
و`asOf`. القيمة الغائبة `value: null` مع `UNKNOWN` — ولا تُقرأ أبداً كصفر: عند غياب
AOV أو الحجم لا تُنتَج أي سيناريو (`scenarios: []`) بدل عرض أرقام مضللة.

---

## 3. معايير GO / REVIEW / NO-GO

| النتيجة | الشروط (كلها لازمة) |
| --- | --- |
| **GO** | لا مانع قانوني · قاعدة معدل قياسي `VERIFIED` وسارية · معالجة ضريبة العمولة مثبتة · كل المدخلات الإلزامية الستة موجودة بمصدر · مزود دفع مرخّص مؤكد · برامج الامتثال محصورة · هامش السيناريو الأساسي > 0 · هامش السيناريو المتحفظ > 0 |
| **REVIEW** | أي بند ناقص أو غير متحقق أو هامش غير مثبت — مع تسمية البند بالضبط |
| **NO-GO** | مانع قانوني موثّق · أو بيانات كاملة والسيناريو الأساسي خاسر · أو بيانات كاملة والسيناريو المتحفظ خاسر |

**قواعد صريحة:**

- **ارتفاع الضريبة وحده لا يعني NO-GO**: ضريبة السلعة تمريرية؛ القرار على الهامش.
- **غياب البيانات لا يعني NO-GO**: الغياب = REVIEW. الإغلاق يحتاج دليلاً.
- **الموانع القانونية تسبق الاقتصاد**: أي مانع قانوني = NO-GO ولو كان الهامش ممتازاً.
- **لا GO بأرقام مجهولة**: `UNKNOWN` واحد في المدخلات الإلزامية يمنع GO.

---

## 4. تقييم الأسواق الـ17 (2026-11-20)

| السوق | الحكم | المخاطر | المعدل القياسي | متحققة/غير متحققة | منتهية | موانع |
| --- | --- | --- | --- | --- | --- | --- |
| AE | REVIEW | مرتفعة | 5% | 3 / 0 | — | 9 |
| CA | REVIEW | مرتفعة | 5% | 1 / 2 | — | 9 |
| CI | REVIEW | مرتفعة | — | 0 / 4 | — | 10 |
| CN | REVIEW | مرتفعة | 13% | 4 / 0 | — | 9 |
| DE | REVIEW | مرتفعة | 19% | 1 / 2 | — | 9 |
| DZ | REVIEW | مرتفعة | — | 0 / 3 | — | 10 |
| EG | REVIEW | مرتفعة | — | 0 / 3 | — | 10 |
| ES | REVIEW | مرتفعة | 21% | 2 / 2 | — | 9 |
| FR | REVIEW | مرتفعة | 20% | 4 / 1 | — | 9 |
| GB | REVIEW | مرتفعة | 20% | 1 / 3 | — | 9 |
| IT | REVIEW | مرتفعة | 22% | 1 / 4 | — | 9 |
| MA | REVIEW | مرتفعة | 20% | 2 / 1 | MA 7% | 9 |
| SA | REVIEW | مرتفعة | 15% | 1 / 2 | — | 9 |
| SN | REVIEW | مرتفعة | — | 0 / 2 | — | 10 |
| TN | REVIEW | مرتفعة | 19% | 3 / 1 | — | 9 |
| TR | REVIEW | مرتفعة | 20% | 2 / 2 | — | 9 |
| US | REVIEW | مرتفعة | — (50 نظاماً) | 0 / 2 | — | 10 |

**الإجمالي: 0 GO · 17 REVIEW · 0 NO-GO.**

### لماذا لا يوجد GO واحد؟

لأن **لا سوق يملك بعد**:

1. سلة مقاسة (AOV) وحجم طلبات من تجربة فعلية.
2. مزود دفع موقّع برسوم موثقة.
3. برنامج امتثال محصور (KYC/KYB، AML، فوترة إلكترونية، تقارير).
4. معالجة ضريبة العمولة مثبتة — لا توجد قاعدة `*-PLATFORM-COMMISSION` متحققة في
   أي من الأسواق الـ17 (قاعدة كوت ديفوار موجودة لكنها `NEEDS_VERIFICATION`).

هذه ليست ثغرة في النموذج: هي الواقع. إعطاء GO هنا كان سيكون تلفيقاً.

### لماذا لا يوجد NO-GO واحد؟

لأن **غياب الدليل ليس دليل غياب**. لا يوجد في السجل مانع قانوني موثّق لأي سوق،
ولا بيانات كاملة تُثبت خسارة. الحكم الصحيح هو REVIEW مع تسمية الناقص.

### ملاحظات نوعية على السوق الواحد

- **MA**: القاعدة `MA-VAT-REDUCED-7` تظهر في `expiredRules` ولا تُنتج أي بند —
  السجل يحتفظ بها للتاريخ فقط.
- **US**: لا معدل وطني؛ الحكم لا يخترع رقماً، ويظهر مانع
  `TAX_NO_VERIFIED_STANDARD_RATE` صريحاً.
- **CN / AE / FR / TN**: أفضل تغطية ضريبية (4/4 و3/3 و4 متحققة من 5)، لكنها تبقى
  REVIEW لنفس أسباب البيانات.
- **CI / DZ / EG / SN**: صفر قاعدة متحققة ⇒ لا يمكن حساب ضريبة السلعة إطلاقاً.

---

## 5. الأسواق التي تعذر تقييمها وأسبابها

لم يتعذر تقييم أي سوق **هيكلياً** — الـ17 كلها تُنتج تقريراً كاملاً. لكن **لا سوق
قابل للحكم النهائي** حالياً، والأسباب دقيقة:

| ما ينقص | الأسواق | الأثر على القرار |
| --- | --- | --- |
| لا قاعدة معدل قياسي متحققة | CI, DZ, EG, SN, US | لا يمكن حساب ضريبة السلعة |
| معالجة ضريبة العمولة غير مثبتة | الـ17 كلها | تكلفة العمولة الضريبية مجهولة |
| لا مزود دفع مؤكد | الـ17 كلها | لا قناة تحصيل مرخّصة |
| لا برنامج امتثال محصور | الـ17 كلها | لا تقدير لتكلفة KYC/AML/الفوترة |
| لا قياس تجاري (AOV/الحجم) | الـ17 كلها | لا سيناريو ولا نقطة تعادل |
| لا رسوم دفع/صرف/جمارك موثقة | الـ17 كلها | لا هامش |

**ما لا تفعله البوابة:** لا تفترض رسوماً، ولا تأخذ متوسطاً إقليمياً، ولا تحوّل
«ضريبة عالية» إلى رفض. هذه القيود مقصودة.

---

## 6. الاختبارات ونتائجها

| الفحص | الأمر | النتيجة |
| --- | --- | --- |
| TypeScript (server) | `npx tsc --noEmit` | **0 أخطاء** |
| TypeScript (web) | `npx tsc --noEmit` | **0 أخطاء** |
| Build (web) | `npx vite build` | **PASS** (3.36s، 71→ وحدات) |
| اختبارات البوابة | `npx vitest run tests/market-entry-gate.test.ts` | **47/47 PASS** (28ms) |
| اختبارات DB/E2E | — | **NOT RUN** (ممنوع إنشاء قواعد/تشغيل migrations) |

### تغطية المتطلبات الـ12

| # | المطلوب | الاختبار |
| --- | --- | --- |
| 1 | لا GO مع موانع قانونية | `blocks GO on a documented legal prohibition` |
| 2 | لا GO مع غياب البيانات الجوهرية | `never returns GO while the commercial inputs are unknown` + `blocks GO when a mandatory input is missing` |
| 3 | عدم استخدام EXPIRED | `ignores an EXPIRED standard rule and lists it` + `reports the expired Moroccan 7% band as expired` |
| 4 | NEEDS_VERIFICATION ليست معتمدة | `ignores a NEEDS_VERIFICATION standard rule` + `keeps a market with no tax basis at REVIEW` |
| 5 | فصل ضريبة السلعة عن ضريبة العمولة | `keeps the margin identical when the goods VAT changes` + `lets the tax on the commission reduce the margin` |
| 6 | استقلال العمولة 4% عن الضرائب | `computes the commission from the goods value only` + `keeps the commission identical when the goods VAT changes` |
| 7 | الذكاء الاصطناعي لا يفعّل الأسواق | `exposes no function that could open, close or activate a market` + `never returns an activation flag` |
| 8 | احترام RBAC | `guards every route with authentication and the policy permission` + `narrows decision recording to the owner role` |
| 9 | تسجيل القرارات في Audit | `writes an audit entry for every recorded decision` |
| 10 | سيناريوهات الأسواق الـ17 | `covers exactly the 17 declared markets, once each` + `counts the verdicts and ranks` |
| 11 | تغيّر الضرائب مع حفظ الإصدارات | `changes the evidence hash when the tax rule version changes` + `rulesVersion` في كل تقييم |
| 12 | منع البيانات المجهولة من نتائج مضللة | `never turns an unknown input into a zero-cost scenario` |

اختبارات إضافية: ترتيب السيناريوهات، نقطة التعادل، الجمارك DDP/FOB، رفض النسبة
المئوية بدل الكسر، سلسلة السجل وكشف التلاعب، رفض سبب قصير/سوق مجهول/فاعل مجهول،
رفض ترقية الحكم وتليين NO-GO.

**ملاحظة صدق:** اختبارات المسارات (8، 9) بنيوية — تقرأ ملفات المصدر وتؤكد وجود
الحُرّاس واستدعاء `writeAudit`. اختبارها سلوكياً يحتاج قاعدة بيانات، وهو ممنوع في
هذه المهمة. هذا محدودية مُعلنة، لا ادعاء.

---

## 7. الصلاحيات والحوكمة

| الفعل | الصلاحية | ملاحظة |
| --- | --- | --- |
| قراءة التقييمات والدليل والسجل | `admin:policies` | لا يملكها أي دور تجاري |
| إعادة الحساب بمدخلات محلّل | `admin:policies` | لا تُسجّل قراراً ولا تغيّر حالة سوق |
| تسجيل القرار | `admin:policies` **+ SUPER_ADMIN** | القرار للمالك |
| تفعيل/إغلاق سوق | **غير موجود** | البوابة لا تملك هذه الوظيفة |

**ما يستطيعه الذكاء الاصطناعي:** جمع المعلومات، تحليل التكاليف، مقارنة الأسواق،
حساب السيناريوهات، التوصية، تفسير الأسباب — كلها قراءة.
**ما لا يستطيعه:** تفعيل سوق، إغلاق سوق، تغيير حالة ضريبة، اعتماد قاعدة، تغيير
العمولة، تجاوز RBAC. لا يوجد في الوحدة أي دالة من هذا النوع (مُثبت باختبار على
الصادرات).

**ما يُسجَّل عند كل قرار:** صاحب القرار (`actorId`)، التاريخ (`recordedAt`)، السوق،
النتيجة، بصمة الأدلة (`evidenceHash`)، إصدار القواعد (`rulesVersion`)، السبب،
تسلسل السجل والـhash، وقيد Audit باسم `MARKET_ENTRY.DECISION_RECORDED`.

**حماية إضافية:** `assertDecisionAllowed` يمنع ترقية حكم البوابة: لا GO فوق مانع
مفتوح، ولا REVIEW فوق NO-GO. يجوز دائماً أن يكون المالك أكثر حذراً.

---

## 8. الملفات المتغيرة

```
AGENTS.md                                          +12
docs/TAX-ENGINE/MARKET-ENTRY-GATE.md              +160 (جديد)
packages/server/src/app.ts                          +2
packages/server/src/lib/market-entry/types.ts     +251 (جديد)
packages/server/src/lib/market-entry/engine.ts    +418 (جديد)
packages/server/src/lib/market-entry/catalog.ts   +115 (جديد)
packages/server/src/lib/market-entry/journal.ts   +146 (جديد)
packages/server/src/lib/market-entry/governance.ts +40 (جديد)
packages/server/src/lib/market-entry/index.ts      +23 (جديد)
packages/server/src/modules/market-entry/service.ts +121 (جديد)
packages/server/src/modules/market-entry/routes.ts  +149 (جديد)
packages/server/tests/market-entry-gate.test.ts   +487 (جديد)
packages/web/src/pages/AdminMarketEntryPage.tsx   +341 (جديد)
packages/web/src/lib/api.ts                       +101
packages/web/src/lib/i18n.ts                      +234 (77 مفتاحاً × ar/en/fr)
packages/web/src/App.tsx                            +2
packages/web/src/components/layouts/AppSidebar.tsx  +1
```

17 ملفاً · **+2603 سطراً، 0 حذف**. لم يُعدَّل أي ملف من محرك الضرائب أو سجله أو
سياسة العمولة.

---

## 9. SHA قبل وبعد

| البند | القيمة |
| --- | --- |
| الفرع قبل | `feature/tax-remaining-51-verification-01` |
| SHA قبل | `cf20159e3c67896b5a30380099a05e98d7c04d21` |
| الفرع بعد | `feature/tax-market-entry-gate-01` |
| SHA بعد | `83a7d48ff5054503d9105cf6c8b3bf308fabebba` |
| شجرة العمل | نظيفة (0) |
| Push / Merge / Deploy | **لم يُنفَّذ** |

**النسخة الاحتياطية:** `/workspace/backups/wasit-market-entry-gate-20261204.bundle`
(22,636,227 بايت، SHA-256 `76ee3b2007cfc7a5f664e33798c5f82293332f9c50f95b53a047a1b58056076f`).
`git bundle verify` = «records a complete history». استُرجعت فعلياً في
`/tmp/restore-gate/repo`: HEAD `83a7d48`، الفرع صحيح، 1227 ملفاً، `origin/master`
= `aa573e7`، وحدة `market-entry` موجودة، ومفاتيح الترجمة الثلاثة في مكانها.

---

## 10. تأكيد سلامة master و origin/master

| المرجع | SHA |
| --- | --- |
| `master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |
| `origin/master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |

لم يُنفَّذ أي push أو merge أو deploy، ولا migration، ولا seed، ولا تعديل على أي
قاعدة بيانات. الفروع السابقة سليمة:
`feature/global-tax-engine-01` = `b985f6c` · `feature/tax-official-sources-verification-01` = `a17eedf`
· `feature/tax-remaining-51-verification-01` = `cf20159`.

---

## الخلاصة التنفيذية

**ما أُنجز:** نظام موحّد يقيّم الأسواق الـ17 على ستة أبعاد (ضريبة السلعة، ضريبة
العمولة، الدفع والصرف، الجمارك، الامتثال، التشغيل)، يفصل كل بند على حدة، يحسب ثلاثة
سيناريوهات ونقطة تعادل، ويعطي حكماً واحداً مبرراً لكل سوق — مع واجهة عربية ولوحة
مقارنة وترتيب، وسجل قرارات مربوط بالـhash ومسجّل في التدقيق.

**ما بقي مفتوحاً (بالأولوية):**

1. **معالجة ضريبة العمولة في الـ17 سوقاً** — أكبر عائق مشترك؛ يحتاج قاعدة `VERIFIED`
   في السجل أو رأياً قانونياً موثقاً.
2. **قياس تجاري حقيقي** (سلة + حجم) لسوق أو سوقين كنقطة بداية — بدونه لا سيناريو.
3. **مزود دفع موقّع + تعرفة موثقة**، وبرنامج امتثال محصور لكل سوق مستهدف.
4. **الأسواق الخمسة بلا معدل متحقق** (CI, DZ, EG, SN, US): إكمال التحقق أو إبقاؤها
   خارج النطاق بقرار مالك.
5. **ربط البوابة بالطلبات/المدفوعات**: لم يُنفَّذ ولن يُنفَّذ إلا بقرار منفصل ومراجعة
   قانونية — البوابة اليوم تقيّم فقط، ولا تحرّك مالاً.
