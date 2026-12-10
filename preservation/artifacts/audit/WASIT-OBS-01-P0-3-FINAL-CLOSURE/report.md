# WASIT — OBS-01 / P0-3 — FINAL REVIEW & CLOSURE

**المعرّف:** WASIT-OBS-01-P0-3-FINAL-CLOSURE
**التاريخ:** 2026-11-20
**الفرع المراجَع:** `fix/obs-01-p0-3-scheduler-silence`
**نوع الجلسة:** مراجعة تدقيق فقط — **لم يُعدَّل أي ملف مشروع**

---

# 0. الحكم

# ✅ **PASS WITH LIMITATIONS**

الإصلاح **صالح للإغلاق والاحتفاظ به على فرعه المستقل**، بعد توثيق القيود التالية:

| # | القيد | الأثر |
| --- | --- | --- |
| **L-1** | **لم تُعَد تشغيل اختبارات vitest** — الحاوية أُعيد إنشاؤها ولا يوجد PostgreSQL فيها، وتثبيته/تشغيله ممنوع بنصّ التفويض | لا دليل تشغيل جديد للاختبارات المعتمدة على DB. عُوّض بفحص runtime بلا قاعدة بيانات (10/10) + مراجعة ساكنة كاملة + نتائج الجلسة السابقة الموثّقة |
| **L-2** | القاعدة **مسجّلة دائماً** بينما حلقة التنبيه **اختيارية** (`SCHEDULER_ENABLED=false` و`OBS_ALERTS_ENABLED=false` افتراضياً) | أي تقييم بعد 15 دقيقة من الإقلاع في إعداد افتراضي يُطلق CRITICAL دائماً — انظر R-1 |
| **L-3** | النبضة **داخل العملية** | لا تكتشف موت العملية؛ تحتاج مراقباً خارجياً (P0-1/P0-2) |
| **L-4** | النبضة **لكل عملية** | في نشر متعدّد النسخ، تقييم على نسخة غير التي تشغّل الحلقة يُنتج إنذاراً كاذباً — انظر R-2 |

**لا يُشترط أي إصلاح لإغلاق P0-3**: كل نقاط القبول العشرية ناجحة، والقيود أعلاه تصميمية/بيئية وموثّقة، وليست عيوباً في تنفيذ P0-3 نفسه.

---

# 1. التحقق من Git

| البند | القيمة |
| --- | --- |
| الفرع الحالي | `fix/obs-01-p0-3-scheduler-silence` |
| `HEAD` | `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9` |
| `master` | `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9` |
| `origin/master` | `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9` |
| staging | **فارغ** (`git diff --cached` = 0) |
| working tree | 3 معدّلة + 1 جديد + 2 untracked سابقة |
| محذوف | **لا شيء** |
| stash | **لا شيء** |
| فروع أخرى | لم تُحذف ولم تُعَد تسميتها |

```
 M packages/server/src/lib/observability/alerts.ts
 M packages/server/src/lib/scheduler.ts
 M packages/server/tests/observability.test.ts
?? docs/COMPLETE-PLATFORM-PROFILE/          ← سابق للمهمة (محمي)
?? packages/server/src/lib/observability/heartbeat.ts
```

```
git diff --stat dbe4ac8
 src/lib/observability/alerts.ts |  49 +++++++++++++++++++++++++++----------
 src/lib/scheduler.ts            |   8 ++++++-
 tests/observability.test.ts     | 139 ++++++++++++++++++++++++++++++++++++++++++++++++++++++++---
 3 files changed, 182 insertions(+), 14 deletions(-)
```

**مطابقة تامة** لما ورد في تقرير التنفيذ (`WASIT-OBS-01-P0-3-SCHEDULER-SILENCE-FIX`): نفس الفرع، نفس SHA، نفس الملفات، نفس الإحصاء.

**لا تغييرات غير مرتبطة بـP0-3.** الملفان untracked في `docs/COMPLETE-PLATFORM-PROFILE/` موجودان قبل المهمة ولم يُلمسا.

---

# 2. الملفات المراجَعة

| الملف | الحالة | الأسطر المرجعية |
| --- | --- | --- |
| `src/lib/observability/heartbeat.ts` | جديد (79 سطراً) | `:24` الثابت · `:39` baseline · `:41` record · `:55` snapshot · `:71` reset · `:77` helper غير مستخدم |
| `src/lib/observability/alerts.ts` | معدّل | `:135` القاعدة · `:201` العتبة · `:205` `defaultRules` · `:353` `lastEvaluationAt` · `:401` `resetAlertState` |
| `src/lib/scheduler.ts` | معدّل | `:173` `runAlerts` · `:179` النبضة · `:340` المؤقّت |
| `tests/observability.test.ts` | معدّل | 8 اختبارات P0-3 + تنظيف `alert_scheduler_stale` في `beforeEach`/`afterAll` |

---

# 3. المراجعة التقنية — النقاط العشر

## 1) النبضة عند نجاح التقييم فقط — ✅ PASS

```ts
// scheduler.ts:173
const runAlerts = async (): Promise<void> => {
  try {
    await evaluateAlerts(db);
    recordHeartbeat(ALERT_LOOP_HEARTBEAT, Date.now(), 'scheduler');   // :179
  } catch (err) {
    logger.error('alert evaluation failed', { error: (err as Error).message });
  }
};
```

النبضة **آخر شيء** داخل `try`، بعد `await`. لا يوجد أي `recordHeartbeat` آخر في مسار الإنتاج (تحقّق بـ`grep`: الموضع الوحيد `scheduler.ts:179`).

## 2) لا نبضة عند فشل التقييم — ✅ PASS

`evaluateAlerts` يرمي ⇒ يُقفز إلى `catch` ⇒ لا نبضة. مثبت باختبار
`does not refresh the heartbeat when the evaluation pass itself fails` (قاعدة تُطلق ⇒ فشل الكتابة ⇒ `rejects` ⇒ النبضة تبقى قديمة).

## 3) `schedulerStaleRule` داخل `defaultRules()` — ✅ PASS

```ts
// alerts.ts:205
export function defaultRules(): AlertRule[] {
  return [ databaseDownRule, errorRatioRule(0.25), p95LatencyRule(2.5),
           rateLimitRule(200), backupStaleRule(),
           schedulerStaleRule(alertSchedulerStaleMinutes()) ];   // :212
}
```

تحقّق runtime: `defaultRules().length = 6` وتضمّ `alert_scheduler_stale`. مثبت أيضاً باختبار
`registers the scheduler-staleness rule in the default rule set`.

## 4) القاعدة تعتمد على نبضة حقيقية لا على `lastEvaluationAt` — ✅ PASS

```ts
// alerts.ts:142
async evaluate({ now }) {
  const beat = heartbeatSnapshot(heartbeat, now.getTime());
  const staleMinutes = beat.ageMs / 60_000;
  ...
}
```

`lastEvaluationAt` لم يبقَ له أي ذكر داخل أي قاعدة (كل مراجعها: `:216` تعريف، `:353` كتابة، `:397` قارئ للعرض، `:403` تصفير). مثبت runtime: تقييم متكرّر لا يحرّك النبضة (`before === after`).

## 5) `lastEvaluationAt` لا يُحدّث قبل التقييم — ✅ PASS

```ts
// قبل: lastEvaluationAt = now;  ← في رأس الدالة
// بعد: لا شيء قبل الحلقة
for (const rule of rules) { ... }
lastEvaluationAt = now;   // :353 — بعد اكتمال التمرير
```

أثر جانبي مقبول وموثّق: لو رمى التمرير، يبقى `lastEvaluationAt` قديماً. المستهلكان (`/api/admin/observability/*`، لوحة GM) يعرضان «آخر تقييم مكتمل» — وهو المعنى الصحيح.

## 6) baseline عند البدء وغياب أول نبضة — ✅ PASS

```ts
// heartbeat.ts:39
let processStartedAt = Date.now();          // لحظة تحميل الوحدة = بدء العملية
// heartbeat.ts:57
const baselineMs = beat?.lastBeatAt ?? processStartedAt;
```

- بدء حديث بلا نبضة ⇒ عمر صغير ⇒ **صامت** (نافذة سماح كاملة).
- بعد النافذة بلا نبضة ⇒ **يُطلق** مع `lastBeatAt: null` + `baselineAt` (تمييز «لم يبدأ قط» عن «توقّف»).
- مثبت runtime: `no beat at boot: quiet` و`no beat after window: fires with lastBeatAt=null`.
- مثبت باختبار: `grants one window of grace when no heartbeat exists yet, then fires`.

ملاحظة دقيقة: لو استُوردت الوحدة متأخّرة (lazy import) لصار الأساس متأخّراً عن بدء العملية — في التطبيق الحالي تُستورد عند الإقلاع عبر `app.ts` ⇒ غير مؤثر.

## 7) صحة العتبة وعلاقتها بـ`OBS_ALERT_INTERVAL_MINUTES` — ✅ PASS

```ts
// alerts.ts:201
function alertSchedulerStaleMinutes(): number {
  return Math.max(env.OBS_ALERT_INTERVAL_MINUTES * 3, 15);
}
```

- `OBS_ALERT_INTERVAL_MINUTES` افتراضي **5** (`env.ts:542`) ⇒ العتبة **15 دقيقة** = ثلاث دورات فائتة.
- الأسطر في `index.ts:44-45`: `alertsEnabled: env.OBS_ALERTS_ENABLED` و`alertIntervalMinutes: env.OBS_ALERT_INTERVAL_MINUTES` ⇒ **نفس المصدر** للفاصل والعتبة.
- أرضية 15 دقيقة تمنع إنذاراً على تعثّر واحد عند فاصل قصير.
- مثبت runtime: `default threshold derives ... (5 -> 15)`.

⚠️ ملاحظة تصميمية (R-3): العتبة تُشتق من `env` لا من `options.alertIntervalMinutes` الفعلي؛ أي استدعاء `startScheduler` بقيمة مختلفة عن env يُنتج عدم تطابق. المسار الافتراضي متسق.

## 8) سلامة `resetHeartbeats` واستخدامه في الاختبارات — ✅ PASS

```ts
// heartbeat.ts:71
export function resetHeartbeats(atMs: number = Date.now()): void {
  beats.clear();
  processStartedAt = atMs;
}
```

- يُستدعى من `resetAlertState()` (`alerts.ts:405`) — و`resetAlertState` **مستخدم في الاختبارات فقط** (تحقّق: `tests/observability.test.ts:90,101,432,509`)، لا مسار إنتاج.
- يُستدعى مباشرة في اختبار نافذة السماح مع تمرير زمن سابق (بدون sleep) — نظيف وحتمي.
- مثبت runtime: `resetHeartbeats backdates baseline` (5.0 دقيقة).

## 9) Race conditions واحتمال إنذارات كاذبة — ✅ PASS (مع مخاطر موثّقة)

| الحالة | التقييم |
| --- | --- |
| كتابة النبضة | `Map.set` واحدة على حلقة أحداث JS — ذرّية، بلا قفل مطلوب |
| تقييمات متزامنة (مسار الإدارة + المؤقّت) | سلوك سابق غير متغيّر: تسابق على `states` قد يُنتج RESOLVED مكرّراً؛ لا علاقة له بالنبضة |
| نبضة مفقودة بسبب فشل تمرير واحد | العتبة 15 دقيقة ≫ دورة 5 دقائق ⇒ لا إنذار |
| انقطاع DB طويل (> 15 دقيقة) | بعد التعافي: الإنذار يُطلق في التمرير الأول (النبضة تُكتب بعد التقييم) ثم يُحلّ تلقائياً في التمرير التالي — انظر R-6 |
| قفزة ساعة للأمام | احتمال إنذار كاذب (R-4) |
| قفزة ساعة للخلف | آمنة: `Math.max(0, …)` يمنع العمر السالب — مثبت runtime |
| نشر متعدّد النسخ | إنذار كاذب محتمل (R-2) |
| `OBS_ALERTS_ENABLED=false` | إنذار دائم عند أي تقييم بعد 15 دقيقة (R-1) |

## 10) عدم التعارض مع تصميم المراقبة الحالي — ✅ PASS

- تستخدم نفس واجهة `AlertRule` ونفس مسار الانتقال FIRING/RESOLVED مع Audit + Notifier.
- fail-safe القائم (try/catch لكل قاعدة) **لم يتغيّر**.
- لا جداول/هجرات جديدة، لا تغيير في `/metrics`، لا تغيير في `/api/admin/observability/*`.
- إضافة القاعدة ترفع `evaluated` من 5 إلى 6 — لا اختبار أو مستهلك يعتمد رقماً ثابتاً (تحقّق: `routes.ts:126` يمرّره ديناميكياً؛ الاختبار يتحقّق `> 0`).
- لا استيراد دائري: `heartbeat.ts` لا يستورد شيئاً من المشروع.

---

# 4. ما يستطيع P0-3 اكتشافه وما لا يستطيع

## ✅ يستطيع (عندما يُقيَّم من **خارج** الحلقة: مسار الإدارة أو cron خارجي)

| الحالة | يُكتشف بعد |
| --- | --- |
| الحلقة توقّفت (مؤقّت أُلغي، استثناء قاتل، تفريغ الحلقة) | 15 دقيقة |
| الحلقة لم تبدأ أصلاً (إعداد خاطئ) | 15 دقيقة من الإقلاع |
| الحلقة عالقة/مستنفدة (event loop محجوب) | 15 دقيقة |
| تعافي الحلقة | يُحلّ الإنذار تلقائياً في التمرير التالي |

## ❌ لا يستطيع

| الحالة | السبب | الجهة |
| --- | --- | --- |
| **موت العملية بأكملها** | لا عملية = لا تقييم = لا إنذار | P0-1/P0-2 (مراقب خارجي) |
| **توقف الحلقة مع بقاء العملية** | يُكتشف فقط إذا قيّم **طرف خارج الحلقة**؛ التقييم الذاتي لا يُثبت موته | مسار الإدارة/cron خارجي |
| فشل المُشعِر (webhook/PagerDuty) | خارج نطاق القاعدة | P0-4/P0-5؟ |
| فشل قاعدة منفردة | يُسجَّل ويُتخطّى (fail-safe مقصود) | — |
| انقطاع DB | لا يمكن كتابة `alert_events` أصلاً | `database_down` |
| **موت العملية على نسخة أخرى** في نشر متعدّد | النبضة لكل عملية | R-2 |

**تصريح صريح:** الكود لا يدّعي اكتشاف موت العملية؛ رأس `heartbeat.ts:10-12` ينصّ على ذلك حرفياً.

---

# 5. المخاطر المتبقية (موثّقة، غير مُصلَحة)

| # | الشدّة | الوصف | التوصية (قرار المالك) |
| --- | --- | --- | --- |
| **R-1** | **متوسطة** | القاعدة مسجّلة دائماً، بينما الحلقة اختيارية: `SCHEDULER_ENABLED=false` و`OBS_ALERTS_ENABLED=false` افتراضياً (`env.ts:461-467`, `:538-541`). أي تقييم بعد 15 دقيقة في الإعداد الافتراضي ⇒ CRITICAL دائم. لاحظ أن `backupStaleRule` في الملف نفسه يتبع عرفاً معاكساً: «inert unless configured». | حصر التسجيل في `env.OBS_ALERTS_ENABLED` (أو وسم «حلقة متوقّعة» عند `startScheduler`) — مهمة مستقلة |
| **R-2** | متوسطة | النبضة لكل عملية: تقييم على نسخة B لا يرى نبضة نسخة A ⇒ إنذار كاذب بعد 15 دقيقة | نبضة مشتركة (جدول/Redis) أو ضمان التقييم على نفس النسخة — P0-1/P0-2 |
| **R-3** | منخفضة | العتبة من `env` لا من `options` الفعلي | توحيد المصدر إن أُضيف استخدام مخصّص |
| **R-4** | منخفضة | قفزة ساعة للأمام ⇒ إنذار كاذب | ضبط NTP؛ أو استخدام ساعة أحادية الاتجاه |
| **R-5** | منخفضة | `heartbeatNames()` (`:77`) و`source` في اللقطة **غير مستخدمين** — كود ميت بسيط | حذف/استخدام لاحقاً |
| **R-6** | منخفضة (حميدة) | انقطاع DB > 15 دقيقة ⇒ إنذار `alert_scheduler_stale` في أول تمرير بعد التعافي، يُحلّ تلقائياً بعد دورة | سلوك مقبول؛ يمكن تجنّبه بكتابة النبضة قبل التقييم عند التعافي فقط — لا يُنصح به |
| **R-7** | — | لا مراقب خارجي ⇒ لا كشف لموت العملية | P0-1/P0-2 |

---

# 6. نتائج الاختبارات

## 6.1 TypeScript — ✅

```
$ npx tsc --noEmit
TSC_EXIT=0        (صفر أخطاء)
```

## 6.2 فحص runtime بلا قاعدة بيانات — ✅ 10/10 (نُفِّذ الآن)

لأن الحاوية الحالية لا تحتوي PostgreSQL، نُفِّذ فحص مباشر لعقد القاعدة عبر `tsx` من ملف **خارج المشروع** (`/tmp/p03-closure-check.ts`)، بلا DB وبلا أي تعديل على المشروع:

```
PASS  rule present in defaultRules()  [rules=6]
PASS  default threshold derives from OBS_ALERT_INTERVAL_MINUTES (5 -> 15)
PASS  no beat at boot: quiet (grace window)
PASS  no beat after window: fires with lastBeatAt=null  [{"staleMinutes":16,"threshold":15,...}]
PASS  fresh beat: quiet
PASS  stale beat: fires with staleMinutes/threshold/heartbeat  [{"staleMinutes":30,"threshold":15,...}]
PASS  evaluation does not refresh the heartbeat  [same ts]
PASS  resetHeartbeats backdates baseline  [baselineAgeMin=5.0]
PASS  rule watches the named heartbeat only
PASS  backward clock jump: no false alarm (age clamped to 0)

10/10 checks passed
```

## 6.3 اختبارات vitest — ⚠️ **لم تُعَد** (محجوبة بيئياً)

```
$ id postgres        → no such user
$ ls /usr/lib/postgresql → (غير موجود)
$ ps aux | grep postgres → 0
$ uptime             → up 5 min        ← حاوية جديدة
```

لا يوجد PostgreSQL ولا مستخدم `postgres` في هذه الحاوية، وتثبيته/تشغيله **ممنوع** بنصّ التفويض (§1: «ممنوع تشغيل أو إيقاف ... PostgreSQL»، §4: لا تعديل لقواعد البيانات). لذلك لم تُنشأ `wasit_test` ولم تُطبَّق أي هجرة/seed في هذه الجلسة.

**الدليل التاريخي (الجلسة السابقة، موثّق في تقرير التنفيذ):**

| التشغيل | النتيجة |
| --- | --- |
| `tests/observability.test.ts` | **34/34 ناجح** (منها 8 اختبارات P0-3) |
| المجموعة الكاملة بـ`RATE_LIMIT_STORE=memory` | **3005 ناجح / 5 فاشل / 1 متخطّى** من 3011 |
| الفشل الخمسة (وسائط: ffmpeg/piper/فيديو) | **سابقة للتغيير** — أُعيد تشغيل الملفات نفسها على `dbe4ac8` بلا التغيير ⇒ **4 فشل / 15 ناجح** بنفس الأعراض |
| أول تشغيل كامل (قبل تجاوز التسريب) | 98 فشل `429` بسبب `RATE_LIMIT_STORE=postgres` الموروث من البيئة — **ليس عيباً في P0-3** |

لم تُعدّل أي إعدادات اختبار عامة لمعالجة هذه المشكلات (الملاحظة مسجّلة كتوصية مستقلة).

---

# 7. حالة البيئة (تغيّرت منذ تقرير التنفيذ — موثّقة لا مُصلَحة)

| البند | الحالة الآن |
| --- | --- |
| الحاوية | **أُعيد إنشاؤها** (uptime 5 دقائق) |
| PostgreSQL | **غير مثبّت** (`/usr/lib/postgresql` غير موجود، لا مستخدم `postgres`) |
| خدمات Demo (API :3000 / web :12000) | **متوقفة** (لا مستمعين) |
| الرابط العام `https://work-1-jbrbmtqnypyjfriv…` | **502 Bad Gateway** (النفق حيّ، لا خادم خلفه) |
| دليل بيانات العرض `/workspace/pgdata-demo` | **سليم**: `PG_VERSION=17` · `base/` · `global/` · الحجم **103 MB** |
| قاعدة `wasit_demo` | **لم تُلمس في هذه الجلسة** — لا خادم يعمل، ولا اتصال، ولا أمر كتابة نُفِّذ |
| استعلام حيّ على `wasit_demo` | **غير ممكن** الآن (لا خادم) — لم أُشغّله لأن ذلك ممنوع |

> ملاحظة أمانة: لا أستطيع في هذه الجلسة إثبات أعداد صفوف `wasit_demo` حيّاً كما فعلت سابقاً؛ الإثبات المتاح هو: (أ) الدليل سليم على القرص، (ب) لم يُنفَّذ أي أمر DB في هذه الجلسة (لا أدوات، لا خادم)، (ج) لم يُشغَّل/يُوقَف أي خدمة.

---

# 8. التأكيدات النهائية

| الالتزام | الحالة |
| --- | --- |
| commit | ❌ **لم يُنفَّذ** (`HEAD` = `dbe4ac8` قبل المراجعة وبعدها) |
| push / merge / rebase | ❌ لم يُنفَّذ أي منها |
| تعديل `master` | ❌ لم يُلمس |
| حذف/إعادة تسمية فرع | ❌ لا شيء |
| تعديل ملفات المشروع أثناء المراجعة | ❌ **صفر** — `git status` مطابق حرفياً قبل/بعد |
| migrations / seeds / تعديل قواعد بيانات | ❌ لا شيء |
| تشغيل/إيقاف Demo أو PostgreSQL | ❌ لا شيء |
| بدء P0-1 / P0-2 / P0-4 / P0-5 | ❌ لا شيء |
| ملفات أُنشئت خارج المشروع | `/workspace/audit/WASIT-OBS-01-P0-3-FINAL-CLOSURE/report.md` · `/tmp/p03-closure-check.ts` (فحص مؤقت) |

---

# 9. الخلاصة

- **السبب الجذري** (قاعدة غير موصولة + استخدام وقت التقييم كنبضة) **مُصلَح بالكامل** وبأقل تغيير ممكن.
- **الفصل بين «آخر تقييم» و«آخر نبضة»** منفَّذ ومُثبت باختبارات وفحص runtime.
- **الاستدعاء اليدوي/الإداري لا يستطيع إخفاء توقف المجدول** — مثبت.
- **الحدّ البنيوي مُعلَن صراحةً** في الكود والتقرير: النبضة الداخلية لا تكتشف موت العملية.
- **العيوب المتبقية تصميمية** (R-1 الأهم: القاعدة غير مشروطة بالحلقة الاختيارية) وتحتاج قرار المالك، لا إصلاحاً صامتاً.

**الحكم النهائي: PASS WITH LIMITATIONS — صالح للإغلاق والاحتفاظ على فرعه المستقل.**

**بانتظار قرار مالك WASIT.** لن يُنفَّذ أي commit أو دمج أو دفع قبل قرار صريح.
