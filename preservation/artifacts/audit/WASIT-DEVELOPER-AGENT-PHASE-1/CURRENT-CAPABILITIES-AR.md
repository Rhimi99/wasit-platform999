# WASIT — القدرات الموجودة فعلياً
### CURRENT CAPABILITIES (Developer Agent)

> قراءة فقط · 2026-11-20 · كل ادعاء هنا مقترن بملف وسطر.

---

## 1. ملخص في جدول

| السؤال | الجواب | الدليل |
| --- | --- | --- |
| هل يوجد وكيل مطوّر؟ | **نعم** | `catalogue.ts` — `development-agent` |
| هل يستطيع قراءة ملفات المشروع؟ | **لا** | لا أداة ملفات في `tool-registry.ts` |
| ماذا يقرأ فعلاً؟ | **عدّادات جداول + مقاييس منصة** | `tool-registry.ts:197-206` |
| هل كل أدواته مربوطة؟ | **لا** | `report.generate` في `UNBOUND_DECLARED_TOOLS` (سطر 393) |
| هل يكتب/ينفّذ؟ | **لا** | `ToolEffect = 'read'` (سطر 32) |
| هل أدواته تُنفَّذ عبر البوابة؟ | **نعم، حصراً** | `tool-gateway.ts:266` + اختبار «no second path» |
| هل مخرجاته قابلة للتدقيق؟ | **نعم** | `AI.TOOL_EXECUTED/REFUSED/FAILED/REPLAYED` |

---

## 2. تعريف الوكيل

```
key: development-agent
allowedTools: platform.metrics · report.generate (UNBOUND) · development.read_platform
approvalActions: code.apply_patch · code.merge · prod.deploy · prod.migrate
limits: maxCostUsdPerRun 2 · maxFindingsPerRun 25 · diagnosisWindowDays 7
permissionsRequired: ai:use
```

**قراءة دقيقة:** أربع «موافقات» تشير إلى أفعال لا يملكها الوكيل أصلاً. لا يوجد منفّذ لها؛ هي **عقد** يوضّح أن هذه الأفعال ممنوعة، لا أزرار يضغطها.

---

## 3. أداة القراءة الوحيدة المتاحة

`development.read_platform` (`tool-registry.ts:197`):

| الحقل | القيمة |
| --- | --- |
| الوصف | «Platform build context — user/product/order/campaign counts and the latest daily KPI (admin-only)» |
| الجداول | `users`, `products`, `orders`, `campaigns`, `daily_kpis` |
| الصلاحية | `analytics:read:all` |
| النطاق | `platformScoped: true` |
| المنفّذ | `developmentReadPlatform` (`tool-handlers.ts:825`) |

**هذه ليست قراءة كود.** هذه خمسة `COUNT(*)` وآخر KPI. لا ملف، لا سطر، لا مستودع.

---

## 4. التشخيص الحالي: من أين يأتي؟

`execDevelopmentAgent` في `agent-implementations.ts` يقرأ **telemetry الوكلاء**:
- `agent_tasks` (فشل/انتظار موافقة/عالق)
- `agent_runs` و`agent_run_steps` (فشل/إعادة محاولة)
- عدّادات المنصة

ثم:
| الدالة | الملف | ما تفعله |
| --- | --- | --- |
| `analyseFailures` | `diagnostics.ts` | تصنيف الأعطال إلى عائلات + تجميع |
| `proposePatch` (`:451`) | `diagnostics.ts` | **قالب ثابت حسب العائلة**: `likelyFiles`, `testsToAdd`, `verificationSteps` |
| `buildReviewReport` (`:499`) | `diagnostics.ts` | قائمة تحقق مولّدة من قواعد |
| `buildRepairPackage` (`:583`) | `diagnostics.ts` | تجميع الحزمة |

**هنا المشكلة الجوهرية:** `likelyFiles` تأتي من `SPEC_BY_FAMILY` — جدول ثابت — **لا من قراءة ملف**. لذلك قد يشير الوكيل إلى ملف خاطئ بثقة كاملة.

---

## 5. البوابة: ما تحققه فعلاً

`invokeTool` (`tool-gateway.ts:266`) — تسعة فحوص مرتّبة:

| # | الفحص | السلوك عند الرفض |
| --- | --- | --- |
| 1 | التسجيل (لا أداة غير مربوطة) | `TOOL_NOT_BOUND` / `TOOL_NOT_REGISTERED` |
| 2 | مفتاح الإيقاف | `AI_EXECUTION_DISABLED` |
| 3 | سياق تشغيل موثوق (لا هوية من الوسائط) | `NO_RUN_CONTEXT` |
| 4 | الأداة ضمن منح الوكيل | `ACTION_NOT_AUTHORIZED` |
| 5–6 | صلاحية الطالب + نطاق الوكيل | رفض + تدقيق |
| 7 | تحقق zod من المدخلات | `INVALID_INPUT` |
| 8 | A2: كل جدول مصرّح للوكيل | `SCOPE_DENIED` |
| 9 | سقف تكلفة التشغيل | `RUN_BUDGET_EXCEEDED` |

**كل رفض يُكتب في `audit_logs`** قبل أن يُرفع (`refuse()` في `tool-gateway.ts`).

---

## 6. العزل الحالي (مُختبَر لا موثَّق فقط)

| الضمانة | الاختبار |
| --- | --- |
| وكيل لا يستخدم أداة وكيل آخر | `ai-gateway-enforcement-01.test.ts` — «never grants an agent another agent's tool» |
| لا تشغيل خارج البوابة | «refuses to run an implementation outside the gateway» |
| لا سياق ⇒ لا تنفيذ | «refuses when no trusted run context exists» |
| جدول خارج النطاق ⇒ رفض | «refuses a tool whose declared tables exceed the run's A2 scope» |
| جداول محرّمة على الجميع | `HARD_DENY_TABLES` (`agent-scope.ts:99`): sessions, tokens, mfa, ai_providers, ai_usage… |
| لا موافقة ذاتية | `approvalActions` بلا منفّذ + `selfApprovalForbidden` |

---

## 7. ما هو **تصميم** لا تنفيذ

| البند | الحالة |
| --- | --- |
| `report.generate` | **UNBOUND** — مُعلن، غير مربوط، يُرفض عند الاستدعاء |
| `finance.read_ledger` / `payments.read_settlements` / `operations.read_health` | **UNBOUND** — بقرار تصميمي |
| `code.apply_patch` / `code.merge` / `prod.deploy` / `prod.migrate` | **أفعال موافقة بلا منفّذ** — لا يمكن أن تحدث |
| `likelyFiles` | **قالب** لا تحليل |
| «وكيل يصلح المنصة» | **غير صحيح** — ينتج تقريراً وحزمة مقترحة |

---

## 8. ما هو **ادعاء غير منفّذ** (يجب ألا يُقرأ كقدرة)

| الادعاء الشائع | الواقع |
| --- | --- |
| «الوكيل يقرأ الكود» | لا يوجد أي مسار قراءة ملفات |
| «الوكيل يشخّص الأعطال البرمجية» | يشخّص **أعطال تنفيذ الوكلاء** من telemetry |
| «الوكيل يقترح diff» | يقترح **قالب نصي** حسب العائلة، بلا diff |
| «الوكيل يتحقق من إصلاحه» | لا يشغّل اختباراً ولا يقرأ ملفاً |

---

## 9. الخلاصة

المنظومة **صلبة في الحماية**، **فارغة في الوصول للكود**. المرحلة الأولى تضيف الطبقة الغائبة الوحيدة: **قراءة الملفات — للقراءة فقط، عبر البوابة، بتدقيق كامل.**
