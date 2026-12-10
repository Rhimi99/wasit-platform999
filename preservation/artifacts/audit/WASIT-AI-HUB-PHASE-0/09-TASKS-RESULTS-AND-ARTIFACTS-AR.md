# 09 — المهام والنتائج والآثار

---

## 1. نموذج المهمة الحالي

### 1.1 `agent_tasks` — الحقول الفعلية

| الحقل | الاستخدام |
| --- | --- |
| `id`, `agentKey`, `requestedBy` | الهوية |
| `taskType` | تصنيف (غالباً غير مستخدم) |
| `input` (jsonb) | مدخلات حرة |
| `status` | `queued`/`running`/`awaiting_approval`/`succeeded`/`failed`/`rejected`/`approved` |
| `result`, `error` (jsonb) | المخرج |
| `requiresApproval`, `approvalAction`, `approvedBy/At`, `rejectionReason` | الموافقة |
| `dedupeKey`, `correlationId`, `triggeredBy`, `priority`, `attempts/maxAttempts` | التشغيل |
| `tokensInput/Output`, `cost`, `model`, `latencyMs` | التكلفة |
| `startedAt`, `completedAt`, `errorAt`, `createdAt` | الزمن |

### 1.2 ما ينقص

| الناقص | الأثر |
| --- | --- |
| `conversationId` | لا ربط بمحادثة |
| `parentTaskId` | لا سلسلة تعديل/تعاون |
| `cancelRequested` / `cancelledAt` | لا إيقاف |
| `artifactIds` | الآثار منفصلة |
| `verification` | لا سجل لما فُحص |

---

## 2. دورة حياة المهمة المقترحة

```
                ┌──────────────┐
   إنشاء ──────►│   QUEUED     │
                └──────┬───────┘
                       │ (موافقة مطلوبة؟)
             ┌─────────┴──────────┐
             ▼                    ▼
     ┌───────────────┐    ┌──────────────┐
     │AWAITING_APPROVAL│──►│   RUNNING    │
     └───────┬───────┘    └──┬────┬──────┘
             │ رفض            │    │ إيقاف
             ▼                ▼    ▼
        ┌─────────┐    ┌──────────┐ ┌───────────┐
        │REJECTED │    │VERIFYING │ │ CANCELLED │
        └─────────┘    └────┬─────┘ └───────────┘
                            │
                 ┌──────────┴──────────┐
                 ▼                     ▼
          ┌────────────┐        ┌─────────────┐
          │ SUCCEEDED  │        │ UNVERIFIED  │
          └────────────┘        └─────────────┘
                       فشل ─► FAILED
```

### 2.1 الحالة الثامنة: `UNVERIFIED`

**تعريف:** نُفّذت المهمة وأنتجت مخرجاً، لكن **لم يُتحقق** من صحته (لا فحص بصمات، لا فحص بكسلات، لا مقارنة).

**لماذا؟** لأن عرض «مكتملة» بلا تحقق يخالف شرطك الصريح: «لا تعرض المهمة مكتملة قبل تحقق النتيجة فعلياً».

**أمثلة تحقق موجودة اليوم:**
- فيديو: `image.hash_match` + `image.frame_presence` (P2).
- تحليل منتج: وجود صف المنتج + اكتمال الحقول.

**ما يحتاج تحققاً جديداً:** تقارير (وجود صف/رقم مصدر)، جداول (عدد صفوف > 0)، مهام بلا مخرج مادي (لا تحتاج — تُصنَّف `SUCCEEDED` بنتيجة تحليلية مع `verification: not_applicable`).

---

## 3. أنواع المخرجات

| النوع | التمثيل | العرض | التنزيل |
| --- | --- | --- | --- |
| رد نصي | `content.text` | فقرة | — |
| خطة مقترحة | `content.plan` (JSON) | خطوات + موافقة | JSON |
| تقرير | `artifact` (JSON/HTML) | بطاقة + ملخص | ✅ |
| جدول | `artifact` (JSON rows) | جدول قابل للفرز | CSV |
| ملف | `artifact` (storage) | رابط داخلي | ✅ |
| فيديو | `artifact` (MP4) | مشغّل + معاينة | ✅ |
| توصية | `content.recommendation` | نص + سبب | — |
| نتيجة عملية | `content.result` | حسب النوع | حسب النوع |

**قاعدة:** كل مخرج يحمل `source` (جدول/فترة) و`generatedAt`.

---

## 4. كتالوج الآثار

```
agent_artifacts
├── id
├── task_id, conversation_id
├── kind: VIDEO | REPORT | TABLE | JSON | FILE
├── storage_ref        ← مسار داخلي (لا رابط عام)
├── mime, size_bytes, sha256
├── verification: { passed: bool, checks: [{name, ok, detail}] }
├── retention_until
└── created_at
```

**الوصول:** عبر مسار مُتحقَّق بالملكية (`GET /api/ai/tasks/:id/artifacts/:artifactId`)، لا عبر رابط مباشر.

---

## 5. الإشعارات

| الحدث | القناة | النص |
| --- | --- | --- |
| نتيجة جاهزة | `notifications` | «نتيجتك من وكيل X جاهزة» |
| بانتظار موافقة | `notifications` للإدارة | «مهمة تنتظر موافقتك» |
| فشل | `notifications` | «فشلت المهمة: السبب» |
| انتهاء مهلة | `notifications` | «لم تكتمل خلال المدة» |

**موجود:** `lib/notifications-service` + `createNotification` مستخدم في `agents.ts`.
**مطلوب:** قوالب مرتبطة بـ`conversationId` (رابط مباشر للمحادثة).

---

## 6. الموافقات

| البند | الحالة |
| --- | --- |
| `requiresHumanApproval` لكل وكيل | ✅ 9 وكلاء |
| `SENSITIVE_ACTIONS` (16 إجراءً) | ✅ |
| مسار approve/reject | ✅ `/api/ai/tasks/:id/approve|reject` (`AI_MANAGE`) |
| موافقة داخل المحادثة | ❌ — يحتاج واجهة |
| موافقة موروثة في A2A | ❌ — يحتاج سياسة (R7 في `06`) |
| انتهاء صلاحية الموافقة | ❌ — قرار D16 |

---

## 7. التعديل على النتيجة

| السيناريو | التصميم |
| --- | --- |
| «أعد الصياغة» | مهمة جديدة `parentTaskId` |
| «خفّض الميزانية» | مهمة جديدة بنفس المدخلات المعدّلة |
| «غيّر الأسلوب» | مهمة جديدة |
| «لا تعجبني النتيجة» | لا تعديل في المكان؛ نسخة جديدة |

**قاعدة:** النتائج **لا تُعدَّل بعد الإنشاء**. النسخة الجديدة تُسجَّل بـ`version`.

---

## 8. الإيقاف

| الحالة | السلوك |
| --- | --- |
| `queued` | حذف من الطابور فوراً |
| `awaiting_approval` | إلغاء الطلب |
| `running` | `cancel_requested=true`؛ المنفّذ يفحص بين المراحل |
| `running` داخل ffmpeg | «إيقاف بعد المرحلة الحالية» |
| `succeeded` | لا إيقاف؛ يمكن الأرشفة |

---

## 9. مقاييس الجودة

| المقياس | المصدر |
| --- | --- |
| زمن الاستجابة p50/p95 | `agent_tasks.latencyMs` |
| نسبة النجاح | `agent_metrics` (append-only) |
| نسبة التحقق | `artifacts.verification.passed` |
| نسبة الإيقاف | `cancelledAt` |
| تكلفة لكل مهمة | `agent_tasks.cost` |
| مهام بلا مخرج | `result is null` |

**موجود:** `metrics.ts` + `agent-metrics.ts` + `AI.METRICS_*`.
**مطلوب:** لوحة محادثات (عدد، نجاح، تكلفة، تحقق).

---

## 10. معايير القبول

1. مهمة بلا `conversationId` لا تُنشأ من المحادثة (إلزامي).
2. `SUCCEEDED` لا تُعرض قبل `verification.passed` أو `not_applicable`.
3. إيقاف مهمة `running` ينتهي بـ`CANCELLED` خلال ≤ 5 ثوانٍ بعد المرحلة الحالية.
4. كل مخرج له `sha256` و`source`.
5. لا رابط تحميل بلا تحقق ملكية.
6. إشعار واحد لكل انتقال نهائي (لا تكرار).
