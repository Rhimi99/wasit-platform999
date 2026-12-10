# WASIT — الجرد الرسمي لمنظومة AI-20
### OFFICIAL AI-20 INVENTORY

> مستخرج من `packages/server/src/modules/ai/catalogue.ts` (الفرع `feat/obs-01-p2-5-monitoring-drills`، `HEAD=dbe4ac8`).
> **لم يُعدَّل أي ملف في المشروع.** كل صف في هذا الملف له دليل في §5.

---

## 0. توضيح العدد (مهم قبل الجدول)

العدد في المستودع **ليس 20 بالضبط في كل عدّ**. هذا هو الواقع، بلا تجميل:

| العدّ | الرقم | المصدر |
| --- | --- | --- |
| إدخالات كتالوج الوكلاء | **21** | `AGENT_CATALOGUE` — اختبار `r1-agent-catalogue.test.ts:20` يثبّت `agentCount() === 21` |
| منها **قابلة للتنفيذ** (`executable: true`) | **20** | اختبار `ai-reg01-agent-layer.test.ts:115` يثبّت `filter(executable).length === 20` |
| الوكيل الحادي والعشرون | **1** | `agent-supervisor` — طبقة إشراف، `executable: false` |
| Copilot | **1 إضافي خارج الكتالوج** | `COPILOT_CATALOGUE`، غير محسوب في `agentCount()` |

**إذن «AI-20» = الوكلاء العشرون القابلون للتنفيذ** (12 أساسياً + 8 مساندين). أمّا `agent-supervisor` فهو **طبقة رقابة** لا وكيل خدمة، وCopilot **طبقة تنسيق** — كلاهما خارج العشرين، ويُشرحان في الملف 08.

**لماذا لا أحذف أو أضيف وكيلاً لتطابق الرقم 20؟** لأن القائمة مصدرها الكود، و`executable` هو الفاصل الحقيقي. أي إعادة ترقيم يدوية ستكون تزويراً للواقع.

---

## 1. الجدول الرسمي (20 وكيلاً)

**الاختصارات:** «أدوات» = عدد الأدوات **المسجّلة فعلاً** في بوابة الأدوات (لا المعلنة). «LLM» = هل يستدعي نموذجاً لغوياً. «بشري؟» = هل يبقى الطلب بانتظار موافقة بشرية قبل التنفيذ.

| # | المفتاح الرسمي | الاسم الرسمي | الاسم العربي | الفئة | الاختصاص | المستفيد الأول | LLM | بشري؟ | الحالة |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `sales-agent` | Sales Agent | وكيل المبيعات | CORE | نمو المبيعات والفرص | التاجر/المورد | ❌ | ✅ | **A** |
| 2 | `marketing-agent` | Marketing Agent | وكيل التسويق | CORE | خطط الحملات والمحتوى | التاجر/الشركة | ✅ | ❌ | **A** |
| 3 | `ads-agent` | Ads Agent | وكيل الإعلانات | CORE | الميزانية والمواضع الإعلانية | التاجر/الشركة | ✅ | ✅ | **A** |
| 4 | `product-agent` | Product Agent | وكيل المنتجات | CORE | جودة الكتالوج والتصنيف | التاجر/المورد | ✅ | ❌ | **A** |
| 5 | `support-agent` | Support Agent | وكيل الدعم | CORE | فرز الاستفسارات ومسودة الرد | المشتري/التاجر | ❌ | ❌ | **A** |
| 6 | `analytics-agent` | Analytics Agent | وكيل التحليلات | CORE | مؤشرات الأداء | الجميع | ✅ | ❌ | **A** |
| 7 | `market-research-agent` | Market Research Agent | وكيل أبحاث السوق | CORE | أسعار/اتجاهات/منافسة | التاجر/الشركة | ✅ | ❌ | **A** |
| 8 | `b2b-agent` | B2B Agent | وكيل الأعمال B2B | CORE | مطابقة موردين وتجار | الشركة/المورد | ✅ | ✅ | **A** |
| 9 | `risk-agent` | Risk Agent | وكيل المخاطر | CORE | احتيال/مخاطر الأطراف | المنصة/الإدارة | ✅ | ✅ | **A** |
| 10 | `dispute-assistant` | Dispute Assistant | مساعد النزاعات | CORE | ملخصات النزاع ومسارات الحل | الدعم/الطرفان | ✅ | ✅ | **A** |
| 11 | `development-agent` | Platform Maintenance & Repair Agent | وكيل صيانة المنصة | CORE | تشخيص أعطال المنصة | المنصة/المالك | ✅ | ❌ (تشخيص) | **B** |
| 12 | `marketing-video-agent` | Marketing Video Agent | وكيل الفيديو التسويقي | CORE | إنتاج فيديو إعلاني | التاجر/المورد/المصنع | ✅ | ✅ | **B** |
| 13 | `finance-agent` | Finance & Cost Accounting Agent | وكيل المحاسبة والتكاليف | SUPPORTING | P&L وتكاليف الذكاء | المالك/المحاسب | ✅ | ❌ | **A** |
| 14 | `payment-settlement-agent` | Payment & Settlement Agent | وكيل المدفوعات والتسويات | SUPPORTING | مراقبة التسويات | المالك/المالية | ✅ | ✅ | **B** |
| 15 | `compliance-agent` | Compliance Agent | وكيل الامتثال | SUPPORTING | فجوات السياسات والامتثال | الإدارة | ✅ | ✅ | **A** |
| 16 | `supplier-agent` | Supplier Agent | وكيل الموردين | SUPPORTING | تأهيل المورد | المورد | ✅ | ❌ | **A** |
| 17 | `merchant-agent` | Merchant Agent | وكيل التجار | SUPPORTING | تأهيل التاجر | التاجر | ✅ | ❌ | **A** |
| 18 | `customer-intelligence-agent` | Customer Intelligence Agent | وكيل ذكاء العملاء | SUPPORTING | تقسيم العملاء | التاجر/المنصة | ✅ | ❌ | **A** |
| 19 | `operations-agent` | Operations Agent | وكيل العمليات | SUPPORTING | صحة التشغيل اليومي | الإدارة/التشغيل | ✅ | ❌ | **A** |
| 20 | `outreach-acquisition-agent` | Global Growth & Acquisition Agent | وكيل النمو والتوسع | SUPPORTING | اكتشاف أسواق ومسودات تواصل | المنصة | ✅ | ✅ | **B** |

**قراءة سريعة:** 12 وكيلاً أساسياً (CORE_SPECIALIST) + 8 مساندين (SUPPORTING) = 20. ستة عشر منهم بدرجة **A** (ينتج نتيجة قابلة للاستخدام اليوم)، وأربعة **B** (قدرة معلنة واحدة على الأقل غير مربوطة).

---

## 2. ما معنى A / B / C / D / U هنا؟

| الرمز | المعنى في هذا التقرير |
| --- | --- |
| **A** | ينفّذ مهمته المعلنة كاملة ويعطي نتيجة قابلة للاستخدام، وله منفّذ + اختبارات + بيانات حقيقية. **لا يعني أنه يكتب في المنصة** — كل الوكلاء للقراءة فقط. |
| **B** | يعمل، لكن خطوة أو قدرة معلنة غير مربوطة (أداة UNBOUND، أو لغة غير متاحة، أو إرسال خارجي معطّل). |
| **C** | تحليل/توصية فقط بحكم التصميم، بلا خطوة تنفيذ. |
| **D** | تعريف/هيكل بلا منفّذ. |
| **U** | غير قابل للتحقق في هذه البيئة. |

**قاعدة صارمة:** وجود الاسم أو الوصف أو `allowedTools` **لا يُحتسب** دليلاً. كل «A» أسفل يعني: منفّذ موجود + نتيجة مُخزَّنة + اختبار.

---

## 3. الأدوات: المعلن مقابل المربوط

الكتالوج **يعلن** أدوات كثيرة، لكن المربوط فعلاً أقل. هذا فرق جوهري:

| الحالة | العدد | أمثلة |
| --- | --- | --- |
| أدوات قراءة مسجّلة في البوابة | **20** | `sales.read_orders_owned`, `product.read_public`, `risk.read_overview`, `disputes.read_summary` |
| أدوات معلنة لكن **غير مربوطة** (تُرفض عند الاستدعاء) | 13 | `report.generate`, `platform.read_catalog`, `finance.read_ledger`, `payments.read_settlements`, `operations.read_health`, `outreach.*` |
| أدوات معلنة **وغير موجودة في السجل أصلاً** | 5 | `video.read_assets_owned`, `video.plan_storyboard`, `video.render_approved`, `video.publish_approved`, `marketing.read_brand_assets` |

**الأثر العملي:** وكيل الفيديو يعلن 6 أدوات، **لا واحدة منها مسجّلة**. منفّذه لا يستخدم البوابة أصلاً — يقرأ قاعدة البيانات مباشرة عبر مقبض مقيّد (A2). لذلك لا يصحّ القول إنه «يملك أدوات فيديو».

---

## 4. توزيع الاختصاصات

| الفئة | الوكلاء | العدد |
| --- | --- | --- |
| `growth` (نمو) | sales, marketing, ads, b2b, marketing-video, outreach | 6 |
| `insight` (رؤى) | analytics, market-research, customer-intelligence | 3 |
| `trust` (ثقة) | risk, dispute-assistant, compliance | 3 |
| `operations` (تشغيل) | product, support, operations | 3 |
| `finance` (مال) | finance, payment-settlement | 2 |
| `network` (شبكة) | supplier, merchant | 2 |
| `platform` (منصة) | development | 1 |
| **المجموع** | | **20** |

---

## 5. الأدلة على الهوية

| الادعاء | الدليل |
| --- | --- |
| 12 وكيلاً أساسياً بالترتيب الرسمي | `catalogue.ts` — `CORE_SPECIALIST_KEYS` (سطر 63) |
| 8 وكلاء مساندين | بقية `AGENT_CATALOGUE` (سطر 174 وما بعده) |
| العدد 21 في الكتالوج | `tests/r1-agent-catalogue.test.ts:20`، `tests/unit/ai-reg01-agent-layer.test.ts:94` |
| 20 قابلاً للتنفيذ | `tests/unit/ai-reg01-agent-layer.test.ts:115`، `tests/ai-gateway-enforcement-01.test.ts:154` |
| `agent-supervisor` حادي وعشرون | `catalogue.ts:1134` (`executable: false`) |
| Copilot خارج العدّ | `catalogue.ts:120` + `agentCount()` سطر 1201 |
| 20 أداة قراءة مسجّلة | `tests/ai-gateway-enforcement-01.test.ts:163` |
| قائمة UNBOUND | `tool-registry.ts` — `UNBOUND_DECLARED_TOOLS` (سطر 393) |
| 20 منفّذاً | `agent-implementations.ts` — 20 دالة `exec*` |
| بوابة واحدة للتنفيذ | `tool-gateway.ts:266` + اختبار «no second path» |

---

## 6. تنبيهات دقة (تعارضات وجدتها)

| # | الملاحظة | الأثر |
| --- | --- | --- |
| 1 | تعليق رأس `catalogue.ts` يقول «21 agents plus the Copilot» — صحيح للكتالوج، لكنه يسمّي المشرف «agent #20» بينما هو الإدخال 21 | ترقيم داخلي غير متسق، لا أثر وظيفي |
| 2 | وصف `marketing-video-agent` في الكتالوج يقول «Production and publishing are separate, human-gated steps» | المنفّذ **ينتج** الفيديو فعلاً (ffmpeg) بعد موافقة بشرية؛ الوصف أقدم من الكود |
| 3 | أدوات الفيديو المعلنة غير موجودة في السجل | لا تُحتسب قدرة |
| 4 | `finance.read_ledger` و`payments.read_settlements` و`operations.read_health` معلنة لبعض الوكلاء لكنها UNBOUND | الوكيل يقرأ جداول أخرى مباشرة بدلاً منها |
| 5 | `sales-agent` و`support-agent` لا يستدعيان LLM | مخرجاتهما نص قوالب ثابت فوق بيانات حقيقية |

**هذه التنبيهات لا تُصلح في هذه المهمة** (فهم وتوثيق فقط)، وهي مسجّلة في الملف 10.
