# WASIT — OBS-01 / P2-4: MONITORING DASHBOARD

**المعرّف:** WASIT-OBS-01-P2-4-MONITORING-DASHBOARD
**التاريخ:** 2026-11-20
**الفرع:** `feat/obs-01-p2-4-monitoring-dashboard` (من `master@dbe4ac8`)
**الأدلة:** `dashboard-healthy.html` · `dashboard-critical-stale.html` · `dashboard-unavailable.html`

---

# 0. الحكم

# ✅ **PASS WITH LIMITATIONS**

| البند | النتيجة |
| --- | --- |
| اختبارات الواجهة | **118/118 PASS** (10 ملفات) — منها **32** جديدة |
| TypeScript (web) | **0 أخطاء** |
| Build (vite) | **نجح** |
| P0-3 / P2-1 / P2-2 / P2-3 | بصمات **متطابقة** |
| Git | `HEAD=master=origin=dbe4ac8` · staged 0 · لا commit |
| عمليات تحكم/مالية | **لا شيء** |

**القيد الرئيسي:** لا توجد واجهة قراءة **مُصادَق عليها** لحالة المراقب. لذلك تعرض اللوحة حالة «غير متاح» صراحةً، ولا تستهلك `/state` غير المحمية. توصيل مصدر آمن = متطلب ما قبل النشر.

---

# 1. ملخص التنفيذ

| القسم | الحالة |
| --- | --- |
| A. الحالة العامة (HEALTHY/WARNING/CRITICAL/UNKNOWN) | ✅ لا HEALTHY بلا دليل |
| B. الأسطول (متوقعة/معروفة/صامتة/مجهولة/مكررة/عمر النبضة) | ✅ |
| C. Scheduler (RUNNING/STALLED/DISABLED/UNKNOWN + الدليل) | ✅ |
| D. مركز الحوادث (مفتوحة/مؤكدة/مغلقة/التصعيد/سبب الإغلاق) | ✅ |
| E. تسليم التنبيهات (محاولات/قنوات/DLQ/provider_unconfigured) | ✅ |
| F. صحة المراقبة (عمر التقييم/التخزين/supervisor) | ✅ |
| عربي RTL + متجاوب | ✅ |
| للقراءة فقط | ✅ (زر تحديث واحد فقط) |

---

# 2. الملفات الجديدة والمعدلة

## جديدة

| الملف | الأسطر | الدور |
| --- | --- | --- |
| `packages/web/src/features/monitoring/types.ts` | ~215 | عقد البيانات + نموذج العرض |
| `packages/web/src/features/monitoring/derive.ts` | ~290 | الإسقاط النقي + قواعد الحالة |
| `packages/web/src/features/monitoring/source.ts` | ~60 | واجهة المصدر (بلا شبكة) |
| `packages/web/src/features/monitoring/MonitoringView.tsx` | ~330 | العرض للقراءة فقط |
| `packages/web/src/pages/AdminMonitoringPage.tsx` | 99 | الحاوية (تحميل/تحديث/حالات) |
| `packages/web/tests/monitoring-dashboard.test.ts` | 643 | 32 اختباراً |

## معدّلة (4 ملفات، إضافات فقط)

| الملف | التغيير |
| --- | --- |
| `src/App.tsx` | +import +مسار `/admin/monitoring` داخل `RequireAuth`+`AdminOnly` |
| `src/components/layouts/AppSidebar.tsx` | +عنصر تنقّل واحد |
| `src/lib/i18n.ts` | +131 مفتاحاً × 4 لغات (520 سطراً) |
| — | **لا تغيير** في `lib/types.ts` أو أي ملف خادم |

**لم يُعدَّل أي ملف من P0-3/P2-1/P2-2/P2-3.**

---

# 3. أدلة الواجهة

ثلاث لقطات HTML ثابتة مولّدة من المكوّن الحقيقي مع **CSS الإنتاج المبني** (Tailwind من `dist/assets`)، كل منها يحمل بانر «بيانات اصطناعية»:

| الملف | الحالة المعروضة |
| --- | --- |
| `dashboard-healthy.html` | أسطول سليم، Scheduler يعمل، لا حوادث — HEALTHY |
| `dashboard-critical-stale.html` | أسطول صامت + Scheduler متوقف + حادث مفتوح + ACK + DLQ + تخزين متدهور + لقطة قديمة (12د) |
| `dashboard-unavailable.html` | لا مصدر آمن — UNKNOWN + سبب صريح |

> **لا ادّعاء لقطة حيّة:** لم تُنشر اللوحة، ولم يُفتح منفذ. `file://` محجوب في بيئة المتصفح، وخدمة الملفات عبر منفذ ممنوعة في هذا التفويض.

---

# 4. مصادر البيانات المستخدمة

| القسم | المصدر الفعلي | متاح؟ |
| --- | --- | --- |
| الأسطول | `Watchdog.snapshot()` — `fleet`, `instances`, `expectedInstances` (P2-2) | نعم في العملية |
| Scheduler | `snapshot().scheduler` (P2-2) | نعم |
| الحوادث | `snapshot().incidents` (P2-2) | نعم |
| النسخ المجهولة | حوادث `configuration_drift` النشطة (P2-2) — لا حقل drift في اللقطة | نعم عبر الحوادث |
| التسليم | `DeliveryEngine.snapshot()` + `monitorState()` (P2-3) | نعم |
| النقل إلى الواجهة | **لا يوجد** — `/state` غير مصادق، وP2-3 لم تُضف مساراً | **لا** |

**العقد:** `MonitoringSnapshot` = `{ generatedAt, watchdog: WatchdogSnapshot, delivery: MonitorState & { jobs, deadLetterItems } }` — كل حقل موجود فعلاً في P2-2/P2-3. لا حقل مُخترع.

**مصدر الواجهة الافتراضي:** `createUnavailableSource('no_source')` — يرمي `MonitoringSourceError` فتُعرض الحالة «غير متاح» مع السبب.

---

# 5. شرح حالات العرض

| الحالة | القاعدة |
| --- | --- |
| `HEALTHY` | أسطول HEALTHY **و** Scheduler RUNNING/DISABLED **و** لا حوادث نشطة **و** لا DLQ **و** لا تدهور **و** اللقطة غير قديمة |
| `WARNING` | أسطول WARNING/UNCONFIGURED · Scheduler UNKNOWN · حادث نشط (مفتوح أو **مؤكد**) · DLQ · تخزين متدهور · دورة تسليم متوقفة |
| `CRITICAL` | أسطول CRITICAL · Scheduler STALLED |
| `UNKNOWN` | لا مصدر · خطأ مصدر · **لقطة قديمة (>5د)** · لا دليل كافٍ |
| `ACK` | يُعرض كـ«مؤكد» في مجموعة منفصلة — **لا يُحسب مغلقاً**، والحالة العامة تبقى WARNING |
| التسليم | يُعرض كحقل مستقل لكل حادث؛ `DEAD_LETTER` لا يخفي الحادث ولا يغيّر حالته |
| القِدم | لقطة أقدم من 5 دقائق ⇒ شارة «بيانات محفوظة» + بانر + `UNKNOWN` |

**حدود معروضة دائماً** في بطاقة «قيود تشغيلية»: للقراءة فقط · لا مصدر آمن · الرقيب المستقل غير منشور · تخزين ملف محلي.

---

# 6. مصفوفة الصلاحيات

| الإجراء | اللوحة | ملاحظة |
| --- | --- | --- |
| عرض الحالة/الأسطول/Scheduler/الحوادث/التسليم | ✅ قراءة | `RequireAuth` + `AdminOnly` |
| تحديث البيانات | ✅ قراءة | زر واحد `type="button"` |
| ACK / إغلاق حادث | ❌ | لا يوجد |
| إعادة إرسال DLQ | ❌ | لا يوجد |
| إيقاف/إعادة تشغيل WASIT أو Scheduler | ❌ | لا يوجد |
| تعديل إعدادات المراقبة أو مفاتيح HMAC | ❌ | لا يوجد |
| تعديل RBAC | ❌ | لا يوجد (لا صلاحية جديدة) |
| أي عملية مالية/Ledger | ❌ | لا يوجد |
| تحكم للمراقب الخارجي | ❌ | لا يوجد |

**المسار:** `<RequireAuth><AdminOnly><AdminMonitoringPage/></AdminOnly></RequireAuth>` — مُثبت باختبار على `App.tsx`. لا مسار خادم جديد ⇒ لا صلاحية خادم جديدة.

---

# 7. نتائج الاختبارات

**118/118 PASS · 0 FAIL · 0 SKIP** (10 ملفات) — منها 32 جديدة.

| # | المتطلب | الاختبار | النتيجة |
| --- | --- | --- | --- |
| 1 | الحالة العامة | shows the overall status… | ✅ |
| 2 | كل النسخ المتوقعة | lists every expected instance… | ✅ |
| 3 | نسخة صامتة | marks a silent instance… | ✅ |
| 4 | كل النسخ متوقفة | is CRITICAL when every instance is silent | ✅ |
| 5 | نسخة مجهولة | shows an unknown instance from an active drift incident | ✅ |
| 6 | Scheduler متوقف | reports a stalled scheduler… | ✅ |
| 7 | Scheduler UNKNOWN | reports scheduler UNKNOWN as missing evidence… | ✅ |
| 8 | حوادث مفتوحة | lists open incidents with severity… | ✅ |
| 9 | حوادث مغلقة | lists resolved incidents separately… | ✅ |
| 10 | ACK ≠ تعافٍ | keeps ACK distinct from recovery | ✅ |
| 11 | فشل الإشعارات | shows notification failures without hiding the incident | ✅ |
| 12 | Dead-letter | shows the dead-letter backlog | ✅ |
| 13 | provider_unconfigured | shows provider_unconfigured… | ✅ |
| 14 | تخزين متدهور | surfaces degraded monitoring storage | ✅ |
| 15 | supervisor.deployed=false | states that the independent supervisor is not deployed | ✅ |
| 16 | انقطاع المصدر | renders an explicit unavailable state… · reports a source outage… | ✅ |
| 17 | بيانات قديمة | never reports stale data as live… · treats the freshness boundary exactly | ✅ |
| 18 | منع الأسرار | never renders a secret, a token or customer data | ✅ |
| 19 | منع الإجراءات | renders no form/input/control… · performs no write/operational/financial call | ✅ |
| 20 | الصلاحيات | is reachable only behind the admin guard | ✅ |
| 21 | RTL/تجاوب | is RTL by default and responsive · renders Arabic labels… | ✅ |
| 22 | عدم كشف /state | never targets the unauthenticated /state endpoint | ✅ |

**إضافي:** «requires positive evidence for HEALTHY» (مصفوفة الحالات) · «marks the delivery loop as stalled» · «formats ages» · «translation for every key in 4 locales» · «polls only a pollable source» · «default source reports no secure interface».

---

# 8. TypeScript وBuild

| الأمر | النتيجة |
| --- | --- |
| `tsc --noEmit -p packages/web/tsconfig.json` | **exit 0** |
| `npm run build -w @wasit/web` | **نجح** (vite، 3.03s) — تحذير حجم chunks فقط (قائم مسبقاً) |
| `npx vitest run` (web) | **118/118** |

---

# 9. إثبات عدم وجود عمليات تحكم أو مالية

| الفحص | النتيجة |
| --- | --- |
| `<form>` / `<input>` / `<select>` / `<textarea>` في HTML | **0** |
| أزرار | **1** فقط (`type="button"` — تحديث) |
| استيراد `@/lib/api` في ميزة المراقبة | **لا** |
| `apiCall(` / `api.*(` | **0** |
| `POST/PUT/PATCH/DELETE` | **0** |
| `restart` / `shutdown` / `resend` / `.ack(` | **0** |
| `fetch(` / URL / `process.env` في الميزة | **0** |
| حذف/تعديل الحوادث | **لا يوجد مسار** |

---

# 10. بصمات المراحل السابقة

| الملف | قبل | بعد |
| --- | --- | --- |
| P0-3: `alerts.ts` | `70079bc7873532d8` | `70079bc7873532d8` ✅ |
| P0-3: `heartbeat.ts` | `4910d8ed48337d9e` | `4910d8ed48337d9e` ✅ |
| P0-3: `scheduler.ts` | `afe2c20cb0189dc7` | `afe2c20cb0189dc7` ✅ |
| P0-3: `observability/routes.ts` | `1719c13cbed85fc5` | `1719c13cbed85fc5` ✅ |
| P0-3: `tests/observability.test.ts` | `76fa35213bb3b7e4` | `76fa35213bb3b7e4` ✅ |
| P0-3: `web/lib/types.ts` | `ffe44a4d4dd4e790` | `ffe44a4d4dd4e790` ✅ |
| P2-1: `external-heartbeat.ts` | `14b0a93239debf33` | `14b0a93239debf33` ✅ |
| P2-1: `p2-1-heartbeat-emitter.test.ts` | `730d80f2ebc6e9f6` | `730d80f2ebc6e9f6` ✅ |
| P2-2: `contract/fleet/incidents/server/store/types/watchdog.ts` | — | **متطابقة** ✅ |
| P2-3: `delivery/{engine,providers,runtime,store,types}.ts` | — | **متطابقة** ✅ |

---

# 11. حالة Git

| البند | القيمة |
| --- | --- |
| الفرع | `feat/obs-01-p2-4-monitoring-dashboard` |
| `HEAD` | `dbe4ac8` |
| `master` / `origin/master` | `dbe4ac8` / `dbe4ac8` |
| staged | 0 |
| ملفات معدّلة في P2-4 | 4 (App.tsx, AppSidebar.tsx, i18n.ts, + ميزة جديدة) |
| ملفات محذوفة | **0** |

---

# 12. القيود والمخاطر المتبقية

| # | القيد | الأثر | المطلوب |
| --- | --- | --- | --- |
| R1 | لا واجهة قراءة مصادَق عليها | اللوحة تعرض «غير متاح» في الإنتاج | endpoint إداري للقراءة فقط (خادم) |
| R2 | لا نشر للوحة | لا لقطة حيّة | نشر مع بقية المنصة |
| R3 | `/state` غير محمي | **لم يُستخدم** — قرار مقصود | مصادقة أو إغلاق شبكي |
| R4 | الرقيب المستقل غير منشور | المراقب ليس دليلاً على نفسه | AD-P2-07 |
| R5 | تخزين ملف محلي | فقد آخر انتقال عند انهيار | مخزن دائم |
| R6 | تحديث كل 60 ثانية فقط عند مصدر pollable | لا تحديث الآن | يتبع R1 |
| R7 | لا سجل تدقيق لعمليات اللوحة | لا عمليات كتابة أصلاً | — |

**متطلبات ما قبل النشر:** endpoint قراءة مصادق + RBAC قراءة صريح · تقييد شبكي · مصدر حقيقي في `AdminMonitoringPage` · سجل تدقيق للوصول · مراجعة أمنية للوحة.

---

# 13. ما لم يُنفَّذ

| # | لم يُنفَّذ |
| --- | --- |
| 1 | أي endpoint خادم جديد أو صلاحية جديدة |
| 2 | ACK/إغلاق/إعادة إرسال من الواجهة |
| 3 | أي تحكم في WASIT أو Scheduler أو المفاتيح |
| 4 | نشر أو فتح منفذ أو تعديل DNS/TLS/Nginx |
| 5 | قواعد بيانات/migrations/seeds |
| 6 | تعديل P0-3/P2-1/P2-2/P2-3 |
| 7 | commit/push/merge/rebase/حذف |
| 8 | P2-5 |
| 9 | استهلاك `/state` غير المحمي |

---

# 14. الخلاصة

اللوحة تعرض **الحالة الحقيقية المتاحة** للمراقبة الخارجية بأمان: لا HEALTHY بلا دليل، ACK ≠ تعافٍ، فشل الإشعار لا يخفي الحادث، البيانات القديمة معلّمة، والأسرار غير معروضة. للقراءة فقط، عربية RTL، متجاوبة، ومحمية بـ`AdminOnly`. لم يُمسّ أي عمل سابق ولم تُضف أي قدرة تحكم.

**متوقف بانتظار موافقة المالك على P2-5.**
