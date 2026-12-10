# 03 — بيئة اختبار الخادم: تحليل وخطة تشغيل معزولة

**الحكم:** **محظورة الآن** (لا PostgreSQL يعمل، ولم أُشغّله). هذه الوثيقة تُثبت أن التشغيل — حين يُسمح —
لا يمكن أن يلمس `wasit_dev` أو أي قاعدة إنتاج، وتُعطي الإجراء القابل للتكرار.

---

## 1. ما تحتاجه حزمة الخادم فعلاً (مقروء من الكود)

| المتطلب | الدليل |
| --- | --- |
| `TEST_DATABASE_URL` صريح | `packages/server/vitest.config.ts` يستدعي `resolveTestDatabaseUrl()` عند تحميل الإعداد — بلا قيمة ⇒ **فشل إقلاع**، لا fallback |
| هدف واحد فقط: `127.0.0.1:5434` / `wasit_test` | `tests/test-db-guard.ts` (ثوابت `ALLOWED_TEST_DB_HOST/PORT/NAME` + `reject()` صريح) |
| دور يستطيع `DROP/CREATE DATABASE` | `tests/setup.ts`: `DROP DATABASE IF EXISTS` ثم `CREATE DATABASE` |
| `drizzle-kit` + `tsx` | `setup.ts` ينفّذ `npx drizzle-kit migrate` ثم `npx tsx src/scripts/seed.ts` |
| 53 ملف ترحيل + seed | `src/db/migrations/*.sql` = **53**؛ `src/scripts/seed.ts` بيانات مرجعية |
| متغيّرات أخرى | `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `DEMO_PAYMENT_MODE=true`, `OBS_LOG_LEVEL=error`, `MEDIA_STORAGE_DIR=.wasit-media-test` — كلها مضبوطة داخل `vitest.config.ts` |
| وسائط اختيارية | `ffmpeg` (اختبارات الفيديو) وpiper (الصوت) — غيابها ⇒ **skip** لا فشل |

## 2. لماذا لا يمكن أن تلمس قاعدة تطوير/إنتاج

| الضمانة | كيف تعمل |
| --- | --- |
| **لا fallback** | `resolveTestDatabaseUrl()` لا يقرأ `DATABASE_URL` إطلاقاً؛ غياب `TEST_DATABASE_URL` ⇒ رفض |
| **منفذ مخصّص** | `5434` ليس منفذ التطوير/الإنتاج (`5432`)؛ التطابق مطلوب حرفياً |
| **اسم قاعدة مثبّت** | `wasit_test` فقط؛ `wasit_dev`/`wasit_demo` مرفوضتان |
| **التحقق قبل أي اتصال** | `assertTestDatabaseUrl` دالة **نقية** (بلا شبكة) — الرفض يحدث قبل أن يُفتح أي socket |
| **عزل `.env`** | `DOTENV_CONFIG_PATH` يشير إلى مسار غير موجود + `env` block يثبّت `DATABASE_URL=TEST_DB_URL` في العمال |
| **عزل الوسائط** | `MEDIA_STORAGE_DIR=.wasit-media-test` ويُحذف بعد التشغيل |
| **اختبار الحارس نفسه** | `tests/unit/test-db-guard.test.ts` **10/10** (ضمن التشغيل الفعلي في `05`) |

## 3. حالة البيئة الآن (فحص فعلي، بلا تشغيل)

```
ss -ltn | grep 543[0-9]      → لا شيء يستمع على 5432 ولا 5434
ls packages/server/.env*     → .env.example فقط (لا .env)
git status                   → نظيف (لا أسرار ولا ملفات بيئة غير متعقّبة)
```
- **لم يُشغَّل** أي عنقود PostgreSQL، ولا `pg_ctlcluster`، ولا `dockerd`.
- **لم تُنفَّذ** أي migration أو seed أو `db:push`/`db:reset`.
- لا كلمة مرور مخزّنة في أي ملف من مخرجات هذه الجولة.

## 4. الإجراء القابل للتكرار (بعد الموافقة)

```bash
# 1) عنقود اختبار على 5434 فقط (لا يمسّ 5432)
export PATH="/usr/lib/postgresql/17/bin:$PATH"
initdb -D /workspace/pgdata-test-02 --auth=trust
pg_ctl -D /workspace/pgdata-test-02 -o "-p 5434 -k /tmp -c listen_addresses=127.0.0.1" -l /tmp/pg-test.log start
createdb -h 127.0.0.1 -p 5434 -U postgres wasit_test      # القاعدة تُعاد بناؤها تلقائياً بعد ذلك

# 2) الحزمة كاملة
cd packages/server
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:5434/wasit_test' npx vitest run

# 3) إيقاف نظيف
pg_ctl -D /workspace/pgdata-test-02 stop
```

ملاحظات:
- `setup.ts` يُعيد إنشاء `wasit_test` في كل تشغيل ⇒ لا حاجة لتهيئة مسبقة غير `createdb` الأولى.
- الزمن المتوقع: تهيئة العنقود دقيقة، والحزمة الكاملة ~20–40 دقيقة (240 ملفاً، تسلسل إجباري `fileParallelism:false`).
- إن رغبت في **عدم** تشغيل قاعدة إطلاقاً: الملفات التي لا تلمس القاعدة تُشغَّل الآن فعلاً بـ
  `TEST_DATABASE_URL='postgresql://x:y@127.0.0.1:5434/wasit_test' SKIP_DB_SETUP=1 npx vitest run <files>`
  (نتيجتها المُقاسة في `05`: **72/73 ملفاً · 1086 ناجحاً · 14 متخطّى · 0 فاشل**).

## 5. الحزمة التي ستحتاج القاعدة (المحظورة الآن)

| المجموعة | أمثلة | الحالة |
| --- | --- | --- |
| الحالات الثلاث لجسر الضرائب | `tests/tax-engine.test.ts` (P1) | **مكتوبة، غير مُشغَّلة** |
| Tool Gateway | `tests/r2-tool-gateway.test.ts`, `ai-gateway-enforcement-01`, `ai-killswitch-fleet-01` | محظورة |
| بقية RBAC/العزل التكاملي | `unit/agent-scope-enforcement`, `ai-core`, `security-privacy` | محظورة |
| الترحيلات | `tests/ai029-migration-key-unique.test.ts` (يتصل مباشرة بـ`pg`) | محظورة |
| المال/الدفع/التسوية | `money-path-invariants`, `settlement-ledger`, `refund-*` | محظورة |
| E2E (Playwright) | `e2e/*.spec.ts` | خارج نطاق هذه الجولة (تحتاج خادمين + متصفح) |

## 6. الخطر المتبقي (مُعلن)

`SKIP_DB_SETUP=1` **لا يمنع** اختباراً يكتب في القاعدة لو كانت قائمة؛ هو يتخطّى التهيئة فقط.
لذلك في التشغيل الكامل يجب أن يكون العنقود على **5434 حصراً** و`5432` متوقفاً — وهو ما يفترضه الإجراء أعلاه.
