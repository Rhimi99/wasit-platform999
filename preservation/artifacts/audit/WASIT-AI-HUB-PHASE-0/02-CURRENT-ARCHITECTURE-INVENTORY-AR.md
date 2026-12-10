# 02 — جرد البنية الحالية

**منهج:** قراءة كود فقط. كل رقم مأخوذ من الملف المذكور بجانبه. لا افتراض.

---

## 1. خريطة الطبقات

```
packages/server/src
├── modules/ai/                    ← طبقة الوكلاء (التنفيذ)
│   ├── catalogue.ts        1343   ← 21 تعريفاً (12 أساسي + 8 مساند + مشرف)
│   ├── agents.ts           1198   ← دورة حياة المهمة + بوابة الصلاحيات
│   ├── agent-implementations 3033 ← 20 منفّذاً حقيقياً
│   ├── agent-scope.ts       609   ← عقود نطاق البيانات + Proxy الحرس
│   ├── routes.ts            511   ← 28 مساراً تحت /api/ai
│   ├── memory.ts           1004   ← ذاكرة الوكيل (owner+agent)
│   ├── supervisor.ts        555   ← دورة إشراف + احتواء
│   ├── planner.ts           421   ← تخطيط خطوات (لا تنفيذ)
│   ├── dispatcher.ts        924   ← إرسال الخطوات + الطوابير
│   ├── metrics.ts          1132   ← مقاييس التشغيل
│   ├── agent-metrics.ts     644   ← سجل نتائج append-only
│   ├── scheduling.ts        522   ← مهام دورية
│   ├── escalations.ts       920   ← تصعيد
│   └── copilot/            1242   ← تنسيق إداري (intent/planner/service)
├── lib/ai/                        ← الطبقة المشتركة
│   ├── tool-gateway.ts      510   ← البوابة الوحيدة لتنفيذ أي أداة
│   ├── tool-registry.ts     588   ← 40 أداة مسجّلة + 13 معلنة غير مربوطة
│   ├── tool-handlers.ts     867   ← منفّذو أدوات القراءة
│   ├── runtime.ts           508   ← تشغيل ميزة AI + تكلفة
│   ├── provider.ts          227   ← local-heuristic / openai / anthropic / noop
│   ├── provider-config.ts   860   ← مزوّدون من DB مع تشفير أسرار
│   ├── llm/                1156   ← طبقة الصياغة: sanitize + grounding + schema
│   ├── execution-switch.ts  414   ← Kill Switch (عام + لكل وكيل)
│   ├── spend-limits.ts      824   ← حدود الإنفاق
│   └── cost-control.ts            ← ميزانيات لكل مستخدم/فترة
├── db/schema/agents.ts            ← agent_registry, agent_tasks, agent_metrics, agent_memory
├── db/schema/agent_runs.ts        ← agent_runs, agent_run_steps
└── modules/{media,messaging,notifications}  ← أصول، رسائل بشرية، إشعارات
```

---

## 2. الجرد التفصيلي

### 2.1 كتالوج الوكلاء

| البند | الحالة | الملف |
| --- | --- | --- |
| 20 وكيلاً + Copilot + Supervisor | ✅ موجود | `catalogue.ts` |
| تصنيف بالطبقة (tier) | ✅ | `CORE_SPECIALIST` / `SUPPORTING` / `GOVERNANCE` |
| مهمة/قدرات/مهام/حدود لكل وكيل | ✅ | حقول `mission/capabilities/taskTypes/limits` |
| `executable` صادق | ✅ 20/20 | لكن **تعليق الرأس قديم** (يقول 11 فقط) |
| تصفية بالدور عند العرض | ❌ | `listAgents(db)` بلا معامل دور |
| وصف عربي لكل وكيل | ✅ | `nameAr` (لا `descriptionAr`) |

### 2.2 التنفيذ

| البند | الحالة | الدليل |
| --- | --- | --- |
| 20 منفّذاً | ✅ | `agent-implementations.ts:331-3011` |
| كل تنفيذ عبر البوابة | ✅ | `executors.ts:56` → `invokeTool('agent.<key>.run')` |
| بيانات حقيقية من DB | ✅ | استعلامات Drizzle داخل نطاق الوكيل |
| تنفيذ متزامن | ⚠️ | `agents.ts:625` داخل الطلب |
| إلغاء مهمة | ❌ | لا `cancel` لـ`agent_tasks` |
| مرفقات كمُدخل | ⚠️ | بعض الوكلاء يقرأ `media_assets`/`product_images`؛ لا `attachmentId` في المهمة |
| كتابة/تعديل بيانات تجارية | ❌ | كل العقود `readOnly: true` |

### 2.3 الأدوات

| البند | العدد |
| --- | --- |
| أدوات قراءة مسجّلة | 20 (كلها `effect: 'read'`) |
| أدوات تنفيذ وكيل | 20 (`agent.<key>.run`) |
| إجمالي المسجّل | 40 |
| معلنة غير مربوطة (inert) | 13 |
| أدوات كتابة | **0** |

الأدوات غير المربوطة: `platform.read_catalog`, `report.generate`, `finance.read_ledger`, `payments.read_settlements`, `operations.read_health`, وكل `outreach.*` (8).

**أثر مباشر:** `outreach-acquisition-agent` يعلن 9 أدوات، **صفر منها مربوط**. أي أنه يعمل بمنفّذه فقط دون أي أداة تصريف معلنة.

### 2.4 الحوكمة

| الضابط | الحالة | الملف |
| --- | --- | --- |
| Tool Gateway (10 فحوص) | ✅ | `tool-gateway.ts:266` |
| حرس الجداول لكل استعلام | ✅ | `agent-scope.ts:558` |
| منع SQL الخام | ✅ | نفس الملف، السطر 593 |
| Kill Switch عام/لكل وكيل | ✅ | `execution-switch.ts` |
| حدود معدل AI | ✅ 8 فئات | `lib/env.ts:288-323` |
| حدود إنفاق | ✅ 3 نطاقات × 2 فترة | `spend-limits.ts` |
| موافقة بشرية | ✅ 9 وكلاء + 16 إجراءً | `catalogue.ts:SENSITIVE_ACTIONS` |
| تدقيق | ✅ 74 إجراءً `AI.*` | `lib/audit` |
| RBAC على المسارات | ✅ | `routes.ts` كل مسار بـ`requirePermission` |

### 2.5 LLM

| البند | الحالة |
| --- | --- |
| طبقة صياغة مُحكمة (sanitize/fence/grounding/schema) | ✅ `lib/ai/llm/*` |
| مزوّدون | ✅ 4 (local-heuristic, noop, OpenAI, Anthropic) |
| اختيار المزوّد | DB (`ai_providers`) + env |
| **مزوّد فعّال في الـDemo** | `local-heuristic` فقط |
| OpenAI/Anthropic | معطّلان، بلا مفتاح، `last_test_status=NEVER` |
| وكلاء يستخدمون التوليد | **3** (sales, product, support) |
| Copilot يستخدم التوليد | ✅ اختياري (planner) |
| NLU عام للـ17 الباقين | ❌ |

### 2.6 المحادثة — **غير موجودة**

| المطلوب | الحالة |
| --- | --- |
| جدول `conversations` | ❌ لا يوجد في `db/schema/*` |
| جدول `conversation_messages` | ❌ |
| `conversationId` في `agent_tasks` | ❌ |
| مسار محادثة | ❌ (28 مساراً كلها مهام/ذاكرة/أدوات) |
| صفحة محادثة | ❌ |
| `threads`/`messages` | ✅ لكن **بشرية** (مشتري↔بائع)، بلا وكيل |
| `agent_memory` | ✅ لكن بمفتاح (owner, agent) لا (conversation) |

### 2.7 الواجهة

| المسار | المكوّن | الطبيعة |
| --- | --- | --- |
| `/dashboard/ai` | `DashboardAIPage` | نماذج + أزرار تشغيل (switch ثابت) |
| `/dashboard/video-studio` | `DashboardVideoStudioPage` | استوديو مستقل |
| `/dashboard/agent-video` | `DashboardAgentVideoPage` | مشغّل وكيل الفيديو |
| `/admin/ai` | `AdminAiPage` + `CopilotPanel` | إداري |
| `/dashboard/messages` | `DashboardMessagesPage` | رسائل بشرية |

**لا يوجد أي مكوّن محادثة AI.**

---

## 3. التصنيف: يُعاد استخدامه / يُطوَّر / يُعاد تصميمه / لا يُمسّ

### ✅ يُعاد استخدامه كما هو (90% من القيمة)

| المكوّن | لماذا |
| --- | --- |
| `tool-gateway.ts` | عقد التنفيذ الوحيد؛ المحادثة تستدعيه ولا تستبدله |
| `agent-scope.ts` + Proxy | عزل البيانات مُثبت |
| `agent-implementations.ts` | 20 منفّذاً جاهزاً |
| `execution-switch.ts` | Kill Switch جاهز |
| `spend-limits` / `cost-control` | جاهزة |
| `lib/ai/llm/*` | صياغة آمنة مع grounding |
| `memory.ts` | أساس ذاكرة الوكيل |
| `audit` | 74 إجراءً جاهزاً |
| `catalogue.ts` | مصدر الحقيقة للتعريفات |
| `agent_runs`/`planner`/`dispatcher` | أساس التنسيق متعدد الخطوات |

### 🔧 يُطوَّر (إضافات مركّزة)

| المكوّن | التطوير |
| --- | --- |
| `agents.ts` | `conversationId` + إلغاء + تنفيذ غير متزامن |
| `listAgents` | تصفية بالدور + وصف عربي |
| `agent-scope.ts` | عقود تفويض (`canDelegate` + allow-list) |
| `memory.ts` | نطاق محادثة إضافي |
| `tool-registry` | ربط `report.generate` (مخرج حقيقي) |
| `catalogue.ts` | تصحيح التعليق القديم |

### 🔁 يُعاد تصميمه

| المكوّن | لماذا |
| --- | --- |
| `DashboardAIPage` | من «نماذج» إلى «مركز محادثة» |
| `DashboardVideoStudioPage` | يصبح خدمة داخل المحادثة، لا صفحة منافسة |
| `copilot` | من إداري فقط إلى موجّه اختصاص للمستخدم (اقتراح، لا تنفيذ) |

### ⛔ لا يُمسّ

- منطق الأموال (`payments`, `settlements`, `transaction_ledger`).
- `shared/rbac.ts` إلا بإذن صريح.
- `applySettlementConfirmed` وأي كاتب لـ`SETTLED`.
- Alembic/Drizzle migrations القائمة (إضافة فقط).
- تعريفات الوكلاء العشرين (لا حذف، لا دمج).

---

## 4. التبعيات بين المكوّنات

```
UI ──► /api/ai/* ──► agents.ts ──► executors.ts ──► invokeTool ──► gateway
                                                                    │
                                          ┌─────────────────────────┼───────────────┐
                                          ▼                         ▼               ▼
                                   execution-switch          agent-scope proxy   spend/cost
                                          │                         │               │
                                          └──────────► agent-implementations ◄──────┘
                                                              │
                                                              ▼
                                                        PostgreSQL (scoped)
```

**خلاصة:** لا يمكن لأي مكوّن جديد تجاوز البوابة. أي تصميم محادثة يجب أن يمرّ عبرها، وهذا مكسب يجب الحفاظ عليه.

---

## 5. تناقضات موثّقة (تحتاج تصحيحاً لاحقاً، لا الآن)

| # | التناقض | الملف |
| --- | --- | --- |
| C1 | رأس الكتالوج يقول 11 منفّذاً؛ الواقع 20 | `catalogue.ts:1-30` |
| C2 | AGENTS.md يقول 11 وكيلاً؛ الواقع 21 | `AGENTS.md` |
| C3 | `DashboardAIPage` تعالج 11 وكيلاً فقط في `agentInputFor`، والباقي `{action:'analyze'}` | `DashboardBusinessPages.tsx:498-520` |
| C4 | 13 أداة معلنة غير مربوطة تُوحي بقدرات غير موجودة | `tool-registry.ts` |
