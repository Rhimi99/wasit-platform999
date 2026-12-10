# 01 — جسر الضرائب: النتيجة

**الفرع:** `integration/unification-01` · **الـcommit:** `e839e87` · **التاريخ:** 2026-12-09
**الحكم:** **PASS** للوصل والاختبارات النقية · **PARTIAL** للحالات الثلاث التي تحتاج قاعدة بيانات.

---

## 1. نقطة الربط التي اختيرت (ولماذا)

`resolveTax` في `packages/server/src/lib/tax.ts` هو **المنفذ الوحيد** الذي يقرّر الالتزام الضريبي ويحفظه
(`recordOrderTaxDecision`) ويسجّل فجوة السياسة. لذلك وُصل المحرّك **عنده** لا في طبقة الخدمة ولا في المسار:

```
caller (orders/service, modules/tax/service)
  └─ resolveTax(db, input)                       ← P1: يقرّر، يحفظ، يسجّل الفجوة
       └─ PolicyThenRegistryProvider             ← السلسلة الافتراضية الجديدة
            ├─ ConfiguredTaxRuleProvider(db)     ← صف tax_jurisdictions (قرار بشري) — يفوز دائماً
            └─ RegistryTaxRuleProvider           ← دراسة 17 سوقاً، commit mode ⇒ ACTIVE فقط
```

**لماذا السياسة أولاً:** صف `tax_jurisdictions` هو **قرار** اتخذه مشغّل/قانوني عبر
`configureTaxRule` (مع Audit). الدراسة **بيانات مرجعية**، لا قرار. القرار يسبق المرجع دائماً،
ولهذا لا يستطيع السجل تجاوز Policy Engine أو تعديل قاعدة مُعرَّفة.

## 2. ما يعبر وما لا يعبر

| حالة القاعدة في السجل | النتيجة | السبب |
| --- | --- | --- |
| `ACTIVE` + `effectiveFrom` + سعر | تعبر ⇒ `PROVIDER_MANAGED` | البوّابتان: `resolveTaxRule(mode:'commit')` + `toLegacyRule` |
| `VERIFIED` / `APPROVED` | `DECISION_REQUIRED` (`RULE_STATUS_NOT_USABLE`) | لم يُفعّلها المالك |
| `NEEDS_VERIFICATION` / `DRAFT` / `SUSPENDED` / `EXPIRED` | `DECISION_REQUIRED` (`RULE_NOT_VERIFIED`) | لا مصدر معتمد |
| `ACTIVE` بلا `effectiveFrom` | `DECISION_REQUIRED` (`RULE_DATE_UNKNOWN`) | لا تاريخ بدء مُثبت ⇒ لا حساب |
| منتهية قبل تاريخ المعاملة | `DECISION_REQUIRED` (`RULE_EXPIRED`) | — |
| تبدأ بعد تاريخ المعاملة | `DECISION_REQUIRED` (`RULE_NOT_YET_EFFECTIVE`) | — |
| قاعدتان بنفس التخصيص والتاريخ | `DECISION_REQUIRED` (`AMBIGUOUS_RULES`) | تعارض حقيقي: لا يختار |
| `ACTIVE` بلا سعر (EXEMPT) | `DECISION_REQUIRED` (`RULE_NOT_ACTIVE`) | «معفى» ≠ «صفر» |
| سوق غير مغطّى | `DECISION_REQUIRED` (`UNKNOWN_COUNTRY`/`NO_RULE`) | — |
| عطل داخلي في السجل | `DECISION_REQUIRED` (`REGISTRY_UNAVAILABLE`) | لا يوقف التداول |

**لم تُخترع نسبة واحدة**، ولم تُعتبر بيانات أي سوق موافقةً قانونية: السجل لا يغيّر حالة أي قاعدة،
و`versioning.ts` يمنع الترقية الذاتية إلى `ACTIVE`.

## 3. الاستمرارية عند غياب مزوّد ضريبي

- `PolicyThenRegistryProvider.isAvailable()` = صحيح إذا كان أي طرف متاحاً.
- عطل السجل مُحتوى داخل `RegistryTaxRuleProvider` (`try/catch` ⇒ `null` + `REGISTRY_UNAVAILABLE`).
- غياب الطرفين ⇒ `null` ⇒ `DECISION_REQUIRED` + فجوة مسجّلة ⇒ **الطلب يُنشأ ويُدفع ويُشحن** مع علامة ضريبية صريحة.
- لا مسار جديد، لا خدمة خارجية، لا شبكة.

## 4. ما أُضيف إلى العقد (إضافي، غير كاسر)

| الإضافة | الغرض |
| --- | --- |
| `TaxRuleRequest.scope` / `party` / `at` (اختيارية) | المحرّك يحتاجها لاختيار القاعدة؛ صفوف السياسة تتجاهلها |
| `TaxRuleProvider.resolveRuleWithSource?()` | كي يبقى `status='CONFIGURED'` صحيحاً حين تجيب السياسة، ويُعرف مصدر القاعدة |
| `TaxResolution.providerId` | يعرض `configured` أو `tax-engine-registry` |
| `country_policy_gaps.metadata.{providerId,providerReason}` | يشرح للمشغّل **لماذا** بقيت الضريبة غير محسومة (JSONB قائم — لا تغيير مخطط) |
| `resolveTaxForMarket(… scope/party/at)` | تمرير الخيارات من طبقة الخدمة بلا كسر توقيع |

**لا migration، لا تعديل schema، لا إعداد جديد، لا متغيّر بيئة جديد.**

## 5. الأثر السلوكي اليوم

**صفر.** السجل يحمل **64 قاعدة**: 25 `VERIFIED` · 38 `NEEDS_VERIFICATION` · 1 `EXPIRED` · **0 `ACTIVE`** (تحقّق آلي: `grep -c "status: 'ACTIVE'"` = 0).
لذلك: كل قرار ضريبي اليوم يخرج كما خرج قبل الوصل بالحرف. الوصل يجهّز الطريق فقط، والتفعيل قرار مالك.

## 6. الاختبارات

### مُشغَّلة فعلاً — `packages/server/tests/unit/tax-bridge.test.ts` → **24/24**

| المجموعة | الحالات |
| --- | --- |
| العبور | ACTIVE بعقد كامل (سعر/احتساب داخل السعر/جهة الالتزام/المرجع) · جهة الالتزام = BUYER |
| الرفض | VERIFIED · APPROVED · NEEDS_VERIFICATION · DRAFT · SUSPENDED · EXPIRED · بلا تاريخ بدء · منتهية · مستقبلية · تعارض · بلا سعر · سوق غير مغطّى · نطاق مختلف (DOMESTIC لا يجيب CROSS_BORDER) |
| الأخطاء | عطل السجل لا يرمي ⇒ `REGISTRY_UNAVAILABLE` |
| السلسلة | السياسة تفوز · السجل بديل عند غياب السياسة · السياسة غير متاحة ⇒ السجل يجيب · لا مزوّد ⇒ `null` والتداول قائم · السبب يُنقل من السجل · `resolveRule` = `resolveRuleWithSource` |
| الواقع | **لا قاعدة ACTIVE في السجل اليوم** ⇒ لا نسبة تُخترع |

### مكتوبة ولم تُشغَّل — 3 حالات في `packages/server/tests/tax-engine.test.ts`

`ACTIVE` من السجل ⇒ `PROVIDER_MANAGED` · `VERIFIED` ⇒ `DECISION_REQUIRED` + `providerReason` في الفجوة · السياسة تفوز على السجل `ACTIVE`.
**السبب:** تحتاج `127.0.0.1:5434/wasit_test` (راجع `03` و`07`).

## 7. الملفات

| الملف | التغيير |
| --- | --- |
| `packages/server/src/lib/tax-engine/provider.ts` | **جديد** (147 سطراً): `RegistryTaxRuleProvider` + `PolicyThenRegistryProvider` |
| `packages/server/src/lib/tax.ts` | المنفذ + السلسلة الافتراضية + `providerReason` في الفجوة |
| `packages/server/src/modules/tax/service.ts` | تمرير `scope`/`party`/`at` |
| `packages/server/tests/unit/tax-bridge.test.ts` | **جديد** — 24 حالة |
| `packages/server/tests/tax-engine.test.ts` | +3 حالات DB (غير مُشغَّلة) |
