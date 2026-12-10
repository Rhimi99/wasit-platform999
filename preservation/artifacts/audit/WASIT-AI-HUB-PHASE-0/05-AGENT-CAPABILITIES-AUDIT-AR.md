# 05 — تدقيق قدرات الوكلاء واحداً واحداً

## 0. سلّم الجاهزية

| الدرجة | المعنى |
| --- | --- |
| **A** | ينفّذ مهمة حقيقية من بيانات حقيقية، مُثبتة باختبار، ومخرجها قابل للتحقق |
| **B** | ينفّذ مهمة حقيقية، لكن النطاق محدود أو المخرج تحليلي بلا أثر مادي |
| **C** | جزئي: قدرات معلنة غير منفّذة، أو أدوات معلنة غير مربوطة |
| **D** | تعريف بلا تنفيذ |
| **U** | غير متحقق |

## 0.1 ثلاث حقائق تسري على الجميع

1. **لا وكيل يفهم اللغة الطبيعية اليوم.** مدخل المهمة `z.record(z.string(), z.unknown())` (`routes.ts:72`). لا حقل رسالة.
2. **لا وكيل يستخدم `action` لتغيير سلوكه.** البحث عن `switch (action)` / `if (action` في `agent-implementations.ts` = **صفر**. الحقل يُعاد صداه في المخرج فقط.
3. **كل العقود `readOnly: true` و`canDelegate: false` و`ownerScoped: true`.** لا وكيل يكتب صفاً تجارياً، ولا يستدعي وكيلاً آخر.

**النتيجة:** 40 قدرة معلنة في الكتالوج ← 20 سلوكاً منفّذاً (الفيديو له وضعان: خطة/عرض). الفارق ليس عيباً بحد ذاته، لكنه يعني أن «القدرات» اليوم **تصنيف تسويقي** لا واجهة تنفيذ.

---

# القسم الأول — الوكلاء الأساسيون (12)

## 1. `sales-agent` — وكيل المبيعات · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | تحويل العملاء المحتملين إلى تجار نشطين |
| المستخدم | تاجر/مورد/شركة (بياناته) · إداري (المنصة) |
| الخدمة الحقيقية | KPIs من `orders/order_items` + إمكانات leads + آخر الطلبات |
| NLU | ❌ |
| LLM | ✅ `SALES_INSIGHT` (يسقط إلى حتمي بلا مزوّد) |
| Executor | `agent-implementations.ts:331` |
| الأدوات | 5/6 مربوطة؛ `report.generate` غير مربوطة |
| البيانات | orders, order_items, products, suppliers, merchants, companies, trust_scores |
| الصلاحيات | `ai:use` + نطاق مالك |
| الموافقة | ✅ (`finance.refund`, `commission.change`) |
| المدخلات | `{ periodDays?, limit? }` |
| المخرجات | `kpi`, `leadsPotential`, `recentOrders` |
| الاختبار | `phase14-agents.test.ts` (سطر 144) |
| القيود | لا يتصل بعملاء خارجيين؛ «leads» محسوبة من بيانات المنصة |

## 2. `marketing-agent` — وكيل التسويق · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | تخطيط الحملات والمحتوى (الفيديو لوكيل الفيديو) |
| المستخدم | تاجر/مورد/شركة |
| الخدمة الحقيقية | اقتراح حملة من كتالوجه المنشور + قائمة فيديوهات جاهزة |
| NLU | ❌ |
| LLM | ❌ (حتمي) |
| Executor | `:462` |
| الأدوات | 4/6؛ `platform.read_catalog`, `report.generate` غير مربوطتين |
| البيانات | products, categories, media_assets, suppliers, merchants, companies |
| الموافقة | ❌ |
| المدخلات | `{ limit? }` |
| المخرجات | `campaignSuggestion`, `marketingVideos[]` (previewable/downloadable) |
| الاختبار | `phase14-agents.test.ts` |
| القيود | **لا ينتج فيديو** — يعرض ما أنتجه وكيل الفيديو فقط |

## 3. `ads-agent` — وكيل الإعلانات · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | اقتراح ومراقبة الإعلانات المدفوعة |
| المستخدم | تاجر (حملاته) · إداري |
| الخدمة الحقيقية | تجميع حملات + أحداث (impressions/clicks/conversions/CTR) |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:990` |
| الأدوات | 3/4؛ `report.generate` غير مربوطة |
| البيانات | campaigns, ad_events |
| الموافقة | ✅ (`ads.spend_increase`) |
| الحدود | `maxDailyBudgetUsd: 200` |
| المدخلات | `{ limit? }` |
| المخرجات | `snapshot` + توصية |
| الاختبار | `phase15-ads-ai`, `phase14-agents` |
| القيود | لا ينشئ حملة؛ لا يصرف |

## 4. `product-agent` — وكيل المنتجات · **A**

| البند | التفصيل |
| --- | --- |
| الاختصاص | جودة الكتالوج والتصنيف |
| المستخدم | تاجر/مورد |
| الخدمة الحقيقية | تحليل منتج حقيقي: اكتمال، نواقص، صور، مخزون |
| NLU | ❌ |
| LLM | ✅ `PRODUCT_ANALYSIS` |
| Executor | `:1067` |
| الأدوات | 4/6 |
| البيانات | products, categories, product_variants, product_images, inventory_items, suppliers, merchants, companies |
| المدخلات | `{ productId }` |
| المخرجات | `completeness` + `issues[]` |
| الاختبار | `phase14-agents.test.ts:197` (منتج حقيقي + خطأ لمنتج غير موجود) |
| القيود | لا يعدّل المنتج — يقترح فقط |

## 5. `support-agent` — وكيل الدعم · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | فرز مشاكل العملاء واقتراح رد |
| المستخدم | تاجر/دعم |
| الخدمة الحقيقية | خيوط ورسائل غير مقروءة + مسودة رد |
| NLU | ❌ (النص يُمرَّر كـ`untrusted` للمزوّد) |
| LLM | ✅ `SUPPORT_REPLY` |
| Executor | `:1180` |
| الأدوات | 2/3 |
| البيانات | threads, messages, users |
| المدخلات | `{ limit? }` |
| المخرجات | `snapshot` + مسودة |
| الاختبار | `phase14-agents.test.ts`, `ai-support-scope.test.ts` |
| القيود | **لا يرسل** الرد؛ المستخدم ينسخه |

## 6. `analytics-agent` — وكيل التحليلات · **A**

| البند | التفصيل |
| --- | --- |
| الاختصاص | تقارير KPI |
| المستخدم | إداري (نطاق منصة) · تاجر (نطاقه) |
| الخدمة الحقيقية | snapshot كامل: مستخدمون/منتجات/طلبات/GMV/سلة/أفضل منتجات/يوميات |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1260` |
| الأدوات | 2/3 |
| البيانات | users, products, suppliers, merchants, companies, orders, order_items, daily_kpis |
| الصلاحيات | `ai:use` + `analytics:read:own`؛ النطاق الكامل للإدارة |
| المدخلات | `{ periodDays?, limit? }` |
| المخرجات | `snapshot` |
| الاختبار | `phase14-agents.test.ts`, `ai-platform-scope.test.ts` |
| القيود | لا تصدير PDF/Excel بعد |

## 7. `market-research-agent` — أبحاث السوق · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | أسواق/منافسون/إشارات طلب |
| المستخدم | إداري · تاجر (نطاقه) |
| الخدمة الحقيقية | متوسط أسعار، فئات، إجمالي قيمة الطلبات |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1326` |
| الأدوات | 3/5؛ `outreach.discover_entities`, `report.generate` غير مربوطتين |
| البيانات | products, categories, orders, suppliers, merchants |
| المدخلات | `{ limit? }` |
| المخرجات | `snapshot` |
| الاختبار | `phase14-agents.test.ts` |
| القيود | **لا بيانات خارجية** — كل شيء من المنصة |

## 8. `b2b-agent` — الأعمال B2B · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | شراكات الموردين والتجار الكبار |
| المستخدم | شركة/مورد/تاجر |
| الخدمة الحقيقية | مطابقة مورد↔تاجر/شركة مع إشارة تحقق |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1386` |
| الأدوات | 2/3 |
| البيانات | suppliers, merchants, companies, products |
| الموافقة | ✅ |
| الاختبار | `phase14-agents.test.ts`, `b2b01e-journey.test.ts`, `ai-first-04.test.ts` |
| القيود | لا تواصل خارجي؛ لا كشف بيانات اتصال |

## 9. `risk-agent` — المخاطر · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | احتيال/شذوذ/أطراف خطرة |
| المستخدم | إداري/فريق مخاطر (`risk:read`) |
| الخدمة الحقيقية | ملفات وأحداث مخاطر + وضع عام |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1533` |
| الأدوات | 3/4 |
| البيانات | risk_profiles, risk_events |
| الموافقة | ✅ (`risk.block_account`) |
| الاختبار | `phase14-agents.test.ts` |
| القيود | **لا يحجب حساباً** — الإجراء بلا منفّذ |

## 10. `dispute-assistant` — مساعد النزاعات · **B**

| البند | التفصيل |
| --- | --- |
| الاختصاص | تلخيص أدلة النزاع |
| المستخدم | فريق النزاعات (`dispute:read`) |
| الخدمة الحقيقية | نزاعات مفتوحة + رسائل + توصية |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1606` |
| الأدوات | 3/4 |
| البيانات | disputes, dispute_messages, dispute_evidence, dispute_events, dispute_appeals, orders |
| الموافقة | ✅ (`dispute.final_decision`) |
| الاختبار | `ai-dispute-assistant.test.ts`, `afc08` |
| القيود | **لا يقرر** النزاع |

## 11. `development-agent` — صيانة المنصة · **B** (داخلي فقط)

| البند | التفصيل |
| --- | --- |
| الاختصاص | تشخيص أعطال المنصة واقتراح إصلاح |
| المستخدم | **إداري فقط** — ليس للتجار |
| الخدمة الحقيقية | تشخيص: مهام عالقة/فاشلة/زمن التشغيل + خطة |
| NLU | ❌ |
| LLM | ❌ |
| Executor | `:1854` |
| الأدوات | 2/3 |
| البيانات | users, products, orders, campaigns, daily_kpis, agent_tasks, agent_runs, agent_run_steps |
| الموافقة | ❌ (لكن `apply_patch`/`merge` إجراءات بلا منفّذ) |
| الاختبار | `phase14-agents.test.ts`, `ai-maintenance-rootcause.test.ts` |
| القيود | **لا يطبّق Patch ولا يدمج** — التسليم اقتراح فقط (`:2075`) |

## 12. `marketing-video-agent` — الفيديو التسويقي · **A**

| البند | التفصيل |
| --- | --- |
| الاختصاص | خطة/سكربت/ستوري بورد/عرض فيديو |
| المستخدم | تاجر/مورد/شركة |
| الخدمة الحقيقية | **MP4 حقيقي** 720×1280 مع صورة المنتج، متحقق بالبكسل |
| NLU | ❌ (بارامترات: لغة/جمهور/أسلوب/هدف/مدة) |
| LLM | ❌ (سكربت حتمي) |
| Executor | `:573` |
| الأدوات | 1/6 — الباقي إعلاني/غير مربوط |
| البيانات | products, product_images, media_assets, suppliers, merchants, companies |
| الموافقة | ✅ (`video.render_paid`, `video.publish`) |
| المدخلات | `{ productId, language, audience, style, objective, durationSeconds, render }` |
| المخرجات | خطة + ملف MP4 + `media_asset` |
| الاختبار | `ai-video-agent`, `agent-video-download`, `p2-video-image-render` (7/7) |
| القيود | لا ينشر خارجياً؛ 40 ثانية ≈ 2.5MB؛ العرض يستغرق دقائق |

---

# القسم الثاني — الوكلاء المساندون (8)

| # | الوكيل | الخدمة الحقيقية | LLM | الأدوات | البيانات | الموافقة | الاختبار | الدرجة |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 13 | `finance-agent` | P&L قراءة فقط: حجم/قيمة الطلبات، عمولة، رسوم، تكلفة AI، إنفاق إعلاني | ❌ | 2/3 | orders, campaigns, ad_events | ❌ | `ai-agent-merge-01` | **B** |
| 14 | `payment-settlement-agent` | رصد شذوذ التسويات | ❌ | 2/4 | orders, suppliers, merchants, companies | ✅ | `ai-first-04` | **B** |
| 15 | `compliance-agent` | نتائج امتثال من كيانات غير محققة ونزاعات | ❌ | 1/1 | suppliers, merchants, companies, risk_*, disputes, country_policy_gaps | ✅ | `ai-first-04` | **C** |
| 16 | `supplier-agent` | مراجعة ملف المورد المملوك فقط | ❌ | 2/4 | suppliers, merchants, companies, products, trust_scores | ❌ | `ai-first-04:150` | **B** |
| 17 | `merchant-agent` | مراجعة ملف التاجر المملوك | ❌ | 2/4 | merchants, suppliers, companies, products, trust_scores | ❌ | `ai-first-04` | **B** |
| 18 | `customer-intelligence-agent` | تقسيم عملاء مع **إخفاء هوية المشتري** | ❌ | 2/3 | orders, order_items, products, suppliers, merchants, companies | ❌ | `ai-first-04:175` | **B** |
| 19 | `operations-agent` | صحة العمليات (طلبات/مهام/مخزون) | ❌ | 2/4 | orders, agent_tasks, agent_runs, inventory_items, messages, suppliers, merchants, companies | ❌ | `ai-first-04:210` | **B** |
| 20 | `outreach-acquisition-agent` | ترتيب أسواق/فرص من بيانات المنصة + مسودات تواصل | ❌ | **0/9** | countries, categories, products, suppliers, merchants, companies, orders | ✅ | `ai-first-04:225` | **C** |

### ملاحظات حاسمة على المساندين

- **`finance-agent`** لا يقرأ `transaction_ledger` (غير موجود في عقده) — لذلك «العمولة المحققة» محسوبة من `orders` لا من الدفتر. **فرق محاسبي محتمل** يستحق قراراً (D13).
- **`compliance-agent`** أداة واحدة (`compliance.read_platform`) ونتائجه استعلامية بحتة — لا قاعدة امتثال حقيقية.
- **`outreach-acquisition-agent`** يعلن 9 أدوات، **لا واحدة منها مربوطة**؛ ما يعمل فعلاً هو حساب الأسواق من DB. أي «تواصل» غير موجود.

---

# القسم الثالث — طبقة الحكم

## `agent-supervisor` — المشرف · **B**

| البند | التفصيل |
| --- | --- |
| الدور | إشراف تشغيلي: صحة المهام/الوكلاء، احتواء الحلقات، التصعيد |
| المستخدم | SUPER_ADMIN / `ai:manage` |
| الواجهة | `/api/admin/ai/supervisor/overview` + `runs/:id/contain` |
| القدرات | `observe` (دورة)، `contain`، `escalate` |
| التنفيذ | `supervisor.ts:366` (دورة) + `containRun` + `escalate` |
| **ليس** وكيل محادثة | لا Executor، `executable: false`، لا يستقبل نصاً |
| الاختبار | `ai024-supervisor.test.ts`, `ai024-supervisor-routes.test.ts` |
| القيود | يعمل دورياً عبر scheduler؛ لا يوقف وكيلاً تلقائياً بلا سياسة |

## `wasit-copilot` — المنسّق · **C**

| البند | التفصيل |
| --- | --- |
| الدور | تنسيق: استقبال طلب نصي، تخطيط خطوات، إسناد لوكلاء، تجميع تقرير |
| المستخدم | **إداري فقط** (`AI_MANAGE`) عبر `/api/admin/ai/copilot` |
| فهم النص | ✅ حتمي (`copilot/intent.ts`) + مخطط LLM اختياري |
| التخطيط | `planner.ts` + `dispatcher.ts` + `run-state-machine.ts` |
| التقييد | خطوات مُتحقَّقة مقابل الكتالوج؛ لا وكيل مخترع؛ fanout ≤ 10 |
| لماذا C | لا يخدم المستخدم العادي، ولا يفتح محادثة، ولا يحفظ حواراً |
| الاختبار | `ai-arch-align-copilot`, `ai022-planning`, `ai023-dispatch` |

---

# 4. جدول الجاهزية المجمّع

> **تصحيح (2026-12-08):** الجدول السابق كان يخلط الوكلاء العشرين بطبقة الحكم
> (Copilot وSupervisor)، فيظهر B=16 وC=3 لمجموع 22 بلا إفصاح. الفصل أدناه هو المرجع.
> التفصيل في `WASIT-AI-HUB-P1-PREPARATION/00-ERRATA-AND-READINESS-CORRECTION.md`.

## 4.1 الوكلاء المتخصصون العشرون

| الدرجة | الوكلاء | العدد |
| --- | --- | --- |
| **A** | product, analytics, marketing-video | 3 |
| **B** | sales, marketing, ads, support, market-research, b2b, risk, dispute, development, finance, payment-settlement, supplier, merchant, customer-intelligence, operations | 15 |
| **C** | compliance, outreach-acquisition | 2 |
| **D** | — | 0 |
| **U** | — | 0 |
| **الإجمالي** | — | **20** |

## 4.2 طبقة الحكم (ليست من العشرين ولا تُحسب معها)

| العنصر | الدرجة | ملاحظة |
| --- | --- | --- |
| `agent-supervisor` | B | إشراف تشغيلي، بلا Executor وبلا محادثة |
| `wasit-copilot` | C | منسّق إداري فقط، خارج العدّ |

**توزيع القدرات:** 40 قدرة معلنة للعشرين · 20 سلوكاً منفّذاً · 20 Executor · 20 عقد نطاق.

---

# 5. الفجوة الموحّدة (لماذا لا أحد منها «محادثة» اليوم)

| الفجوة | الأثر على كل وكيل |
| --- | --- |
| لا مدخل نصي | المستخدم يجب أن يعرف أسماء الحقول (`productId`, `periodDays`) |
| لا سياق حواري | كل مهمة تبدأ من الصفر |
| لا سؤال توضيحي | الوكيل يفشل أو يعيد نتيجة عامة بدل أن يسأل |
| لا ربط نتيجة بمحادثة | لا يمكن قول «هذه نتيجة ما اتفقنا عليه» |
| لا مرفقات في المهمة | الصورة تُرفع من مسار آخر (`media`) |
| لا إلغاء | المهمة الطويلة تُكمل أو تفشل |

**الخلاصة:** الوكلاء **متخصصون حقيقيون بلا واجهة محادثة**. المرحلة القادمة ليست «تحسين الوكلاء»، بل «منحهم مدخلاً بشرياً وسياقاً».
