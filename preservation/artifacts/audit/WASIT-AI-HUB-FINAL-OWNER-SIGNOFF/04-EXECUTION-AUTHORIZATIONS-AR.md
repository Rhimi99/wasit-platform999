# 04 — الموافقات التنفيذية المنفصلة

> **قاعدة:** كل فئة تُوقَّع وحدها. **لا فئة تُغني عن أخرى**، ولا تُقرأ ضمنياً من موافقة سابقة.

---

## أ) اعتماد تصميم (Design Approval)

| البند | التفصيل |
| --- | --- |
| **ما يفتحه** | الموافقة على الشكل والسلوك والسياسة — **لا شيء يُنفَّذ** |
| **ما لا يفتحه** | لا كود · لا migration · لا تفعيل · لا commit |
| **البنود** | AP1 · AP5 · AP7(القيم) · AP9 · AP10 · AP13(الشحن) · D19 · CL1 · G1–G6 |
| **الدليل المطلوب** | توقيع في `01 §2/أ` |

---

## ب) تفويض تعديل كود (Code Modification)

| البند | التفصيل |
| --- | --- |
| **ما يفتحه** | كتابة ملفات جديدة وتعديل ملفات محددة على الفرع |
| **ما لا يفتحه** | migration · تفعيل · commit · push · تعديل `packages/shared/**` |
| **الملفات المسموحة (P1a)** | `db/schema/conversations.ts` (جديد) · `db/schema/index.ts` · `db/schema/agents.ts` (أعمدة) · `modules/ai/conversations/**` (جديد) · `modules/ai/routes.ts` · `app.ts` · `lib/env.ts` (إضافة فقط) · `lib/observability/metrics.ts` · `tests/ai-hub-*.test.ts` |
| **الملفات الممنوعة** | `packages/shared/**` · `modules/payments/**` · `modules/ai/copilot/**` · `lib/ai/tool-*` · `modules/ai/agent-scope.ts` · `modules/ai/agent-implementations.ts` |
| **البنود** | AP6 · AP8 · AP3(كتابة) · AP7(تحقق) · AP9(interpreter) · AP12(حساب) · G2/G3/G4/G6 |
| **المؤجل (لا يُشمَل)** | AP4 (P1b) · AP11 (P1c) |

**قاعدة الملفات المتداخلة:** أي تعديل على `lib/env.ts` يمرّ بإجراء `06` (دمج إضافي محروس). **`lib/scheduler.ts` لا يُلمس في P1a.**

---

## ج) تفويض إنشاء migration (Migration Creation)

| البند | التفصيل |
| --- | --- |
| **ما يفتحه** | إنشاء ملف migration + تحديث `meta/` عبر `npm run db:generate` — **بلا تنفيذ** |
| **ما لا يفتحه** | تشغيله على أي قاعدة · كتابة بيانات |
| **المحتوى المسموح** | 4 `CREATE TABLE` · 5 `CREATE TYPE` · `ALTER TABLE agent_tasks ADD COLUMN` (12 عموداً nullable/defaulted) · فهارس · `check` constraints |
| **الممنوع** | `DROP` · `ALTER TYPE ... RENAME` · تعديل أعمدة قائمة · `NOT NULL` على جدول حي · backfill |
| **البنود** | AP2 · AP7(check) · AP7a(enum) · AP12(أعمدة) |
| **التحقق قبل التوقيع** | مراجعة الملف: لا `DROP`, لا `UPDATE`, كل الأعمدة nullable أو لها default |

---

## د) تفويض تشغيل migration — بيئة ببيئة

| البيئة | الأمر | التفويض | ملاحظة |
| --- | --- | --- | --- |
| `wasit_test` | `vitest run` (يعيد البناء) | **ضمني داخل تشغيل الاختبارات** | قاعدة مؤقتة |
| `wasit_dev` | `npm run db:migrate` | ☐ **صريح** | بيانات تطوير |
| `wasit_demo` | `npm run db:migrate` | ☐ **صريح + نافذة** | بيانات عرض عام |
| staging | `npm run db:migrate` | ☐ **صريح + نسخة احتياطية** | — |
| production | — | ❌ **خارج نطاق P1a** | يحتاج خطة نشر |

**ممنوع دائماً:** `db reset` · `db push` · `DROP SCHEMA` · أي أمر يمسّ بيانات قائمة.

**لا يُشتق من (ج):** إنشاء الملف لا يعني إذن تشغيله.

---

## هـ) تفويض تفعيل راية أو خدمة

| الراية | الافتراضي | ما يحدث عند `true` | التفويض |
| --- | --- | --- | --- |
| `AI_HUB_ENABLED` | `false` | تُفتح 7 مسارات | ☐ صريح |
| `AI_HUB_QUEUE_ENABLED` | `false` | تنفيذ غير متزامن | ☐ صريح (P1b) |
| `AI_HUB_RETENTION_ENABLED` | `false` | **حذف محادثات** | ☐ صريح + D14 |
| `AI_HUB_AUTO_ARCHIVE_DAYS` | `0` | أرشفة تلقائية | ☐ صريح (P1c) |
| `AI_HUB_LLM_INTERPRET` | `false` | استدعاء مزوّد خارجي | ☐ صريح + D1 |
| مزوّد LLM / مفتاح | غير مفعّل | تكلفة + بيانات خارجية | ☐ صريح + D1 |

**قاعدة:** لا راية تُفعَّل في بيئة لم تُختبر فيها. وقبل أي تفعيل: نسخة احتياطية + خطة رجوع.

---

## و) تفويض Git والنشر

| البند | الأمر | التفويض | ملاحظة |
| --- | --- | --- | --- |
| commit | `git commit` | ☐ | رسالة واضحة + `Co-authored-by` |
| push | `git push` | ☐ | فرع منفصل فقط |
| PR / merge | `create_pr` / merge | ☐ | لا merge إلى `master` بلا مراجعة |
| نشر | build + deploy | ☐ | خارج P1a |

**لا commit تلقائي بعد التسليم.** التوقف بعد التقرير إلزامي.

---

## جدول الترابط

| الفئة | تفتح | لا تفتح |
| --- | --- | --- |
| A تصميم | لا شيء تنفيذي | B · C · D · E · F |
| B كود | ملفات محددة | C · D · E · F |
| C إنشاء migration | ملف migration | D · E · F |
| D تشغيل | تطبيق على بيئة | E · F |
| E تفعيل | سلوك في بيئة | F |
| F Git | حفظ/نشر | أي تعديل إضافي |

---

## ما سيُنفَّذ حرفياً في كل خطوة (شفافية)

| الخطوة | الأمر/الإجراء الدقيق |
| --- | --- |
| إنشاء migration | `cd packages/server && npm run db:generate` ثم مراجعة الملف يدوياً |
| تشغيل dev | `cd packages/server && npm run db:migrate` |
| اختبارات | `TEST_DATABASE_URL=…_test npx vitest run` |
| typecheck | `cd packages/server && npx tsc --noEmit` + `cd packages/web && npx tsc --noEmit` |
| commit | `git add <ملفات محددة> && git commit -m "…"` (بلا `-a`) |
| push | `git push -u origin feat/ai-hub-p1a-conversations` |
