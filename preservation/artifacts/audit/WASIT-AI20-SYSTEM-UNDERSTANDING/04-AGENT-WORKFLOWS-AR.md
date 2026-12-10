# WASIT — كيف يعمل كل وكيل من الطلب إلى النتيجة
### AGENT WORKFLOWS

> دورة العمل الموحّدة (لأن العشرين يشتركون في نفس المسار)، ثم عقد المدخلات/المخرجات لكل وكيل، ثم معالجة الفشل.

---

## 1. المسار الموحّد (ثماني مراحل)

```
[1] الطلب ──► [2] إنشاء المهمة ──► [3] الموافقة؟ ──► [4] التشغيل
                                                          │
[8] العرض ◄── [7] التخزين ◄── [6] النتيجة ◄── [5] التنفيذ ◄┘
```

| المرحلة | ما يحدث | الملف |
| --- | --- | --- |
| **1. الطلب** | `POST /api/ai/agents/:agentKey/tasks` بمدخلات JSON | `modules/ai/routes.ts:328` |
| **2. إنشاء المهمة** | تحقق أن دور الطالب يملك كل `capabilities` الوكيل، وإلا 403 | `agents.ts:465` |
| **3. بوابة الموافقة** | إن `requiresHumanApproval` ⇒ الحالة `awaiting_approval`؛ وإلا `queued` | `agents.ts:468-469` |
| **4. التشغيل** | يُفتح **سياق تشغيل موثوق**: من طلب، دوره، المهمة، النطاق | `lib/ai/agent-run-context.ts` |
| **5. التنفيذ** | المنفّذ يقرأ بياناته عبر مقبض مقيّد، ويستدعي LLM إن لزم | `agent-implementations.ts` |
| **6. النتيجة** | JSON منظم + التكلفة + التوكنات | `agents.ts:996` |
| **7. التخزين** | النتيجة في المهمة، والخطوات في `agent_run_steps` | `agents.ts:996-1057` |
| **8. العرض** | `GET /api/ai/tasks/:taskId` أو لوحة التحكم | `routes.ts:392` |

---

## 2. آلة الحالة (ماذا يحدث للمهمة؟)

```
queued ──► running ──► succeeded
   │           │
   │           └──► failed
   │
awaiting_approval ──► running ──► succeeded
        │                └──► failed
        └──► rejected
```

| الانتقال | الشرط | الدليل |
| --- | --- | --- |
| `queued → running` | بدء التنفيذ | `agents.ts:949` |
| `awaiting_approval → running` | موافقة إنسان يحمل `ai:manage` | `agents.ts:868` |
| `→ succeeded` | نتيجة مكتوبة | `agents.ts:683` |
| `→ failed` | استثناء أو رفض | `agents.ts:722`, `:1057` |
| `→ rejected` | رفض صريح مع سبب | `decideAgentTask` |

**مهم:** الرفض في الخطوة 2 (صلاحية) **لا يُنشئ مهمة**؛ الرفض في الخطوة 5 **يُنشئ مهمة فاشلة** مع سبب — كي يظهر في التدقيق.

---

## 3. الموافقة البشرية: من يحتاجها؟

**9 وكلاء** يبقون `awaiting_approval` حتى يوافق إنسان:

| الوكيل | لماذا |
| --- | --- |
| sales | يحمل أفعالاً مالية معلنة (استرداد/عمولة) |
| ads | يمكن أن يمسّ ميزانية |
| b2b | يمسّ طرفاً خارجياً |
| risk | يمكن أن يوصي بحجب حساب |
| dispute-assistant | يمسّ قراراً تعاقدياً |
| marketing-video | يستهلك موارد إنتاج |
| payment-settlement | يمسّ مالاً |
| compliance | يمسّ حكماً تنظيمياً |
| outreach | يمسّ التواصل الخارجي |

**11 وكيلاً** يعملون فوراً لأن مخرجاتهم تحليلية بحتة (product, analytics, market-research, support, marketing, finance, supplier, merchant, customer-intelligence, operations, development).

---

## 4. ما الذي يمنع الوكيل من تجاوز حدوده أثناء التنفيذ؟

| الضابط | الأثر |
| --- | --- |
| **A1 — سياق التشغيل** | الهوية والدور من الخادم، لا من مدخلات الطلب. لا انتحال. |
| **A2 — نطاق البيانات** | لكل وكيل عقد جداول؛ جدول خارج العقد ⇒ رفض. |
| **قائمة الجداول المحرّمة** | جلسات، توكنات، MFA، مزوّدو AI، استخدام AI — ممنوعة على الجميع. |
| **سقف التكلفة** | لكل تشغيل سقف بالدولار؛ التجاوز ⇒ رفض. |
| **مفتاح الإيقاف** | عام + لكل وكيل. |
| **البوابة** | كل أداة تمرّ بـ9 فحوص، وكل رفض يُدقَّق. |

---

## 5. عقد المدخلات والمخرجات لكل وكيل

| # | الوكيل | المدخلات | المخرجات (الحقول الفعلية) | النافذة |
| --- | --- | --- | --- | --- |
| 1 | sales | `periodDays`, `limit` | `kpi`, `recentOrders`, `leadsPotential` | 30–60 يوم |
| 2 | marketing | `limit` | `snapshot`, `marketingVideosHint` | — |
| 3 | ads | — | `snapshot`, `recommendation` | — |
| 4 | product | `productId` | درجة اكتمال + `issues` (أو رفض) | — |
| 5 | support | `limit` | `snapshot`, `recommendation` | — |
| 6 | analytics | `periodDays`, `limit` | `snapshot` (KPI شامل) | 30–60 |
| 7 | market-research | `limit` | `snapshot` (أسعار/فئات/طلب) | — |
| 8 | b2b | `limit` | `suggestions`, `consent`, `contactPolicy` | — |
| 9 | risk | `userId`, `limit` | `snapshot`, `riskPosture` | — |
| 10 | dispute | `disputeId` | ملخص + مسارات + توصية | — |
| 11 | development | `windowDays` | `health`, `rootCauseAnalysis`, `repairProtocol`, `nextSteps` | 7–90 |
| 12 | video | `productId`, `language`, `audience`, `style`, `objective`, `durationSeconds`, `render` | خطة + `video` (MP4) + `qualityGate` + `steps` | 35–120 ث |
| 13 | finance | `windowDays` | `costs`, `dataQuality`, `sources` | 30–365 |
| 14 | payment-settlement | `windowDays` | `paymentStates`, `settlementStates`, `refundStates`, `blindSpots` | 48–90 |
| 15 | compliance | `windowDays` | `snapshot`, `findings`, `blindSpots` | 30–180 |
| 16 | supplier | `entityId` | `entityType`, `averageCompleteness` | — |
| 17 | merchant | `entityId` | `entityType`, `averageCompleteness` | — |
| 18 | customer-intelligence | `windowDays` | `customers`, `topCustomers`, `pii`, `scope` | 30–730 |
| 19 | operations | — | `openOrders`, `agentLayer`, `inventory`, `support` | — |
| 20 | outreach | `maxMarkets`, `segmentLimit`, `languages` | `segments`, `kpis`, `externalActions`, `dataSources` | يومي |

---

## 6. ماذا يحدث عند الفشل؟ (سلوك صريح)

| الحالة | السلوك | مثال |
| --- | --- | --- |
| مدخل ناقص | رفض برمز مفهوم | `PRODUCT_REQUIRED` (فيديو) |
| كيان غير موجود | رفض برمز | `PRODUCT_NOT_FOUND` |
| ليس ملك الطالب | رفض | `PRODUCT_NOT_OWNED` |
| منتج غير منشور | رفض | `PRODUCT_NOT_ACTIVE` |
| جدول خارج النطاق | رفض أمني | `SCOPE_DENIED` |
| أداة غير مربوطة | رفض | `TOOL_NOT_BOUND` |
| تجاوز ميزانية | رفض | `RUN_BUDGET_EXCEEDED` |
| مفتاح إيقاف | رفض | `AI_EXECUTION_DISABLED` |
| فشل مزوّد LLM | فشل المهمة مع سبب | `failed` + `error` |
| فشل إنتاج الفيديو | `render.status = FAILED` مع قائمة فحوص فاشلة | بوابة الجودة |

**قاعدة:** لا فشل صامت. إما نتيجة، أو رمز خطأ، أو حالة فاشلة مع سبب — وكلها في التدقيق.

---

## 7. التشغيل الآلي (الجدولة)

- `agent_schedules` يخزّن جدولاً لكل وكيل (تكرار، مدخلات، حالة).
- `runDueAgentSchedules()` يلتقط الجدول المستحق **ذرّياً** ويشغّل مهمة.
- المشرف يراقب التشغيلات العالقة ويوقف الحلقات.

**الأثر:** يمكن أن تعمل وكلاء دورياً (مثلاً operations كل ساعة) بلا تدخل — لكن **كل مخرجاتهم تبقى قراءة**.

---

## 8. أين يرى المستخدم النتيجة؟

| القناة | المسار |
| --- | --- |
| API | `GET /api/ai/tasks/:taskId` · `GET /api/ai/agents/:key/tasks` |
| فيديو | `GET /api/ai/tasks/:taskId/video` (تنزيل) |
| لوحة التاجر/الشركة | `DashboardAIPage` |
| لوحة الإدارة | `AdminAiPage` (وكلاء، مهام، ميزانيات، مفتاح إيقاف) |
| لوحة المالك | `AdminGmPage` (مقاييس، مهام، موافقات، مشرف، تدقيق) |

---

## 9. الخلاصة العملية

- **نفس المسار** لكل الوكلاء ⇒ سلوك متوقع وسهل التدقيق.
- **الموافقة** تفصل بين «تحليل» و«قرار» — 9 وكلاء لا يتحركون بلا إنسان.
- **الفشل مفهوم** — لا رسائل غامضة ولا صمت.
- **لا كتابة** في أي مرحلة من المراحل الثماني.
