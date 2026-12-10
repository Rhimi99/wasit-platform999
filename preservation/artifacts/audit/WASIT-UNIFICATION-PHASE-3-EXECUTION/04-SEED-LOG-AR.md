# 04 — سجل الـseed

**الأمر:** `npx tsx src/scripts/seed.ts` (عبر `setup.ts`) · **الناتج:** `Seeding database... Seed complete.`

---

## 1. ما زُرع فعلاً (مقروء من قاعدة `wasit_test` بعد التشغيل)

| الجدول | الصفوف |
| --- | --- |
| `permissions` | **119** |
| `roles` | **10** |
| `countries` | **15** |
| `currencies` | **5** |
| `commission_policies` | **1** (السياسة الأساسية 4% = 2% + 2%) |
| `payment_fee_policies` | **1** (2%) |
| `subscription_plans` | **4** |
| `ai_models` | **3** |
| `policies` | **11** |

## 2. فتح سوق TN للتجارة (خطوة اختبار، ليست seed)

```json
{"market": {"mode": "trade", "tradeEnabled": true},
 "commission": {"enabled": true},
 "verificationLevels": ["BASIC", "VERIFIED", "BUSINESS_VERIFIED"]}
```

- سطر واحد على `countries` حيث `code='TN'`، داخل `wasit_test` فقط.
- السبب: بيانات مرجعية بلا كتلة `market` تُقرأ browse-only فتُفشل اختبارات التجارة بـ`409 MARKET_BROWSE_ONLY`
  قبل الوصول إلى السلوك المُختبَر (موثّق في `setup.ts`).

## 3. ما لم يحدث

| العملية | الحالة |
| --- | --- |
| `db.delete` داخل `seed.ts` | **0** — الـseed إضافي/idempotent |
| `seed-demo.ts` | لم يُنفَّذ |
| `db:push` / `db:reset` | لم يُنفَّذ |
| كتابة في `wasit_dev` / `wasit_demo` | لم تحدث (غير موجودتين في العنقود) |
| بيانات حقيقية أو أسرار إنتاجية | لا شيء — كل القيم مرجعية/مصنّعة |

## 4. التكرار

الـseed يعمل ثلاث مرات (batch1 · batch2 · full) على قاعدة **أُعيد إنشاؤها** كل مرة، فلم يظهر أي تضارب مفاتيح،
وهذا يتوافق مع كونه idempotent (يفحص الموجود قبل الإدراج).
