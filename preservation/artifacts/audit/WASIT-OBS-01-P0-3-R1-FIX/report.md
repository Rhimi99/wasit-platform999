# WASIT — OBS-01 / P0-3 / R-1 — CONDITIONAL REGISTRATION FIX

**المعرّف:** WASIT-OBS-01-P0-3-R1-FIX
**التاريخ:** 2026-11-20
**الفرع:** `fix/obs-01-p0-3-scheduler-silence` (بلا commit)
**الحالة:** **R-1 FIX — IMPLEMENTED & VERIFIED (runtime) · vitest غير مُنفَّذ لغياب PostgreSQL**

---

# 1. السبب الجذري

بعد إصلاح P0-3 صارت `schedulerStaleRule()` تُقيَّم فعلياً، لكنها كانت **مسجّلة دائماً** في `defaultRules()`:

```ts
// قبل R-1
return [ ..., backupStaleRule(), schedulerStaleRule(alertSchedulerStaleMinutes()) ];
```

بينما حلقة التنبيه التي تكتب النبضة لا تعمل إلا إذا تحقّق شرطان معاً:

```ts
// index.ts
if (env.SCHEDULER_ENABLED) {                       // ← لا startScheduler إطلاقاً إن كانت false
  startScheduler({ ..., alertsEnabled: env.OBS_ALERTS_ENABLED, ... });
}
// scheduler.ts
const alertTimer = options.alertsEnabled ? setInterval(runAlerts, alertIntervalMs) : null;
```

وكلا المفتاحين **مُعطَّل افتراضياً** (`env.ts:461-467` و`:538-541`). النتيجة:

- في أي بيئة لا تشغّل المجدول داخلياً (cron خارجي، اختبارات، أوامر لمرة واحدة، النشر الافتراضي)، لا توجد نبضة أبداً.
- أي تقييم عبر `POST /api/admin/observability/alerts/evaluate` بعد 15 دقيقة من الإقلاع يُطلق **CRITICAL `alert_scheduler_stale`** دائماً — إنذار كاذب دائم عن حلقة لم يُطلب تشغيلها.
- يتعارض ذلك مع عرف الملف نفسه: `backupStaleRule` «inert unless configured».

---

# 2. التعديل

## 2.1 المبدأ

تُسجَّل القاعدة **فقط** عندما يكون المجدول وحلقة التنبيه مطلوبين فعلاً:

```ts
/**
 * Scheduler silence is only an incident when the platform actually runs the
 * in-process scheduler and its alert loop. Both switches are off by default, so
 * a deployment that does not run them (external cron, tests, one-off commands)
 * must not be paged for a loop it never asked for. R-1.
 */
export function schedulerMonitoringEnabled(): boolean {
  return env.SCHEDULER_ENABLED && env.OBS_ALERTS_ENABLED;
}

export function defaultRules(): AlertRule[] {
  const rules: AlertRule[] = [ databaseDownRule, errorRatioRule(0.25), p95LatencyRule(2.5),
                               rateLimitRule(200), backupStaleRule() ];
  // Only when both are enabled can a heartbeat ever exist; registering the rule
  // otherwise would guarantee a permanent CRITICAL on the next evaluation.
  if (schedulerMonitoringEnabled()) {
    rules.push(schedulerStaleRule(alertSchedulerStaleMinutes()));
  }
  return rules;
}
```

## 2.2 مصفوفة السلوك

| `SCHEDULER_ENABLED` | `OBS_ALERTS_ENABLED` | هل تعمل الحلقة؟ | هل القاعدة مسجّلة؟ | النتيجة |
| --- | --- | --- | --- | --- |
| `false` | `false` | لا | **لا** | لا إنذار كاذب |
| `false` | `true` | لا (`startScheduler` لا يُستدعى) | **لا** | لا إنذار كاذب |
| `true` | `false` | لا (لا مؤقّت تنبيهات) | **لا** | لا إنذار كاذب |
| `true` | `true` | نعم | **نعم** | كشف حقيقي لتوقف الحلقة |

الشرط `AND` مقصود: النبضة تُكتب من مؤقّت التنبيه **داخل** `startScheduler`، فلا يمكن أن توجد نبضة إلا إذا كان المفتاحان مفتوحين. تسجيل القاعدة في أي حالة أخرى = إنذار مضمون لا يمكن إسكاته إلا بتعطيل التقييم كله.

## 2.3 لماذا هذا أصغر تعديل صحيح

| البديل | لماذا رُفض |
| --- | --- |
| حذف القاعدة كلياً | يلغي P0-3 ويهدم كشف التوقف |
| جعل العتبة `Infinity` عند التعطيل | يُبقي قاعدة ميتة في `fired/evaluated` وتفاصيل مضلّلة، ويخفي النية |
| علامة حالة (`markSchedulerStarted()`) تُضبط عند بدء المجدول | حالة عامة قابلة للتسرّب وتعتمد على ترتيب الاستدعاء؛ وتفشل في كشف «مطلوب لكنه لم يبدأ» — وهي أهم حالة |
| فحص `env` داخل `schedulerStaleRule` نفسها | يخفي القاعدة عن قائمة القواعد الفعلية ويجعل `evaluated` يكذب (قاعدة تُقيَّم دائماً وتعود null) |
| **حصر التسجيل في `defaultRules()`** ✅ | نقطة اختناق واحدة يمرّ منها **كل** مسار تقييم: مؤقّت المجدول ومسار الإدارة (`evaluateAlerts` افتراضه `defaultRules()`) — فلا يمكن تجاوز البوابة |

## 2.4 قرارات موثّقة

1. **مصدر الحقيقة = `env`** (المُتحقَّق منه بـzod)، لا `process.env` الخام — تجنّباً لتباعد الأنواع (`'true'` نصاً مقابل `true`).
2. **قراءة وقت الاستدعاء**: `schedulerMonitoringEnabled()` تقرأ `env` عند كل استدعاء، فيعكس `defaultRules()` الإعداد الحالي بدل قيمة مُجمَّدة عند التحميل. (تغيير `.env` نفسه يستلزم إعادة تشغيل العملية، لأن `env` يُحلَّل مرة واحدة عند الإقلاع — سلوك قائم لم يتغيّر.)
3. **لا معامل جديد ولا حالة عامة**: لا يمكن لمسار إنتاجي تجاوز البوابة.
4. **العتبة لم تتغيّر**: `max(3 × OBS_ALERT_INTERVAL_MINUTES, 15)` كما في P0-3.
5. **heartbeat لم يتغيّر إطلاقاً** (نفس بصمة الملف).

---

# 3. الملفات

| الملف | التغيير في هذه المهمة | الحجم التراكمي مقابل `dbe4ac8` |
| --- | --- | --- |
| `src/lib/observability/alerts.ts` | + `schedulerMonitoringEnabled()` · تسجيل شرطي في `defaultRules()` | 66 سطراً متغيّراً (كان 49 قبل R-1) |
| `tests/observability.test.ts` | 8 اختبارات R-1 + تعديل اختبار التسجيل القائم | 252 سطراً متغيّراً (كان 139) |
| `src/lib/scheduler.ts` | **لم يُلمس في هذه المهمة** | 8 أسطر (P0-3) |
| `src/lib/observability/heartbeat.ts` | **لم يُلمس** — البصمة `4910d8ed48337d9e` كما هي | ملف جديد (P0-3) |

```
git diff --stat dbe4ac8
 src/lib/observability/alerts.ts |  66 +++++++++++++++++++++++++++---------
 src/lib/scheduler.ts            |   8 ++++++-
 tests/observability.test.ts     | 252 ++++++++++++++++++++++++++++++++++++++++++++++++++++++++---
 3 files changed, 310 insertions(+), 16 deletions(-)
```

**كل تغييرات P0-3 محفوظة**: لا حذف ولا تراجع في أي منها (تم التحقق بمقارنة البصمات: `heartbeat.ts` = `4910d8ed…`، وdiff `scheduler.ts` = `ef4e6572…`).

---

# 4. الاختبارات

## 4.1 اختبارات vitest المضافة (8 حالات)

| # | المطلوب في المهمة | الاختبار |
| --- | --- | --- |
| 1 | المجدول معطّل: لا إنذار كاذب | `does not raise a false CRITICAL when the scheduler is not required` |
| 2 | المراقبة معطّلة: لا تقييم للقاعدة | `never registers the rule while alert monitoring is disabled` + `... while the scheduler is disabled` |
| 3 | المجدول والمراقبة مفعّلان: مسجّلة | `registers the rule when the scheduler and monitoring are both enabled` |
| 4 | مفعّلان + توقف heartbeat | `fires once the heartbeat is stale while monitoring is enabled` |
| 5 | عودة heartbeat ⇒ RESOLVED | `resolves the alert when the heartbeat returns` |
| 6 | بقية القواعد لا تتأثر | `leaves every other default rule untouched in both modes` |
| 7 | تغيّر الإعدادات بين الاختبارات | `returns to the configured behaviour when the flags change back` + `afterEach` يعيد المفتاحين |
| 8 | عدم تسرّب الحالة | نفس الاختبارين أعلاه (استعادة + تحقّق) |

**⚠️ هذه الاختبارات الثمانية لم تُنفَّذ** — انظر §4.3.

## 4.2 ما نُفِّذ فعلاً

### TypeScript — ✅
```
$ npx tsc --noEmit
TSC_EXIT=0        (صفر أخطاء)
```

### فحص runtime بلا قاعدة بيانات — ✅ **14/14**
ملف خارج المشروع (`/tmp/p03-r1-check.ts`)، يشغّل الكود الحقيقي عبر `tsx`، لا DB ولا تعديل على المشروع:

```
PASS  scheduler=false alerts=false: rule absent  [rules=5]
PASS  scheduler=false alerts=true: rule absent  [rules=5]
PASS  scheduler=true  alerts=false: rule absent  [rules=5]
PASS  scheduler=true  alerts=true: rule present + threshold 15  [rules=6]
PASS  the other five rules are identical in both modes  [database_down,http_error_ratio,http_p95_latency,rate_limit_rejections,backup_stale]
PASS  enabled + stale heartbeat: rule reports staleness  [{"staleMinutes":30,"threshold":15,...}]
PASS  enabled + fresh heartbeat: quiet
PASS  heartbeat returns: condition clears (RESOLVED path)
PASS  disabled + 1h without beat: rule not registered, nothing can fire
PASS  flags change and restore cleanly (no leaked state)  [base={"scheduler":false,"alerts":false}]
PASS  no beat at boot: still quiet (grace window)
PASS  no beat after window: still fires with lastBeatAt=null
PASS  evaluation still never refreshes the heartbeat
PASS  backward clock jump still cannot page

14/14 checks passed
```

الأمر المستخدم:
```
DATABASE_URL='postgresql://review:review@127.0.0.1:1/none' NODE_ENV=test \
OBS_ALERT_INTERVAL_MINUTES=5 SCHEDULER_ENABLED=false OBS_ALERTS_ENABLED=false \
npx tsx /tmp/p03-r1-check.ts
```

## 4.3 لماذا لم تُشغَّل vitest

```
$ id postgres              → no such user
$ ls /usr/lib/postgresql   → غير موجود
$ ps aux | grep postgres   → 0
```

الحاوية أُعيد إنشاؤها ولا تحتوي PostgreSQL. تعليمات المهمة تنصّ صراحةً على عدم تثبيت أو تشغيل خدمات جديدة عند تعذّر التشغيل، لذلك:

- **لم** يُشغَّل `vitest`.
- **لم** تُنشأ قاعدة `wasit_test`، ولا migrations، ولا seeds.
- **لا** أدّعي نجاح أي اختبار DB لم يُشغَّل.

**المرجع التاريخي** (جلسة P0-3، قبل هذا التعديل): `tests/observability.test.ts` = **34/34**، والمجموعة الكاملة = **3005 ناجح / 5 فاشل** (وسائط ffmpeg/piper، مثبت سبقها على `dbe4ac8`). هذه الأرقام **لا تشمل** الاختبارات الثمانية الجديدة.

**أول ما يجب تشغيله عند توفر PostgreSQL:**
```
RATE_LIMIT_STORE=memory TEST_DATABASE_URL=postgresql://…@127.0.0.1:5434/wasit_test \
  npx vitest run tests/observability.test.ts
```
(يجب أن يعطي 42 اختباراً: 34 السابقة + 8 الجديدة.)

---

# 5. حالة Git

| البند | قبل المهمة | بعد المهمة |
| --- | --- | --- |
| الفرع | `fix/obs-01-p0-3-scheduler-silence` | نفسه |
| `HEAD` | `dbe4ac8` | `dbe4ac8` (بلا commit) |
| `master` | `dbe4ac8` | `dbe4ac8` |
| `origin/master` | `dbe4ac8` | `dbe4ac8` |
| staged | 0 | 0 |
| ملفات معدّلة | 3 | 3 (نفسها) |
| ملف جديد | `heartbeat.ts` | نفسه، بلا تغيير |
| diff sha (vs `dbe4ac8`) | `65e6f49763e23fab` | `77412aafe9530af4` |
| اختبارات الملف (عدّ ساكن) | 34 | **42** |

لا حذف ملفات أو فروع، لا stash، لا rebase، لا merge، لا push.

---

# 6. تأكيدات

| الالتزام | الحالة |
| --- | --- |
| تعديل `master` | ❌ لم يُلمس |
| commit / push / merge / rebase | ❌ لا شيء |
| حذف فرع أو ملف | ❌ لا شيء |
| تشغيل/إيقاف Demo أو PostgreSQL | ❌ لا شيء (الخدمة متوقفة أصلاً منذ إعادة إنشاء الحاوية) |
| migrations / seeds / إنشاء أو تعديل قواعد بيانات | ❌ لا شيء |
| تغيير `.env.demo` أو إعدادات الإنتاج | ❌ لا شيء |
| R-2 / P0-1 / P0-2 / P0-4 / P0-5 | ❌ لم يبدأ أي منها |
| إصلاحات خارج R-1 | ❌ لا شيء |

---

# 7. المخاطر المتبقية

| # | الشدّة | الوصف | ملاحظة |
| --- | --- | --- | --- |
| **R-2** | **متوسطة** | النبضة **لكل عملية**: في نشر متعدّد النسخ، تقييم على نسخة لا تشغّل الحلقة يرى نبضة قديمة/معدومة ⇒ إنذار كاذب بعد 15 دقيقة | **لم يُعالَج** (خارج التفويض). يحتاج نبضة مشتركة (DB/Redis) أو ضمان التقييم على النسخة نفسها — نطاق P0-1/P0-2 |
| R-1b | منخفضة | إذا كان `alert_scheduler_stale` **FIRING** ثم عُطّلت المراقبة، تبقى الصفوف `FIRING` في `alert_events` بلا RESOLVED (القاعدة لم تعد تُقيَّم) | سلوك متوقّع؛ الحل المستقبلي: إغلاق تلقائي عند تغيير الإعداد |
| R-3 | منخفضة | العتبة تُشتق من `env.OBS_ALERT_INTERVAL_MINUTES` لا من `options.alertIntervalMinutes` الفعلي | المسار الافتراضي متسق (نفس المصدر) |
| R-4 | منخفضة | قفزة ساعة للأمام قد تُنتج إنذاراً كاذباً؛ القفزة للخلف آمنة | ضبط NTP |
| R-5 | منخفضة | `heartbeatNames()` و`source` غير مستخدمين (كود ميت بسيط) | لم يُحذف (خارج النطاق) |
| R-6 | منخفضة (حميدة) | انقطاع DB > 15 دقيقة ⇒ إنذار في أول تمرير بعد التعافي، يُحلّ تلقائياً | مقبول |
| R-7 | — | لا كشف لموت العملية (نبضة داخلية) | P0-1/P0-2 |
| R-8 | منخفضة | تغيير `evaluated` من 6 إلى 5 عند تعطيل المراقبة | أي مستهلك يفترض رقماً ثابتاً سيتأثر؛ لا مستهلك كهذا في الكود |

---

# 8. الخلاصة

- **R-1 مُعالَج بأصغر تعديل**: بوابة واحدة في `defaultRules()` تغطي كل مسارات التقييم.
- **لا إنذار كاذب** عند تعطيل المجدول أو المراقبة (أي من المفتاحين).
- **لا إخفاء لتوقف المجدول** عند تفعيلهما معاً — نفس آلية P0-3 دون إضعاف.
- **بقية القواعد الخمس لم تتغيّر** (مثبت runtime).
- **heartbeat و`lastEvaluationAt` لم يُلمسا** في هذه المهمة.
- **vitest لم يُشغَّل** لغياب PostgreSQL — موثّق، و8 اختبارات جديدة جاهزة للتشغيل عند توفّره.

**بانتظار قرار مالك WASIT.** لا commit / push / merge، ولا بدء أي مهمة تالية.
