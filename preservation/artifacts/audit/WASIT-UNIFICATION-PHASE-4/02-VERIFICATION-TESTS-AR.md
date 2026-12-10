# 02 — نتائج اختبارات التحقق (محلية فقط، بلا قاعدة بيانات)

**القاعدة:** لم يُشغَّل أي اختبار يحتاج PostgreSQL، ولم يُعَد تشغيل أي شيء من PHASE 3.

---

## 1. اختبارات الوحدة المناسبة للإصلاحات

الأمر: `npx vitest run --config <pure-config>` (إعداد خالٍ من قاعدة البيانات: `DOTENV_CONFIG_PATH=/nonexistent/.env`، لا `globalSetup`).

| الملف | الحالات | النتيجة |
| --- | --- | --- |
| `tests/unit/test-db-guard.test.ts` | 10 | ✅ |
| `tests/unit/tax-bridge.test.ts` | 24 | ✅ |
| **المجموع** | **34** | **34/34** · exit 0 |

- `test-db-guard` هو الاختبار **المباشر** لسلوك الحارس الذي تعتمد عليه الإصلاحات.
- `tax-bridge` أُدرج كتحقق من أن مسار الضرائب (الذي يعتمد على نفس الإعداد) لم يتأثر.
- السجل: `logs/pure-tests.log`.

## 2. فحص الترجمة

| الفحص | النتيجة |
| --- | --- |
| `npx tsc --noEmit` (خادم، يشمل `src` + `tests`) | **exit 0** |

السجل: `logs/tsc-server.log`.

## 3. فحوص سلوكية مباشرة (بلا قاعدة بيانات)

| # | الفحص | المتوقع | الناتج الفعلي |
| --- | --- | --- | --- |
| A | تحميل `src/db/client.ts` بـ`NODE_ENV=test` بلا `DATABASE_URL` | يرمي | `THREW: DATABASE_URL is not set; refusing to fall back to the development database in a test run` |
| B | نفس التحميل بـ`NODE_ENV=development` بلا `DATABASE_URL` | لا يرمي (سلوك سابق) | `NO_THROW (pool created lazily)` |
| C1 | `assertTestDatabaseUrl(undefined)` | رفض | `TEST_DATABASE_URL is not set (there is no fallback target)` |
| C2 | `…@localhost:5432/wasit_test` | رفض | `host must be 127.0.0.1` |
| C3 | `…@127.0.0.1:5432/wasit_test` | رفض | `port must be 5434` |
| C4 | `…@127.0.0.1:5434/wasit_dev` | رفض | `database must be wasit_test` |
| C5 | `…@127.0.0.1:5434/wasit_test` | قبول | `ACCEPT 127.0.0.1:5434/wasit_test` |

السجل: `logs/behavior-probes.log`.

## 4. ما لم يُعَد إثباته (تصريح صريح)

| البند | الحالة |
| --- | --- |
| الحزمة التكاملية (3548 حالة) | **لم تُعَد** — نتائج PHASE 3 تبقى مرجعاً تاريخياً، لا إعادة إثبات |
| أي اختبار يتصل بـPostgreSQL | **لم يُشغَّل** |
| Docker / `wasit_test` | **لم يُشغَّلا** |
| حزم الويب و`watchdog` | لم تُعَد (لا علاقة لها بالإصلاحات) |

## 5. الحكم

الإصلاحات **مُتحقَّق منها** على المستوى المحلي: 34/34 اختبار وحدة، ترجمة نظيفة، وخمسة فحوص سلوكية تُثبت
أن الخطر الثلاثي (L1/L2/L3) مُغلق وأن سلوك التطوير/الإنتاج لم يتغيّر.
