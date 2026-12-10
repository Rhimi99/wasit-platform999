# 02 — تحليل مخاطر DROP / CREATE

**المصدر الوحيد:** `packages/server/tests/setup.ts` (السطور 61–92). لا يوجد موضع آخر في المستودع ينفّذ `DROP DATABASE`.

---

## 1. ما يُنفَّذ بالحرف

```ts
// setup.ts:61–71
const TEST_DB_URL = resolveTestDatabaseUrl().url;   // مرفوض إن لم يكن 127.0.0.1:5434/wasit_test
const url = new URL(TEST_DB_URL);
const dbName = url.pathname.slice(1);              // ⇒ "wasit_test" حصراً
const adminUrl = new URL(TEST_DB_URL); adminUrl.pathname = '/postgres';

const client = new Client({ connectionString: adminUrl });  // اتصال بقاعدة postgres الإدارية
await client.connect();
await client.query(`DROP DATABASE IF EXISTS ${dbName}`);
await client.query(`CREATE DATABASE ${dbName}`);
```

**لماذا `dbName` آمن رغم عدم استخدام معامل مُهيَّأ:** القيمة تأتي من `resolveTestDatabaseUrl()` التي
تقارن `decodeURIComponent(pathname)` مع الثابت `'wasit_test'` وترفض أي شيء آخر **قبل** بناء الاستعلام
(`test-db-guard.ts:68–70`). لا يمكن أن يصل نص آخر إلى جملة SQL.

## 2. نطاق التأثير

| السؤال | الجواب |
| --- | --- |
| ماذا يُحذف؟ | قاعدة واحدة اسمها `wasit_test` على المضيف/المنفذ المحددين — **ولا شيء غيرها** |
| هل تُحذف قواعد أخرى على نفس العنقود؟ | لا؛ الجملة تسمّي قاعدة واحدة |
| هل تُحذف أدوار/امتدادات/قواعد نظام؟ | لا؛ `DROP DATABASE` لا يمسّ `postgres`/`template*` ولا الأدوار |
| هل يُلمس ملف البيانات (`PGDATA`)؟ | لا؛ الحذف منطقي داخل العنقود |
| هل تُحذف ملفات المشروع؟ | لا (ما عدا `.wasit-media-test` — انظر `06`) |

## 3. أنماط الفشل المتوقعة وكيف تُقرأ

| العرض | السبب | المعالجة |
| --- | --- | --- |
| `database "wasit_test" is being accessed by other users` | جلسة معلّقة من تشغيل سابق انهار | أوقف العمليات القديمة أو `pg_terminate_backend` على `wasit_test`، ثم أعد التشغيل |
| `permission denied to create database` | الدور في `TEST_DATABASE_URL` ليس `CREATEDB`/superuser | أنشئ الدور بـ`CREATEDB` أو استخدم superuser العنقود المؤقت |
| `ECONNREFUSED 127.0.0.1:5434` | العنقود لم يبدأ | ابدأ العنقود (الخيار A/B في `05`) |
| `Refusing to run database tests: TEST_DATABASE_URL …` | الحارس رفض الهدف | صحّح الرابط — **لا تُعطّل الحارس** |

## 4. التزامن

تشغيلان متزامنان ⇒ الثاني يفشل في `DROP DATABASE` (القاعدة مشغولة) **قبل** أن يكتب شيئاً.
هذا فشل آمن، لا تلف. (وفي كل الأحوال `fileParallelism:false` يمنع التوازي داخل التشغيل الواحد.)

## 5. المخاطر المتبقية (من `01` §4) وأثرها على DROP/CREATE

| # | الخطر | علاقته بالحذف/الإنشاء | الحارس |
| --- | --- | --- | --- |
| L1 | `MIGRATION_DATABASE_URL` يسبق `DATABASE_URL` في `drizzle.config.ts` | **ليس** حذفاً، لكنه DDL على هدف آخر (85 `ALTER TABLE` + 125 `CREATE TABLE`) | `unset MIGRATION_DATABASE_URL` إلزامي |
| L2 | fallback في `db/client.ts` إلى `localhost:5432/wasit_dev` | الاختبارات **تكتب** في قاعدة تطوير | تصدير `DATABASE_URL` صراحةً + فحص أن 5432 لا يستمع |
| L3 | fallback في 3 ملفات إلى `localhost:5432/wasit_test` | كتابة في قاعدة على منفذ التطوير | نفس L2 |

**قاعدة القرار:** إن ظهر مستمع على `5432` أثناء الفحص القبلي ⇒ **توقف**، لا تشغّل.

## 6. ما لا يفعله الإعداد (مهم)

- **لا** يشغّل `db:push` ولا `db:reset` ولا أي أمر يحذف بيانات.
- **لا** ينشئ قواعد `wasit_dev`/`wasit_demo`.
- **لا** ينفّذ أي SQL على قاعدة خارج هدف الاختبار.
- **لا** يحذف القاعدة بعد التشغيل — تبقى مع بياناتها حتى التشغيل التالي (انظر خطة التراجع في `06`).
