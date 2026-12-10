# 03 — سجل الترحيلات (migrations)

**الأمر المُنفَّذ (عبر `tests/setup.ts`):** `npx drizzle-kit migrate` بـ`DATABASE_URL` و`MIGRATION_DATABASE_URL` مثبّتين على هدف الاختبار.

---

## 1. النتيجة

```
No config path provided, using default 'drizzle.config.ts'
Reading config file '/workspace/integration/packages/server/drizzle.config.ts'
Using 'pg' driver for database querying
[✓] migrations applied successfully!
```

| القياس | القيمة | كيف تحقّقت |
| --- | --- | --- |
| ترحيلات مسجّلة | **53** | `select count(*) from drizzle.__drizzle_migrations` |
| جداول في `public` | **125** | `information_schema.tables` |
| أخطاء | **0** | لا `ERROR` في سجل الـmigrate |
| مرات التنفيذ | 3 (batch1 · batch2 · full) | كل تشغيل يُعيد `DROP/CREATE` ثم يهاجر من الصفر |

## 2. لماذا لا خطر بنيوي

| العملية في ملفات الترحيل | العدد |
| --- | --- |
| `CREATE TABLE` | 125 |
| `ALTER TABLE` | 85 |
| `CREATE INDEX` / `UNIQUE` | 321 |
| `CREATE TRIGGER` | 12 |
| `CREATE OR REPLACE FUNCTION` | 10 |
| `ALTER TYPE … ADD VALUE` | 7 |
| **`DROP TABLE` / `DROP COLUMN` / `DROP TYPE`** | **0** |
| `CREATE EXTENSION` | 0 |

السلسلة **إضافية بالكامل** ⇒ لا فقدان بنية، ولا حاجة لأي إصلاح بعد التشغيل.

## 3. الحاجز الذي منع L1

قبل الإصلاح كان `drizzle.config.ts:12–14` يقرأ `MIGRATION_DATABASE_URL` **قبل** `DATABASE_URL`، و`setup.ts` كان
يمرّر الثاني فقط ⇒ قيمة موروثة كانت ستوجّه الترحيلات إلى قاعدة أخرى.

**بعد الإصلاح** (`tests/setup.ts`):

```ts
const childEnv = { ...process.env, DATABASE_URL: TEST_DB_URL, MIGRATION_DATABASE_URL: TEST_DB_URL };
```

⇒ القيمتان مثبّتتان على `127.0.0.1:5434/wasit_test` في **العمليتين** (migrate + seed)، ولا يمكن لقيمة موروثة أن تفوز.

## 4. التحقق بعد الترحيل

```sql
-- 125 جدولاً
select count(*) from information_schema.tables where table_schema='public';
-- 53 ترحيلاً
select count(*) from drizzle.__drizzle_migrations;
```

النتيجتان مطابقستان لما تتوقعه السلسلة، و`wasit_test` هي القاعدة الوحيدة التي تغيّرت بنيتها.
