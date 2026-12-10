# 10 — الاختبارات المستثناة وأسبابها

> **تصحيح صادر عن PHASE 4 (2026-12-09):** النسخة الأولى من هذا الملف نسبت التخطّي إلى **ffmpeg** في
> `ai-video-agent` و`p2-video-image-render`، وافترضت أن `marketing-video` يفشل لغياب ffmpeg.
> **الواقع:** `ffmpeg-static 7.0.2` **مثبّت ويعمل** داخل `node_modules`، وشرط التخطّي الحقيقي في تلك الملفات
> هو `resolveVoice('en')` ⇒ **piper**. الأعداد لم تتغيّر (17 + 34)، لكن التصنيف صُحّح أدناه.

**قاعدة صارمة:** ما لم يُنفَّذ **ليس نجاحاً**. كل بند أدناه مسجَّل كـ«غير منفَّذ» أو «متخطّى»، لا كـ«ناجح».

---

## 1. مستثنى كلياً (لم يُشغَّل)

| الملف | الحالات | السبب الحقيقي | الأثر |
| --- | --- | --- | --- |
| `tests/marketing-video.test.ts` | **17** (عدّ نصّي لـ`it()`) | **لا عائق أداة**: ffmpeg موجود. استُثني بقرار خاطئ مني في PHASE 3 (ظنّ أن ffmpeg غائب) | 17 حالة **قابلة للتشغيل** في جولة قاعدة بيانات قادمة |

**الأمر المستخدم حينها:** `npx vitest run --exclude 'tests/marketing-video.test.ts'`.

## 2. ملفات تخطّت نفسها (3 ملفات · 20 حالة)

| الملف | الحالات | شرط التخطّي | الأداة الناقصة |
| --- | --- | --- | --- |
| `tests/ai-video-agent.test.ts` | 7 | `describe.skipIf(!voiceReady)` | **piper** (`resolveVoice('en')` بلا صوت) |
| `tests/agent-video-download.test.ts` | 6 | `describe.skipIf(resolveVoice('en').voice === null)` | **piper** |
| `tests/voice-piper-integration.test.ts` | 7 | `skipReason !== ''` (محرّك/أصوات) | **piper** |

## 3. حالات متخطّاة داخل ملفات ناجحة (14 حالة)

| الملف | المتخطّى / الكل | شرط التخطّي | السبب |
| --- | --- | --- | --- |
| `tests/p2-video-image-render.test.ts` | 6 / 7 | `skipIf(!voiceReady)` | **piper** (وليس ffmpeg) |
| `tests/unit/voice-pack.test.ts` | 1 / 19 | `it.skipIf(piperSkipReason)` | **piper** |
| `tests/market-isolation.test.ts` | 7 / 14 | `skipIf(MARKET_RLS_APPLIED !== '1')` | DDL عزل الأسواق غير مُطبَّق (قرار مالك) |
| **المجموع** | **14** | | |

مع §2 ⇒ **34 حالة متخطّاة** (مطابق لسطر `Tests 3548 passed | 34 skipped`).

## 4. خارج النطاق أصلاً

| ما | لماذا |
| --- | --- |
| E2E (Playwright) | يحتاج خادمين + قاعدة تطوير + متصفح — خارج تفويض جولة PHASE 3 |
| `packages/web` E2E | نفس السبب (حزمة الويب الوحدوية 122/122 نُفِّذت) |

## 5. ما يلزم لتحويل هذه إلى منفَّذة

| البند | الشرط | العدد |
| --- | --- | --- |
| `marketing-video` | قاعدة اختبار فقط | 17 |
| `market-isolation` | قاعدة + `MARKET_RLS_APPLIED=1` (بموافقتك) | 7 |
| مجموعات piper الخمس | `npm run voices:setup` (piper + 4 أصوات) | 27 |
