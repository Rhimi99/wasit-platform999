# مراجعة تفصيلية للفروع الـ11 ذات الأعمال الفريدة

> **المهمة**: WASIT-UNIQUE-WORK-REVIEW-01 · قراءة فقط.
> **المرجع**: `master` = `origin/master` = `aa573e7` · `HEAD` = `f5a6aac` (فرع `feature/wasit-complete-platform-profile-01`)
> **التاريخ**: 2026-12-06
> **الطريقة**: `git rev-list <b> --not master HEAD` للأعمال الفريدة، `git diff master...<b>` للمحتوى، ثم التحقق من وجود المكافئ في شجرة `master` **بالكود نفسه لا بالاسم فقط**.

---

## 1. لماذا 11 وليس 35

الـ35 فرعاً غير المدموجة تتضمن **24 فرعاً «بادئة»** على سلسلة `HEAD` نفسها (كل واحد يضيف commitاً فوق سابق). محتواها كله موجود في `HEAD`. الأعمال المستقلة فعلاً في **11 فرعاً / 20 commit / ~9,900 سطر**.

| # | الفرع | فريدة | ملفات | الحجم | التصنيف |
| --- | --- | --- | --- | --- | --- |
| 1 | `verify/wcdc-11-stack` | 5 | 18 | +1,872/−58 | **C** |
| 2 | `pr-10-notification-preferences` | 4 | 11 | +1,453/−7 | **B** |
| 3 | `demo/security-03` | 2 | 12 | +707/−41 | **C** |
| 4 | `obs-ops-01-wip` | 2 | 16 | +2,641/−65 | **B/E** |
| 5 | `pr-02-admin-desks` | 2 | 19 | +3,362/−2 | **B** |
| 6 | `demo/public-url` | 1 | 7 | +237/−15 | **C** |
| 7 | `docs/wcdc-edge-01-assessment` | 1 | 6 | +820 | **B** |
| 8 | `preservation/persist-02` | 1 | 2 | +24 | **C** |
| 9 | `verify/wcdc-12-on-master` | 1 | 9 | +1,049/−29 | **C** |
| 10 | `verify/wcdc-13-on-master` | 1 | 9 | +806/−23 | **C** |
| 11 | `verify/wcdc-15-on-master` | 1 | 6 | +582/−9 | **C** |

**A/B = 4 فروع** (pr-10، obs-ops، pr-02، docs/edge) · **C = 7** · **D = 0**.

---

## 2. المراجعة فرعاً بفرع

### 2.1 `pr-02-admin-desks` — **الأكبر والأكثر قيمة** (B)

**الفريدة**: `669e69ee` (مكتب الكيانات) + `666aa66f` (مكتب التصنيفات) — 2026-11-22.

**ماذا يضيف**:
- `modules/admin/entities-routes.ts` + `entities-service.ts`: `entitySummary()` (عدّادات لكل نوع)، `listEntities()` (بحث/فلترة/صفحات عبر suppliers+merchants+companies في استعلام موحّد)، `getEntityDetail()` (ملف الكيان + علاقاته).
- `modules/admin/categories-routes.ts` + `categories-service.ts`: `categorySummary()`, `listCategories()` (الشجرة كما هي مخزّنة، لا مشتقة)، `getCategoryDetail()`.
- `AdminEntitiesPage.tsx` + `AdminCategoriesPage.tsx` + ربط `App.tsx`/`AppSidebar`/`api.ts`/`i18n`.
- اختبارات: `pr02-entities-desk.test.ts`, `pr02-categories-desk.test.ts` + E2E `admin-entities.spec.ts`, `admin-categories.spec.ts` (4 ملفات).

**التحقق من master**:
- `modules/admin/` في master: `ai-provider-routes, ai-routes, ai-spend-routes, analytics-routes, country-routes, engines-routes, gm/, policy-routes, routes` ⇒ **لا entities ولا categories**.
- `modules/{suppliers,merchants,companies}/routes.ts` = واجهات عامة/ذاتية فقط (لا إدارة).
- `AdminPages.tsx` في master: **لا ذكر** لمورد/تاجر/تصنيف.
- **النتيجة: العمل فريد بالكامل.**

**الاكتمال**: مكتمل وظيفياً (Backend + UI + اختبارات + E2E). **الاعتماديات**: `app.ts` (تسجيل المسارات) و`App.tsx` (المسارات) — وهما من أكثر الملفات تغيّراً في `HEAD` ⇒ تعارض محتمل عند النقل.
**الأسرار**: لا شيء (كلمة مرور الديمو في الاختبارات فقط).
**الهوية**: متوافق — قراءة/إدارة، لا مال.

---

### 2.2 `obs-ops-01-wip` — مكتب عمليات للمدير العام (B/E)

**الفريدة**: `11a53f0d` + `dd06d0de` — 2026-11-22.

**ماذا يضيف**:
- `lib/observability/job-registry.ts`: سجل مهام مجدولة (من الـscheduler) بحالتها وآخر تشغيل.
- `lib/observability/backup-status.ts`: حالة النسخ الاحتياطي.
- `modules/observability/operations.ts`: `operationsCapabilities(roles)` + `buildOperationsSnapshot()` — لقطة واحدة للعمليات.
- `OperationsPanel.tsx` + دمج في `AdminObservabilityPage.tsx`.
- اختبار `obs-operations.test.ts` (ملف واحد).

**التحقق من master**:
- `lib/observability/` في master: alert-port, alerts, logger, metrics, notify, resolve-notifier, trace ⇒ **لا job-registry ولا backup-status**.
- `modules/observability/` = `routes.ts` فقط ⇒ **لا operations.ts**.
- `AdminObservabilityPage.tsx` موجود لكن بلا لوحة عمليات.
- **النتيجة: العمل فريد.**

**الاكتمال**: **WIP** — الاسم يحمل `wip`، والاختبار ملف واحد، و`buildOperationsSnapshot` قد لا يغطي كل الإشارات.
**الاعتماديات**: `lib/scheduler.ts` (تغيّر كثيراً في master) و`modules/ai/supervisor.ts` (master أعاد بناءه) ⇒ **النقل يحتاج إعادة توصيل**.
**الهوية**: متوافق — مراقبة فقط، لا صلاحيات مالية.

---

### 2.3 `pr-10-notification-preferences` — سطح تفضيلات الإشعارات (B)

**الفريدة**: `3ba5b032` (السطح) + `3dbaab53`/`1d567af6`/`3d33fdc8` (توثيق وE2E) — 2026-11-22/25.

**ماذا يضيف**:
- `modules/notifications/preferences.ts`: مفردات (`IN_APP/EMAIL/SMS` × فئات)، `listNotificationPreferences`, `updateNotificationPreferences`, `isEnabled`, `categoryOfNotificationType`.
- مسارات `GET /preferences`, `PUT /preferences` (مع `validateBody`).
- `DashboardSimplePages.tsx`: مصفوفة تفضيلات في الواجهة.
- اختبار تكامل + E2E (9/9 حسب وثيقة الفرع).

**التحقق من master**:
- `notification_preferences` موجود في `db/schema/messaging.ts` **بلا أي قارئ/كاتب** (`git grep` ⇒ المخطط فقط).
- لا `modules/notifications/preferences.ts`.
- **النتيجة: العمل فريد.**

**القيد المهم (اكتُشف في المراجعة)**: التفضيلات **تُخزَّن وتُقرأ ولا تُنفَّذ عند الإرسال**. `isEnabled` غير مستدعى خارج `preferences.ts`، و`createNotification` في master (والفرع) لا يفحص التفضيلات. أي أن السطح يعطي المستخدم إحساس تحكّم لا يمنع إشعاراً واحداً.
⇒ **pr-10 لا يكتمل إلا مع محرك إشعارات يحترم التفضيلات** (وهو #25–26 على فرع الإصلاح).

**الاكتمال**: السطح مكتمل، **الإنفاذ ناقص** (موثّق في وثيقة الفرع نفسها: لا `COMPLETE_VERIFIED`).
> **تحديث 2026-12-06 — قرار معتمد `AD-NOTIF-01` (IN-APP ONLY)**: عند نقل هذا الفرع تُقيَّد القنوات إلى `IN_APP` فقط (`NOTIFICATION_CHANNELS = ['IN_APP']`)، ويُرفض أي `PUT /preferences` بقناة أخرى بـ422، ويُستدعى `isEnabled` من `createNotification` قبل الإدراج. التفصيل: `APPROVED-DECISION-AR-NOTIFICATION-IN-APP-ONLY.md`.
**الأسرار**: لا.
**الهوية**: متوافق.

---

### 2.4 `docs/wcdc-edge-01-assessment` — تقييم الحافة الخارجية (B)

**الفريدة**: `ba4d10b2` — 2026-12-02.

**ماذا يضيف**: `docs/EDGE-01_EXTERNAL_EDGE_PROTECTION.md` (414 سطراً) + `deploy/edge/nginx-edge.conf.example` (134) + `deploy/edge/sync-cloudflare-ranges.sh` (99) + `scripts/edge/verify-edge.mjs` (146) + `deploy/edge/README.md`.

**التحقق من master**: لا يوجد `deploy/edge/` ولا `scripts/edge/` ولا `EDGE-01` — **لكن** `docs/EDGE-02_TRUSTED_PROXY_AND_CF_LAB.md` في master يقول حرفياً:
> «مرجع التصميم: `docs/EDGE-01_EXTERNAL_EDGE_PROTECTION.md` على الفرع `docs/wcdc-edge-01-assessment` (**لم يُدمج**)».

⇒ العمل **مرجع مباشر لعمل لاحق مدموج**، وغيابه يعني مرجعاً مفقوداً في المستودع.

**الاكتمال**: مكتمل (توثيق + إعدادات + سكربت تحقق).
**الهوية**: متوافق (بنية تحتية، لا بيانات).
**التصنيف**: **B** — نقل التوثيق والإعدادات فقط، بلا كود تطبيقي ولا مخاطرة.

---

### 2.5 `verify/wcdc-11-stack` — حزمة تكامل WCDC (C)

**الفريدة**: 5 commits (2026-11-29) تجمع WCDC-02/06/10/04/08 على «stack» واحد.

**التحقق من master**: كل الملفات موجودة ومتقدّمة:
- `lib/wcdc/{address-guard,collector,detector,enforcement,middleware,policy,response,signatures,types}.ts` ✔
- `modules/security/{delegations,emergency-limit,guard,routes,service}.ts` ✔
- migration `0051_amused_tattoo.sql` ✔ (موجودة في master)
- `ABSOLUTE_MAX_SECURITY_DELEGATION_DAYS = 30` ✔ (WCDC-10 في master)
- **النتيجة: العمل مُستبدل بالكامل.**

**القيمة المتبقية**: تاريخية — تثبت أن الحزمة كانت متكاملة قبل الدمج.
**التصنيف**: **C**.

---

### 2.6 `verify/wcdc-12-on-master` / `verify/wcdc-13-on-master` / `verify/wcdc-15-on-master` (C)

- **#12** (`f39ff49a`): تحقق WCDC-04 على `master 71e0369` — `lib/wcdc/*` + `modules/security/*` + اختباران.
- **#13** (`c4ef5e4a`): تحقق WCDC-06 على `master 311ff09` — `delegations.ts` + `guard.ts` + `AdminSecurityPage.tsx` + اختبار i18n.
- **#15** (`66bf4535`): تحقق WCDC-10 على `master 5bc5c2c` — سقف التفويض 30 يوماً + اختبار.

**التحقق**: كل ما تضيفه موجود في master (بما فيه السقف 30 يوماً وmigration 0051).
**التصنيف**: **C** — لقطات تحقق على إصدارات `master` قديمة.

---

### 2.7 `demo/security-03` و`demo/public-url` (C)

- **`demo/security-03`** (`85f0d37c`, `9f2d7d99`): اعتماد مستقل لكل عنصر ديمو + قطع جلساته (DEMO-SEC-03)، وتشتق مضيفات المعاينة من أصل الديمو وتجعل التنقل درجاً على الهاتف (DEMO-02).
  - **master**: `lib/demo-credentials.ts` + `scripts/rotate-demo-credentials.ts` + `tests/demo-credentials.test.ts` ✔ · `AppLayout.tsx` به درج `dashboard-nav-drawer` ✔ · `vite.config.ts` يشتق المضيفين من `APP_URL` ✔.
- **`demo/public-url`** (`9f2d7d99`): نفس commit DEMO-02 — مجموعة فرعية من السابق.
**التصنيف**: **C** (مُستبدل).

---

### 2.8 `preservation/persist-02` (C)

- **الفريدة**: `54a60c0b` — توسيع fetch refspec + sidecar لكل bundle + إلزام الحفظ (24 سطراً في `scripts/session/session-backup.sh` + AGENTS.md).
- **master**: `scripts/session/session-backup.sh` موجود مع bundle + manifest + prune + حماية من `gc` (تعليقات السطور 2–21).
- **التصنيف**: **C** — الفكرة موجودة؛ يبقى التحقق إن كان sidecar مفقوداً (فرق 24 سطراً لا يستحق فرعاً).

---

## 3. مصفوفة التعارضات مع `HEAD`

| الفرع | ملفات مشتركة مع `master..HEAD` | الملفات الحسّاسة |
| --- | --- | --- |
| `pr-02-admin-desks` | **6** | `AGENTS.md`, `packages/server/src/app.ts`, `packages/web/src/App.tsx`, `modules/admin/*` |
| `demo/security-03` | 3 | `AGENTS.md`, `AppSidebar.tsx`, `web/lib/i18n.ts` |
| `demo/public-url` | 3 | نفسها |
| `verify/wcdc-11-stack` | 2 | `web/lib/api.ts`, `web/lib/i18n.ts` |
| `pr-10-notification-preferences` | 2 | `web/lib/api.ts`, `web/lib/i18n.ts` |
| `obs-ops-01-wip` | 2 | `web/lib/api.ts`, `web/lib/i18n.ts` |
| `verify/wcdc-13-on-master` | 2 | `web/lib/api.ts`, `web/lib/i18n.ts` |
| `docs/wcdc-edge-01-assessment` | 1 | `AGENTS.md` |
| `preservation/persist-02` | 1 | `AGENTS.md` |
| `verify/wcdc-15-on-master` | 1 | `lib/env.ts` |
| `verify/wcdc-12-on-master` | **0** | — |

**ملاحظة**: `app.ts` و`App.tsx` هما نقطة التعارض الحقيقية لأي نقل لاحق — لا لأن التغيير كبير، بل لأنهما يسجّلان كل شيء.

---

## 4. الأمان والهوية

| الفرع | أسرار | بيانات حساسة | يخرق هوية WASIT؟ |
| --- | --- | --- | --- |
| pr-02 | لا (كلمة مرور اختبار) | لا | **لا** |
| obs-ops | لا (كلمة مرور اختبار) | لا | **لا** |
| pr-10 | لا (كلمة مرور اختبار) | لا | **لا** |
| docs/edge | لا | لا | **لا** |
| verify/* | لا (كلمات مرور اختبار) | لا | **لا** |
| demo/* | لا (ذكر كلمة مرور منشورة في وثيقة) | لا | **لا** |
| preservation | لا | لا | **لا** |

**لا فرع يستحق D.** كلها إضافات قراءة/إدارة/تشخيص/توثيق.

---

## 5. الخلاصة

| الفرع | ما نخسره إذا تُجوهل |
| --- | --- |
| `pr-02-admin-desks` | قدرة إدارة الموردين/التجار/الشركات/التصنيفات من لوحة الإدارة (3,362 سطراً + 4 اختبارات) |
| `obs-ops-01-wip` | لقطة عمليات موحّدة للمدير العام (سجل مهام + حالة نسخ احتياطي) |
| `pr-10-notification-preferences` | تحكّم المستخدم في قنوات الإشعارات (سطح فقط، بلا إنفاذ) |
| `docs/wcdc-edge-01-assessment` | مرجع EDGE-01 المذكور في وثيقة EDGE-02 المدموجة + إعدادات nginx/Cloudflare |
| الباقي | لا شيء وظيفي — تاريخ تحقق فقط |
