# 04 — تدقيق الوكلاء وAI HUB

**النطاق:** `modules/ai` (30 ملفاً، 16,937 سطراً) + `lib/ai` (11 ملفاً، 6,852 سطراً) + واجهة AI.

---

## 1. جرد الوكلاء العشرين

| # | الوكيل | الطبقة | النطاق | موافقة بشرية | قابل للتنفيذ |
| --- | --- | --- | --- | --- | --- |
| 1 | `sales-agent` | CORE_SPECIALIST | own | ✅ | ✅ |
| 2 | `marketing-agent` | CORE_SPECIALIST | — | ❌ | ✅ |
| 3 | `ads-agent` | CORE_SPECIALIST | — | ✅ | ✅ |
| 4 | `product-agent` | CORE_SPECIALIST | — | ❌ | ✅ |
| 5 | `support-agent` | CORE_SPECIALIST | own | ❌ | ✅ |
| 6 | `analytics-agent` | CORE_SPECIALIST | platform | ❌ | ✅ |
| 7 | `market-research-agent` | CORE_SPECIALIST | platform | ❌ | ✅ |
| 8 | `b2b-agent` | CORE_SPECIALIST | — | ✅ | ✅ |
| 9 | `risk-agent` | CORE_SPECIALIST | — | ✅ | ✅ |
| 10 | `dispute-assistant` | CORE_SPECIALIST | — | ✅ | ✅ |
| 11 | `development-agent` | CORE_SPECIALIST | — | ❌ | ✅ |
| 12 | `marketing-video-agent` | CORE_SPECIALIST | own | ✅ | ✅ |
| 13 | `finance-agent` | SUPPORTING | — | ❌ | ✅ |
| 14 | `payment-settlement-agent` | SUPPORTING | — | ✅ | ✅ |
| 15 | `compliance-agent` | SUPPORTING | — | ✅ | ✅ |
| 16 | `supplier-agent` | SUPPORTING | — | ❌ | ✅ |
| 17 | `merchant-agent` | SUPPORTING | — | ❌ | ✅ |
| 18 | `customer-intelligence-agent` | SUPPORTING | own | ❌ | ✅ |
| 19 | `operations-agent` | SUPPORTING | — | ❌ | ✅ |
| 20 | `outreach-acquisition-agent` | SUPPORTING | — | ✅ | ✅ |

**إضافة:** `copilot` (منسّق، `executable:false`, `isCopilot:true`) و`supervisor` (رقابة، `isSupervisor:true`, `executable:false`).

**تطابق العقود:** 20 مفتاحاً في الكتالوج ⟷ 20 عقد نطاق — **تطابق 1:1، لا وكيل بلا عقد ولا عقد بلا وكيل**.

---

## 2. طبقات الحوكمة (بالترتيب الفعلي)

```
1. RBAC               → requirePermission(AI_USE / AI_MANAGE)
2. الكتالوج            → هل الوكيل موجود وقابل للتنفيذ؟
3. عقد النطاق          → allowedDomains / allowedTables / prohibitedDomains
4. موافقة بشرية        → requiresHumanApproval → awaiting_approval
5. Kill Switch        → ai_execution_switches (fail-closed)
6. الميزانية           → budgets يومية/شهرية + سقف لكل تشغيل
7. Tool Gateway       → 31 أداة مرتبطة، تحقّق هوية الوكيل لكل استدعاء
8. Agent Data Scope   → Proxy على db يمنع أي جدول خارج النطاق
9. Audit + Metrics    → كل تشغيل مُدقَّق ومُقاس
```

| الطبقة | الملف | ملاحظة |
| --- | --- | --- |
| Kill Switch | `lib/ai/execution-switch.ts` + `kill-switch.ts` | مخزن DB، بلا كاش، fail-closed |
| Gateway | `lib/ai/tool-gateway.ts` (510) | يرفض أي أداة غير مرتبطة |
| Scope | `modules/ai/agent-scope.ts` (609) | `assertTableAccess` + `withAgentDataScope` |
| Budget | `lib/ai/cost-control.ts`, `spend-limits.ts` | سقف GLOBAL يومي/شهري (AD-062) |

---

## 3. الأدوات: ما يستطيع الوكلاء فعله فعلاً

| الفحص | النتيجة |
| --- | --- |
| الأدوات المرتبطة | **31** |
| نوعها | **`ToolEffect = 'read'`** لكل أداة |
| أدوات كتابة | `outreach.persist_drafts/prospects/record_outcome/refer` + `report.generate` + `messaging.draft_outreach` — كلها على جداول الوكيل الخاصة، لا بيانات أعمال |
| `finance.payout` / `payment.settle` / `finance.refund` / `commission.change` | **معلنة في الكتالوج، غير مرتبطة في السجل ⇒ خاملة** |
| الجداول المحظورة عالمياً | `sessions`, `password_reset_tokens`, `mfa_challenges`, `authenticator_apps`, `ai_providers`, `ai_requests`, `transaction_ledger`, `commission_policies`, `audit_logs`, `alert_events` … |

### 3.1 هل يستطيع وكيل مالي تنفيذ أموال؟

**لا.**
`finance-agent` و`payment-settlement-agent` يعلنان `finance.payout`/`payment.settle` كـ**إجراءات تتطلب موافقة** (`approvalActions`)، لكن لا يوجد handler مرتبط بهما في `tool-registry.ts`، و`invokeTool` يرفض المعرفات غير المرتبطة.
⇒ **الوكيل المالي يُحلّل ويقترح؛ لا يحرّك مالاً.** مطابق لقاعدة المالك.

---

## 4. Copilot

| البند | القيمة |
| --- | --- |
| الموقع | `modules/ai/copilot/` (6 ملفات) |
| التركيب | `/api/admin/ai/copilot` عبر `admin/ai-routes.ts:369` |
| الحارس | `adminAiRoutes.use('*', requireAuth, requirePermission(AI_MANAGE, ADMIN_AI))` |
| الحد | `MAX_COPILOT_STEPS = 6` |
| الذاكرة | **ممنوعة** (`memory.ts:230` يرمي 403 للـCopilot والـSupervisor) |
| الصلاحية | لا يمنح نفسه صلاحية؛ يخطّط بأدوار الطالب |

---

## 5. Supervisor

| البند | القيمة |
| --- | --- |
| الموقع | `modules/ai/supervisor.ts` (555) + `supervisor-policy.ts` |
| المسارات | `GET /api/admin/ai/supervisor/overview` · `POST /runs/:runId/contain` |
| الطبيعة | طبقة رقابة **منفصلة** — تراقب ولا تنفّذ |
| الاحتواء | إجراء إداري صريح، لا قرار وكيل |
| الذاكرة | ممنوعة |

---

## 6. الذاكرة والتصعيد والجدولة

| المكوّن | الوظيفة | العزل |
| --- | --- | --- |
| `memory.ts` (1,004) | ملاحظات تشغيلية قصيرة لكل وكيل/مالك | هيكلي: `agentKey + ownerId` |
| `escalations.ts` (920) | تصعيد بشري عند تجاوز الحدود | مربوط بالمهمة |
| `scheduling.ts` (522) | مهام مجدولة | مرتبطة بالمستخدم |
| `dispatcher.ts` (924) | تنفيذ خطوة مخططة عبر نظام المهام القائم | لا مسار تنفيذ ثانٍ |
| `planner.ts` (507) | تخطيط الخطوات | لا يفوّض لوكيل محظور |

---

## 7. AI HUB — الحالة الفعلية

| الفحص | النتيجة |
| --- | --- |
| مسار `/hub` أو `/api/hub` | **لا شيء** |
| مكوّن/صفحة AI Hub في `web/src` | **لا شيء** |
| جدول محادثات (`conversations`, `messages`) | **لا شيء** |
| رايات `AI_HUB_*` في `env.ts` | **لا شيء** |
| ذكر في `docs/*.md` | **لا شيء** |
| التصميم | **7 مجلدات** في `/workspace/audit` (~600KB) بتاريخ 12-08 |

**الحكم:** AI HUB **تصميم معتمد بلا تنفيذ** (APPROVED-IN-PROGRESS). التقارير تصرّح بذلك («لا كود · لا migration · لا commit») — **لا ادعاء اكتمال كاذب**.

### 7.1 خطر السطحين

يوجد اليوم سطح AI عامل: `DashboardAIPage` (في `DashboardBusinessPages.tsx`) يستدعي `aiStatus/aiMyBudget/aiModels/aiActivity/aiRun/aiAgents…`.
⇒ عند بناء AI HUB يجب أن يكون **استبدالاً/تطويراً** لهذا السطح، لا واجهة ثانية موازية (وإلا: DUPLICATE وظيفي).

---

## 8. النتائج

| # | النتيجة | التصنيف | الأولوية |
| --- | --- | --- | --- |
| AI-1 | 20 وكيلاً + Copilot + Supervisor، عقود نطاق مطابقة 20/20 | CORE | — |
| AI-2 | كل الأدوات المرتبطة `read`؛ الأدوات المالية غير مرتبطة ⇒ لا تنفيذ أموال | CORE | — |
| AI-3 | جدولا محادثات/واجهة موحدة غير موجودين ⇒ AI HUB غائب | INCOMPLETE | P1 |
| AI-4 | تعليق قديم في `catalogue.ts:169-173` يقول إن الوكلاء 12–20 بلا منفّذ، وكلهم `executable:true` | CONFLICT (توثيقي) | P3 |
| AI-5 | كتالوج يعلن أدوات غير مرتبطة (`finance.payout` …) — صحيح أمنياً لكنه مضلّل للمستخدم | RISK (طَفيف) | P3 |
| AI-6 | `development-agent` تشخيص قراءة فقط، لا «تطوير وصيانة المنصة» كما في الرؤية | INCOMPLETE | P2 |
| AI-7 | `agent-implementations.ts` 3,033 سطراً | ORPHANED (صيانة) | P3 |
| AI-8 | ذاكرة الوكيل لا تحفظ محادثات — لا بديل جزئي عن AI HUB | UNVERIFIED (تصميم) | P3 |

---

## 9. الحكم

| السؤال | الجواب |
| --- | --- |
| هل الوكلاء متخصصون ومحدودون؟ | **نعم** — عقود + جداول + أدوات + ميزانية |
| هل يوجد تداخل مسؤوليات؟ | **محدود**: marketing ⟷ marketing-video (موثّق: الفيديو مملوك لوكيل الفيديو) |
| هل يوجد وكيل بلا وظيفة فعلية؟ | **لا** — 20/20 منفّذون |
| هل توجد استقلالية تتعارض مع الحوكمة؟ | **لا** — لا وكيل يمنح صلاحية أو يحرّك مالاً أو يقرأ تدقيقاً |
| هل AI HUB جاهز؟ | **لا** — تصميم فقط، بلا كود ولا رايات |
