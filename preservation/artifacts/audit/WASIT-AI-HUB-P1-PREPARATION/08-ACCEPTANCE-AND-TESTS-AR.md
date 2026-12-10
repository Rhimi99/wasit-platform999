# 08 — معايير القبول والاختبارات

**سياسة الاختبار:** تكامل حقيقي ضد PostgreSQL. لا Mocks ولا route interception. الاستدعاء عبر `app.fetch`.

---

## 1. المعايير (قابلة للقياس)

### 1.1 المحادثة

| ID | المعيار | القياس |
| --- | --- | --- |
| AC1 | إنشاء محادثة | `POST /api/ai/conversations` → 201 + `id` + `status=OPEN` |
| AC2 | رفض وكيل غير موجود | 404 `AGENT_NOT_FOUND` |
| AC3 | رفض وكيل غير مصرّح | 403 بنفس رسالة المسار القائم |
| AC4 | Kill Switch | 503 + لا صف محادثة |
| AC5 | إلحاق رسالة | 201 + `seq=1` ثم `2` |
| AC6 | ترتيب تحت تزامن | 50 إلحاقاً متوازياً → `seq` = 1..50 بلا فجوة |
| AC7 | إرسال مزدوج | نفس `clientMessageId` → رسالة واحدة + 200 في الثانية |
| AC8 | إلحاق على مؤرشفة | 409 `CONVERSATION_NOT_OPEN` |
| AC9 | أرشفة أثناء مهمة | 409 `CONVERSATION_BUSY` |
| AC10 | استئناف | بعد `ARCHIVED` → `OPEN` + كل الرسائل بترتيبها |
| AC11 | استئناف بعد إعادة تشغيل | عملية جديدة تقرأ نفس النتيجة |
| AC12 | `agent_key` ثابت | لا مسار يغيّره |

### 1.2 العزل

| ID | المعيار | القياس |
| --- | --- | --- |
| AC13 | قراءة الغير | 404 على تفاصيل/رسائل/مرفقات/مهام |
| AC14 | كتابة على الغير | 404 قبل أي كتابة |
| AC15 | ADMIN لا يقرأ | 404 (P1) |
| AC16 | مرفق غير صالح | 422 قبل التخزين (`mime`, magic bytes) |
| AC17 | لا استعلام بلا مالك | فحص CI على `repository.ts` |
| AC18 | لا تسريب في السجلات | لا `content` في أي log/metric |

### 1.3 الطابور

| ID | المعيار | القياس |
| --- | --- | --- |
| AC19 | إنشاء غير متزامن | 202 في < 500ms لمهمة فيديو |
| AC20 | عاملان | 100 مهمة + عاملان → كل مهمة مرة واحدة |
| AC21 | lease | عامل «ميت» → استعادة ≤ 180 ث |
| AC22 | `max_attempts` | 3 محاولات ثم `failed` |
| AC23 | إلغاء `queued` | `cancelled` < 1 ث |
| AC24 | إلغاء `running` | `cancelled` ≤ 5 ث بعد نقطة فحص |
| AC25 | مهمة ثانية | 409 `CONVERSATION_BUSY` |
| AC26 | راية مطفأة | سلوك مطابق لليوم (اختبارات قائمة) |
| AC27 | نتيجة | رسالة `RESULT` مربوطة بـ`task_id` |

### 1.4 الاحتفاظ

| ID | المعيار | القياس |
| --- | --- | --- |
| AC28 | snapshot | `retention_policy` يحمل `policyVersion` و`countryCode` |
| AC29 | `legal_hold` | تنقية ممنوعة + حدث `PURGE_BLOCKED` |
| AC30 | مطفأة افتراضياً | لا حذف عند `AI_HUB_RETENTION_ENABLED=false` |
| AC31 | التدقيق يبقى | `audit_logs` سليم بعد التنقية |

### 1.5 Interpreter

| ID | المعيار | القياس |
| --- | --- | --- |
| AC32 | `taskType` مسموح فقط | محاولة حقن نوع غير موجود → `REFUSE` |
| AC33 | حقل ناقص | `CLARIFY` + `missing[]` |
| AC34 | صفر شبكة | تشغيل مع حجب الشبكة → يعمل |
| AC35 | لا هوية من النص | `requestedBy` من الجلسة فقط |

### 1.6 الجودة العامة

| ID | المعيار | القياس |
| --- | --- | --- |
| AC36 | typecheck | 0 أخطاء (server + web) |
| AC37 | لا كسر | كل اختبارات AI القائمة تمر |
| AC38 | لا RBAC | `git diff packages/shared` فارغ |
| AC39 | migration إضافية | لا `DROP`/`ALTER TYPE` هدّام في ملف الـmigration |
| AC40 | لا Mocks | مراجعة: صفر `vi.mock` للمسارات/DB |

---

## 2. ملفات الاختبار

| الملف | يغطي | نوع |
| --- | --- | --- |
| `tests/ai-hub-conversations.test.ts` | AC1–AC12 | تكامل |
| `tests/ai-hub-isolation.test.ts` | AC13–AC18 | تكامل + أمني |
| `tests/ai-hub-queue.test.ts` | AC19–AC27 | تكامل + تزامن |
| `tests/ai-hub-retention.test.ts` | AC28–AC31 | تكامل |
| `tests/ai-hub-interpreter.test.ts` | AC32–AC35 | وحدة + تكامل |
| الاختبارات القائمة (51 ملف AI) | AC26, AC37 | انحدار |

**تقدير:** ~90–120 حالة اختبار جديدة.

---

## 3. كيف نختبر التزامن بصدق

```ts
// 50 إلحاقاً متوازياً على محادثة واحدة
const results = await Promise.all(
  Array.from({ length: 50 }, (_, i) =>
    post(`/api/ai/conversations/${id}/messages`, { text: `m${i}`, clientMessageId: `c${i}` }),
  ),
);
const seqs = results.map(r => r.body.data.seq).sort((a, b) => a - b);
expect(seqs).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
```

**لا نستخدم sleep عشوائياً** لاختبار التزامن؛ نعتمد على `Promise.all` + تحقق النتيجة.

## 4. كيف نختبر انهيار العامل

```sql
-- محاكاة عامل ميت
UPDATE agent_tasks
   SET status='running', lease_owner='dead', lease_expires_at = now() - interval '1 minute'
 WHERE id = $1;
```
ثم تشغيل `watchdog` والتأكد من `status='queued'` و`attempts` زاد.

## 5. كيف نختبر الرايات

| الراية | الاختبار |
| --- | --- |
| `AI_HUB_ENABLED=false` | المسارات 404/503 |
| `AI_HUB_QUEUE_ENABLED=false` | التنفيذ متزامن + النتيجة فورية |
| `AI_HUB_RETENTION_ENABLED=false` | محادثة منتهية الصلاحية تبقى |
| `AI_HUB_LLM_INTERPRET=false` | صفر استدعاء مزوّد |

## 6. بيئة التشغيل

```bash
cd packages/server
# TEST_DATABASE_URL يجب أن ينتهي بـ_test (حارس في tests/setup.ts)
TEST_DATABASE_URL='postgresql://wasit:<pw>@localhost:5432/wasit_test' npx vitest run
```

- لا تشغيل ضد `wasit_demo` أو `wasit_dev`.
- `tests/setup.ts` يعيد بناء `wasit_test` (drop/create + migrate + seed) — سلوك قائم.
- **ممنوع** `db reset`/`db push` على قواعد التشغيل.

## 7. عتبات الأداء

| العملية | الحد |
| --- | --- |
| إنشاء محادثة | p95 < 150ms |
| إلحاق رسالة | p95 < 120ms |
| قائمة 20 محادثة | p95 < 150ms |
| claim مهمة | < 20ms |
| إنشاء مهمة (202) | < 500ms |

## 8. مراجعة يدوية قبل الدمج

1. قراءة `repository.ts` سطراً سطراً: كل استعلام يحمل `owner_id`.
2. فحص `git diff packages/shared`.
3. فحص ملف الـmigration: لا `DROP`, لا تعديل enum قائم.
4. تأكيد أن كل `AI_HUB_*` مطفأة في `.env.example`.
5. تأكيد أن السجلات لا تحمل `content`.

## 9. خارج نطاق الاختبار في P1

| البند | السبب |
| --- | --- |
| E2E بالمتصفح | لا واجهة |
| NLU بجمل حرة | P4 |
| تحقق الآثار | P7 |
| A2A | P6 |
| حمل إنتاجي | P10 |
