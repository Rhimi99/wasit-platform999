# 01 — تقرير عزل قاعدة الاختبار

**الفرع:** `integration/unification-01` @ `e6782e9` · **التاريخ:** 2026-12-09 · **النوع:** فحص ساكن (بلا تشغيل)

**الخلاصة:** العزل **حقيقي ومُثبت في الكود** لثلاث طبقات، مع **ثلاث نقاط تسرّب متبقية** كلها محاصرة
بشرط تشغيل واحد (تصدير `DATABASE_URL` و`MIGRATION_DATABASE_URL` صراحةً + التأكد أن 5432 لا يستمع).

---

## 1. الطبقة الأولى: بوابة الهدف (ترفض كل ما ليس `127.0.0.1:5434/wasit_test`)

`packages/server/tests/test-db-guard.ts`

| السطر | المحتوى |
| --- | --- |
| 15–17 | `ALLOWED_TEST_DB_HOST='127.0.0.1'` · `ALLOWED_TEST_DB_PORT=5434` · `ALLOWED_TEST_DB_NAME='wasit_test'` |
| 40–74 | `assertTestDatabaseUrl()` — دالة **نقية** (بلا شبكة): ترفض الغياب، البروتوكول غير `postgres(ql)`، أي مضيف آخر، أي منفذ آخر (بما فيه 5432 الافتراضي)، أي اسم قاعدة آخر |
| 76–78 | `resolveTestDatabaseUrl()` تقرأ `TEST_DATABASE_URL` **فقط** — لا `DATABASE_URL`، لا fallback |

**تُستدعى قبل أي اتصال:**

- `packages/server/vitest.config.ts:12` — `const TEST_DB_URL = resolveTestDatabaseUrl().url;`
  ⇒ غياب `TEST_DATABASE_URL` = **فشل تحميل الإعداد**، لا تشغيل «بهدف افتراضي».
- `packages/server/tests/setup.ts:61` — نفس التحقق قبل `DROP DATABASE`.

**مُثبت باختبار:** `tests/unit/test-db-guard.test.ts` — **10/10** (شُغّل فعلاً في PHASE 2، بلا قاعدة).
يرفض صراحةً: `127.0.0.1:5432`, `127.0.0.1:5433`, `localhost:5434`, `db.example.com:5434`,
`127.0.0.1:5434/wasit_dev`, `127.0.0.1:5434/wasit_demo`, `mysql://…`, بلا منفذ.

## 2. الطبقة الثانية: بيئة العمّال

`packages/server/vitest.config.ts`

| السطر | الأثر |
| --- | --- |
| 65 | `DATABASE_URL: TEST_DB_URL` — كل عمّال الاختبار يرون هدف الاختبار فقط |
| 64 | `DOTENV_CONFIG_PATH: tests/.env.test-does-not-exist` — **لا** تحميل لـ`packages/server/.env` (حتى لو وُجد بإعداد إنتاجي) |
| 93 | `MEDIA_STORAGE_DIR: '.wasit-media-test'` |
| 52 | `fileParallelism: false` — ملف واحد في كل مرة ⇒ لا تزاحم على القاعدة المشتركة |
| 30–42 | حذف متغيّرات `DEMO_*`/`RATE_LIMIT_*`/`ALLOW_DEV_TOOLING` الموروثة من الصدفة قبل spawn العمّال |

## 3. الطبقة الثالثة: وسائط الاختبار

| الضمانة | الملف |
| --- | --- |
| رفض متجر الوسائط الإنتاجي في وقت الاختبار | `src/lib/media/isolation.ts:21–35` (`assertIsolatedMediaDir`) |
| حذف **فقط** `.wasit-media-test`، مع تحقق في لحظة الحذف من أن المسار ليس الإنتاجي | `tests/test-media-dir.ts:14–40` |

## 4. نقاط تسرّب متبقية (مُعلنة، ولكل واحدة حارس تشغيلي)

| # | المسار | ما يحدث لو غاب الحارس | الحارس المطلوب في أمر التشغيل |
| --- | --- | --- | --- |
| **L1** | `drizzle.config.ts:12–14` يفضّل `MIGRATION_DATABASE_URL` على `DATABASE_URL` | لو كانت `MIGRATION_DATABASE_URL` مُصدَّرة في الصدفة (شائع في بيئات النشر — دور DDL إنتاجي)، فـ`drizzle-kit migrate` الذي ينفّذه `setup.ts:75` **يهاجر قاعدة الإنتاج** رغم تمرير `DATABASE_URL` داخلياً | **إلزامي:** `unset MIGRATION_DATABASE_URL` أو تعيينها صراحةً إلى هدف الاختبار |
| **L2** | `src/db/client.ts:15–17` fallback إلى `postgresql://…@localhost:5432/wasit_dev` لو غاب `DATABASE_URL` | أي عملية بلا `DATABASE_URL` (سكربت، CLI، عملية فرعية) تلامس **wasit_dev** | **إلزامي:** تصدير `DATABASE_URL=<test url>` صراحةً + التأكد أن **5432 لا يستمع** |
| **L3** | ثلاثة ملفات اختبار: `ai0232-concurrency.test.ts:37`, `ai029-agent-registry-seeding.test.ts:24`, `ai029-migration-key-unique.test.ts:20` — fallback إلى `localhost:5432/wasit_test` | لو غاب `DATABASE_URL` في العمّال، تلامس قاعدة باسم `wasit_test` على منفذ التطوير | نفس L2 (vitest يضبطها، والتصدير الصريح يضاعف الضمان) |

> **ملاحظة:** L1 هو الأخطر لأنه **DDL** (migrate) لا DML، ولأن `setup.ts` يمرّر `DATABASE_URL` داخلياً
> بينما drizzle يقرأ `MIGRATION_DATABASE_URL` **أولاً** — أي أن التمرير الداخلي لا يكفي وحده.

## 5. هل تستطيع الاختبارات الوصول إلى قاعدة أخرى؟

| السؤال | الجواب |
| --- | --- |
| هل يوجد مسار يتصل بـ`DATABASE_URL` من الصدفة مباشرة؟ | نعم: `src/db/client.ts` — لكن `vitest.config.ts:65` يفرض القيمة الصحيحة في العمّال |
| هل يوجد مسار يتصل بقاعدة أخرى غير `wasit_test`؟ | لا في الكود المُدار؛ L1/L2/L3 كلها تتطلب **إهمال** التصدير الصريح |
| هل يوجد اختبار يفتح اتصالاً بمضيف/منفذ آخر؟ | نعم واحد فقط وبشكل مقصود: `ai-rate-limit-hardening-01.test.ts:222` يشغّل `src/index.ts` بـ`DATABASE_URL=…127.0.0.1:5999/wasit_test` (منفذ لا يستمع) و`PORT=0` لإثبات أن الخادم **يرفض الإقلاع**؛ البيئة المُمرَّرة صريحة (PATH/HOME/JWT فقط) فلا تتسرّب قيمة حقيقية |
| هل يوجد اختبار يشغّل خدمة على منفذ حقيقي؟ | لا — الاختبار أعلاه يستخدم `PORT=0` والاتصال يفشل قبل الاستماع |
| هل يوجد `DROP DATABASE` خارج `setup.ts`؟ | لا (فحص شامل: `grep -rn "DROP DATABASE" packages/server` = موضع واحد) |

## 6. الحكم على العزل

**معزول — بشرط تنفيذ أمر التشغيل كما في `05` (تصدير صريح + فحص 5432).**
بدون تلك الشروط يبقى العزل **احتمالياً** لا **مضموناً** بسبب L1/L2/L3.
