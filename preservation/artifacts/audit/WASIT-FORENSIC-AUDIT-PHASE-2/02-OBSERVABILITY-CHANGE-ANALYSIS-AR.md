# 02 — تحليل تغيير `observability.test.ts` (+361/−4)

**الملف:** `packages/server/tests/observability.test.ts` · **الحجم:** 45,930 بايت · **mtime:** 2026-12-08 09:11 · **SHA-256:** `76fa35213bb3…`
**الـdiff الكامل:** `evidence/observability-test.full.diff`

---

## 1. المقاطع السبعة

| # | Hunk | + | − | المحتوى | المصدر المرجَّح |
| --- | --- | --- | --- | --- | --- |
| H1 | `@@ -1,4 +1,4 @@` | 1 | 1 | إضافة `afterEach` إلى استيراد vitest | P0-3 |
| H2 | `@@ -9,6 +9,7 @@` | 1 | 0 | `import { auditLogs }` | P0-3 |
| H3 | `@@ -17,13 +18,22 @@` | 9 | 0 | `defaultRules`, `schedulerMonitoringEnabled`, `env`, و5 رموز من `heartbeat.ts` | P0-3 |
| H4 | `@@ -85,6 +95,7 @@` | 1 | 0 | تنظيف `alert_scheduler_stale` في `afterAll` | P0-3 |
| H5 | `@@ -95,6 +106,7 @@` | 1 | 0 | نفس التنظيف في `beforeEach` | P0-3 |
| H6 | `@@ -316,10 +328,143 @@` | 136 | 3 | **9 اختبارات «scheduler silence»** + إصلاح mock | **P0-3 scheduler-silence-fix** (تقرير 12-06 20:16) |
| H7 | `@@ -386,6 +531,218 @@` | 212 | 0 | **15 اختباراً «R-1»** (سلوك القاعدة حسب إعدادات التشغيل) | **P0-3 R1-FIX** (تقرير 12-08 08:18) |

**المجموع: +361 / −4** — مطابق تماماً للرقم في التقرير السابق.

---

## 2. عزل التفويض

| البند | السطر |
| --- | --- |
| الإضافة المصرّحة | **السطر 416** من الملف الحالي |
| النص | `then: (r) => Promise.resolve([]).then(r)` داخل mock باسم `failingDb` |

```ts
const failingDb = {
  select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [], then: (r) => Promise.resolve([]).then(r) }) }) }),
  insert: () => { throw new Error('db write failed'); },
```

**التفويض يغطي هذا السطر وحده.** الباقي 360 سطراً ليس ضمنه.

---

## 3. التصنيف سطراً بسطر

| المقطع | الأسطر المضافة | التصنيف | التبرير |
| --- | --- | --- | --- |
| السطر 416 (`then`) | 1 | **AUTHORIZED** | التفويض الصريح الوحيد |
| H1 (استيراد `afterEach`) | 1 | **UNVERIFIED** | لازم للاختبارات المضافة؛ لا تفويض مستقل |
| H2 (`auditLogs`) | 1 | **UNVERIFIED** | نفس السبب |
| H3 (9 أسطر استيراد) | 9 | **UNVERIFIED** | نفس السبب |
| H4 + H5 (تنظيفان) | 2 | **UNVERIFIED** | يخدم عزل الاختبارات الجديدة |
| H6 — 9 اختبارات + mock + تعليقات | 135 | **UNVERIFIED** (قابل للنسبة إلى P0-3) | يطابق تقرير `WASIT-OBS-01-P0-3-SCHEDULER-SILENCE-FIX` |
| H7 — 15 اختباراً (R-1/R-1b) | 212 | **UNVERIFIED** (قابل للنسبة إلى R-1) | يطابق تقرير `WASIT-OBS-01-P0-3-R1-FIX` |

**PARTIALLY_AUTHORIZED** ينطبق على **الملف** ككل (سطر مصرّح + 360 غير محسوم)، لا على أي سطر بمفرده.
**UNAUTHORIZED** لا ينطبق هنا: كل الإضافات اختبارية، ومصدرها مرصود في تقارير OBS.

---

## 4. الاختبارات المضافة (الأسماء الفعلية)

### H6 — «scheduler silence» (9)
1. `registers the scheduler-staleness rule in the default rule set when monitoring is on`
2. `stays quiet while the alert loop keeps beating`
3. `fires once the heartbeat is older than the threshold`
4. `keeps the alert firing while evaluations continue without a new beat`
5. `never lets an evaluation refresh the scheduler heartbeat`
6. `does not refresh the heartbeat when the evaluation pass itself fails`
7. `does not produce false alerts when evaluation is re-run`
8. `grants one window of grace when no heartbeat exists yet, then fires`
9. `resolves the staleness alert when the loop beats again`

### H7 — «R-1» (15)
`never registers the rule while the scheduler is disabled` · `never registers … while alert monitoring is disabled` · `registers … when both enabled` · `does not raise a false CRITICAL when the scheduler is not required` · `fires once the heartbeat is stale while monitoring is enabled` · `resolves … when the heartbeat returns` · `leaves every other default rule untouched in both modes` · `returns to the configured behaviour when the flags change back` · `closes the open alert when alert monitoring is turned off` · `closes the open alert when the scheduler is turned off` · +4 حالات مساعدة داخل نفس الـdescribe.

---

## 5. الارتباط بملفات أخرى

| الملف | العلاقة | الدليل |
| --- | --- | --- |
| `src/lib/scheduler.ts` (+7/−1) | مصدر `schedulerMonitoringEnabled` / تسجيل القاعدة | mtime 12-06 20:14 · تقرير P0-3 يذكره |
| `src/lib/observability/alerts.ts` (+106/−12) | منطق القاعدة `alert_scheduler_stale` | mtime 12-08 08:29 · تقرير R1-FIX |
| `src/lib/observability/heartbeat.ts` (جديد) | `ALERT_LOOP_HEARTBEAT` / `recordHeartbeat` | mtime 12-06 19:49 |
| `src/lib/env.ts` (+10) | `schedulerMonitoringEnabled` | 12-08 09:44 |
| `tests/p2-1-heartbeat-emitter.test.ts` (جديد) | اختبار الإرسال الخارجي | 12-08 09:46 |
| `src/index.ts` (+10) | تشغيل/إيقاف الحلقة | 12-08 09:44 |

**الاستنتاج:** التغيير **متماسك تقنياً** ومتصل بسلسلة OBS-01 P0-3، وليس تعديلاً معزولاً.

---

## 6. تاريخ كل تغيير

| الطبقة | الوقت | الدليل |
| --- | --- | --- |
| H6 (scheduler silence) | ~2026-12-06 20:14 | تقرير P0-3 (20:16) + mtime `scheduler.ts` |
| H7 (R-1) | ~2026-12-08 08:18–08:29 | تقرير R1-FIX (08:18) + mtime `alerts.ts` (08:29) |
| H1–H5 + آخر لمسة | 2026-12-08 09:11 | mtime الملف |

**الحد الأدنى للمعرفة:** mtime يعطي آخر كتابة فقط (09:11). التوزيع أعلاه استنتاج من تطابق المحتوى مع التقارير، **وليس** من تاريخ Git (الملف غير ملتزم).

---

## 7. هل يمكن نسبة التغيير لجلسة محددة؟

| المصدر | النتيجة |
| --- | --- |
| Git history | ❌ الملف غير ملتزم — لا تاريخ |
| reflog | ❌ لا يذكر ملفات |
| سجلات OpenHands | ❌ غير متاحة محلياً |
| التقارير | ✅ P0-3 + R1-FIX + P2-1 تذكره |

**الحكم:** النسبة إلى **مهام** ممكنة؛ النسبة إلى **جلسة** غير ممكنة.
