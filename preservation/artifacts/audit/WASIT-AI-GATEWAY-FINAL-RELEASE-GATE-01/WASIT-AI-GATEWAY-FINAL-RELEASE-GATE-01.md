# WASIT — AI GATEWAY FINAL RELEASE GATE

**المعرّف:** WASIT-AI-GATEWAY-FINAL-RELEASE-GATE-01
**التاريخ:** 2026-11-20
**الفرع:** `feat/ai-tool-gateway-enforcement-01`
**Baseline:** `HEAD` = `d62fe9a` · `master` = `origin/master` = `aa573e7` (لم يتغيّرا)
**النطاق:** P3-8 (isActive عند التنفيذ) · P3-9 (عقد API للمهمة الفاشلة) · P3-6 (Audit fail-closed) · تشغيل كامل على قاعدة معزولة · مراجعة نهائية.

---

## 1. الحكم

# READY_TO_MERGE

| البند | الحالة | الدليل |
| --- | --- | --- |
| P3-8 — `isActive` عند التنفيذ | ✅ **مُغلق** | فحص (4b) في البوابة + اختبار تكاملي (إنشاء → تعطيل → اعتماد ⇒ `failed`) + اختبار HTTP |
| P3-9 — المهمة الفاشلة ليست نجاحاً | ✅ **مُغلق** | `agentFailureHttpStatus` + `AGENT_EXECUTION_FAILED` + `details` + 4 اختبارات |
| P3-6 — التدقيق fail-closed | ✅ **مُغلق** | `AUDIT_UNAVAILABLE` على النجاح + 3 اختبارات + **عيب حقيقي أُصلح** (entity_id) |
| الاختبارات | ✅ | **2998/3003** على قاعدة معزولة نظيفة (4 فشل بيئي موثَّق §7) |
| Typecheck | ✅ | `tsc --noEmit` = exit 0 (src + tests) |
| المراجعة النهائية | ✅ | §8 — RBAC / Gateway / Kill Switch / العزل / الحدود المالية / التدقيق |

**نتيجة هذه البوابة أنها كشفت عيباً حقيقياً كان يمنع تسجيل أي تدقيق لتشغيل أحد الوكلاء** (§5.3). هذا وحده يبرّر عدم الدمج قبل الإصلاح.

---

## 2. ما تغيّر

| الملف | التغيير |
| --- | --- |
| `src/lib/ai/tool-gateway.ts` | خطوة (4b) `REQUESTER_INACTIVE` · `auditBestEffort` · fail-closed على النجاح · `auditEntityId` (حد 36) · SQLSTATE في سجل فشل التدقيق |
| `src/lib/ai/tool-registry.ts` | `ToolDefinition.requiresActiveRequester` (أدوات الوكلاء فقط) |
| `src/modules/ai/agents.ts` | `agentFailureHttpStatus()` · `error.code` محفوظ في المهمة |
| `src/modules/ai/routes.ts` | مهمة `failed` ⇒ استجابة خطأ بالحالة المناسبة (`AGENT_EXECUTION_FAILED` + `details`) |
| `src/lib/observability/metrics.ts` | عدّاد `wasit_audit_write_failures_total` |
| `packages/shared/src/errors/api-error.ts` | رمز `AGENT_EXECUTION_FAILED` + السماح بـ`details` لهذا الرمز وحده |
| `tests/ai-gateway-enforcement-01.test.ts` | **+7** اختبارات ⇒ **34** |
| `tests/ai-met01`, `tests/unit/executor-action-gate`, `tests/unit/agent-scope-enforcement` | تصحيح fixtures (صف `users` نشط، `requestedBy`، دور حقيقي) |
| `AGENTS.md` | توثيق البوابة + فخ `entity_id` |

**الإجمالي:** 12 ملفاً · `+702 / −59`. **لا migrations، لا schema، لا routes جديدة، لا dependencies، لا seeds في الكود.**

---

## 3. P3-8 — الحساب المعطَّل

### 3.1 الموضع
`tool.requiresActiveRequester` (يُضبط على أدوات الوكلاء فقط في `tool-registry.ts`) ⇒ خطوة **(4b)** في `invokeTool`:

```ts
if (tool.requiresActiveRequester) {
  const requesterId = ctx.requestedBy;
  if (!requesterId) return refuse('NO_RUN_CONTEXT', ...);
  if (requesterId !== SYSTEM_PRINCIPAL) {
    const [requester] = await db.select({ isActive: users.isActive })
      .from(users).where(eq(users.id, requesterId)).limit(1);
    if (requester?.isActive !== true) return refuse('REQUESTER_INACTIVE', ...);
  }
}
```

- **لماذا البوابة لا `createAgentTask`**: البوابة هي المخرج الوحيد لكل تنفيذ (`invokeTool`)، فتغطي الإنشاء والاعتماد وأي مسار مستقبلي بلا تكرار.
- **`SYSTEM_PRINCIPAL` مستثنى**: لا صف مستخدم له (المهام المجدولة).
- **fail-closed**: صف مفقود = غير نشط.
- **الترتيب**: بعد فحص المنح (4) وقبل RBAC (5) ⇒ الرفض يسبق أي قراءة بيانات.
- **الأثر**: استعلام واحد بالمفتاح الأساسي لكل تشغيل وكيل (لا أثر يُذكر مقابل نداء المزوّد).

### 3.2 الاختبارات
| الاختبار | النتيجة |
| --- | --- |
| إنشاء مهمة `sales-agent` (gated) بدور SUPER_ADMIN → تعطيل المستخدم في `users` → اعتماد من مدير آخر | المهمة `failed`، السبب "not active"، تدقيق `AI.TOOL_REFUSED/REQUESTER_INACTIVE` بمعرّف المهمة، و**صفر** `AI.TOOL_EXECUTED` |
| نفس السيناريو عبر HTTP: `POST /api/ai/tasks/:id/approve` | **403** + `AGENT_EXECUTION_FAILED` + `details.failureCode = REQUESTER_INACTIVE` + `details.taskId`، ثم `GET /api/ai/tasks/:id` ⇒ `failed` |
| مسار الإنشاء (وكيل غير gated + حساب معطَّل) | المهمة تُنشأ ثم `failed` بكود `REQUESTER_INACTIVE`؛ `agentFailureHttpStatus` = 403 |

---

## 4. P3-9 — المهمة الفاشلة ليست استجابة ناجحة

### 4.1 العقد الجديد (موثَّق في تعليق على `aiRoutes`)
| سبب الفشل (كود البوابة) | HTTP | `error.code` |
| --- | --- | --- |
| `PERMISSION_DENIED` · `PERMISSION_REVOKED` · `ACTION_NOT_AUTHORIZED` · `PLATFORM_SCOPE_DENIED` · `REQUESTER_INACTIVE` · `AGENT_CAPABILITY_DENIED` · `FORBIDDEN` | **403** | `AGENT_EXECUTION_FAILED` |
| `RUN_BUDGET_EXCEEDED` · `RATE_LIMITED` | **429** | `AGENT_EXECUTION_FAILED` |
| `AI_EXECUTION_DISABLED` · `AUDIT_UNAVAILABLE` · `SERVICE_UNAVAILABLE` | **503** | `AGENT_EXECUTION_FAILED` |
| `TOOL_TIMEOUT` | **504** | `AGENT_EXECUTION_FAILED` |
| `NOT_FOUND` | **404** | `AGENT_EXECUTION_FAILED` |
| `INVALID_INPUT` · `VALIDATION_ERROR` | **422** | `AGENT_EXECUTION_FAILED` |
| أي شيء آخر | **502** | `AGENT_EXECUTION_FAILED` |

```json
{ "error": { "code": "AGENT_EXECUTION_FAILED",
             "message": "Requester \"…\" is not active for tool \"agent.sales-agent.run\"",
             "details": { "taskId": "…", "agentKey": "sales-agent", "status": "failed", "failureCode": "REQUESTER_INACTIVE" } } }
```

- **لماذا رمز واحد**: يبقى `details` محكوماً بقائمة سماح في `toBody()` (كانت `LEGAL_ACCEPTANCE_REQUIRED` وحدها). أُضيف `AGENT_EXECUTION_FAILED` فقط — لا يمكن لأي رمز آخر أن يبدأ بتسريب `details` كأثر جانبي.
- **المهمة تبقى قابلة للقراءة** عبر `GET /api/ai/tasks/:taskId` (تُحفظ `failed` مع `error.code` و`errorAt`).
- **مسار الرفض (`REJECT`)** غير متأثر: النتيجة `rejected` ⇒ 200 كما كان.
- **`POST /api/ai/agents/:key/tasks`** يستخدم نفس الدالة: مهمة فشلت فوراً لم تعد تُعاد كـ201.

### 4.2 الاختبارات
1. HTTP approve بعد تعطيل الحساب ⇒ 403 + `details` كاملة، والمهمة `failed` عند القراءة.
2. مسار الإنشاء: مهمة `failed` تُحفظ وتُصنَّف 403.
3. جدول التحويل (`agentFailureHttpStatus`) لكل الأكواد + `null` ⇒ 502.
4. `AGENT_EXECUTION_FAILED` يعرض `details` في `toBody()` (مُثبت عبر اختبار HTTP).

---

## 5. P3-6 — فشل التدقيق

### 5.1 السياسة المعتمدة
| العملية | عند فشل كتابة التدقيق |
| --- | --- |
| **تنفيذ أداة ناجح** (بيانات تُعاد للعميل) | **FAIL-CLOSED** ⇒ `AUDIT_UNAVAILABLE` (503) ولا تُعاد البيانات |
| رفض أداة (`AI.TOOL_REFUSED`) | الرفض قائم (best-effort) — لا يجوز أن يتحوّل رفض أمني إلى نجاح لأن السجل تعطّل |
| فشل تنفيذ (`AI.TOOL_FAILED`) | الخطأ الأصلي يُعاد (best-effort) |
| إعادة من الكاش (`AI.TOOL_REPLAYED`) | best-effort (لا قراءة جديدة للبيانات) |
| مسارات الأعمال (orders / payments / disputes …) | **fail-closed أصلاً**: `writeAudit(tdb, …)` داخل نفس الـtransaction ⇒ فشل الإدراج يُرجع الكتابة كلها |

كل فشل تدقيق يُحصى في `wasit_audit_write_failures_total{action}` ويُسجَّل مع **SQLSTATE/constraint** (لا نص استعلام).

### 5.2 الاختبارات
| الاختبار | النتيجة |
| --- | --- |
| حقن فشل حقيقي على `audit_logs` (Proxy يرمي عند الإدراج، كل شيء آخر على القاعدة الحقيقية) أثناء تنفيذ `support-agent` | يُرفض بـ`AUDIT_UNAVAILABLE` ولا تُعاد النتيجة |
| نفس الحقن على مسار الرفض | يبقى `ACTION_NOT_AUTHORIZED` (الرفض لا يتحوّل) |
| تعطيل الكاتب | العدّاد يرتفع والسجل يحمل `pgCode` |

### 5.3 العيب الحقيقي الذي كشفه fail-closed (الأهم في هذه البوابة)

بعد تفعيل fail-closed، فشل اختبار `a2-agent-scope` عند `customer-intelligence-agent`. السبب من سجل التدقيق:

```
"error":"value too long for type character varying(36)","pgCode":"22001"
```

- `audit_logs.entity_id` = `varchar(36)`، ومعرّف أداة الوكيل = `agent.<key>.run` = `len(key)+10`.
- `customer-intelligence-agent` = 27 حرفاً ⇒ المعرّف **37 حرفاً** ⇒ الإدراج مرفوض.
- قبل هذه البوابة كان الخطأ يُبتلع (`.catch(() => undefined)`) ⇒ **كل تشغيل لهذا الوكيل كان ناجحاً بلا أي سجل تدقيق**، بصمت تام.
- 1 من 20 وكيلاً متأثر (`outreach-acquisition-agent` = 36 بالضبط، على الحد).

**الإصلاح**: `auditEntityId = toolId.length <= 36 ? toolId : null`، مع `metadata.toolId` في **كل** سطر تدقيق للأداة (كان موجوداً أصلاً) ⇒ السجل يُكتب دائماً وقابل للاستعلام.

**اختبار انحدار**: تنفيذ `customer-intelligence-agent` ⇒ `AI.TOOL_EXECUTED` موجود بـ`metadata.toolId` و`metadata.taskId` (كان سيفشل قبل الإصلاح).

**قرار مطلوب من المالك (غير حاجز)**: توسيع `audit_logs.entity_id` إلى `varchar(120)` عبر migration. لم أنفّذه لأن هذه البوابة لا تُدخل تغييرات schema، والحل الحالي يحفظ الخاصية الأمنية (وجود السجل) دون ذلك.

---

## 6. الاختبارات — القاعدة المعزولة

### 6.1 إثبات هوية القاعدة (قبل أي DROP/CREATE)
```
current_database = wasit_test | port = 5434 | data_directory = /tmp/pgtest5434
PostgreSQL 17.12 (Debian) — قواعد العنقود: postgres, wasit_test فقط
```
- عنقود التطبيق منفصل تماماً ويعمل على **:5432** ولم يُلمس.
- الحارس في `tests/test-db-guard.ts` يرفض أي اسم غير `wasit_test` أو أي عنوان غير `127.0.0.1:5434`.
- لذلك سُمح لـ`globalSetup` بإعادة بناء **هذه القاعدة وحدها** (drop/create + migrate + seed).

### 6.2 النتيجة
```
Test Files  2 failed | 214 passed (216)
Tests       4 failed | 2998 passed | 1 skipped (3003)
Duration    580.92s
```
- الاختبارات الجديدة كلها خضراء: `ai-gateway-enforcement-01` = **34/34**.
- الملفات التي كانت حمراء في التشغيل الأول بسبب تغييراتي (11 اختباراً) صارت خضراء بعد إصلاح `entity_id` وتصحيح الـfixtures.
- `tsc --noEmit` = **exit 0**.

### 6.3 fixtures صُحّحت (ولم تُوضعف)
| الملف | السبب | التصحيح |
| --- | --- | --- |
| `unit/executor-action-gate` | fake DB بلا جدول `users` + سياق بلا `requestedBy` | صف `users` نشط + `requestedBy: 'owner-1'` |
| `unit/agent-scope-enforcement` | نفس السبب | صف `users` نشط |
| `ai-met01` | ينشئ مهمة `ads-agent` بدور ADMIN لمستخدم **CUSTOMER** | المستخدم صار ADMIN — الوكيل يتطلب صلاحية إدارية فعلاً |

**ملاحظة مهمة**: هذه الاختبارات كانت تنجح لأنها **تكذب على الطبقة الأمنية** (دور معلن لا يطابق المخزَّن). إعادة القراءة من DB كشفتها. التصحيح يجعلها تعكس الواقع.

---

## 7. الفشل البيئي (منفصل، كما طُلب)

| الملف | الاختبارات الفاشلة | السبب | علاقته بالتغييرات |
| --- | --- | --- | --- |
| `agent-video-download.test.ts` | 3 | `409` بدل `200/206` — لا ملف فيديو مُصدَّر | **لا** — `ffmpeg` غير مثبَّت في الصورة |
| `ai-video-agent.test.ts` | 1 | `expected false to be true` — لا ملف ناتج | **لا** — نفس السبب |

- `which ffmpeg` ⇒ **NOT INSTALLED**.
- هذه الأربعة تفشل على `master` نفسه (موثَّقة في AGENTS.md)، وليست انحداراً من هذه البوابة.
- لم تُخفَ: هي الفشل الوحيد المتبقي في التشغيل الكامل.

---

## 8. المراجعة النهائية

### 8.1 RBAC
- كل مسارات `/api/ai/*` محمية بـ`requireAuth` + `requirePermission(AI_USE / AI_MANAGE)`.
- الأدوار تُقرأ من DB في **وقت التنفيذ** (`rolesOfUser`) — لا تُقبل من `input` (`__userId` أُزيل نهائياً).
- فحصان على مستوى الأداة: `tool.permission` (5) و`tool.requiredPermissions` (5b) — كلاهما وقت التنفيذ، وADMIN/SUPER_ADMIN يمرّان بحكم `rolesHoldPermission` فقط.
- **النتيجة**: ✅ لا يوجد مسار يمنح سلطة من مدخلات العميل.

### 8.2 Tool Gateway
- مخرج واحد `invokeTool`: تسجيل إلزامي (1) → kill switch (2) → سياق موثوق (3) → منح الأداة (4) → حساب نشط (4b) → RBAC (5) → صلاحيات الوكيل (5b) → نطاق المنصة (6) → بوابة الفعل (7) → جداول A2 (8) → ميزانية (9) → تنفيذ → تدقيق.
- `runAgentImplementation` خارج البوابة ⇒ `ToolGatewayBypassError`.
- **النتيجة**: ✅ نقطة اختناق واحدة، fail-closed في كل خطوة.

### 8.3 Kill Switch
- `ai_execution_switches` في DB، يُقرأ عند كل محاولة (لا cache في العملية) ⇒ إيقاف من نسخة يُرى فوراً في البقية ويبقى بعد إعادة التشغيل.
- يشمل: عام، وكيل، مستأجر. فشل قراءة المخزن ⇒ **محظور** (fail-closed).
- **النتيجة**: ✅ مستقل عن RBAC ولا يمنح سلطة.

### 8.4 عزل الوكلاء (A2)
- كل تنفيذ يمرّ عبر مقبض مُقيَّد بالجداول المعلنة في `AGENT_SCOPE_CONTRACTS`؛ `assertTableAccess` يرفض أي جدول خارج العقد.
- منح الأداة يُشتق من صف المهمة (`agentKey`) — لا يمكن استعارة أداة وكيل آخر.
- **النتيجة**: ✅ لا تصعيد أفقي بين الوكلاء (اختبارات `agent-scope-enforcement` 9/9).

### 8.5 الحدود المالية
- سقف لكل تشغيل من `agent_registry.limits.maxCostUsdPerRun` (افتراضي عند الغياب)، وميزانية سياق لكل run، والاستهلاك يُسجَّل في `ai_requests`/`ai_usage`.
- الفشل بعد نداء المزوّد يحفظ التكلفة الفعلية (لا تصفير للسقف في المحاولة التالية).
- **لا Wallet** — لا رصيد ولا holds.
- **النتيجة**: ✅.

### 8.6 Audit Logging
- كل تنفيذ/رفض/فشل/إعادة يُسجَّل مع `taskId` و`toolId` و`agentKey`.
- التنقيح العميق (عمق 4، حجم 1500، مفاتيح حساسة ⇒ `[REDACTED]`).
- **fail-closed على النجاح** + عدّاد فشل + SQLSTATE في السجل.
- الجدول محصَّن بـtriggers تمنع UPDATE/DELETE/TRUNCATE.
- **النتيجة**: ✅ بعد إصلاح `entity_id`.

---

## 9. القرارات المطلوبة من المالك

| # | القرار | التوصية | الحاجزية |
| --- | --- | --- | --- |
| D1 | توسيع `audit_logs.entity_id` إلى `varchar(120)` | نعم — migration إضافية بسيطة؛ الحل الحالي يحفظ الخاصية لكنه يفقد الفهرس على معرّف الأداة الطويل | غير حاجز |
| D2 | هل تُطبَّق fail-closed على مسارات أعمال أخرى خارج البوابة؟ | لا حاجة الآن — تلك المسارات تكتب التدقيق داخل نفس الـtransaction | غير حاجز |
| D3 | رمز `AGENT_EXECUTION_FAILED` الجديد في `ErrorCode` | مُعتمد في هذا التغيير؛ يحتاج علم الواجهة إن أرادت رسالة مخصّصة | غير حاجز |

---

## 10. المخاطر المتبقية

| الخطر | الحالة |
| --- | --- |
| حساب معطَّل ينفّذ مهمة قديمة | ✅ مُغلق (4b + اختبار) |
| مهمة فاشلة تُقدَّم كنجاح | ✅ مُغلق (P3-9 + اختبارات) |
| تنفيذ ناجح بلا سجل تدقيق | ✅ مُغلق (fail-closed + إصلاح `entity_id`) |
| معرّف أداة > 36 يفقده الفهرس في `entity_id` | ⚠️ مقبول مؤقتاً (D1) — السجل موجود و`metadata.toolId` كامل |
| فشل تدقيق على مسار رفض | ⚠️ مقصود: الرفض يبقى، والعدّاد يكشف التعطّل |
| وكيل يعمل بعد المهلة (180s) | ⚠️ قائم (لا إلغاء للتنفيذ الجاري) — قرار سابق |

---

## 11. التراجع

```bash
cd /workspace/project/wasit-platform999 && git checkout -- \
  AGENTS.md \
  packages/shared/src/errors/api-error.ts \
  packages/server/src/lib/ai/tool-gateway.ts \
  packages/server/src/lib/ai/tool-registry.ts \
  packages/server/src/lib/observability/metrics.ts \
  packages/server/src/modules/ai/agents.ts \
  packages/server/src/modules/ai/routes.ts \
  packages/server/tests/ai-gateway-enforcement-01.test.ts \
  packages/server/tests/ai-met01-agent-metrics.test.ts \
  packages/server/tests/unit/agent-scope-enforcement.test.ts \
  packages/server/tests/unit/executor-action-gate.test.ts
```
لا schema ولا بيانات للإرجاع. لو التُزم التغيير: `git revert <sha>`.

---

## 12. الحالة النهائية

| البند | القيمة |
| --- | --- |
| `HEAD` | `d62fe9a` — **بلا commit جديد** |
| `master` / `origin/master` | `aa573e7` / `aa573e7` — **بلا تغيير** |
| push / merge / rebase / cherry-pick / حذف فرع / دمج الفرع المنافس | **لم يُنفَّذ** |
| migrations / seeds على قواعد غير معزولة | **لم يُنفَّذ** (التشغيل الكامل على `wasit_test@5434` وحدها) |
| OBS-01 | **لم يبدأ** |
| ملفات معدَّلة | 12 (+`AGENTS.md`)، شجرة العمل فقط |

---

## 13. ملحق — إعادة التنفيذ

```bash
cd /workspace/project/wasit-platform999/packages/server

# 1) التحقق من هوية القاعدة المعزولة
psql "postgresql://postgres@127.0.0.1:5434/wasit_test" -tAc \
  "select current_database(), inet_server_port(), current_setting('data_directory')"

# 2) typecheck
npx tsc --noEmit

# 3) المجموعة الكاملة (تُعيد بناء wasit_test وحدها)
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5434/wasit_test npx vitest run

# 4) ملف البوابة فقط (بلا إعادة بناء)
SKIP_DB_SETUP=1 TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5434/wasit_test \
  npx vitest run tests/ai-gateway-enforcement-01.test.ts

# 5) دليل إصلاح entity_id (سطر تدقيق للوكيل الأطول)
psql "postgresql://postgres@127.0.0.1:5434/wasit_test" -tAc \
  "select metadata->>'toolId', entity_id from audit_logs
    where action='AI.TOOL_EXECUTED' and metadata->>'toolId'='agent.customer-intelligence-agent.run'
    order by created_at desc limit 1"
```

**توقفت هنا بانتظار قرار المالك.**
