# WASIT — AI TOOL GATEWAY FINAL INTEGRATION REVIEW

**المعرّف:** WASIT-AI-TOOL-GATEWAY-FINAL-INTEGRATION-REVIEW-01
**التاريخ:** 2026-11-20
**الفرع:** `feat/ai-tool-gateway-enforcement-01`
**الـCommit:** `d62fe9aa06dd11f838ba54d534646c4154db7c47` — "Enforce the AI Tool Gateway on every agent run"
**الأساس:** `master` = `aa573e702b4ccca9f23283e08c21a08c074e13c0` (= `origin/master`، وهو **أب** الـcommit)
**النطاق:** مراجعة جاهزية الدمج فقط. **لم يُنفَّذ** push / merge / cherry-pick / rebase / حذف / reset / migrations / seeds / أي تعديل على ملفات المشروع.

---

## 1. الحكم النهائي

# READY_TO_MERGE

الـcommit **آمن للدمج** بمعنى: لا تجاوز صلاحيات، لا كسر لعزل الوكلاء، لا سلطة مالية لأي وكيل، لا تعارض مع `master`، لا migrations، وtypecheck نظيف. مجموعة الاختبارات كاملة خضراء إلا 4 حالات فيديو **مُثبت أنها تفشل على `master` نفسه** (عطل بيئي سابق).

مع ذلك، أُرفق **إصلاح P2 واحد يُستحسن إدخاله في نفس الـPR** (5 أسطر، إعادة فحص صلاحيات الوكيل عند التنفيذ لا عند الإنشاء فقط) و**7 ملاحظات P3** غير مانعة. لا شيء منها يمنع الدمج، ولا شيء منها يمثّل ثغرة تصعيد صلاحيات.

> ملاحظة صريحة: لم أُعِد تشغيل مجموعة الاختبارات في هذه الجلسة (تشغيلها يفرض `drop/create + migrate + seed` على قاعدة الاختبار، وهو ممنوع صراحةً). أعتمد على نتيجة التشغيل الكامل الموثّقة في `d62fe9a` نفسها (السجلات محفوظة) + إعادة تحقق ساكنة (typecheck + استعلامات على السجل الفعلي). كل استنتاج اختبار مُعلَّم بمصدره.

---

## 2. المنهجية وما نُفِّذ فعلياً

| الخطوة | الأداة | النتيجة |
| --- | --- | --- |
| التحقق من هوية الـcommit وأبيه | `git log/rev-list/rev-parse` | أب = `aa573e7` = رأس `master` ⇒ **شجرة خطية، بلا merge، بلا تعارض ممكن** |
| جرد التغييرات | `git show --stat` | 16 ملفاً، `+3613 / −2998` |
| قراءة كل diff | `git diff master d62fe9a -- <file>` | 5 ملفات مصدر صغيرة + 2992 سطر منقول + 357 سطر اختبارات |
| إثبات أن النقل لم يغيّر المنطق | `diff -u master:executors.ts d62fe9a:agent-implementations.ts` | **100 سطر فرق فقط**، كلها imports/تعليقات/مصدر الهوية/نقطة الدخول |
| فحص السجل الحقيقي | `npx tsx` على `tool-registry` / `catalogue` / `agent-scope` | 40 أداة، 20 عقد نطاق، 20 وكيلاً قابلاً للتنفيذ |
| فحص الأموال | `grep` لبدائيات الدفع/التسوية + `HARD_DENY_TABLES` | صفر قدرة على الحيازة أو التحويل |
| Typecheck | `npx tsc --noEmit` (src+tests) | **exit 0، صفر تشخيص** |
| التحقق من عدم تغيّر الحالة | `git status` / `git diff d62fe9a` | لا تعديل؛ نفس الملفات untracked السابقة |

---

## 3. بنية الـcommit

```
d62fe9a  (parent: aa573e7 = master tip)
 ├── AGENTS.md                                          +11
 ├── packages/server/src/lib/ai/agent-tool-ids.ts       +21   (جديد)
 ├── packages/server/src/lib/ai/gateway-scope.ts        +38   (جديد)
 ├── packages/server/src/lib/ai/tool-gateway.ts         +29/−...
 ├── packages/server/src/lib/ai/tool-handlers.ts        +30
 ├── packages/server/src/lib/ai/tool-registry.ts        +72
 ├── packages/server/src/modules/ai/agent-implementations.ts  +2992 (جديد)
 ├── packages/server/src/modules/ai/executors.ts        −3022/+58 (موزّع رفيع)
 ├── packages/server/src/modules/ai/agents.ts           +9
 ├── packages/server/src/modules/ai/catalogue.ts        +6/−2 (تعليق فقط)
 └── tests/… 6 ملفات (357 سطر اختبار جديد + 21 سطر تكييف)
```

لا تغيير في: `package.json`، أي migration، أي schema، أي route، أي عقد HTTP.

---

## 4. إثبات أن «النقل» لم يُخفِ تغييراً في المنطق

مقارنة `master:executors.ts` بـ `d62fe9a:agent-implementations.ts` تُنتج **100 سطراً مختلفاً فقط** من أصل 3022، وكلها في هذه الفئات الأربع:

1. **imports**: `requireAction`/`withAgentDataScope` خرجت، و`assertInsideToolGateway` دخلت.
2. **تعليقات** الرأس (شرح أن الملف لم يعد نقطة دخول).
3. **مصدر الهوية**: 15 موضعاً كان `typeof input.__userId === 'string' ? input.__userId : null` صار `getAgentRunContext()?.requestedBy ?? null`.
4. **نقطة الدخول**: `executeAgentTask` (كان يلفّ `withAgentDataScope` ويوزّع) صار `runAgentImplementation` (حارس + توزيع).

**لا سطر استعلام واحد تغيّر.** هذا يقلّل مخاطر الدمج جوهرياً: السلوك الوظيفي للوكلاء الـ20 ثابت بايت-ببايت.

### 4.1 هل تغيّر سلوك `input.__userId`؟
`master`: `ctx?.requestedBy ?? input.__userId`.
`d62fe9a`: `ctx?.requestedBy ?? null`.
عند وجود سياق (وهو الحالة الوحيدة الممكنة الآن) **النتيجة متطابقة**. الفرق يظهر فقط بلا سياق — وهو مسار لم يعد موجوداً (البوابة ترفضه في الخطوة 3). ⇒ **لا تغيير سلوكي**، لكن `agents.ts:605` و`agents.ts:939` ما زالا يمرران `__userId` (كود ميت — P3-2).

---

## 5. Tool Gateway — ترتيب الفحوص الفعلي

`invokeTool` في `src/lib/ai/tool-gateway.ts` ينفّذ 10 بوابات بالترتيب، كل واحدة **fail-closed** وكل رفض **مُدقَّق**:

| # | الفحص | الكود عند الرفض |
| --- | --- | --- |
| 1 | الأداة مسجّلة (وغير «unbound») | `TOOL_NOT_BOUND` / `TOOL_NOT_REGISTERED` |
| 2 | Kill switch (قبل أي عمل هوية أو بيانات) | `AI_EXECUTION_DISABLED` |
| 3 | وجود سياق تشغيل موثوق | `NO_RUN_CONTEXT` |
| 4 | قائمة المنح المحسوبة من الخادم تحتوي الأداة (`requireAction(toolId,'tools')`) | `ACTION_NOT_AUTHORIZED` |
| 5 | RBAC: دور الطالب يملك `tool.permission` | `PERMISSION_DENIED` |
| 6 | `platformScoped` ⇒ دور إداري | `PLATFORM_SCOPE_DENIED` |
| 7 | تحقّق zod للمدخلات | `INVALID_INPUT` |
| 8 | كل جدول تعلنه الأداة داخل نطاق A2 (`assertTableAccess`) | `SCOPE_DENIED` |
| 9 | سقف تكلفة التشغيل (`AgentRunBudget`) | `RUN_BUDGET_EXCEEDED` |
| 10 | مهلة + تعليم سياق البوابة + تنفيذ + تدقيق | `TOOL_TIMEOUT` / `TOOL_EXECUTION_FAILED` |

**نقاط القوة المؤكدة:**
- الفحص 2 يسبق الفحص 3 ⇒ الإيقاف الطارئ لا يعتمد على هوية.
- الفحص 8 يستخدم **نفس** الحدّ الذي يستخدمه المقبض المُقيَّد (`assertTableAccess`) ⇒ البوابة لا يمكن أن تصبح طريقاً ملتوياً حول A2.
- الفحص 9 يقرأ نفس مُراكم `runAIFeature` ⇒ لا سقف موازٍ يمكن تجاوزه.
- المهلة لكل أداة وكيل **180 ثانية** (`timeoutMs`) بدل 15 ثانية، لأن التشغيل قد يشمل مزوّد LLM ورندر فيديو. هذا مبرَّر وموثَّق.

### 5.1 لا مسار ثانٍ (مُثبت بالكود لا بالتعليق)
```
invokeTool(...)  ← مستدعى من مكان واحد فقط: modules/ai/executors.ts:56
executeAgentTask ← مستدعى من مكانين فقط: agents.ts:603 (إنشاء) و agents.ts:939 (اعتماد)
runAgentImplementation ← مستدعى من مكان واحد فقط: tool-handlers.ts (agentHandler)
```
لا route، لا scheduler، لا service يستورد `tool-gateway` أو `agent-implementations` مباشرة. اختبار `has no second path` يفحص ذلك آلياً (يفشل إن أُضيف import).

---

## 6. RBAC والصلاحيات

| الطبقة | ما تُفرض | أين |
| --- | --- | --- |
| صلاحية الأداة | `ai:use` لكل أدوات الوكلاء الـ20 | `tool-registry.ts` |
| قائمة المنح | `agentRegistry.allowedTools` (تُزرع من الكتالوج فقط، لا API كتابة) + **أداة الوكيل نفسه فقط** | `agents.ts:302` |
| صلاحيات الوكيل المتخصص | `agent.permissionsRequired` | `agents.ts:420` عند **إنشاء المهمة** |
| نطاق البيانات | `AGENT_SCOPE_CONTRACTS[key].allowedTables` | `buildRunContext` + البوابة |
| الملكية | `resolveRequesterScope` من `ctx.requestedBy` فقط | `agent-implementations.ts:279` |

- **`ai:use` واسعة عمداً**: يملكها CUSTOMER/MERCHANT/SUPPLIER/COMPANY/MARKETER/SUPPORT/RISK/DISPUTE/ADMIN (+SUPER_ADMIN عبر اختصار إداري). هذا **ليس** تصعيداً: الأداة وحدها لا تكفي — تحتاج سياق تشغيل حقيقياً مربوطاً بصف مهمة في `agent_tasks`، ومنحة، ونطاق A2.
- **لا يمكن لوكيل الحصول على أداة وكيل آخر**: `buildRunContext` يضيف `agentToolId(task.agentKey)` فقط. اختبار `never grants an agent another agent's tool` + `refuses a run whose grant list names another agent's tool` يثبتان ذلك.
- **`agentRegistry.allowedTools` غير قابل للكتابة عبر أي API** (كتابة واحدة فقط عند الزرع من الكتالوج). ⇒ لا يمكن لمدير توسيع منح وكيل عبر الواجهة.

### 6.1 فجوة دفاعية (P2) — إعادة الفحص عند التنفيذ
صلاحيات الوكيل المتخصص (`permissionsRequired`) تُفحص عند **إنشاء المهمة**، والبوابة تفحص `ai:use` فقط. السيناريو: مستخدم يملك الصلاحية ينشئ مهمة، ثم **تُسحب صلاحيته**، ثم تُعتمد/تُعاد المهمة ⇒ تُنفَّذ. ليست تصعيداً (كان يملكها)، لكنها **انحراف صلاحية** في نظام هدفه «الفرض عند البوابة».
الإصلاح المقترح (5 أسطر في `agentHandler` أو في تعريف أداة الوكيل): فحص `agent.permissionsRequired.every(p => roles hold p)` قبل التنفيذ، مع استثناء ADMIN/SUPER_ADMIN. تكلفة صفرية، وأثر سلوكي صفري في المسار الطبيعي.

---

## 7. وكلاء الدفع والتمويل — لا حيازة أموال ولا تحويلات (مُثبت على 4 طبقات)

| الطبقة | الدليل |
| --- | --- |
| **النوع** | كل الأدوات الـ40 `effect: 'read'` (لا أداة كتابة واحدة). تحقق آلي: `non-read effect tools: []` |
| **الجداول** | `HARD_DENY_TABLES` يحظر على كل وكيل: `payment_intents`, `payments`, `payment_webhook_events`, `payouts`, `refunds`, `refund_allocations`, `seller_settlements`, `seller_orders`, `transaction_ledger`, `commissions`, `commission_policies`, `reconciliation_*`, `revenue_accounts`, `invoices`, `wasit_receipts`, `order_tax_decisions` |
| **عقود الوكيلين** | `finance-agent` ⇒ `orders, campaigns, ad_events` فقط. `payment-settlement-agent` ⇒ `orders, suppliers, merchants, companies` فقط (حالة الدفع كما هي مسجّلة على الطلب) |
| **الكود** | صفر `insert/update/delete` في `agent-implementations.ts` (الثلاث ضربات `update(` هي `createHash().update()`) |
| **السلوك** | `payment-settlement-agent` يشترط دور منصة، ويُرجع نصوصاً صريحة: «the agent cannot execute a refund»، «do not mark the order paid by hand» |
| **الاختبار** | `registers no tool that can move money or hold a balance` — يفشل إن ظهر أي tool id/permission يطابق `payout|transfer|wallet|refund` أو إن كان `effect ≠ read` |

⇒ **لا يوجد أي مسار يستطيع فيه وكيل دفع أو تمويل حيازة رصيد أو تنفيذ تحويل.** متوافق مع القاعدة الذهبية #1 (لا Wallet).

---

## 8. Kill Switch

- المصدر: جدول `ai_execution_switches` (DB)، **بلا كاش في العملية** ⇒ إيقاف على نسخة واحدة يُرى فوراً على البقية ويصمد بعد إعادة التشغيل.
- يُقرأ **مرتين**: عند إنشاء المهمة (`agents.ts:360`) وعند كل استدعاء أداة (الخطوة 2 في البوابة، قبل الهوية).
- **fail-closed**: أي خطأ في قراءة المخزن = معطّل.
- اختبار `refuses every agent tool when the platform is stopped` يثبته على مسار الوكيل الكامل: استدعاء الأداة مباشرة **و** `executeAgentTask` ⇒ كلاهما `AI_EXECUTION_DISABLED`، ويؤكد وجود صف تدقيق بالكود نفسه.

## 9. Policy Engine — توضيح مهم

البوابة **لا تقرأ Policy Engine** (لا `policies`، لا سياسات الدولة). ما تُفرضه: RBAC من `@wasit/shared` + الكتالوج + عقود A2 + السقف المالي. جدول `policies` نفسه **محظور تماماً** على كل وكيل.

هذا **مقصود ومتسق** مع التصميم الحالي (السياسات تُحلّ في وحدات الأعمال مثل Privacy/Dispute/Verification، لا في بوابة الأدوات). لكن إن كان توقّع المالك أن البوابة تُفعّل بوابات سوق/قانون لكل بلد، فهذا **غير موجود** ولا يدّعيه الـcommit. أُسجّله كحدّ نطاق صريح لا كعيب.

## 10. Audit Logging

| الحدث | متى | ما يُسجَّل |
| --- | --- | --- |
| `AI.TOOL_EXECUTED` | نجاح | `actorId`, `toolId`, `taskId`, `agentKey`, `effect`, `permission`, `platformScoped`, `tables`, `latencyMs` |
| `AI.TOOL_REFUSED` | كل رفض (10 أكواد) | نفس الأساس + `code` + `message` + `args` مُنقّاة |

- كل مسار رفض يكتب سطراً — لا رفض صامت.
- **ملاحظة P3-1**: `redact()` يقتصر على السلاسل في المستوى الأعلى (قصّ 64 حرفاً). أدوات الوكلاء تُمرَّر كـ`{ input: {...} }` — كائن كامل يُخزَّن كما هو في `metadata`. النتيجة: تكرار بيانات المستخدم في سجل التدقيق (ليست تسريباً — الطالب يكتب بياناته، والجدول إداري ومحظور على الوكلاء)، واحتمال تضخّم السجل. الإصلاح: تسلسل + قصّ الكائنات.
- **ملاحظة P3-6**: فشل كتابة التدقيق يُبتلع (`.catch(() => undefined)`) ⇒ ضمان التوفّر على حساب سلامة الأثر. سلوك سابق في كل المنظومة، لكنه يستحق قراراً موثّقاً أو عدّاداً (`wasit_audit_writes_total` موجود أصلاً).

---

## 11. الاختبارات

### 11.1 الجديد: `tests/ai-gateway-enforcement-01.test.ts` — 21 حالة
التغطية مطابقة حرفياً لمطالب هذه المراجعة:

| المحور | الحالات |
| --- | --- |
| التسجيل والربط | 20 أداة وكيل لكل وكيل قابل للتنفيذ؛ تشغيل حقيقي عبر البوابة + تدقيق لكل وكيل |
| **لا مسار ثانٍ** | `executors.ts` خالٍ من أي وصول بيانات؛ `agent-implementations` غير مستورد من agents/service/dispatcher/routes/gateway |
| الرفض | استدعاء مباشر خارج البوابة؛ أداة مجهولة/unbound؛ عدم تطابق السياق؛ غياب السياق |
| RBAC والعزل | منحة وكيل آخر؛ عدم منح أدوات الغير؛ دور بلا `ai:use`؛ سياق وكيل مختلف |
| النطاق | جدول خارج العقد؛ لا جدول محظور في أي أداة |
| Kill switch + السقف | الإيقاف الشامل؛ استنفاد السقف |
| **الأموال** | الوكلاء الماليون read-only؛ لا أداة تحرّك أموالاً |
| عدم التأثير | health العام؛ مسار الإشعارات؛ رفض وكيل مجهول عبر API المهام |

### 11.2 التعديلات على اختبارات قائمة — هل أُضعفت؟
| الملف | التعديل | التقييم |
| --- | --- | --- |
| `r2-tool-gateway.test.ts` | `allTools()` ⇒ `readTools()` في فحص الـidempotency | **لم يُضعف**: أُضيف فحص صريح أن كل أدوات `agent.*` غير idempotent (أقوى) |
| `r2-tool-gateway.test.ts` | حلقة HARD_DENY على `readTools()` | مبرَّر: أدوات الوكلاء تحتاج سياقاً وسقفاً؛ مغطاة في الاختبار الجديد |
| `ai-llm-01.test.ts` | إضافة `allowedTools` وحذف `__userId` | تكييف صحيح |
| `gm-dashboard-01.test.ts` | مسار الملف ⇒ `agent-implementations.ts` | تكييف صحيح (الفحص نفسه بقي) |
| `unit/agent-scope-enforcement.test.ts` | `requesterRoles: ['SUPER_ADMIN']` + `allowedTools` | لا يُضعف: كل الحالات تخصّ `assertTableAccess` لا التصفية بالمالك |
| `unit/executor-action-gate.test.ts` | نفس الإضافة | تكييف صحيح |

### 11.3 النتيجة الكاملة (موثّقة على `d62fe9a`)
```
Test Files  2 failed | 214 passed (216)
     Tests  4 failed | 2985 passed | 1 skipped (2990)
```
### 11.4 الفشل البيئي — مُثبت أنه سابق وليس انحداراً
| الحالة | الملف | الرسالة |
| --- | --- | --- |
| streams the rendered video… | `agent-video-download` | expected 409 to be 200 |
| serves a byte range… | `agent-video-download` | expected 409 to be 206 |
| lets platform staff fetch it… | `agent-video-download` | expected 409 to be 200 |
| plans … and renders a verified file | `ai-video-agent` | expected false to be true (`renders: false`) |

**خط الأساس على `master`** (نفس الملفين، نفس البيئة، مع `vendor/` موجود): `2 failed | 8 passed`, **نفس الـ4 حالات**. السبب: خط أنابيب الرندر لا يُنتج ملفاً (`renders:false`) ⇒ 409. لا علاقة له بالبوابة.
الاختبار المتخطّى الوحيد: `unit/voice-pack.test.ts` (1 skipped، غير متعلق).

### 11.5 Typecheck
```
cd packages/server && npx tsc --noEmit   →  exit 0   (include: src/**/*.ts, tests/**/*.ts)
```

---

## 12. التكرار والتعارض مع `master`

| السؤال | الجواب |
| --- | --- |
| هل `master` يحتوي مسبقاً آليات أدوات وكلاء؟ | **لا** (`git grep agentToolId master` ⇒ فارغ) |
| هل يوجد تعارض دمج؟ | **مستحيل**: `master` هو أب الـcommit ⇒ الدمج **fast-forward** |
| هل يعيد الـcommit اختراع شيء قائم؟ | لا؛ يبني فوق `tool-registry`/`tool-handlers`/`agent-scope`/`kill-switch`/`AgentRunBudget` الموجودة |
| هل يغيّر عقوداً عامة؟ | لا routes، لا schema، لا migrations، لا deps. `registeredToolIds()` صار 40 بدل 20 — مستهلكه الوحيد `tool-handlers.ts` (فحص داخلي) |

### 12.1 ⚠️ فرع بعيد منافس (تحذير تشغيلي)
`origin/ci/repair-sandbox-2u-g-20261020-190057` (2 نوفمبر، **45 commit** فوق `master`، غير مدموج) يحتوي `0c3d239 "feat(ai): route marketing agent through tool gateway (G5 Phase 2 / A5)"` — تنفيذ **موازٍ** يمسّ نفس الملفات (`tool-handlers.ts`, `tool-registry.ts`, `executors.ts`).
**لا يجوز دمج الاثنين.** إن أُريد إحياء ذلك الفرع لاحقاً فسيُنتج تعارضاً كبيراً؛ الصحيح اعتباره **مُستبدلاً** بهذا الـcommit وأرشفته.

---

## 13. مخاطر الدمج والتراجع

| الخطر | احتمال | أثر | تخفيف |
| --- | --- | --- | --- |
| تعارض دمج | **معدوم** (fast-forward) | — | — |
| انحدار وظيفي للوكلاء | منخفض جداً (100 سطر فرق، لا استعلام تغيّر) | مرتفع لو حدث | 2985 اختباراً أخضر + 21 اختباراً جديداً |
| انحراف صلاحية بعد سحب دور | منخفض | متوسط | **P2-1** |
| تضخّم `audit_logs` بمدخلات كبيرة | منخفض | منخفض | **P3-1** |
| تشغيل معلّق يتجاوز 180 ثانية | منخفض | منخفض | المهلة تُرجع خطأ؛ التنفيذ القديم لا يُلغى (نمط سابق) |
| فشل تدقيق صامت | منخفض | متوسط | **P3-6** |
| دمج الفرع المنافس لاحقاً | متوسط (بشري) | مرتفع | أرشفة الفرع الآن |

### 13.1 خطة التراجع
```
# قبل الدمج
git checkout master && git merge --ff-only feat/ai-tool-gateway-enforcement-01
# التراجع (إن لزم) — commit واحد، بلا migrations وبلا كتابة بيانات
git revert d62fe9a
```
- **لا تراجع قاعدة بيانات مطلوب**: لا migration، لا seed، لا تغيير schema. صفوف `agent_tasks`/`audit_logs` تبقى صالحة (الـrevert يعيد `executors.ts` فقط).
- `agentRegistry.allowedTools` لم يتغيّر بزرع هذا الـcommit ⇒ لا تنظيف بيانات.
- الشرط الوحيد: إعادة تشغيل الخادم (لا حالة داخلية محفوظة).

---

## 14. قائمة الإصلاحات

### P2 — يُستحسن قبل الدمج (5 أسطر، ليست مانعاً)
| # | الموضع | الإصلاح |
| --- | --- | --- |
| P2-1 | `tool-handlers.ts::agentHandler` (أو تعريف أداة الوكيل) | إعادة فحص `agent.permissionsRequired` مقابل `ctx.requesterRoles` (مع استثناء ADMIN/SUPER_ADMIN) قبل `runAgentImplementation` — يغلق انحراف الصلاحية بعد سحب الدور |

### P3 — متابعة غير مانعة
| # | الموضع | الإصلاح |
| --- | --- | --- |
| P3-1 | `tool-gateway.ts::redact` | قصّ/تسلسل الكائنات المتداخلة (مدخل الوكيل كائن كامل اليوم) |
| P3-2 | `agents.ts:605`, `agents.ts:939` | حذف `__userId` الميت بعد إزالة الاعتماد عليه |
| P3-3 | `diagnostics.ts:198`, `diagnostics.ts:293` | تحديث المسار المقترح إلى `agent-implementations.ts` |
| P3-4 | `unit/agent-scope-enforcement.test.ts:229` | العنوان يقول «13 executors» والحلقة تغطي 20 (نص قديم) |
| P3-5 | `AGENTS.md` | تاريخ القسم 2026-11-20 بينما الـcommit 2026-12-06 |
| P3-6 | `tool-gateway.ts` (نجاح/رفض) | قرار موثّق لفشل التدقيق الصامت + عدّاد `wasit_audit_writes_total` |
| P3-7 | `tool-gateway.ts::withTimeout` | توثيق أن المهلة لا تُلغي التنفيذ الجاري (نمط سابق، يتضخّم أثره مع 180s) |

---

## 15. خلاصة الأدلة (قابلة لإعادة التنفيذ)

```bash
cd /workspace/project/wasit-platform999
git rev-list --parents -n1 d62fe9a            # → d62fe9a aa573e7
git diff --stat master d62fe9a                # → 16 files, +3613/−2998
git show master:packages/server/src/modules/ai/executors.ts > /tmp/a.ts
git show d62fe9a:packages/server/src/modules/ai/agent-implementations.ts > /tmp/b.ts
diff -u /tmp/a.ts /tmp/b.ts | grep -cE '^[+-][^+-]'   # → 100
cd packages/server && npx tsc --noEmit                 # → exit 0
grep -rn "from '.*tool-gateway'" src                   # → executors.ts فقط
grep -rn "executeAgentTask" src                        # → agents.ts فقط
grep -cE "\.insert\(|\.update\(|\.delete\(" src/modules/ai/agent-implementations.ts  # → 3 (createHash)
```

---

## 16. الحالة النهائية بعد المراجعة

| البند | القيمة |
| --- | --- |
| HEAD | `d62fe9a` على `feat/ai-tool-gateway-enforcement-01` |
| `master` / `origin/master` | `aa573e7` / `aa573e7` — **بلا تغيير** |
| تعديلات على المشروع | **صفر** (`git diff d62fe9a` فارغ) |
| push / merge / rebase / cherry-pick / حذف | **لم يُنفَّذ أي منها** |
| migrations / seeds / قواعد جديدة | **لم يُشغَّل أي منها** |
| مخرجات هذه المراجعة | هذا التقرير فقط، خارج شجرة المشروع |

**توقفت هنا. لم يُنفَّذ الدمج. القرار للمالك.**
