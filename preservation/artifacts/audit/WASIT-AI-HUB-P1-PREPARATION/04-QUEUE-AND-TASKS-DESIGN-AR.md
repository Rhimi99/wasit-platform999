# 04 — تصميم الطابور والمهام غير المتزامنة

---

## 1. لماذا الطابور شرط لا تحسين

| الحقيقة | الرقم/الدليل |
| --- | --- |
| التنفيذ اليوم متزامن داخل الطلب | `agents.ts:625` |
| عرض فيديو 40 ثانية في الاختبار | ~252 ثانية لمجموعة 7 اختبارات، والمهمة الواحدة دقائق |
| لا إلغاء ممكن بلا طابور | لا `cancel` في `agents.ts`/`routes.ts` |
| مهلة الطلب الافتراضية للمزوّد | `AI_REQUEST_TIMEOUT_MS=30s` |

**النتيجة:** أي محادثة تنفّذ فيديو بشكل متزامن = طلب معلّق + تجربة مكسورة + استحالة إيقاف.

---

## 2. القرار: `agent_tasks` هي الطابور

**لا جدول طابور جديد.** الأسباب:

| السبب | التفصيل |
| --- | --- |
| المهمة موجودة أصلاً بحالة `queued` | لا تكرار للحالة |
| `dedupeKey` فريد | يمنع الازدواج |
| `agent_metrics`/`audit` مرتبطة بالمهمة | لو كان الطابور منفصلاً سنكرر الربط |
| المشرف (`supervisor`) يراقب `agent_tasks` | لا نكسر مراقبته |

**الإضافات:** `available_at`, `lease_owner`, `lease_expires_at`, `heartbeat_at`, `cancel_requested_at` (انظر `02 §2.5`).

---

## 3. الالتقاط (Claim)

```sql
UPDATE agent_tasks
   SET status = 'running',
       lease_owner = $workerId,
       lease_expires_at = now() + ($leaseSeconds::int * interval '1 second'),
       heartbeat_at = now(),
       started_at = coalesce(started_at, now()),
       attempts = attempts + 1
 WHERE id = (
   SELECT id FROM agent_tasks
    WHERE status = 'queued'
      AND available_at <= now()
      AND (lease_expires_at IS NULL OR lease_expires_at < now())
    ORDER BY priority DESC, available_at ASC, created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
 )
RETURNING id, agent_key, requested_by, input, conversation_id, attempts, max_attempts;
```

**مطابق للنمط المُنفَّذ فعلاً** في `modules/ai/scheduling.ts:256-281` (نفس `FOR UPDATE SKIP LOCKED` + lease).
**الفائدة:** عدة عمليات/حاويات تتقاسم العمل بلا تكرار.

---

## 4. دورة حياة التنفيذ

```mermaid
stateDiagram-v2
  [*] --> queued: إنشاء
  queued --> awaiting_approval: يتطلب موافقة
  awaiting_approval --> queued: موافقة
  awaiting_approval --> rejected: رفض
  queued --> running: claim
  queued --> cancelled: إلغاء قبل البدء
  running --> succeeded: نجاح
  running --> failed: فشل نهائي
  running --> queued: فشل قابل للإعادة (backoff)
  running --> cancelled: إيقاف تعاوني
  running --> queued: lease انتهى (استعادة)
  succeeded --> [*]
  failed --> [*]
  rejected --> [*]
  cancelled --> [*]
```

### 4.1 من يفحص الإلغاء؟

| الحالة | السلوك |
| --- | --- |
| `queued` | `UPDATE ... SET status='cancelled' WHERE status='queued'` → فوري |
| `awaiting_approval` | يُلغى الطلب فوراً |
| `running` | `cancel_requested_at=now()` ← **المنفّذ يفحص بين المراحل** |
| `succeeded/failed` | 409 `TASK_TERMINAL` |

**نقاط الفحص (checkpoints):**
1. قبل بناء سياق التشغيل.
2. بعد قراءة البيانات وقبل التوليد/العرض.
3. قبل كتابة النتيجة.
4. بين مراحل الفيديو (سكربت → ستوري بورد → عرض).

**ما لا يمكن إيقافه:** عملية `ffmpeg` جارية. تُعلَّم «إيقاف بعد المرحلة» وتُنهى عند الخروج.

---

## 5. Lease والاستعادة

| البند | القيمة | لماذا |
| --- | --- | --- |
| `leaseSeconds` | 120 | أطول من أطول خطوة قصيرة |
| `heartbeat` | كل 30 ثانية أثناء التشغيل | يمنع سرقة مهمة حيّة |
| كشف الميت | `lease_expires_at < now()` و`heartbeat` قديم | عامل انهار |
| الاستعادة | إعادة إلى `queued` مع `available_at = now() + backoff` | لا فقدان |
| حد المحاولات | `max_attempts` القائم (افتراضي 3) | يمنع الحلقات |
| بعد الحد | `failed` + `last_error_code='LEASE_EXPIRED'` | لا حلقة لا نهائية |

```sql
-- watchdog دوري
UPDATE agent_tasks
   SET status='queued',
       lease_owner=NULL,
       lease_expires_at=NULL,
       available_at=now() + (attempts * interval '30 seconds'),
       last_error_code='LEASE_EXPIRED'
 WHERE status='running'
   AND lease_expires_at < now() - interval '60 seconds'
   AND attempts < max_attempts;
```

**عند الإقلاع:** نفس الاستعلام مرة واحدة (لا انتظار watchdog).
**قاعدة:** لا إعادة تشغيل تلقائية لمهمة `attempts >= max_attempts`.

---

## 6. الإعادة والـBackoff

| نوع الفشل | قابل للإعادة؟ | التأخير |
| --- | --- | --- |
| `TIMEOUT` | ✅ | 30s × attempts |
| `PROVIDER_UNAVAILABLE` | ✅ | 60s × attempts |
| `RATE_LIMITED` | ✅ | حسب `Retry-After` |
| `INSUFFICIENT_STOCK` / `PRODUCT_IMAGE_REQUIRED` / `VALIDATION` | ⛔ | — |
| `FORBIDDEN` / `PLATFORM_SCOPE_REQUIRED` | ⛔ | — |
| `AGENT_SCOPE_VIOLATION` | ⛔ | — (أمني) |
| `KILL_SWITCH` | ⛔ | — |
| `UNKNOWN` | ✅ مرة واحدة | 30s |

**مصدر التصنيف:** `failureCodeOf(err)` القائم + جدول جديد `RETRYABLE_CODES`.

---

## 7. الاستخراج من `createAgentTask`

**الوضع الحالي:** كتلة التنفيذ (بناء السياق + `withAgentRunContext/Budget` + `executeAgentTask` + الكتابة + التدقيق + المقاييس) مضمّنة داخل `createAgentTask` (`agents.ts:625-760`).

**المطلوب (إعادة هيكلة محافظة على السلوك):**

```ts
// agents.ts — يُصدَّر للعامل
export async function executeStoredTask(
  db: DB,
  taskId: string,
  opts: { workerId: string; signal?: AbortSignal },
): Promise<TaskTerminalWrite>
```

| الخطوة | التفصيل |
| --- | --- |
| 1 | اقرأ المهمة + تحقق `status='running'` وملكية الـlease |
| 2 | `requesterRoles = rolesOfUser(db, requestedBy)` |
| 3 | `buildRunContext(db, taskRow, roles)` — يُصدَّر (خاص حالياً، `agents.ts:323`) |
| 4 | `withAgentRunContext` + `withAgentRunBudget` + `executeAgentTask` |
| 5 | اكتب النتيجة/الفشل + `latencyMs` + `cost` |
| 6 | `writeAudit` + `recordOutcomeSafely` + `recordMetricSafely` |

**سلوك `createAgentTask` بعد التعديل:**

| الوضع | المسار |
| --- | --- |
| `AI_HUB_QUEUE_ENABLED=false` (افتراضي) | يبقى متزامناً كما اليوم حرفياً |
| `true` + المهمة من محادثة | ينشئ `queued` ويعيد `202` |
| `true` + المهمة من مسار قديم | يبقى متزامناً (لا كسر للعملاء) |

**ضمان:** صفر تغيير سلوكي عندما تكون الراية مطفأة — يُثبت باختبارات قائمة.

---

## 8. التزامن والعدالة

| البند | التصميم |
| --- | --- |
| تزامن العامل | `AI_HUB_WORKER_CONCURRENCY` (افتراضي 2) |
| مهمة واحدة لكل محادثة | فهرس فريد جزئي `(conversation_id) where status in ('queued','running','awaiting_approval')` |
| أولوية | `priority` القائم (DESC) |
| إنصاف المستخدمين | لا يهم — حد المهام النشطة لكل مستخدم قائم |
| حد عالمي | عدد المهام `running` ≤ `AI_HUB_MAX_RUNNING` |

**منع التزاحم على محادثة واحدة:** المهمة الثانية تُرفض 409 `CONVERSATION_BUSY` (نفس فكرة `agents.ts:474`).

---

## 9. الإشعار والنتيجة

| الحدث | الأثر |
| --- | --- |
| `queued` | لا إشعار |
| `running` | لا إشعار (الواجهة تستعلم) |
| `awaiting_approval` | إشعار للإدارة |
| `succeeded` | رسالة `RESULT` + إشعار للمستخدم |
| `failed` | رسالة `ERROR` + إشعار |
| `cancelled` | رسالة `SYSTEM_EVENT` قصيرة + حدث `TASK_CANCELLED` |

**الإشعار لا يحمل محتوى النتيجة** — يحمل رابطاً للمحادثة.

---

## 10. المراقبة

| المقياس | النوع | التنبيه |
| --- | --- | --- |
| `ai_hub_queue_depth` | gauge | > 50 لمدة 5 د |
| `ai_hub_queue_oldest_seconds` | gauge | > 300 |
| `ai_hub_task_duration_seconds` | histogram | p95 > 300 |
| `ai_hub_task_failures_total{code}` | counter | معدل > 10%/5د |
| `ai_hub_lease_reclaims_total` | counter | > 5/دقيقة |
| `ai_hub_cancellations_total` | counter | — |
| `ai_hub_queue_saturated` | boolean | true |

**التكامل:** `observability/metrics.ts` القائم (`wasit_*`) + تنبيهات `alerts.ts`.

**السجلات:** سطر JSON لكل مهمة: `{taskId, agentKey, conversationId, attempt, durationMs, outcome, traceId}` — بلا محتوى رسائل.

---

## 11. معايير القبول

1. إنشاء مهمة فيديو من محادثة يعيد `202` في < 500ms.
2. عاملان لا ينفّذان نفس المهمة (اختبار تزامن).
3. عامل ينهار → المهمة تُستعاد بعد ≤ 180 ثانية.
4. `max_attempts` يمنع الحلقة اللانهائية.
5. إلغاء `queued` فوري (< 1 ث).
6. إلغاء `running` يصل `cancelled` ≤ 5 ث بعد نقطة الفحص.
7. الراية مطفأة → سلوك مطابق تماماً لليوم.
8. مهمة ثانية على نفس المحادثة تُرفض 409.
9. لا مهمة تُنفّذ بعد انتهاء صلاحية الموافقة (إن فُعّل D16).
