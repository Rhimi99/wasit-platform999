# 02 — تصميم قاعدة المحادثات (سجل رسمي)

**المرجع:** D3 محسوم — سجل دائم، قابل للتدقيق والاستئناف.
**الحالة:** تصميم. **لا migration في هذه المرحلة.**

---

## 1. المتطلبات التي يخدمها التصميم

| # | المتطلب | كيف يُحقَّق |
| --- | --- | --- |
| R1 | دائم | جداول PostgreSQL في نفس قاعدة النظام |
| R2 | ترتيب مضمون | `seq` متزايد بلا فجوات لكل محادثة |
| R3 | عدم قابلية التعديل | append-only على مستوى الخدمة + منع التحديث |
| R4 | قابلية التدقيق | `content_hash` + `prev_hash` + `conversation_events` + `audit_logs` |
| R5 | استئناف | الحالة كلها في DB، لا في ذاكرة العملية |
| R6 | ربط المهام | `agent_tasks.conversation_id` |
| R7 | عزل | `owner_id` في كل قراءة |
| R8 | احتفاظ | `retention_policy` snapshot + `retention_until` + `legal_hold` |

---

## 2. الجداول

> الأسلوب يتبع المستودع: `varchar(36)` للمعرّفات، `timestamptz`، `jsonb`،
> فهارس صريحة، **بلا Foreign Keys فيزيائية** (اتساقاً مع `agent_tasks`)،
> والعلاقات يفرضها التطبيق + الاختبارات.

### 2.1 `conversations`

| العمود | النوع | Null | الافتراضي | الغرض |
| --- | --- | --- | --- | --- |
| `id` | varchar(36) | لا | — | PK |
| `owner_id` | varchar(36) | لا | — | مالك المحادثة (أساس العزل) |
| `agent_key` | varchar(64) | لا | — | وكيل واحد ثابت |
| `agent_snapshot` | jsonb | لا | `{}` | نسخة تعريف الوكيل وقت الإنشاء |
| `title` | varchar(200) | لا | `''` | مشتق من أول رسالة (اقتطاع، بلا LLM) |
| `status` | enum `conversation_status` | لا | `OPEN` | OPEN / ARCHIVED / CLOSED / PURGED |
| `locale` | varchar(5) | لا | `ar` | لغة الواجهة |
| `last_seq` | integer | لا | `0` | آخر تسلسل رسالة (ذرّي) |
| `message_count` | integer | لا | `0` | عدّاد مُشتق للقراءة السريعة |
| `last_message_at` | timestamptz | نعم | — | ترتيب القائمة |
| `context_summary` | jsonb | نعم | — | ملخص مُشتق (P4+) |
| `retention_policy` | jsonb | نعم | — | snapshot سياسة الاحتفاظ |
| `retention_until` | timestamptz | نعم | — | نهاية الاحتفاظ |
| `legal_hold` | boolean | لا | `false` | يمنع الحذف |
| `purged_at` | timestamptz | نعم | — | تاريخ التنقية |
| `created_at` | timestamptz | لا | `now()` | — |
| `updated_at` | timestamptz | لا | `now()` | — |
| `closed_at` | timestamptz | نعم | — | — |
| `archived_at` | timestamptz | نعم | — | — |

**الفهارس:**
- `conversations_owner_recent_idx (owner_id, last_message_at desc)`
- `conversations_owner_agent_idx (owner_id, agent_key)`
- `conversations_status_idx (status)`
- `conversations_retention_idx (retention_until) where status <> 'PURGED'`

**القيود:**
- `check (length(trim(agent_key)) > 0)`
- `check (last_seq >= 0 and message_count >= 0)`

### 2.2 `conversation_messages`

| العمود | النوع | Null | الغرض |
| --- | --- | --- | --- |
| `id` | varchar(36) | لا | PK |
| `conversation_id` | varchar(36) | لا | — |
| `seq` | integer | لا | ترتيب داخل المحادثة |
| `role` | enum `message_role` | لا | `USER` / `AGENT` / `SYSTEM` |
| `kind` | enum `message_kind` | لا | `TEXT` / `PLAN` / `RESULT` / `ERROR` / `APPROVAL_REQUEST` / `SYSTEM_EVENT` |
| `content` | jsonb | لا | المحتوى |
| `author_user_id` | varchar(36) | نعم | لرسائل USER |
| `agent_key` | varchar(64) | نعم | لرسائل AGENT |
| `task_id` | varchar(36) | نعم | المهمة المرتبطة |
| `client_message_id` | varchar(64) | نعم | idempotency من العميل |
| `content_hash` | varchar(64) | لا | SHA-256 للمحتوى القانوني |
| `prev_hash` | varchar(64) | نعم | سلسلة تحقق (أول رسالة null) |
| `redacted_at` | timestamptz | نعم | إخفاء عند طلب خصوصية |
| `redacted_reason` | varchar(40) | نعم | سبب الإخفاء |
| `created_at` | timestamptz | لا | — |

**الفهارس:**
- **فريد** `(conversation_id, seq)`
- **فريد جزئي** `(conversation_id, client_message_id) where client_message_id is not null`
- `(task_id)`
- `(conversation_id, created_at)`

**قيود:**
- `check (role <> 'USER' or author_user_id is not null)`
- `check (role <> 'AGENT' or agent_key is not null)`
- `check (octet_length(content::text) <= 65536)` — سقف 64KB للرسالة

### 2.3 `conversation_attachments`

| العمود | النوع | Null | الغرض |
| --- | --- | --- | --- |
| `id` | varchar(36) | لا | PK |
| `conversation_id` | varchar(36) | لا | — |
| `message_id` | varchar(36) | لا | المرفق يخص رسالة |
| `kind` | enum `attachment_kind` | لا | `IMAGE` / `PRODUCT_REF` (P1) |
| `asset_id` | varchar(36) | نعم | → `media_assets` |
| `product_ref` | varchar(36) | نعم | لـPRODUCT_REF |
| `mime` | varchar(100) | نعم | — |
| `size_bytes` | bigint | نعم | — |
| `sha256` | varchar(64) | نعم | تحقق |
| `status` | enum `attachment_status` | لا | `PENDING` / `READY` / `REJECTED` |
| `rejection_code` | varchar(40) | نعم | سبب الرفض |
| `created_at` | timestamptz | لا | — |

**قيود:**
- `check (kind <> 'IMAGE' or (asset_id is not null and mime like 'image/%'))`
- `check (kind <> 'PRODUCT_REF' or product_ref is not null)`
- فهرس `(message_id)`, `(conversation_id)`

**P1:** صور فقط + مرجع منتج. PDF/CSV يحتاج D5.

### 2.4 `conversation_events` — الخط الزمني الرسمي

| العمود | النوع | الغرض |
| --- | --- | --- |
| `id` | varchar(36) | PK |
| `conversation_id` | varchar(36) | — |
| `type` | varchar(48) | `CREATED` / `MESSAGE_APPENDED` / `TASK_LINKED` / `TASK_CANCELLED` / `ARCHIVED` / `RESUMED` / `CLOSED` / `REDACTED` / `PURGE_BLOCKED` |
| `actor_type` | varchar(16) | `USER` / `AGENT` / `SYSTEM` / `ADMIN` |
| `actor_id` | varchar(36) | نعم |
| `task_id` | varchar(36) | نعم |
| `reason` | varchar(200) | نعم |
| `metadata` | jsonb | لا (`{}`) |
| `created_at` | timestamptz | — |

**فهرس:** `(conversation_id, created_at)`

**لماذا جدول منفصل عن `audit_logs`؟**
`audit_logs` يجيب «من فعل ماذا أمنياً»؛ `conversation_events` يجيب «ماذا حدث في هذا السجل».
الأحداث الأمنية (رفض صلاحية، محاولة وصول) تُكتب في `audit_logs` فقط، ولا تُلوّث الخط الزمني.

### 2.5 تعديل `agent_tasks` — أعمدة إضافية فقط

| العمود | النوع | Null | الغرض |
| --- | --- | --- | --- |
| `conversation_id` | varchar(36) | نعم | السياق |
| `message_id` | varchar(36) | نعم | الرسالة المُنشئة |
| `parent_task_id` | varchar(36) | نعم | تعديل/تفويض |
| `version` | integer | لا | `1` افتراضياً |
| `cancel_requested_at` | timestamptz | نعم | طلب إيقاف |
| `cancelled_at` | timestamptz | نعم | تنفيذ الإيقاف |
| `cancel_reason` | varchar(200) | نعم | — |
| `available_at` | timestamptz | لا | `now()` — جدولة الطابور |
| `lease_owner` | varchar(64) | نعم | عامل يملك المهمة |
| `lease_expires_at` | timestamptz | نعم | انتهاء الملكية |
| `heartbeat_at` | timestamptz | نعم | إثبات الحياة |
| `last_error_code` | varchar(64) | نعم | تصنيف الفشل |

**فهارس:**
- `(conversation_id, created_at)`
- `(status, available_at)` — للطابور
- `(lease_expires_at) where status = 'running'` — للاستعادة

**كلها nullable/defaulted:** آمنة على البيانات القائمة، ولا تغيّر سلوك المسارات الحالية.

---

## 3. الآلية الذرّية لإلحاق رسالة

```sql
-- داخل معاملة واحدة
UPDATE conversations
   SET last_seq = last_seq + 1,
       message_count = message_count + 1,
       last_message_at = now(),
       updated_at = now()
 WHERE id = $1 AND owner_id = $2 AND status = 'OPEN'
RETURNING last_seq;

INSERT INTO conversation_messages (..., seq, prev_hash, content_hash)
VALUES (..., $seq, $prev_hash, $content_hash);
```

**لماذا صحيح:**
- صف المحادثة يُقفل أثناء UPDATE → لا تسلسلان متساويان.
- `owner_id` في شرط UPDATE → لا إلحاق على محادثة غيره.
- `status = 'OPEN'` → لا إلحاق على مؤرشفة.
- إن فشل INSERT تُلغى المعاملة → لا فجوة في `seq`.

**الفجوات:** لا تُنشأ لأن التسلسل يُستهلك داخل نفس المعاملة. أي فجوة = خلل يستحق تنبيهاً.

---

## 4. سلسلة التحقق (Tamper Evidence)

```
content_hash(n) = SHA256( canonical({
  conversation_id, seq, role, kind, content,
  task_id, author_user_id, agent_key, created_at
}) )
prev_hash(n)    = content_hash(n-1)
```

| البند | القرار |
| --- | --- |
| متى تُحسب | عند الإلحاق فقط (كتابة واحدة) |
| تكلفتها | ~SHA-256 لكل رسالة (مهملة) |
| من يتحقق | مهمة فحص دورية (P7) + عند التصدير |
| ماذا تكشف | تعديلاً مباشراً في DB أو حذفاً في المنتصف |
| الحد | لا تحمي من DBA يعدّل السلسلة كلها — يحتاج تصديراً خارجياً دورياً (مؤجل) |

**P1:** تُحسب وتُخزَّن. **لا** مسار تحقق عام. **لا** إصلاح تلقائي.

---

## 5. الإخفاء والاحتفاظ (Retention snapshot)

### 5.1 عند الإنشاء

```jsonc
"retention_policy": {
  "defaultRetentionDays": 730,        // مثال — يأتي من Policy Engine
  "legalHoldFinanciallyRequired": true,
  "preserves": ["transaction_ledger", "audit_logs", "orders", "invoices"],
  "policySource": "GLOBAL" | "COUNTRY",
  "policyId": "...",
  "policyVersion": 3,
  "countryCode": "TN"
}
```

يُنسخ **وقت الإنشاء** كي لا يغيّر تعديل السياسة لاحقاً مصير سجل قديم — نفس نمط `data_deletion_requests.retention_policy` المُنفَّذ.

### 5.2 الإخفاء (Redaction) ≠ الحذف

| الحدث | ما يحدث |
| --- | --- |
| طلب خصوصية | `content` يُستبدل بـ`{"redacted":true}`، `redacted_at` + `redacted_reason`، والسلسلة تُوسم `REDACTED_CHAIN_BREAK` في `conversation_events` |
| محادثة مالية/نزاع | `legal_hold = true` → لا إخفاء ولا حذف |
| حذف حساب | المحادثات تُوسم، تُنقّى بعد انتهاء الاحتفاظ، **ما لم** يوجد legal hold |

**قاعدة:** الحذف الفيزيائي لا يمسّ `audit_logs`. سجل التدقيق يحتفظ بأن الحذف حدث ولماذا.

### 5.3 التنقية

| البند | P1 | لاحقاً |
| --- | --- | --- |
| حساب `retention_until` | ✅ يُخزَّن | — |
| وظيفة التنقية | ✅ كود موجود خلف `AI_HUB_RETENTION_ENABLED=false` | تفعيل بعد D14 |
| حذف المرفقات | ⛔ | P7 |
| تصدير قبل الحذف | ⛔ | قرار لاحق |

---

## 6. ما لا يُخزَّن (قائمة سلبية)

| ممنوع | السبب |
| --- | --- |
| `recoveryCodes` / أسرار MFA / توكنات | ليست محتوى محادثة |
| كلمات مرور أو مفاتيح API | قد يكتبها مستخدم — تُنقّى بفلتر قبل التخزين |
| صفوف منتجات/طلبات كاملة | تُشار إليها بالمعرّف، لا تُنسخ |
| سياق وكيل آخر | خلط السياقات ممنوع |
| تفكير النموذج الخام (chain-of-thought) | لا يُخزَّن ولا يُعاد |
| ملفات في DB | المحتوى في `media_assets`، DB يحمل بيانات وصفية فقط |

---

## 7. تقدير الحجم

| البند | الافتراض | النتيجة |
| --- | --- | --- |
| محادثة/مستخدم/شهر | 5 | 5,000 محادثة/1,000 مستخدم |
| رسائل/محادثة | 12 | 60,000 رسالة |
| حجم الرسالة | 1 KB | ~60 MB/شهر |
| سنة | — | < 1 GB |

**لا حاجة لتقسيم (partitioning) في P1.** يُعاد التقييم عند 10M رسالة.

---

## 8. معايير قبول التصميم

1. لا يمكن إلحاق رسالة بمحادثة مستخدم آخر (اختبار).
2. لا يمكن إلحاق رسالة على محادثة `ARCHIVED`/`CLOSED`.
3. `seq` متصل بلا فجوات تحت 50 إلحاقاً متزامناً.
4. `content_hash` و`prev_hash` صحيحان لسلسلة 100 رسالة.
5. حذف محادثة (تنقية) لا يحذف `audit_logs`.
6. لا عمود يحتوي سرّاً.
7. كل الاستعلامات مصفّاة بـ`owner_id` (فحص كود آلي).
