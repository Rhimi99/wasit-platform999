# WASIT — P0-3: SINGLE TEST FIXTURE CORRECTION & FINAL VALIDATION

**المعرّف:** WASIT-OBS-01-P0-3-FINAL-47-47
**التاريخ:** 2026-11-20
**الفرع:** `fix/obs-01-p0-3-scheduler-silence`
**قاعدة الاختبار:** `wasit_test` على `127.0.0.1:5434` (البيئة القائمة — لم تُنشأ بيئة جديدة)

---

# 0. الحكم

# ✅ **PASS — 47/47**

| PASS | FAIL | SKIP | الإجمالي | Exit |
| --- | --- | --- | --- | --- |
| **47** | **0** | **0** | **47** | **0** |

```
✓ tests/observability.test.ts (47 tests) 499ms
Test Files  1 passed (1)
     Tests  47 passed (47)
  Duration  6.93s
```

---

# 1. السطر الوحيد الذي تغيّر

**الملف:** `packages/server/tests/observability.test.ts` — داخل `failingDb` (السطر 416)

```diff
-      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }),
+      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [], then: (r: (v: unknown) => unknown) => Promise.resolve([]).then(r) }) }) }),
```

**سطر واحد مستبدل** (سطر واحد محذوف + سطر واحد مضاف لنفس الموضع). تحقّق:

```
$ diff -u <pre-change copy> tests/observability.test.ts
@@ -413,7 +413,7 @@
     const failingDb = {
-      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }),
+      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [], then: (r) => Promise.resolve([]).then(r) }) }) }),
       insert: () => {
```

**لم يُعدَّل:** أي ملف إنتاجي · أي اختبار آخر · أي assertion · أي expected result · أي mock إضافي.

---

# 2. سبب التعديل

`evaluateAlerts()` في R-1b صار ينفّذ استعلام إغلاق **قبل** حلقة القواعد:

```ts
await closeStaleAlertForDisabledMonitoring(db, now);
// → db.select().from(alertEvents).where(...)   ← يُنتظر مباشرةً
```

الـfixture القديم كان يعيد من `where()` كائناً **غير thenable** (`{ orderBy }`)، صُمّم فقط لمسار الـrehydration. النتيجة: `await` يعيد الكائن نفسه ⇒ `open.length === undefined` ⇒ `for (const row of open)` يرمي `open is not iterable` **قبل** الوصول إلى `insert` الذي يُفترض أن يرمي `db write failed`.

**الإصلاح:** إضافة `then` يجعل الكائن **thenable** يعيد `[]` عند نجاح القراءة — وهو عقد Drizzle الحقيقي (`PgSelectBase` ثمable يُحلّ إلى مصفوفة صفوف). أُبقي `orderBy` كما هو لمسار الـrehydration، وأُبقي `insert` يرمي `db write failed`.

**لم يُخفِ التعديل أي خطأ:** الاستعلام يُنتظر فعلياً ويُستهلك، ومسار الكتابة يظل يرمي.

---

# 3. التحقق من التسلسل الصحيح (§4)

| # | الخطوة | كيف يتحقق |
| --- | --- | --- |
| 1 | نجاح استعلام القراءة وإرجاع نتيجة فارغة | `then` يُحلّ إلى `[]` ⇒ `open.length === 0` ⇒ خروج مبكر من دالة الإغلاق |
| 2 | دخول مسار تقييم التنبيهات | الحلقة تصل إلى `rule.evaluate()` وتُنتج `details` |
| 3 | فشل الكتابة بـ`db write failed` | `insert()` يرمي كما هو دون تغيير |
| 4 | خروج الخطأ المتوقع | `rejects.toThrow('db write failed')` — **نجح** |
| 5 | عدم تحديث heartbeat | `expect(heartbeatSnapshot(...).lastBeatAt).toBe(beatAt)` — **نجح** |

**الاختبار الفاشل سابقاً — الآن:**

```
✓ tests/observability.test.ts > Alert engine
  > does not refresh the heartbeat when the evaluation pass itself fails
```

---

# 4. النتائج الفعلية

## 4.1 قبل التعديل (الجلسة السابقة)

| PASS | FAIL | SKIP |
| --- | --- | --- |
| 46 | **1** | 0 |

## 4.2 بعد التعديل

| PASS | FAIL | SKIP |
| --- | --- | --- |
| **47** | **0** | **0** |

## 4.3 توزيع الاختبارات الـ47 (من التشغيل verbose)

| المجموعة | العدد |
| --- | --- |
| Trace context (W3C traceparent) | 7 |
| Metrics registry | 3 |
| Structured logger and redaction | 2 |
| Alert engine | 15 |
| **Scheduler-staleness registration (R-1)** | **8** |
| **Scheduler-staleness lifecycle (R-1b)** | **5** |
| Observability API | 5 |
| Notifier resolution | 2 |
| **الإجمالي** | **47** |

✅ **جميع الاختبارات الـ47 نُفِّذت فعلياً** (لا `skip`، لا `todo`، لا `only`).

## 4.4 TypeScript

```
npx tsc --noEmit (packages/server) → SERVER_TSC=0
```

## 4.5 السجلات (بلا أسرار)

| الملف | المحتوى | فحص الأسرار |
| --- | --- | --- |
| `vitest-47-run.log` | التشغيل الرسمي (47/47) | `password_occurrences=0` |
| `vitest-47-verbose.log` | أسماء الاختبارات الـ47 | `password_occurrences=0` |

---

# 5. البصمات

| الملف | قبل | بعد |
| --- | --- | --- |
| `src/lib/observability/alerts.ts` | `70079bc7873532d8` | `70079bc7873532d8` ✅ |
| `src/lib/observability/heartbeat.ts` | `4910d8ed48337d9e` | `4910d8ed48337d9e` ✅ |
| `src/lib/scheduler.ts` | `afe2c20cb0189dc7` | `afe2c20cb0189dc7` ✅ |
| `src/modules/observability/routes.ts` | `1719c13cbed85fc5` | `1719c13cbed85fc5` ✅ |
| `tests/observability.test.ts` | `2f6be6652d40d28a` | **`76fa35213bb3b7e4`** (التعديل المصرّح) |
| `web/src/lib/types.ts` | `ffe44a4d4dd4e790` | `ffe44a4d4dd4e790` ✅ |

**ملفات الإنتاج الخمسة لم تتغيّر إطلاقاً.** التغيير الوحيد في ملف الاختبار، سطر واحد.

---

# 6. حالة Git

| البند | قبل | بعد |
| --- | --- | --- |
| الفرع | `fix/obs-01-p0-3-scheduler-silence` | نفسه |
| `HEAD` | `dbe4ac8` | `dbe4ac8` |
| `master` | `dbe4ac8` | `dbe4ac8` |
| `origin/master` | `dbe4ac8` | `dbe4ac8` |
| staged | 0 | 0 |
| `diff sha` vs `dbe4ac8` | `6f92b551843d2d70` | `af5b5a76d70faae8` (متوقع: تعديل سطر الاختبار) |

```
 M packages/server/src/lib/observability/alerts.ts
 M packages/server/src/lib/scheduler.ts
 M packages/server/src/modules/observability/routes.ts
 M packages/server/tests/observability.test.ts
 M packages/web/src/lib/types.ts
?? docs/COMPLETE-PLATFORM-PROFILE/
?? packages/server/src/lib/observability/heartbeat.ts
```

**لا commit / push / merge / rebase · لا تغيير فرع · لا حذف.**

---

# 7. سلامة قاعدة الاختبار وDemo والتطبيق

| الفحص | النتيجة |
| --- | --- |
| الهدف الفعلي | `host=127.0.0.1 port=5434 db=wasit_test user=wasit_test` (كلمة المرور غير مطبوعة) |
| حارس `test-db-guard` | يرفض أي هدف آخر — بلا fallback |
| قواعد العنقود | **`postgres` + `wasit_test` فقط** |
| `wasit_demo` | **غير موجودة** في هذا العنقود (عنقود اختبار مستقل) |
| جداول `wasit_test` | 125 (migrations + seed الخاصان بالـharness فقط) |
| `pgdata-demo` / `pgdata` وغيرها | **لم تُفتح ولم تُلمس** (mtime قبل المهمة) |
| المنفذ 5432 | **مغلق** |
| المنفذ 5434 | مستمع على **127.0.0.1 فقط** |
| Demo | لم يُشغَّل ولم يُوقَف |
| `.env.demo` / إعدادات الإنتاج | لم تُلمس |

**عمليات migrations/seed** التي نُفِّذت هي **فقط** ما يتطلبه `tests/setup.ts` تلقائياً على `wasit_test` (DROP/CREATE/migrate/seed) — بلا أي أمر يدوي إضافي.

---

# 8. الخلاصة

- ✅ **47/47** — الإخفاق الوحيد أُصلح بتعديل سطر واحد في الـfixture، دون أي تغيير إنتاجي.
- ✅ **R-1 (8/8)** و**R-1b (5/5)** وكل اختبارات P0-3 ناجحة على قاعدة حقيقية.
- ✅ TypeScript نظيف · لا أسرار في السجلات · العزل محفوظ · Demo وقواعد التطبيق سليمة.
- ✅ الإصلاحات الستة محفوظة على الفرع المستقل (غير مُودَعة، كما يفرض التفويض).

**التسليم:** تقرير فقط. لا commit / push / merge، ولا بدء P0-2. بانتظار قرار مالك WASIT.
