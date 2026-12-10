# 01 — مراجعة إصلاحات L1 / L2 / L3

**الفرع:** `integration/unification-01` @ `e6782e9` · **المعدّل:** 5 ملفات (`30 +` / `13 −`) · **الحكم:** ✅ **مقبولة للـcommit**

---

## 1. جدول التحقق المطلوب

| # | المطلوب | النتيجة | الدليل |
| --- | --- | --- | --- |
| 1 | إزالة خطر `MIGRATION_DATABASE_URL` الموروث | ✅ | `tests/setup.ts:78` — `childEnv` يثبّت القيمتين قبل `drizzle-kit migrate` و`seed` |
| 2 | منع fallback إلى `wasit_dev` | ✅ | `src/db/client.ts:14–22` — في وقت الاختبار يرمي؛ فحص A أدناه يُثبته عملياً |
| 3 | منع الاختبارات الثلاثة من 5432 | ✅ | الملفات الثلاثة بلا fallback؛ `grep localhost:5432` لم يبقَ منه إلا **fallback التطوير** في `client.ts` (مقصود) |
| 4 | فشل الحارس قبل فتح أي اتصال | ✅ | `vitest.config.ts:13` عند تحميل الإعداد · `tests/setup.ts:61` قبل `new Client` في السطر 67 |
| 5 | عدم تغيير إعدادات الإنتاج/التطوير | ✅ | `client.ts` يحتفظ بنفس fallback خارج وقت الاختبار؛ لا تغيير في `.env*`/`drizzle.config.ts`/CI |
| 6 | عدم إضعاف اختبارات الحماية | ✅ | `test-db-guard.ts` و`unit/test-db-guard.test.ts` **غير معدّلين** — 10/10 ناجحة |
| 7 | لا تغييرات غير مرتبطة | ✅ | الـdiff يحتوي 3 hunks فقط، كلها في نطاق L1/L2/L3 |

## 2. الملف 1 — `tests/setup.ts` (L1)

```diff
-    execSync(`DATABASE_URL="${TEST_DB_URL}" npx drizzle-kit migrate`, { …, env: process.env });
-    execSync(`DATABASE_URL="${TEST_DB_URL}" npx tsx src/scripts/seed.ts`, { …, env: process.env });
+    const childEnv = { ...process.env, DATABASE_URL: TEST_DB_URL, MIGRATION_DATABASE_URL: TEST_DB_URL };
+    execSync(`npx drizzle-kit migrate`, { …, env: childEnv });
+    execSync(`npx tsx src/scripts/seed.ts`, { …, env: childEnv });
```

| سؤال | الجواب |
| --- | --- |
| لماذا كان خطراً؟ | `drizzle.config.ts:12–14` يفضّل `MIGRATION_DATABASE_URL` على `DATABASE_URL` ⇒ قيمة موروثة من بيئة النشر تُرسل الترحيلات إلى قاعدة أخرى |
| هل الإصلاح كامل؟ | نعم: القيمتان مثبّتتان في **العمليتين**، ولا يعتمد على صياغة shell |
| هل أُزيل شيء من البيئة؟ | لا — `{ ...process.env }` ينسخ كل شيء ثم يُضيف/يُبدّل مفتاحين |
| أثر جانبي؟ | لا. الأمر لم يعد يحمل assignment داخلي، فالمتغيّر يأتي من `env` (أوضح وأأمن) |

## 3. الملف 2 — `src/db/client.ts` (L2)

```diff
-const connectionString =
-  process.env.DATABASE_URL ??
-  'postgresql://wasit:wasit_dev_password@localhost:5432/wasit_dev';
+const connectionString = (() => {
+  const configured = process.env.DATABASE_URL;
+  if (configured) return configured;
+  const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' || process.env.VITEST === '1';
+  if (isTest) throw new Error('DATABASE_URL is not set; refusing to fall back to the development database in a test run');
+  return 'postgresql://wasit:wasit_dev_password@localhost:5432/wasit_dev';
+})();
```

| سؤال | الجواب |
| --- | --- |
| هل يتغيّر سلوك الإنتاج/التطوير؟ | **لا** — نفس القيمة الاحتياطية بنفس الشروط (فحص B: `NO_THROW`) |
| هل يُغطّي كل أشكال تشغيل الاختبار؟ | نعم: `NODE_ENV=test` (يضبطه `vitest.config.ts`) أو `VITEST=true/1` (يضبطه vitest نفسه) |
| هل يرمي قبل أي اتصال؟ | نعم — في تحميل الوحدة، قبل `new Pool` |
| هل الرسالة واضحة؟ | نعم، تذكر السبب وتشير إلى المتغيّر الناقص |

## 4. الملفات 3–5 — الاختبارات الثلاثة (L3)

```diff
-const CONNECTION_STRING =
-  process.env.DATABASE_URL ?? 'postgresql://wasit:wasit_dev_password@localhost:5432/wasit_test';
+const CONNECTION_STRING = process.env.DATABASE_URL;
+if (!CONNECTION_STRING) {
+  throw new Error('DATABASE_URL is required for these specs; point it at 127.0.0.1:5434/wasit_test');
+}
```

| سؤال | الجواب |
| --- | --- |
| هل تغيّر أي تأكيد (assertion)؟ | **لا** — لا `expect` واحد تغيّر |
| هل تغيّر منطق الاختبار؟ | لا — فقط مصدر سلسلة الاتصال |
| هل الحالات الثلاث ما زالت تعمل عند وجود `DATABASE_URL`؟ | نعم — مرّت في PHASE 3 (ضمن 3548 حالة ناجحة) |
| هل هناك fallback آخر في المستودع؟ | لا. `grep -rn "localhost:5432" src tests` يُظهر فقط: fallback التطوير في `client.ts` (مقصود)، تعليقاً توثيقياً، وسطراً في اختبار الحارس يتحقق من **رفض** هذا العنوان |

## 5. لا تغييرات غير مرتبطة

```
packages/server/src/db/client.ts                            | 13 ++++++++++---
packages/server/tests/ai0232-concurrency.test.ts            |  6 ++++--
packages/server/tests/ai029-agent-registry-seeding.test.ts  |  6 ++++--
packages/server/tests/ai029-migration-key-unique.test.ts    |  6 ++++--
packages/server/tests/setup.ts                              | 12 ++++++++----
```

- لا إعادة تنسيق، لا حذف أسطر غير لازمة، لا تغيير في `package.json`/`tsconfig`/CI.
- الملفات الثلاثة تستخدم **نفس الصياغة** بالحرف ⇒ متسقة وقابلة للمراجعة.

## 6. ملاحظة (خارج نطاق الـcommit)

`client.ts` يحتفظ بقيمة احتياطية تحتوي كلمة مرور تطوير مكتوبة في الكود. هي **سلوك سابق غير مُعدَّل**،
وإزالتها تغيير سلوكي يستحق بنداً منفصلاً (يفضّل: طلب `DATABASE_URL` في كل البيئات). لم أُدخلها في هذا الـcommit
حفاظاً على نطاق ضيّق.

## 7. الحكم

**الإصلاحات الثلاثة صحيحة، مكتملة، ومحدودة النطاق. لا سبب لرفضها.**
