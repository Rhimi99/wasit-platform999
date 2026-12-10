# 03 — دورة حياة المحادثة

---

## 1. الحالات الأربع

| الحالة | المعنى | قابلة للإلحاق؟ | تظهر افتراضياً؟ | قابلة للاستئناف؟ |
| --- | --- | --- | --- | --- |
| `OPEN` | نشطة | ✅ | ✅ | — |
| `ARCHIVED` | خارج القائمة، محفوظة بالكامل | ⛔ | ⛔ | ✅ |
| `CLOSED` | أُغلقت يدوياً بقرار المستخدم | ⛔ | ⛔ | ✅ |
| `PURGED` | نُقّيت بعد انتهاء الاحتفاظ | ⛔ | ⛔ | ⛔ |

**لا حالة `DELETED`.** الحذف الفيزيائي لا يحدث في مسار المستخدم.

---

## 2. المخطط

```mermaid
stateDiagram-v2
  [*] --> OPEN: إنشاء (وكيل مصرّح)
  OPEN --> OPEN: إلحاق رسالة / ربط مهمة
  OPEN --> ARCHIVED: أرشفة (يدوي أو تلقائي بعد 30 يوماً)
  ARCHIVED --> OPEN: استئناف (رسالة جديدة أو فتح + متابعة)
  OPEN --> CLOSED: إغلاق يدوي
  CLOSED --> OPEN: استئناف
  ARCHIVED --> PURGED: تنقية (بعد retention_until وبدون legal_hold)
  CLOSED --> PURGED: تنقية
  PURGED --> [*]

  note right of ARCHIVED
    لا إلحاق مباشر
    الاستئناف يعيدها OPEN أولاً
  end note

  note right of PURGED
    المحتوى يُحذف
    audit_logs يبقى
  end note
```

---

## 3. الانتقالات — الشروط والآثار

| # | من → إلى | المُشغّل | الشرط | الأثر |
| --- | --- | --- | --- | --- |
| T1 | ∅ → `OPEN` | المستخدم | وكيل موجود + `executable` + Kill Switch غير فعّال + حد المحادثات المفتوحة | `AI.CONVERSATION_CREATED` + حدث `CREATED` + snapshot سياسة الاحتفاظ |
| T2 | `OPEN` → `OPEN` | المستخدم/الوكيل | مالك + `status=OPEN` + حد معدل + محتوى صالح | `seq++` + `AI.MESSAGE_SENT` + حدث `MESSAGE_APPENDED` |
| T3 | `OPEN` → `OPEN` | النظام | مهمة مرتبطة | حدث `TASK_LINKED` (لا يستهلك `seq`) |
| T4 | `OPEN` → `ARCHIVED` | المستخدم/مهمة دورية | لا مهام `queued`/`running` | `archived_at` + حدث `ARCHIVED` + `AI.CONVERSATION_ARCHIVED` |
| T5 | `ARCHIVED` → `OPEN` | المستخدم | مالك | `archived_at=null` + حدث `RESUMED` |
| T6 | `OPEN` → `CLOSED` | المستخدم | مالك | `closed_at` + حدث `CLOSED` |
| T7 | `CLOSED` → `OPEN` | المستخدم | مالك | `closed_at=null` + حدث `RESUMED` |
| T8 | `ARCHIVED`/`CLOSED` → `PURGED` | النظام | `retention_until < now()` + `legal_hold=false` + `AI_HUB_RETENTION_ENABLED=true` | حذف الرسائل/المرفقات + `purged_at` + `AI.CONVERSATION_PURGED` |

**ممنوع صراحةً:**

| المحاولة | النتيجة |
| --- | --- |
| إلحاق على `ARCHIVED` | `409 CONVERSATION_NOT_OPEN` (أو استئناف تلقائي؟ — **لا**، نحن نرفض ونطلب استئنافاً صريحاً) |
| أرشفة محادثة فيها مهمة تعمل | `409 CONVERSATION_BUSY` |
| تنقية محادثة عليها `legal_hold` | تُتخطى + حدث `PURGE_BLOCKED` |
| تغيير `agent_key` | غير ممكن (لا مسار) |
| حذف رسالة منفردة | غير ممكن (إخفاء فقط) |

---

## 4. إنشاء المحادثة — التسلسل

```mermaid
sequenceDiagram
  autonumber
  participant U as المستخدم
  participant API as Conversation API
  participant P as Policy Engine
  participant DB as PostgreSQL
  participant A as Audit

  U->>API: POST /api/ai/conversations {agentKey}
  API->>API: requireAuth + ai:use (قائم)
  API->>API: findAgentSpec(agentKey) + executable + kill switch
  API->>DB: count OPEN للمستخدم (حد)
  API->>P: resolve policy (PRIVACY/DATA_RETENTION)
  P-->>API: { days, preserves, version, countryCode }
  API->>DB: INSERT conversation (owner, agent, snapshot, retention)
  API->>DB: INSERT event CREATED
  API->>A: AI.CONVERSATION_CREATED
  API-->>U: 201 { id, agentKey, status, createdAt }
```

**ملاحظة:** لا تُنشأ محادثة فارغة بلا وكيل، ولا محادثة بوكيلين.

---

## 5. الاستئناف

| السيناريو | المسار | النتيجة |
| --- | --- | --- |
| فتح محادثة مؤرشفة | `GET /api/ai/conversations/:id` | تُعرض كاملة، `status=ARCHIVED` |
| متابعة العمل | `POST /:id/resume` أو أول رسالة | تعود `OPEN` + حدث `RESUMED` |
| مستخدم على جهاز آخر | نفس المسار | لا حالة عميل |
| بعد إعادة تشغيل الخادم | نفس المسار | لا فقدان |

**قاعدة:** الاستئناف لا يعيد تشغيل المهام المنتهية، ولا يكرر النتائج.

---

## 6. التزامن

| السيناريو | الحل |
| --- | --- |
| رسالتان من جهازين | `seq` ذرّي؛ الترتيب حسب وصول الخادم |
| إرسال مزدوج من نفس الجهاز | `client_message_id` فريد جزئي → الثانية تُعاد بنفس النتيجة (200 لا 201) |
| أرشفة أثناء إلحاق | قفل صف المحادثة يحسم السباق |
| استئناف أثناء تنقية | التنقية تتحقق من `status` و`legal_hold` داخل معاملة |

**لا نستخدم قفلاً على مستوى المستخدم** — يكفي قفل الصف.

---

## 7. الأرشفة التلقائية

| البند | القيمة |
| --- | --- |
| العتبة | 30 يوماً بلا `last_message_at` |
| التمهيد | `AI_HUB_AUTO_ARCHIVE_DAYS` (افتراضي 30، 0 = معطّل) |
| التنفيذ | مهمة دورية في `scheduler` (نمط قائم) |
| الشرط | لا مهمة `queued`/`running`/`awaiting_approval` |
| الأثر | حدث `ARCHIVED` + `AI.CONVERSATION_ARCHIVED` (actor=SYSTEM) |
| العكس | لا أرشفة تلقائية لمحادثة عليها `legal_hold` |

**P1:** التنفيذ خلف راية، **معطّلة افتراضياً** حتى تعتمد.

---

## 8. التنقية (Purge)

| المرحلة | ما يُحذف | ما يبقى |
| --- | --- | --- |
| 1. وسم | — | `status=PURGED`, `purged_at` |
| 2. محتوى | `content` ← `{"purged":true}`، `title` ← `""` | الصف + `seq` + `content_hash` |
| 3. مرفقات | صفوف `conversation_attachments` تُحذف | — |
| 4. أثر | — | `audit_logs` + `conversation_events` |

**لماذا نبقي الصف والهاش؟** لأن حذف الصف كاملاً يمحو دليل وجود السجل، ويسمح بإعادة استخدام المعرّف. الإبقاء يحفظ السلامة التدقيقية.

**P1:** الكود يُكتب، والتنفيذ خلف راية مطفأة. **لا حذف فعلي قبل D14.**

---

## 9. العلاقة بدورة حياة المهمة

| الحدث في المحادثة | الحدث في المهمة |
| --- | --- |
| رسالة `USER` بنية مهمة | `agent_tasks` تُنشأ `queued` |
| مهمة تبدأ | رسالة `AGENT` من نوع `SYSTEM_EVENT`؟ **لا** — نستخدم `conversation_events` لا رسالة |
| مهمة تنجح | رسالة `AGENT` نوع `RESULT` + `task_id` |
| مهمة تفشل | رسالة `AGENT` نوع `ERROR` + `task_id` |
| مهمة تنتظر موافقة | رسالة `SYSTEM` نوع `APPROVAL_REQUEST` |
| إيقاف | حدث `TASK_CANCELLED` + رسالة `SYSTEM_EVENT` |

**قاعدة:** لا نكتب رسالة لكل تغيّر حالة تقني (يزحم السجل). الحالات التقنية في `conversation_events`، والرسائل للتواصل الفعلي فقط.

---

## 10. معايير القبول

1. استئناف محادثة بعد إعادة تشغيل الخادم يعيد كل الرسائل بترتيبها.
2. إلحاق على محادثة مؤرشفة يُرفض بـ409 واضح.
3. أرشفة محادثة فيها مهمة جارية تُرفض.
4. `seq` متصل تحت تزامن.
5. لا يمكن تغيير `agent_key` بعد الإنشاء (لا مسار + اختبار).
6. الاستئناف لا يكرر أي نتيجة.
7. كل انتقال له صف في `conversation_events` + إجراء تدقيق.
