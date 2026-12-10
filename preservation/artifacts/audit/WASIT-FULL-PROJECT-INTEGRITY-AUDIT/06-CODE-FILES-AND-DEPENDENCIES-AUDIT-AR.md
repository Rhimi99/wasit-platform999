# 06 — تدقيق ملفات الكود والاعتماديات

---

## 1. نظافة الشجرة

| الفحص | النتيجة | التقييم |
| --- | --- | --- |
| ملفات مصدر غير مُشار إليها | **0** (12 ملفاً بلا مرجع كلها نقاط دخول scripts/migrate) | ✅ |
| `TODO` / `FIXME` / `HACK` / `XXX` | **0** في `server/src` و`web/src` | ✅ |
| ملفات `.orig` / `.rej` / `.bak` / `.tmp` | **0** | ✅ |
| `.only` في الاختبارات | **0** | ✅ |
| اختبارات مُعلَّقة | **13** `skipIf` شرطية (piper/TTS غير متاح) — لا `skip` دائم | ✅ |
| أسرار مكتوبة | **0** (فحص tokens/keys/private keys) | ✅ |
| `node_modules` متتبَّع | **0** | ✅ |
| `logs/`, `test-results/`, `backups/`, `.env*` | مستثناة و**غير متتبعة** | ✅ |

---

## 2. الملفات الكبيرة

| الملف | الأسطر | الحكم |
| --- | --- | --- |
| `web/src/lib/i18n.ts` | **9,687** | بيانات ترجمة — مقبول، لكن التقسيم لكل لغة يسهّل المراجعة |
| `server/modules/ai/agent-implementations.ts` | **3,033** | ⚠️ تجاوز حدّ الصيانة — مرشح للتقسيم حسب الوكيل |
| `web/src/lib/types.ts` | 2,707 | أنواع مشتركة — مقبول |
| `server/modules/payments/service.ts` | 2,309 | ⚠️ قلب مالي كبير — يستحق تقسيم (payment/settlement/refund) |
| `web/src/lib/api.ts` | 2,070 | طبقة API واحدة — مقبول لكنها كبيرة |
| `server/modules/ai/catalogue.ts` | 1,343 | بيانات تعريفية |
| `server/modules/ai/agents.ts` | 1,198 | منطق + RBAC |
| `server/modules/ai/metrics.ts` | 1,132 | استعلامات تقارير |
| `server/modules/ai/memory.ts` | 1,004 | ذاكرة معزولة |

**ملاحظة:** `packages/server/dist/` موجودة على القرص (بناء سابق) — مستثناة من Git لكنها تشغل مساحة وقد تُربك القراءة.

---

## 3. التكرار

| # | البند | الحجم | الحكم |
| --- | --- | --- | --- |
| D1 | `inventory/service.resolveOwnedSellerId` ⟷ `lib/seller-ownership.resolveOwnedSellerIds` | ~20 سطراً مكررة | **يجب التوحيد** |
| D2 | `lib/notifications-service.ts` (22) ⟷ `modules/notifications/service.ts` (96) | غلاف | مقبول |
| D3 | `kill-switch.ts` ⟷ `execution-switch.ts` | واجهة توافق | مقبول وموثّق |
| D4 | `ai/metrics.ts` ⟷ `ai/agent-metrics.ts` | تسمية | يجب إعادة التسمية |
| D5 | `entities.getMyEntities` ⟷ `directory.listMyEntities` | تسمية | توضيح |
| D6 | 20 سكربت `ui-*.mjs` | متشابهة البنية | توحيد في `scripts/audit/` |

**لا تكرار كود مالي أو صلاحيات.**

---

## 4. حلقة الاعتماد

`lib/media/tts.ts` ⟷ `lib/media/voice-pack.ts` — الحل الوحيد في 354 ملفاً.
**إصلاح مقترح:** نقل `VideoLanguage`/`isVideoLanguage` إلى `lib/media/video-types.ts` (موجود).

---

## 5. الاعتماديات

| الحزمة | التبعيات | التقييم |
| --- | --- | --- |
| `server` | **12**: hono, drizzle-orm, postgres, zod, argon2, decimal.js, ffmpeg-static, ffprobe-static, otplib, pino, undici… | ✅ مبرَّرة |
| `web` | **4**: react, react-dom, react-router-dom, recharts | ✅ الحد الأدنى |
| `shared` | **0** | ✅ |
| `watchdog` | **0** | ✅ |
| الجذر (dev) | **1**: `@playwright/test` | ✅ |

### 5.1 اعتماديات غير Node

| البند | الأثر |
| --- | --- |
| `ffmpeg-static` / `ffprobe-static` | ثنائيات كبيرة (~80MB) تُثقل الحزمة — لكنها لازمة لفيديو التسويق |
| `vendor/piper/` (TTS) | ثنائي خارجي عبر `scripts/install-tts.sh` — **غير موجود في المستودع** ⇒ ميزة الصوت تعمل فقط بعد تثبيت يدوي (وهذا سبب `skipIf` في الاختبارات) |
| PostgreSQL 17 | ليس في الحزمة؛ يُثبَّت يدوياً (موثّق) |

**لا تبعيات مهجورة ولا نسخ مكررة من مكتبات.**

---

## 6. ملفات مشكوك فيها

| الملف | التصنيف | الحكم |
| --- | --- | --- |
| `lib/payments/sandbox-payment.ts` | كود اختبار في مسار الإنتاج | ✅ محمي بـ`demo:true` + رفض `resolvePaymentProvider` |
| `lib/demo-account.ts` / `demo-credentials.ts` | كود ديمو | ✅ محمي بـ`DEMO_*` + `NODE_ENV` |
| `modules/auth/routes.ts` → `/dev/verification-link` | أداة تطوير | ✅ محجوبة في production |
| `lib/ai/kill-switch.ts` | واجهة توافق | ✅ موثّقة |
| `modules/tax/service.ts` | وحدة صغيرة (381) | ✅ لكنها **بديل ناقص** لمحرك الفروع (F-101) |
| `scripts/ui-*.mjs` (20) | أدوات تدقيق يدوية | ⚠️ فوضى تنظيمية |
| `packages/server/dist/` | ناتج بناء | ⚠️ بقايا على القرص |

---

## 7. ما هو **خارج Git** (مصدر خطر)

| البند | الحجم | التصنيف |
| --- | --- | --- |
| `watchdog/` (38 ملف مصدر) | ~2,300 سطر | ORPHANED — حزمة كاملة غير متتبعة |
| `web/src/features/monitoring/` (4) | ~1,300 سطر | ORPHANED |
| `web/src/pages/AdminMonitoringPage.tsx` | 99 | ORPHANED |
| `docs/COMPLETE-PLATFORM-PROFILE` | 190KB | ORPHANED |
| `lib/product-image-source.ts` + تعديلات | — | RISK (تغيير سلوك غير ملتزم) |
| `/workspace/audit/*` (41 مجلداً) | ~7MB | RISK — كل التصميم والقرارات خارج النسخة |

---

## 8. النتائج

| # | النتيجة | التصنيف | الأولوية |
| --- | --- | --- | --- |
| C-1 | صفر كود ميت، صفر TODO، صفر أسرار، صفر `.only` | CORE | — |
| C-2 | تكرار منطق الملكية (D1) | DUPLICATE | P2 |
| C-3 | حلقة اعتماد media | ORPHANED (هامشي) | P3 |
| C-4 | `agent-implementations.ts` و`payments/service.ts` كبيران | RISK (صيانة) | P3 |
| C-5 | 20 سكربت `ui-*.mjs` في الجذر | ORPHANED | P3 |
| C-6 | `watchdog/` + monitoring + product-image-source خارج Git | RISK | P2 |
| C-7 | اعتماد TTS على `vendor/piper` غير المتتبَّع | UNVERIFIED (نشر) | P3 |
| C-8 | `dist/` قديمة على القرص | ORPHANED | P3 |

---

## 9. الحكم

| السؤال | الجواب |
| --- | --- |
| هل الكود نظيف؟ | **نعم بدرجة عالية** — من أفضل ما يُقاس: 0 ملف ميت، 0 TODO |
| هل توجد ملفات مكررة؟ | **تكرار منطقي واحد** + تشابهات تسمية |
| هل توجد اعتماديات زائدة؟ | **لا** — 12/4/0/0 |
| هل توجد بقايا تجريبية؟ | **نعم** (watchdog, monitoring, ui scripts, dist) لكنها معزولة |
| هل هناك كود خطر في الإنتاج؟ | **لا** — كل ما يبدو كذلك محمي براية أو حارس |
