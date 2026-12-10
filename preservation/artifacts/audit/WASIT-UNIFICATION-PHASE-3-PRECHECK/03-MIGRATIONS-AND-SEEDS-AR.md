# 03 — قائمة الترحيلات والـseeds

**المصدر:** `packages/server/src/db/migrations/` (53 ملفاً، `_journal.json` = 53 مدخلاً) + `src/scripts/seed.ts` (533 سطراً).

---

## 1. الترحيلات — طبيعة التغيير

| العملية | العدد |
| --- | --- |
| `CREATE TABLE` | **125** |
| `ALTER TABLE` | **85** |
| `CREATE INDEX` / `CREATE UNIQUE INDEX` | **321** |
| `CREATE TRIGGER` | **12** |
| `CREATE OR REPLACE FUNCTION` | **10** |
| كتل `DO $$` | **15** |
| `ALTER TYPE … ADD VALUE` | **7** |
| **`DROP TABLE`** | **0** |
| **`DROP COLUMN`** | **0** |
| **`DROP TYPE`** | **0** |
| `CREATE EXTENSION` | **0** |
| `CREATE ROLE` / `GRANT` | **0** (سطر واحد: `REVOKE ALL ON FUNCTION wasit_audit_chain_append() FROM PUBLIC`) |

**الاستنتاج:** السلسلة **إضافية بالكامل**. لا حذف جدول/عمود/نوع في أي ترحيل ⇒ لا خطر فقدان بنية،
ولا حاجة لأي «إصلاح» بعد التشغيل.

## 2. السلسلة (0000 → 0052)

| النطاق | المحتوى |
| --- | --- |
| `0000_cheerful_maddog` | المخطط الأساسي (المستخدمون/الأدوار/المنتجات/الطلبات/الدفتر/السياسات/AI) |
| `0001`–`0015` | فهارس المخزون، المراسلات، الإشعارات، الاشتراكات، الإعلانات، … |
| `0016`–`0019` | `rate_limit_counters` · `alert_events` · `policy_scope += PRIVACY` · `mfa_challenges` |
| `0020`–`0043` | بوابات الوكلاء، جداول الإشراف، B2B/RFQ، GM access، … |
| `0044`–`0048` | `gm_access_tickets` · دورة حياة RFQ · فهارس الانتهاء · **`rfq_award`** |
| `0049`–`0052` | `wcdc_security_center` · … · **`0052_wcdc_f07_audit_integrity`** (تريغرات حماية سجل التدقيق) |

> `0052` مهمة للتحقق: تُثبّت تريغرات تمنع `UPDATE`/`DELETE`/`TRUNCATE` على `audit_logs`
> (ويتحقق منها `tests/f07-db-least-privilege.test.ts`).

## 3. كيف تُنفَّذ

```ts
// setup.ts:75
execSync(`DATABASE_URL="${TEST_DB_URL}" npx drizzle-kit migrate`, { env: process.env })
```

- drizzle يقرأ `drizzle.config.ts` ⇒ **`MIGRATION_DATABASE_URL` أولاً** ثم `DATABASE_URL` (خطر L1 في `01`).
- تُنفَّذ داخل قاعدة `wasit_test` المُنشأة للتوّ ⇒ كل الجداول تُنشأ من الصفر.
- **لا** تُنفَّذ على أي قاعدة أخرى ما لم يكن L1 مُصدَّراً.

## 4. الـseed

```ts
// setup.ts:80
execSync(`DATABASE_URL="${TEST_DB_URL}" npx tsx src/scripts/seed.ts`, { env: process.env })
```

| الجدول | العملية |
| --- | --- |
| `permissions` | إدراج المفقود فقط (قراءة القائم أولاً) |
| `roles` | إدراج/تحديث |
| `role_permissions` | ربط |
| `countries` (×2 مواقع) · `regions` (×2) · `cities` · `currencies` · `languages` | بيانات مرجعية |
| `categories` | تصنيفات |
| `commission_policies` | **سياسة العمولة (4% = 2%+2%)** — لا نسبة في الكود |
| `payment_fee_policies` | رسوم الدفع |
| `policies` (×5) | Policy Engine |
| `subscription_plans` | خطط الاشتراك |
| `ai_models` | نماذج AI |

- **`db.delete` في seed = 0** ⇒ لا حذف.
- الإدراج **idempotent** (يفحص الموجود)، لذلك إعادة التشغيل لا تُضاعف الصفوف.

## 5. تعديل إضافي بعد الـseed (خاص بالاختبار)

```ts
// setup.ts:92 → openReferenceMarketForTests()
UPDATE countries SET policy_config = … '{"mode":"trade","tradeEnabled":true}' WHERE code = 'TN'
```

- سطر واحد على قاعدة الاختبار فقط، وسببه موثّق في `setup.ts:34–38`: البيانات المرجعية تفتح TN
  للقراءة فقط، فتُفتح للتجارة **في قاعدة الاختبار وحدها** كي لا تتوقف اختبارات التجارة عند
  `MARKET_BROWSE_ONLY`.

## 6. ما لا يُنفَّذ

| الأمر | الحالة |
| --- | --- |
| `drizzle-kit push` | **لا** |
| `db:reset` / `drop schema` | **لا** |
| `seed-demo.ts` | **لا** (ليس جزءاً من الحزمة) |
| أي seed على `wasit_dev`/`wasit_demo` | **لا** |
