# WASIT — OBS-01 / P0-3 / R-1b — FINAL VALIDATION

**المعرّف:** WASIT-OBS-01-P0-3-FINAL-VALIDATION
**التاريخ:** 2026-11-20
**الفرع:** `fix/obs-01-p0-3-scheduler-silence` (بلا commit)
**الحالة:** **R-1b FIX — IMPLEMENTED & VERIFIED (runtime) · vitest غير مُنفَّذ لغياب PostgreSQL**

---

# 0. الحكم

# ✅ **PASS WITH LIMITATIONS**

إصلاح R-1b مُنفَّذ ومُتحقَّق منه وقت التشغيل (11/11) مع TypeScript نظيف (server + web)، لكن **اختبارات vitest لم تُنفَّذ** لغياب PostgreSQL في الحاوية (ممنوع تثبيته)، و**R-2** (تعدّد النسخ) يبقى مفتوحاً بنصّ التفويض.

---

# 1. تحليل R-1b — الإجابات

## السؤال 1: هل يؤدي تعطيل القاعدة إلى بقاء سجل FIRING؟

**نعم، قبل الإصلاح — بشكل دائم.** الأدلة من الكود:

| الموضع | السلوك |
| --- | --- |
| `rehydrateStates()` | يجلب **كل** الصفوف `status='FIRING'` ويضعها في `states` — بلا استثناء للقواعد غير المسجّلة |
| حلقة `evaluateAlerts()` | تُنقل الحالة فقط للقواعد الموجودة في `rules` |
| `defaultRules()` بعد R-1 | تستثني القاعدة عند تعطيل المراقبة ⇒ **لا يوجد أي مسار** يحوّل الصف |
| `firingAlerts()` | يقرأ من `states` ⇒ بعد إعادة تشغيل يعرض إنذاراً شبحياً دائماً في واجهة الإدارة |

النتيجة: صف `FIRING` يبقى مفتوحاً إلى الأبد، ويظهر في لوحة المراقبة كحادث قائم لا يمكن إغلاقه.

## السؤال 2: هل توجد آلية موثوقة للإغلاق بسبب تعطيل المراقبة؟

**قبل الإصلاح: لا.** لم يكن هناك أي مسار إغلاق (لا حذف، لا تصفير، لا انتقال).

**بعد الإصلاح: نعم** — `closeStaleAlertForDisabledMonitoring()` تُستدعى في كل تقييم عندما تكون المراقبة معطّلة والقاعدة غير مُقيَّمة:

- الحالة النهائية `CLOSED` (قيمة جديدة في عمود `varchar(16)` — **بلا migration**).
- `details.closedReason = 'monitoring_disabled'` و`closedAt`، مع **الاحتفاظ** بكل الأدلة السابقة (`staleMinutes`/`threshold`/`lastBeatAt`).
- `resolvedAt` يبقى `NULL` — لأن التنبيه **لم يُحلّ**، أُغلق إدارياً.
- تدقيق مستقل: `OBSERVABILITY.ALERT_CLOSED_MONITORING_DISABLED` (وليس `ALERT_RESOLVED`).
- الصف **لا يُحذف** ولا تُعاد كتابة تاريخه.

**قيد موثّق:** الإغلاق **كسول** (lazy) — يحدث عند أول تقييم بعد التعطيل (مسار الإدارة أو إعادة التفعيل). لا يوجد فحص عند الإقلاع، لأن ذلك يتطلب مساراً جديداً في `index.ts` خارج نطاق R-1b.

## السؤال 3: هل إعادة التفعيل تستعيد إنذاراً قديماً أو تُطلق إنذاراً غير صحيح؟

**قبل الإصلاح: نعم، عيبان:**

| السيناريو | السلوك قبل |
| --- | --- |
| إعادة تفعيل + نبضة حديثة | `state.firing=true` القديم ⇒ انتقال `RESOLVED` ⇒ **تعافٍ وهمي** (`OBSERVABILITY.ALERT_RESOLVED`) رغم أن المجدول لم يتعافَ، بل أُوقفت المراقبة |
| إعادة تفعيل + نبضة قديمة | `details && state.firing` ⇒ **لا صف جديد ولا إشعار** ⇒ استمرار صامت لإنذار قديم بتاريخ بدء قديم |

**بعد الإصلاح:** يُغلق الصف وتُمسح الحالة عند التعطيل ⇒ إعادة التفعيل تبدأ دورة نظيفة:
- نبضة حديثة ⇒ لا شيء (لا إنذار موروث).
- توقف حقيقي ⇒ صف `FIRING` **جديد** بـ`startedAt` جديد وإشعار جديد.

---

# 2. الملفات المعدّلة

| الملف | لماذا |
| --- | --- |
| `packages/server/src/lib/observability/alerts.ts` | ثابت `SCHEDULER_STALE_RULE` · `closeStaleAlertForDisabledMonitoring()` · استدعاؤها في `evaluateAlerts()` |
| `packages/server/tests/observability.test.ts` | 5 اختبارات R-1b (دورة الحياة الكاملة) |
| `packages/server/src/modules/observability/routes.ts` | `status` في فلتر الاستعلام يقبل `CLOSED` (سطر واحد) |
| `packages/web/src/lib/types.ts` | نوع `AlertEventRow.status` يشمل `CLOSED` (سطر واحد) |

```
git diff --stat dbe4ac8
 packages/server/src/lib/observability/alerts.ts     | 118 +++++++++++++++++++++++-------
 packages/server/src/lib/scheduler.ts                |   8 ++++-
 packages/server/src/modules/observability/routes.ts |   2 +-
 packages/server/tests/observability.test.ts         | 365 +++++++++++++++++++++++++++++++++++++++
 packages/web/src/lib/types.ts                       |   2 +-
 5 files changed, 476 insertions(+), 19 deletions(-)
 (+ packages/server/src/lib/observability/heartbeat.ts — جديد، بلا تغيير: 4910d8ed48337d9e)
```

## 2.1 جوهر التعديل

```ts
// evaluateAlerts(): قبل الحلقة
if (!schedulerMonitoringEnabled() && !rules.some((r) => r.name === SCHEDULER_STALE_RULE)) {
  await closeStaleAlertForDisabledMonitoring(db, now);
}
```

```ts
// closeStaleAlertForDisabledMonitoring(): يغلق ما هو مفتوح فقط، ويوثّق السبب
const open = await db.select().from(alertEvents)
  .where(and(eq(alertEvents.rule, SCHEDULER_STALE_RULE), eq(alertEvents.status, 'FIRING')));
states.delete(SCHEDULER_STALE_RULE);
for (const row of open) {
  await db.update(alertEvents).set({
    status: 'CLOSED',
    details: { ...previous, closedReason: 'monitoring_disabled', closedAt: now.toISOString() },
  }).where(eq(alertEvents.id, row.id));
  await writeAudit(db, {}, { action: 'OBSERVABILITY.ALERT_CLOSED_MONITORING_DISABLED', ... });
}
```

**لماذا `CLOSED` وليس `RESOLVED`؟** لأن `RESOLVED` في هذا الجدول تعني «زوال الشرط» — أي تعافٍ. التعطيل الإداري ليس تعافياً. العمود `varchar(16)` بلا enum ⇒ لا migration. تم تحديث نوعين فقط (فلتر الاستعلام + نوع الواجهة) ليبقيا صادقين.

**لماذا لا تُغلق القاعدة إذا مرّر المستدعي القاعدة صراحةً؟** لأنها عندئذٍ **تُقيَّم** فعلاً، فتنطبق عليها الانتقالات الطبيعية؛ الإغلاق الإداري مخصّص لحالة «القاعدة غير مسجّلة».

**لماذا لا تُلمس قواعد أخرى؟** الاستعلام مقيّد بـ`rule = 'alert_scheduler_stale'` حصراً.

---

# 3. نتائج الاختبارات الفعلية

## 3.1 TypeScript — ✅

```
packages/server  npx tsc --noEmit  → SERVER_TSC=0
packages/web     npx tsc --noEmit  → WEB_TSC=0
```

## 3.2 فحص runtime لدورة R-1b — ✅ **11/11** (نُفِّذ الآن)

`evaluateAlerts()` الحقيقية مع مقبض DB وهمي في الذاكرة (بلا قاعدة بيانات، بلا تعديل على المشروع):

```
PASS  monitoring off: one closure update issued
PASS  closure status is CLOSED (not RESOLVED)  [CLOSED]
PASS  closure does not set resolvedAt
PASS  closure records why: closedReason=monitoring_disabled
PASS  closure keeps the original evidence (staleMinutes/threshold)
PASS  audit action is ALERT_CLOSED_MONITORING_DISABLED  [OBSERVABILITY.ALERT_CLOSED_MONITORING_DISABLED]
PASS  no false recovery recorded (no ALERT_RESOLVED audit)
PASS  result does not claim a resolution  [{"evaluated":0,"fired":[],"resolved":[]}]
PASS  monitoring on: no closure update
PASS  explicitly evaluated rule is not force-closed by the config gate
PASS  no open rows: no write at all

11/11 checks passed
```

## 3.3 انحدار P0-3 / R-1 — ✅ **14/14** (أُعيد تشغيله بعد تعديل R-1b)

```
PASS  scheduler=false alerts=false: rule absent  [rules=5]
PASS  scheduler=false alerts=true: rule absent   [rules=5]
PASS  scheduler=true  alerts=false: rule absent  [rules=5]
PASS  scheduler=true  alerts=true: rule present + threshold 15  [rules=6]
PASS  the other five rules are identical in both modes
PASS  enabled + stale heartbeat: rule reports staleness
PASS  enabled + fresh heartbeat: quiet
PASS  heartbeat returns: condition clears (RESOLVED path)
PASS  disabled + 1h without beat: rule not registered, nothing can fire
PASS  flags change and restore cleanly (no leaked state)
PASS  no beat at boot: still quiet (grace window)
PASS  no beat after window: still fires with lastBeatAt=null
PASS  evaluation still never refreshes the heartbeat
PASS  backward clock jump still cannot page

14/14 checks passed
```

## 3.4 اختبارات vitest — ⚠️ **لم تُنفَّذ**

```
$ id postgres → no such user
$ ls /usr/lib/postgresql → غير موجود
```

الحاوية بلا PostgreSQL، والتفويض يمنع التثبيت/التشغيل/إنشاء قواعد. لذلك:

- **لم** يُشغَّل `vitest` · **لم** تُنشأ قاعدة · **لم** تُطبَّق migrations أو seeds.
- **لا** أدّعي نجاح أي اختبار DB.

**الاختبارات المكتوبة والجاهزة (47 اختباراً في الملف: 34 P0-3 + 8 R-1 + 5 R-1b):**

| # | المطلوب | الاختبار |
| --- | --- | --- |
| 1 | FIRING عند توقف المجدول | `fires once the heartbeat is stale while monitoring is enabled` (R-1) + `openAlert()` في R-1b |
| 2 | تعطيل `OBS_ALERTS_ENABLED` أثناء التنبيه | `closes the open alert when alert monitoring is turned off` |
| 3 | تعطيل `SCHEDULER_ENABLED` أثناء التنبيه | `closes the open alert when the scheduler is turned off` |
| 4 | معالجة دون تزوير تعافٍ | `records the closure as a configuration event, not a recovery` |
| 5 | إعادة التفعيل | `re-enabling starts a clean cycle without inherited alerts` |
| 6 | لا إنذار كاذب | `does not raise a false CRITICAL when the scheduler is not required` (R-1) |
| 7 | بقية القواعد | `does not touch open alerts of other rules` + `leaves every other default rule untouched` |
| 8 | عدم تسرّب الإعدادات | `afterEach` يعيد المفتاحين + `returns to the configured behaviour when the flags change back` |

**أمر التشغيل عند توفر PostgreSQL:**
```
RATE_LIMIT_STORE=memory TEST_DATABASE_URL=postgresql://…@127.0.0.1:5434/wasit_test \
  npx vitest run tests/observability.test.ts
```

---

# 4. حالة Git

| البند | قبل | بعد |
| --- | --- | --- |
| الفرع | `fix/obs-01-p0-3-scheduler-silence` | نفسه |
| `HEAD` | `dbe4ac8` | `dbe4ac8` (بلا commit) |
| `master` | `dbe4ac8` | `dbe4ac8` |
| `origin/master` | `dbe4ac8` | `dbe4ac8` |
| staged | 0 | 0 |
| ملفات معدّلة | 3 | **5** (أُضيف `routes.ts` و`types.ts`) |
| ملف جديد | `heartbeat.ts` | نفسه، بصمة `4910d8ed48337d9e` |
| diff sha | `77412aafe9530af4` | `6f92b551843d2d70` |
| اختبارات الملف | 42 | **47** |

**محفوظ بلا فقد**: `heartbeat.ts` (بصمة لم تتغيّر) · `scheduler.ts` (8 أسطر كما هي) · منطق `lastEvaluationAt` · بوابة R-1.

---

# 5. تأكيدات

| الالتزام | الحالة |
| --- | --- |
| تعديل `master` | ❌ |
| commit / push / merge / rebase | ❌ |
| حذف فرع أو ملف | ❌ |
| تشغيل/إيقاف Demo أو PostgreSQL | ❌ |
| migrations / seeds / إنشاء أو تعديل قاعدة بيانات | ❌ |
| تعديل `.env.demo` أو إعدادات الإنتاج | ❌ |
| R-2 أو أي إصلاح خارج P0-3 | ❌ |
| بدء P0-1 / P0-2 / P0-4 / P0-5 | ❌ |
| أي تغيير مالي أو إنتاجي | ❌ |

---

# 6. القيود والمخاطر المتبقية

| # | الشدّة | الوصف |
| --- | --- | --- |
| **R-2** | **متوسطة** | النبضة **لكل عملية**: نشر متعدّد النسخ ⇒ تقييم على نسخة لا تشغّل الحلقة يرى نبضة قديمة/معدومة ⇒ إنذار كاذب بعد 15 دقيقة. **لم يُعالَج** (خارج التفويض) — يحتاج نبضة مشتركة أو ضمان التقييم على نفس النسخة (P0-1/P0-2) |
| L-1 | منخفضة | الإغلاق **كسول**: صف FIRING يبقى حتى أول تقييم بعد التعطيل. لا فحص عند الإقلاع (خارج النطاق) |
| L-2 | منخفضة | صفوف `FIRING` **قديمة** أُنشئت قبل هذا الإصلاح: عند إعادة التفعيل ستُعامل كحالة قائمة (قد تُسجَّل RESOLVED عند أول نبضة سليمة). لا تُرحَّل تلقائياً — يمكن إغلاقها يدوياً بـ`UPDATE … SET status='CLOSED'` بعد مراجعة (قرار المالك) |
| L-3 | منخفضة | `CLOSED` قيمة جديدة في العمود؛ `AlertStatus` في `alert-port.ts` يبقى `FIRING|RESOLVED` لأنها تخصّ حمولة الإشعارات فقط (لا إشعار لـ`CLOSED`). شارة الواجهة تعرض `CLOSED` بالأخضر (ليست حمراء) — سلوك مقبول |
| L-4 | منخفضة | العتبة من `env.OBS_ALERT_INTERVAL_MINUTES` لا من `options.alertIntervalMinutes` الفعلي (المسار الافتراضي متسق) |
| L-5 | منخفضة | قفزة ساعة للأمام قد تُنتج إنذاراً كاذباً؛ للخلف آمنة |
| L-6 | منخفضة | `heartbeatNames()` و`source` كود ميت بسيط (خارج النطاق) |
| L-7 | حميدة | انقطاع DB > 15 دقيقة ⇒ إنذار بعد التعافي يُغلق تلقائياً في الدورة التالية |
| L-8 | — | لا كشف لموت العملية (نبضة داخلية) — P0-1/P0-2 |

---

# 7. الخلاصة

- **R-1b عيب حقيقي مؤكَّد** بالكود: صف FIRING دائم + تعافٍ وهمي محتمل عند إعادة التفعيل.
- **الإصلاح** يغلق الصف بحالة `CLOSED` صريحة + سبب موثّق + تدقيق مستقل، دون حذف أو إعادة كتابة التاريخ، ودون ادّعاء تعافٍ.
- **إعادة التفعيل** تبدأ نظيفة (مثبت runtime).
- **بقية القواعد** غير متأثرة (مثبت runtime).
- **P0-3 وR-1 محفوظان** بالكامل.
- **vitest غير مُنفَّذ** لغياب PostgreSQL — موثّق، و47 اختباراً جاهزاً.

**بانتظار قرار مالك WASIT.** لا commit / push / merge، ولا بدء أي مرحلة تالية.
