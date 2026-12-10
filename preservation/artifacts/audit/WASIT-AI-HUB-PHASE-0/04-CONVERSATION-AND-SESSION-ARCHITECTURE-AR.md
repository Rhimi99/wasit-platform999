# 04 — معمارية المحادثة والجلسات

---

## 1. المكوّنات الاثنا عشر: ما هو موجود وما يجب بناؤه

| # | المكوّن | الحالة | الموجود | المطلوب |
| --- | --- | --- | --- | --- |
| 1 | Conversation Manager | ❌ | — | جدول + خدمة إنشاء/إغلاق/أرشفة |
| 2 | Session Manager | ⚠️ جزئي | `auth` جلسات المستخدم | ربط الجلسة بالمحادثة النشطة + استئناف |
| 3 | Message Manager | ❌ | `messages` للبشر فقط | جدول رسائل وكيل + أدوار + حالة |
| 4 | Attachment Manager | ⚠️ جزئي | `media_assets` + رفع الصور | ربط مرفق برسالة + تحقق + حد أقصى |
| 5 | Context Manager | ⚠️ جزئي | `agent_memory` (owner+agent) | سياق محادثة + تلخيص + نافذة |
| 6 | Agent Router | ⚠️ جزئي | اختيار صريح بـ`agentKey` | تحقق ملكية/صلاحية + توجيه + اقتراح |
| 7 | Execution Adapter | ✅ | `executors.ts` → `invokeTool` | غلاف يربط `conversationId` |
| 8 | Task Status Manager | ⚠️ | `agent_tasks.status` + polling | حالات سبع + بث + إلغاء |
| 9 | Conversation History | ❌ | `agent_tasks` فقط | قائمة/بحث/أرشفة |
| 10 | Result & Artifact Manager | ⚠️ | `media_assets`, `advice` JSON | كتالوج مخرجات موحّد + تنزيل |
| 11 | Notification Manager | ✅ | `lib/notifications-service` + `notifications` | قوالب محادثة + إشعار «نتيجتك جاهزة» |
| 12 | Audit Integration | ✅ | 74 إجراءً `AI.*` | إجراءات محادثة (`AI.CONVERSATION_*`) |

**الخلاصة:** 3 مكوّنات جاهزة، 5 جزئية، 4 غائبة. لا حاجة لإعادة بناء أي شيء قائم.

---

## 2. نموذج البيانات المقترح (تصميم فقط)

### 2.1 `conversations`

| العمود | النوع | ملاحظة |
| --- | --- | --- |
| `id` | varchar(36) PK | UUID |
| `owner_id` | varchar(36) | **صاحب المحادثة** — أساس العزل |
| `agent_key` | varchar(64) | وكيل واحد لكل محادثة (قاعدة صارمة) |
| `title` | varchar(200) | يُولَّد من أول رسالة |
| `status` | varchar(20) | `OPEN` / `ARCHIVED` / `CLOSED` |
| `last_message_at` | timestamptz | لترتيب القائمة |
| `context_summary` | jsonb | ملخص مُشتق (لا نصوص أسرار) |
| `created_at` / `updated_at` | timestamptz | — |

فهارس: `(owner_id, last_message_at desc)`، `(owner_id, agent_key)`.

### 2.2 `conversation_messages`

| العمود | النوع | ملاحظة |
| --- | --- | --- |
| `id` | varchar(36) PK | — |
| `conversation_id` | varchar(36) | FK منطقي |
| `role` | varchar(16) | `USER` / `AGENT` / `SYSTEM` |
| `kind` | varchar(24) | `TEXT` / `PLAN` / `RESULT` / `ERROR` / `APPROVAL_REQUEST` |
| `content` | jsonb | نص + بنية |
| `task_id` | varchar(36) nullable | ربط بالمهمة |
| `created_at` | timestamptz | — |

**قاعدة:** الرسالة **لا** تُحذف عند حذف المهمة؛ النتيجة تُشار إليها.

### 2.3 `conversation_attachments`

| العمود | النوع |
| --- | --- |
| `id`, `conversation_id`, `message_id` | varchar(36) |
| `asset_id` | varchar(36) nullable → `media_assets` |
| `kind` | `IMAGE` / `DOCUMENT` / `PRODUCT_REF` |
| `mime`, `size_bytes`, `sha256` | للتحقق |
| `status` | `PENDING` / `READY` / `REJECTED` |

### 2.4 تعديل `agent_tasks` (إضافة أعمدة فقط)

```
+ conversation_id  varchar(36) null
+ message_id       varchar(36) null
+ cancel_requested boolean default false
+ cancelled_at     timestamptz null
+ parent_task_id   varchar(36) null      ← طلب تعديل
+ version          integer default 1
```

**لا حذف، لا تغيير نوع، لا إعادة تسمية.** إضافة أعمدة nullable آمنة على البيانات القائمة.

### 2.5 `agent_artifacts` (جديد، أو إعادة استخدام `media_assets`)

| العمود | ملاحظة |
| --- | --- |
| `id`, `task_id`, `conversation_id` | — |
| `kind` | `VIDEO` / `REPORT` / `TABLE` / `JSON` / `FILE` |
| `storage_ref` | مسار داخلي، لا رابط عام |
| `sha256`, `size_bytes`, `mime` | تحقق |
| `verification` | jsonb: ما فُحص وكيف (`hash_match`, `frame_presence`) |

**قاعدة:** لا يُعرض أثر `READY` قبل وجود `verification.passed = true`.

---

## 3. دورة حياة المحادثة

```
[إنشاء]  المستخدم يختار وكيلاً
   │  تحقق: الوكيل مرئي له؟ مملوك؟ نشط؟ Kill Switch؟
   ▼
[OPEN] ── رسالة مستخدم ──► [تفسير] ──► [مهمة] ──► [نتيجة] ──► [OPEN]
   │                          │            │
   │                          │            └─ فشل ─► رسالة خطأ + إعادة محاولة
   │                          └─ غامض ─► سؤال توضيحي (لا تنفيذ)
   ▼
[ARCHIVED] بعد 30 يوماً بلا نشاط (قابل للاستئناف)
```

### 3.1 قواعد الحالة

| الانتقال | الشرط |
| --- | --- |
| إنشاء | وكيل مصرّح + Kill Switch غير فعّال |
| إرسال رسالة | محادثة `OPEN` + ملكية + حد معدل |
| إنشاء مهمة | رسالة `USER` + تفسير ناجح |
| إغلاق | يدوي أو أرشفة تلقائية |
| استئناف | أرشفة → `OPEN` بلا فقدان |

---

## 4. مسار الطلب (تصميم)

```
POST /api/ai/conversations/:id/messages
  1. requireAuth + rate limit (ai:agent class)
  2. تحقق الملكية: conversation.owner_id = user.id
  3. تحقق الوكيل: مرئي للدور + executable + kill switch
  4. تحقق المرفقات: magic bytes + حجم + نوع
  5. خزّن الرسالة (status=PENDING)
  6. Context Manager: ابنِ سياقاً محدوداً (آخر N رسالة + ملخص + ذاكرة مسموحة)
  7. NLU: نص → { taskType, input, missing[] }   ← قد يسأل بدل التنفيذ
  8. إن كان ناقصاً: رد `CLARIFY` وانتهِ
  9. أنشئ `agent_tasks` بـ conversation_id
 10. أعد `202` + `taskId` + `messageId`
 11. (غير متزامن) نفّذ عبر executors → invokeTool
 12. حدّث المهمة + أضف رسالة `RESULT` + artifact + إشعار
```

**لماذا `202`؟** التنفيذ الحالي متزامن؛ الفيديو استغرق 252 ثانية في الاختبار. أي محادثة بلا طابور ستُعلّق الطلب.

---

## 5. التنفيذ غير المتزامن (إلزامي)

| الخيار | الوصف | التوصية |
| --- | --- | --- |
| A. متزامن | كما اليوم | ❌ يفشل مع الفيديو والتحليلات الثقيلة |
| B. طابور DB (outbox) | جدول + عامل يسحب | ✅ متوافق مع البنية (يوجد `outbox`) |
| C. طابور خارجي (Redis/SQS) | بنية جديدة | ❌ يخالف مبدأ «لا خدمة جديدة بلا داعٍ» |

**التصميم المقترح (B):**
- `agent_tasks.status='queued'` + `scheduled_for`.
- عامل داخل العملية (`scheduler` قائم) يسحب بـ lease (نمط `agent_schedules` الموجود).
- `FOR UPDATE SKIP LOCKED` لضمان عدم التكرار.
- حد تزامن لكل مستخدم (موجود: حد المهام النشطة).

---

## 6. البث والتحديث

| الخيار | الحالة | القرار |
| --- | --- | --- |
| Polling كل 2 ث | متاح اليوم | ✅ P2 |
| SSE (`/messages/stream`) | غير موجود | 🟡 P3 لاحقاً |
| WebSocket | غير موجود | ❌ لا حاجة الآن |

Polling كافٍ لمحادثة بمعدل رسائل بشري. لا نضيف بنية بث قبل إثبات الحاجة.

---

## 7. التكرار والإعادة (Idempotency)

| المشكلة | الحل |
| --- | --- |
| إرسال مزدوج من الهاتف | `clientMessageId` فريد لكل (owner) |
| إعادة محاولة شبكة | نفس `clientMessageId` → نفس الرسالة/المهمة |
| مهمة مكررة | `dedupeKey` موجود في `agent_tasks` (فهرس فريد جزئي) |
| إعادة تنفيذ أداة | `IdempotencyCache` في البوابة |

---

## 8. الجلسات والاستئناف

| البند | التصميم |
| --- | --- |
| جلسة المصادقة | القائمة (`wasit_session`) — لا تغيير |
| المحادثة النشطة | مشتقة من آخر `last_message_at`، لا تُخزَّن في الجلسة |
| الاستئناف | فتح الرابط → تحميل الرسائل + المهام + الآثار |
| تبديل الجهاز | يعمل بلا حالة عميل |
| انتهاء الجلسة | المحادثة تبقى؛ يتطلب دخولاً جديداً |

---

## 9. مسارات API المقترحة

| المسار | الغرض |
| --- | --- |
| `GET /api/ai/conversations` | قائمة محادثاتي (pagination) |
| `POST /api/ai/conversations` | إنشاء (agentKey) |
| `GET /api/ai/conversations/:id` | تفاصيل + رسائل |
| `POST /api/ai/conversations/:id/messages` | إرسال رسالة/مهمة |
| `POST /api/ai/conversations/:id/attachments` | رفع مرفق |
| `POST /api/ai/tasks/:id/cancel` | إيقاف |
| `POST /api/ai/tasks/:id/revise` | طلب تعديل |
| `GET /api/ai/tasks/:id/artifacts` | الآثار |
| `GET /api/ai/agents?forMe=true` | وكلاء متاحون للدور |

كلها: `requireAuth` + `requirePermission(AI_USE)` + rate limit + audit.

---

## 10. ما لا نبنيه

- لا نظام رسائل ثانٍ (`messaging` يبقى للبشر).
- لا تخزين نصوص في الذاكرة المحلية للعملية.
- لا «سياق عالمي» مشترك بين المحادثات.
- لا إعادة استخدام `threads` للوكلاء (يكسر عزل البشر).
