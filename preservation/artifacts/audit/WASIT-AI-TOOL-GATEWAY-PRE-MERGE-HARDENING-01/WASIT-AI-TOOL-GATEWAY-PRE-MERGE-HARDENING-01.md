# WASIT — AI TOOL GATEWAY PRE-MERGE HARDENING

**المعرّف:** WASIT-AI-TOOL-GATEWAY-PRE-MERGE-HARDENING-01
**التاريخ:** 2026-11-20
**الفرع:** `feat/ai-tool-gateway-enforcement-01`
**الـbaseline:** `master` = `aa573e7` · `HEAD` = `d62fe9a` (لم يتغيّر — التعديلات في شجرة العمل، **بلا commit**)
**النطاق:** إغلاق P2 (إلزامي) + تنقيح التدقيق + تصنيف P3.

---

## 1. الحكم النهائي

# READY_TO_MERGE

| المرحلة | الحالة | الدليل |
| --- | --- | --- |
| P2 — إعادة فحص الصلاحيات عند التنفيذ | ✅ **مُغلق** | فحص جديد في البوابة (خطوة 5b) + 4 اختبارات، منها اختبار تكاملي كامل لسحب الدور |
| حماية سجلات التدقيق | ✅ **مُغلق** | `redact()` عميق + 2 اختبار + تحقق على صف تدقيق حقيقي |
| تصنيف P3 | ✅ **مُنجز** | 2 منها أُصلحت (كود ميت + مسارات قديمة)، 5 مصنَّفة لاحقة |

`tsc --noEmit` = **exit 0**. الاختبارات المشغّلة: **164/164 خضراء** في الملفات المتأثرة مباشرة (منها 27 في ملف البوابة)، و**248/249** في دفعة AI الموسّعة، والفشل الوحيد **مُثبت أنه أثر قاعدة بيانات غير مُعاد بناؤها** (تفصيل §6.3).

**شرط تشغيلي واحد قبل الدمج** (ليس عيباً في الكود): تشغيل المجموعة الكاملة مرة واحدة على `wasit_test` نظيفة — ممنوع هنا لأن إعادة البناء تُنفّذ migrations + seed. آخر تشغيل نظيف على `d62fe9a` كان **2985/2990** (الفشل الأربعة سابقة في الفيديو).

---

## 2. ملخّص التغييرات

| الملف | التغيير |
| --- | --- |
| `src/lib/ai/tool-registry.ts` | `ToolDefinition.requiredPermissions` + تعبئته من الكتالوج + **فشل عند التحميل** إن وُجد عقد نطاق بلا تعريف وكيل |
| `src/lib/ai/tool-gateway.ts` | خطوة **(5b)** فحص صلاحيات الوكيل وقت التنفيذ (`PERMISSION_REVOKED`) + `redact()` عميق + قصّ `message` و`idempotencyKey` |
| `src/modules/ai/agents.ts` | حذف `__userId` الميت من مساري الإنشاء والاعتماد (الهوية من السياق فقط) |
| `src/modules/ai/diagnostics.ts` | تحديث مسارين مقترحين إلى `agent-implementations.ts` (P3-3) |
| `tests/ai-gateway-enforcement-01.test.ts` | +6 اختبارات (4 صلاحيات + 2 تنقيح) ⇒ 27 |
| `tests/unit/executor-action-gate.test.ts` | `fakeDb('ADMIN')` — مطابقة الدور المخزَّن بدور الإنشاء |
| `AGENTS.md` | قسم توثيق الهاردننغ + فخ الاختبار + أمر تشغيل بلا migrations |

**الإجمالي:** 6 ملفات كود/اختبار، `+266 / −32`. لا migrations، لا seeds، لا schema، لا routes، لا dependencies.

---

## 3. المرحلة الأولى — P2 (إلزامي)

### 3.1 ما نُفِّذ
`permissionsRequired` في الكتالوج كان يُفحص **عند إنشاء المهمة فقط**. أُضيف فحص تنفيذي في **البوابة** — لا في المعالج — كي يغطي كل مسارات التنفيذ تلقائياً:

```ts
// (5b) بعد RBAC العام، وقبل platformScoped
const requiredPermissions = tool.requiredPermissions ?? [];
const missing = requiredPermissions.filter(p => !rolesHoldPermission(roles, p, ROLE_PERMISSIONS));
if (missing.length > 0) return refuse('PERMISSION_REVOKED', `Requester no longer holds ${missing} ...`);
```

- **المصدر واحد**: `tool.requiredPermissions` يُملأ من `AGENT_CATALOGUE[].permissionsRequired` في `tool-registry.ts` — نفس المصدر الذي يستخدمه فحص الإنشاء ⇒ لا انحراف بين الطبقتين.
- **fail-closed عند التحميل**: عقد نطاق بلا تعريف كتالوج يرمي استثناءً ⇒ الأداة لا تُسجَّل أصلاً.
- **ADMIN/SUPER_ADMIN** يمرّون بحكم `rolesHoldPermission` (سلوك مطابق لفحص الإنشاء).
- **الترتيب**: 5b يسبق `platformScoped` (6) ⇒ وكيل منصة لا يُرفض بـ`PLATFORM_SCOPE_DENIED` قبل أن يُكشف سحب صلاحيته، والكود المُدقَّق دقيق.

### 3.2 لماذا لا يوجد تجاوز
| المسار | النتيجة |
| --- | --- |
| `invokeTool` | الفحص داخله ⇒ إلزامي |
| `executeAgentTask` (المخرج الثاني) | يمرّ عبر `invokeTool` ⇒ مغطى (اختبار مستقل) |
| `runAgentImplementation` مباشرة | مرفوض بـ`ToolGatewayBypassError` قبل الوصول |
| route/HTTP مباشر | لا route يستدعي البوابة أو التنفيذات |
| سياق مزوّر | `requesterRoles` تُقرأ من DB في `buildRunContext`، لا من `input` |

### 3.3 الاختبارات (4)
1. **سحب الدور بعد إنشاء المهمة** (تكاملي حقيقي): إنشاء مهمة `sales-agent` بدور SUPER_ADMIN ⇒ `awaiting_approval` → حذف صفوف `user_roles` → اعتماد من مدير آخر ⇒ المهمة **`failed`**، الخطأ يذكر الصلاحية، تدقيق `AI.TOOL_REFUSED` بكود `PERMISSION_DENIED`، و**لا صف `AI.TOOL_EXECUTED`** لتلك المهمة.
2. **صلاحية الوكيل الخاصة**: سياق بدور SUPPORT (يملك `ai:use` ولا يملك `revenue:read`) على `finance-agent` ⇒ `PERMISSION_REVOKED` + تدقيق.
3. **نفس الرفض عبر `executeAgentTask`** ⇒ لا مسار بديل.
4. **ضابط إيجابي**: ADMIN ينفّذ `finance-agent` بنجاح ⇒ الفحص لا يكسر المسار المشروع.

---

## 4. المرحلة الثانية — حماية سجلات التدقيق

### 4.1 قبل / بعد
| | قبل (`d62fe9a`) | بعد |
| --- | --- | --- |
| العمق | مستوى واحد فقط | **4** مستويات ثم `[truncated]` |
| الكائنات المتداخلة | تُخزَّن كاملة كما هي | تُنقَّح وتُقصّ |
| المفاتيح الحساسة | لا تُفحص | **`[REDACTED]`** |
| السلسلة | 64 حرفاً | 128 |
| المصفوفات | بلا حد | 8 عناصر + علامة |
| المفاتيح | بلا حد | 20 + علامة |
| الحجم الكلي | بلا حد | **1500 حرف** |
| الدورات (cycles) | قد ترمي | `[circular]` |

المفاتيح الحساسة: `password|passphrase|secret|token|api[-_]?key|authorization|cookie|session|credential|private[-_]?key|iban|card[-_]?number|cvv|cvc|ssn|tax[-_]?id|e[-_]?mail|email|phone`.

### 4.2 إضافات
- `AI.TOOL_FAILED.message` مقصوص **300** حرف (رسالة استثناء قد تحمل تفاصيل استعلام).
- `idempotencyKey` في `AI.TOOL_REPLAYED` مقصوص **128** (قيمة يرسلها العميل).

### 4.3 الدليل على صف حقيقي (من قاعدة الاختبار بعد التشغيل)
```
api_key = [REDACTED] | email = [REDACTED] | phone = [REDACTED]
note_len = 129 | items_len = 9 | metadata_len = 1563   (كان ~13,000 حرفاً قبل التنقيح)
```

### 4.4 الاختبارات (2)
1. **لا تسريب**: مدخل فيه `apiKey` + `email` + `phone` + نص 5000 حرف + 40 عنصراً ⇒ لا يظهر السر ولا البريد ولا الهاتف في السجل، الحجم < 4000، والقيم `[REDACTED]`/مقصوصة.
2. **الحدود**: تداخل عميق ⇒ `[truncated]`، دورة ⇒ `[circular]`، و`JSON.stringify` لا يرمي.

---

## 5. المرحلة الثالثة — تصنيف P3

| # | البند | التصنيف | الإجراء |
| --- | --- | --- | --- |
| P3-2 | `__userId` ميت في `agents.ts` | **ضروري (نظافة هوية)** | ✅ **أُصلح** — حُذف من مساري الإنشاء والاعتماد |
| P3-3 | مسارات `executors.ts` القديمة في `diagnostics.ts` | **ضروري (دقة مخرجات الوكيل)** | ✅ **أُصلح** — مسارَان إلى `agent-implementations.ts` |
| P3-4 | عنوان اختبار «13 executors» (الحلقة 20) | لاحق (نص اختبار) | لم يُعدَّل — لا أثر وظيفي |
| P3-5 | تاريخ `AGENTS.md` (2026-11-20 مقابل 2026-12-06) | لاحق (توثيق) | لم يُعدَّل — أُضيف قسم جديد بالتاريخ الصحيح |
| P3-6 | فشل كتابة التدقيق يُبتلع صامتاً | لاحق — **يحتاج قرار مالك** | موثَّق: التوفّر على حساب سلامة الأثر. العدّاد `wasit_audit_writes_total` متاح |
| P3-7 | المهلة لا تُلغي التنفيذ الجاري (180s) | لاحق | موثَّق كسلوك مقصود (نمط سابق) |
| P3-8 (جديد) | `isActive=false` لا يُفحص عند التنفيذ | لاحق | المستخدم المعطَّل يُرفض عند الدخول؛ المهمة المعلّقة تبقى قابلة للاعتماد. يُستحسن فحصه في 5b لاحقاً |
| P3-9 (جديد) | `decideAgentTask` لا يعيد رمي الخطأ (يُرجع مهمة `failed`) | لاحق | سلوك مقصود؛ المسار يُرجع 200 بمهمة فاشلة. يستحق توثيقاً في الـAPI |

---

## 6. الاختبارات

### 6.1 ما شُغِّل وكيف (بلا migrations/seeds)
```bash
SKIP_DB_SETUP=1 TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5434/wasit_test \
  npx vitest run <files>
```
`SKIP_DB_SETUP=1` يتجاوز `DROP/CREATE DATABASE + drizzle migrate + seed` في `tests/setup.ts`، ويعمل على `wasit_test` القائمة (PostgreSQL 17 على `127.0.0.1:5434`).

| المجموعة | الملفات | النتيجة |
| --- | --- | --- |
| ملف البوابة (21 قديم + 6 جديد) | `ai-gateway-enforcement-01` | ✅ **27/27** |
| الملفات المتأثرة مباشرة | `unit/executor-action-gate`, `unit/agent-scope-enforcement`, `ai-llm-01`, `r2-tool-gateway`, `phase14-agents`, `gm-dashboard-01` | ✅ **137/137** |
| دفعة AI موسّعة | 18 ملفاً (ai-core, ai-reg01, a2/a3, killswitch-fleet, maintenance, mem01, platform-scope, sup02, support-scope, dispute-assistant, ai021/023/024, approval-guard, r1-catalogue, admin-ai) | ⚠️ **248/249** |

### 6.2 إصلاح كشفه الفحص الجديد (مهم)
`tests/unit/executor-action-gate.test.ts` فشل بعد الإضافة:
> `the post-approval path (decideAgentTask) is gated too` — expected `'approved'`, got `'failed'`.

السبب: `fakeDb()` كان يخزّن دور **MERCHANT** لـ`owner-1` بينما الاختبار ينشئ المهمة بدور **ADMIN**؛ فحص التنفيذ الجديد يقرأ الدور المخزَّن ⇒ رفض. الإصلاح `fakeDb('ADMIN')` — الدور المخزَّن يجب أن يطابق دور الإنشاء. **هذا ليس إضعافاً للاختبار، بل تصحيح تضارب في الـstub**، وهو بالضبط السلوك الذي جاءت المرحلة لإغلاقه.

### 6.3 الفشل الوحيد: أثر قاعدة غير مُعاد بناؤها (مُوثَّق، لا يُخفى)
```
FAIL tests/ai-core.test.ts > runs a feature with the local-heuristic fallback …
AssertionError: expected 7 to be 1
```
الاختبار يعدّ **كل** صفوف `ai_requests` من نوع `MARKET_ANALYSIS` بلا فلترة بمستخدم/مهمة. القاعدة الحالية تراكمت عليها صفوف من تشغيلات سابقة:
```
MARKET_ANALYSIS | 12   (استعلام مباشر على wasit_test)
```
⇒ عدّاد عالمي على قاعدة مشتركة غير مُعاد بناؤها. **ليس انحداراً**: الملف لم يُمَس، والمسار الذي يغطيه لم يتغيّر. في التشغيل النظيف السابق على `d62fe9a` كان أخضر.

### 6.4 ما لم يُشغَّل ولماذا
- **المجموعة الكاملة (2990 اختباراً)**: تتطلب `drop/create + migrate + seed` على `wasit_test` — ممنوع صراحةً في هذه المهمة.
- **اختبارات الفيديو** (`agent-video-download`, `ai-video-agent`): تفشل بيئياً على `master` نفسه (مُثبت في المراجعة السابقة) — لا قيمة لإعادة تشغيلها.

### 6.5 Typecheck
```
cd packages/server && npx tsc --noEmit   →   exit 0   (src + tests)
```

---

## 7. المخاطر المتبقية

| الخطر | الحالة بعد الهاردننغ |
| --- | --- |
| انحراف صلاحية بعد سحب الدور | ✅ **مُغلق** (5b + اختبار تكاملي) |
| تسريب حمولة/سرّ إلى `audit_logs` | ✅ **مُغلق** (تنقيح عميق + اختبار + تحقق على صف حقيقي) |
| هوية من `input` | ✅ مُغلقة سابقاً، وأُزيل آخر أثر (`__userId`) |
| فشل تدقيق صامت | ⚠️ قائم بقرار — يحتاج قرار مالك (P3-6) |
| مستخدم معطَّل يعتمد مهمة قديمة | ⚠️ قائم (P3-8) — لا تصعيد، لكنه انحراف |
| وكيل يعمل بعد المهلة (180s) | ⚠️ قائم (P3-7) — لا إلغاء للتنفيذ الجاري |

---

## 8. التراجع

```bash
# التعديلات غير مُلتزمة بعد. للتراجع الكامل:
cd /workspace/project/wasit-platform999 && git checkout -- \
  packages/server/src/lib/ai/tool-gateway.ts \
  packages/server/src/lib/ai/tool-registry.ts \
  packages/server/src/modules/ai/agents.ts \
  packages/server/src/modules/ai/diagnostics.ts \
  packages/server/tests/ai-gateway-enforcement-01.test.ts \
  packages/server/tests/unit/executor-action-gate.test.ts AGENTS.md
```
لا قاعدة بيانات، لا schema، لا بيانات تُنظَّف. لو التُزم التغيير: `git revert <sha>` كافٍ.

---

## 9. الحالة النهائية

| البند | القيمة |
| --- | --- |
| `HEAD` | `d62fe9a` (بلا commit جديد) |
| `master` / `origin/master` | `aa573e7` / `aa573e7` — **بلا تغيير** |
| push / merge / rebase / cherry-pick / حذف فرع | **لم يُنفَّذ** |
| migrations / seeds / قواعد جديدة | **لم يُنفَّذ** (استُخدم `SKIP_DB_SETUP=1`) |
| ملفات معدَّلة | 6 + `AGENTS.md` (شجرة العمل فقط) |
| الفرع المنافس (45 commit) | **لم يُلمس ولم يُدمج** |

---

## 10. ملحق — إعادة التنفيذ

```bash
cd /workspace/project/wasit-platform999/packages/server
npx tsc --noEmit

SKIP_DB_SETUP=1 TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5434/wasit_test \
  npx vitest run tests/ai-gateway-enforcement-01.test.ts \
                 tests/unit/executor-action-gate.test.ts \
                 tests/unit/agent-scope-enforcement.test.ts \
                 tests/ai-llm-01.test.ts tests/r2-tool-gateway.test.ts \
                 tests/phase14-agents.test.ts tests/gm-dashboard-01.test.ts

# دليل التنقيح على صف حقيقي
psql "postgresql://postgres@127.0.0.1:5434/wasit_test" -tAc "
select metadata->'args'->'input'->>'apiKey',
       length(metadata::text)
from audit_logs where action='AI.TOOL_REFUSED'
  and metadata->'args'->'input'->>'apiKey'='[REDACTED]'
order by created_at desc limit 1"
```

**توقفت هنا بانتظار قرار المالك. لم يُنفَّذ push ولا merge.**
