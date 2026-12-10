# 05 — نتائج الاختبارات والبناء (المُشغَّلة فعلاً)

**التاريخ:** 2026-12-09 · **الفرع:** `integration/unification-01` @ `e6782e9`
**القاعدة الذهبية:** كل رقم أدناه من تشغيل حقيقي في هذه الجلسة. ما لم يُشغَّل مذكور صراحةً في §5.

---

## 1. اللوحة

| # | الفحص | الأمر | النتيجة |
| --- | --- | --- | --- |
| 1 | Typecheck الخادم | `npx tsc --noEmit` (packages/server) | **exit 0** — صفر أخطاء |
| 2 | Typecheck الويب | `npx tsc --noEmit` (packages/web) | **exit 0** — صفر أخطاء |
| 3 | بناء الخادم | `npx tsc -p tsconfig.build.json` | **exit 0** |
| 4 | اختبارات الويب | `npx vitest run` (packages/web) | **11 ملفاً · 122/122** |
| 5 | بناء الويب | `npx vite build` | **ناجح** (3.35s) |
| 6 | حزمة الخادم بلا قاعدة | `SKIP_DB_SETUP=1 … npx vitest run <73 ملفاً>` | **72 ناجحاً · 1 متخطّى · 0 فاشل** — 1100 حالة: **1086 ناجحة · 14 متخطّاة** |
| 7 | حزمة `watchdog` | `npx vitest run` + `tsc --noEmit` | **16 ملفاً · 115/115** · typecheck 0 |
| 8 | علامات تعارض الدمج | `git grep -E '^(<<<<<<<|>>>>>>>)'` | **0** |
| 9 | سلامة التاريخ | `merge-base --is-ancestor` لكل فرع من 7 | **7/7 OK** · ملفات ناقصة: **0** |

## 2. المجموعات ذات الصلة المباشرة بمهمة الإغلاق

| المجموعة | الملف | النتيجة |
| --- | --- | --- |
| جسر الضرائب (جديد) | `tests/unit/tax-bridge.test.ts` | **24/24** |
| محرّك الضرائب العالمي | `tests/global-tax-engine.test.ts` | **68/68** |
| ضريبة الوساطة/العمولة | `tests/intermediary-commission-tax.test.ts` | **23/23** |
| RBAC (مصفوفة بلا DB) | `tests/perm01-admin-revenue-report.test.ts` | **17/17** |
| عزل نطاق الوكلاء | `unit/agent-scope-contract` **23/23** · `unit/agent-scope-isolation` **21/21** | ✔ |
| كتالوج الوكلاء | `tests/r1-agent-catalogue.test.ts` | **27/27** |
| WCDC | `tests/wcdc-01-rules.test.ts` | **13/13** |
| أمن الشبكة/الرؤوس | `client-ip` **33/33** · `security-headers` **4/4** · `secret-scan` **3/3** | ✔ |
| بوابة قاعدة الاختبار | `tests/unit/test-db-guard.test.ts` | **10/10** |

## 3. المتخطّى (14 حالة) — بسببه

| الملف | المتخطّى | السبب |
| --- | --- | --- |
| `tests/p2-video-image-render.test.ts` | 6 من 7 | `ffmpeg` غير مثبّت في الحاوية |
| `tests/unit/voice-pack.test.ts` | 1 من 19 | حزمة صوت غير متاحة |
| `tests/voice-piper-integration.test.ts` | 7 من 7 | piper (TTS) غير مثبّت |

هذه **ليست فشلاً**: المجموعات تُعلن تخطّيها بنفسها عند غياب الأداة.

## 4. انحدار أُصلح أثناء الجولة

`tests/secret-scan.test.ts` (موجود على `master`) كان **يفشل** على الفرع المدمج:
ثلاثة حرفيات أدخلتها الفروع المدمجة لا تُعلن نفسها كـfixture، والحارس يستثني فقط ما يُعلن نفسه
(`test|dummy|fake|sample|placeholder|…`).

| الملف | قبل | بعد |
| --- | --- | --- |
| `packages/server/tests/pilot-operational-validation.test.ts` | `'sensitive-looking-value-42'` | `'sample-sensitive-looking-value-42'` |
| `watchdog/tests/delivery-security.test.ts` | `'synthetic-provider-token-abc'` | `'dummy-provider-token-abc'` |
| `watchdog/tests/drills/scenarios.ts` | `'wrong-synthetic-key-…'` | `'wrong-dummy-key-…'` |

القيم بقيت وهمية، ولم يُخفَّف الفحص. بعد الإصلاح: `secret-scan` **3/3** و`pilot-operational-validation` **34/34**
و`watchdog` **115/115**.

## 5. ما لم يُشغَّل (وسببه)

| ما لم يُشغَّل | السبب |
| --- | --- |
| حزمة الخادم الكاملة (~240 ملفاً) | تحتاج PostgreSQL على `127.0.0.1:5434` — لا عنقود يعمل، ولم أشغّله (`03`, `07`) |
| 3 حالات جسر الضرائب في `tests/tax-engine.test.ts` | نفس السبب |
| Tool Gateway: `r2-tool-gateway`, `ai-gateway-enforcement-01`, `ai-killswitch-fleet-01` | تتصل بقاعدة بيانات |
| `ai029-migration-key-unique` | يتصل بـ`pg` مباشرة |
| E2E (Playwright) | يحتاج خادمين + قاعدة + متصفح |
| `db:migrate` / `seed` | لم تُنفَّذ عمداً — لا قاعدة |

## 6. حدّ الإثبات

- الأرقام أعلاه **جديدة** (تشغيل اليوم)، لا منقولة من سجلات سابقة.
- لا mocks ولا route interception في أي مجموعة مُشغَّلة.
- لا يمكن الادّعاء بأن «الحزمة الكاملة خضراء» — 240 ملفاً لم تُشغَّل كلها؛ المُثبت هو 73 ملفاً بلا قاعدة + 11 ملفاً للويب + 16 لـ`watchdog`.
