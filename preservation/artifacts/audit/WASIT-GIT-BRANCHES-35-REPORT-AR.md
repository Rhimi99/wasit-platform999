# WASIT — تقرير الفروع الـ35 (أعمال غير مدموجة)

> **المهمة**: WASIT-GIT-WORK-PRESERVATION-01 · قراءة فقط — **لم يُنفَّذ checkout ولا حذف ولا دمج**.
> **المستودع**: `/workspace/project/wasit-platform999`
> **التاريخ**: 2026-12-06
> **المراجع المرجعية**: `master` = `origin/master` = `aa573e7` · `HEAD` = `f5a6aac` (فرع `feature/wasit-complete-platform-profile-01`)

---

## 1. الصورة العامة

| القياس | العدد |
| --- | --- |
| فروع محلية | **69** |
| مراجع بعيدة متتبَّعة | **46** فرعاً + `origin/HEAD` |
| فروع بعيدة على GitHub (بـ`ls-remote`) | **46** (كلها موجودة محلياً — لا فرع بعيد غير مُنزَّل) |
| فروع **غير مدموجة** في `master` | **35** (موضوع هذا التقرير) |
| فروع مدموجة في `master` | **34** (آمنة — تاريخها داخل `master`) |
| مراجع حفظ مخصّصة | `refs/backup/*` (2) · `refs/recovery/t53` (1) |
| tags | 1 (`backup/a8cdb67`) |
| worktrees مسجّلة | 14 |

**النتيجة البنيوية الأهم**: الـ35 ليست 35 عملاً مستقلاً. **24 منها فروع «بادئة» (prefix) على سلسلة واحدة**، كل واحد يضيف commit واحداً فوق سابقه، وآخرها هو `HEAD`. الأعمال **الفريدة فعلاً** موجودة في **11 فرعاً فقط** = **20 commit**.

---

## 2. جدول الفروع الـ35

> `↑/↓` = عدد الـcommits أمام/خلف `master`. «فريدة» = commits غير موجودة في `HEAD` الحالي.

| # | الفرع | HEAD | آخر commit | ↑/↓ | فريدة | ملفات | الأنظمة | التصنيف |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `feature/wasit-complete-platform-profile-01` | `f5a6aac` | 2026-12-05 | 27 / 0 | 0 | 191 | docs, lib/tax-engine, tests | سلسلة |
| 2 | `feature/wasit-institutional-dossier-01` | `50d4dee` | 2026-12-05 | 26 / 0 | 0 | 179 | docs, lib/tax-engine, tests | سلسلة |
| 3 | `feature/wasit-a03-owner-decision-record-01` | `b30942e` | 2026-12-05 | 25 / 0 | 0 | 156 | docs, lib/tax-engine, tests | سلسلة |
| 4 | `feature/wasit-a03-launch-scope-decision-01` | `27be2be` | 2026-12-05 | 24 / 0 | 0 | 155 | docs, lib/tax-engine, tests | سلسلة |
| 5 | `feature/tn-phase-0-owner-actions-02` | `7b64b3b` | 2026-12-05 | 23 / 0 | 0 | 154 | docs, lib/tax-engine, tests | سلسلة |
| 6 | `feature/tn-phase-0-owner-actions-01` | `f499117` | 2026-12-05 | 22 / 0 | 0 | 143 | lib/tax-engine, docs, tests | سلسلة |
| 7 | `feature/tn-owner-action-pack-01` | `36c6ad5` | 2026-12-05 | 21 / 0 | 0 | 142 | lib/tax-engine, docs, tests | سلسلة |
| 8 | `feature/external-launch-readiness-closure-01` | `4b7e42c` | 2026-12-05 | 20 / 0 | 0 | 135 | lib/tax-engine, tests, docs | سلسلة |
| 9 | `feature/tn-pilot-admin-ui-verification-01` | `365e2fc` | 2026-12-05 | 19 / 0 | 0 | 131 | lib/tax-engine, tests, docs | سلسلة |
| 10 | `feature/tn-pilot-admin-operations-01` | `8ee6277` | 2026-12-05 | 18 / 0 | 0 | 128 | lib/tax-engine, tests, docs | سلسلة |
| 11 | `feature/tn-commercial-pilot-protocol-01` | `026acef` | 2026-12-05 | 17 / 0 | 0 | 125 | lib/tax-engine, tests, docs | سلسلة |
| 12 | `feature/tn-pilot-reliability-closure-01` | `062e82b` | 2026-12-05 | 16 / 0 | 0 | 120 | lib/tax-engine, tests, docs | سلسلة |
| 13 | `feature/tn-commercial-pilot-readiness-01` | `81c32a3` | 2026-12-05 | 15 / 0 | 0 | 119 | lib/tax-engine, tests, docs | سلسلة |
| 14 | `feature/tn-economic-evidence-closure-01` | `36f2dd7` | 2026-12-05 | 13 / 0 | 0 | 106 | lib/tax-engine, tests, docs | سلسلة |
| 15 | `feature/tn-measured-economic-pilot-01` | `2d287a2` | 2026-12-05 | 12 / 0 | 0 | 104 | lib/tax-engine, tests, docs | سلسلة |
| 16 | `feature/market-economic-scenarios-01` | `8fe234d` | 2026-12-05 | 11 / 0 | 0 | 97 | lib/tax-engine, tests, docs | سلسلة |
| 17 | `feature/intermediary-commission-tax-legal-01` | `1c663ee` | 2026-12-05 | 9 / 0 | 0 | 90 | lib/tax-engine, tests, docs | سلسلة |
| 18 | `feature/tax-market-entry-gate-01` | `83a7d48` | 2026-12-05 | 8 / 0 | 0 | 84 | lib/tax-engine, tests, packages | سلسلة |
| 19 | `feature/tax-remaining-51-verification-01` | `cf20159` | 2026-12-05 | 7 / 0 | 0 | 73 | lib/tax-engine, tests, packages | سلسلة |
| 20 | `feature/tax-official-sources-verification-01` | `a17eedf` | 2026-12-04 | 6 / 0 | 0 | 73 | lib/tax-engine, tests, packages | سلسلة |
| 21 | `feature/global-tax-engine-01` | `b985f6c` | 2026-12-04 | 5 / 0 | 0 | 73 | lib/tax-engine, tests, packages | سلسلة |
| 22 | `verify/wcdc-11-stack` | `6c4e94f` | 2026-11-29 | 5 / 26 | 5 | 18 | lib/wcdc, modules/security, tests | فريد |
| 23 | `feature/market-db-validation-01` | `84d6c90` | 2026-12-04 | 4 / 0 | 0 | 36 | tests, packages, web/components | سلسلة |
| 24 | `pr-10-notification-preferences` | `3d33fdc` | 2026-11-25 | 4 / 92 | 4 | 11 | docs, web/lib, modules/notifications | فريد |
| 25 | `feature/global-market-intelligence-01` | `86a702e` | 2026-12-04 | 3 / 0 | 0 | 32 | packages, web/components, tests | سلسلة |
| 26 | `demo/security-03` | `85f0d37` | 2026-11-22 | 2 / 88 | 2 | 12 | packages, docs, web/components | فريد |
| 27 | `obs-ops-01-wip` | `dd06d0d` | 2026-11-22 | 2 / 92 | 2 | 16 | web/lib, docs, lib/observability | فريد |
| 28 | `pr-02-admin-desks` | `666aa66` | 2026-11-22 | 2 / 92 | 2 | 19 | modules/admin, web/lib, docs | فريد |
| 29 | `demo/public-url` | `9f2d7d9` | 2026-11-22 | 1 / 88 | 1 | 7 | web/components, packages, AGENTS.md | فريد |
| 30 | `docs/wcdc-edge-01-assessment` | `ba4d10b` | 2026-12-02 | 1 / 4 | 1 | 6 | deploy, AGENTS.md, docs | فريد |
| 31 | `preservation/persist-02` | `54a60c0` | 2026-11-25 | 1 / 57 | 1 | 2 | AGENTS.md, scripts | فريد |
| 32 | `preview/global-market-activation-01` | `ae46d85` | 2026-12-03 | 1 / 0 | 0 | 12 | web/components, web/lib, modules/geo | سلسلة |
| 33 | `verify/wcdc-12-on-master` | `f39ff49` | 2026-11-30 | 1 / 24 | 1 | 9 | lib/wcdc, modules/security, tests | فريد |
| 34 | `verify/wcdc-13-on-master` | `c4ef5e4` | 2026-11-29 | 1 / 29 | 1 | 9 | modules/security, web/lib, db | فريد |
| 35 | `verify/wcdc-15-on-master` | `66bf453` | 2026-11-30 | 1 / 27 | 1 | 6 | modules/security, docs, lib/env.ts | فريد |

---

## 3. السلسلة الـ24 (لا عمل فريد)

الـ24 فرعاً التالية هي **بادئات** لنفس السلسلة الخطية، وكل ما فيها **موجود بالكامل** في `HEAD`:

```
feature/wasit-complete-platform-profile-01      (27)  <- HEAD
feature/wasit-institutional-dossier-01          (26)
feature/wasit-a03-owner-decision-record-01      (25)
feature/wasit-a03-launch-scope-decision-01      (24)
feature/tn-phase-0-owner-actions-02             (23)
feature/tn-phase-0-owner-actions-01             (22)
feature/tn-owner-action-pack-01                 (21)
feature/external-launch-readiness-closure-01    (20)
feature/tn-pilot-admin-ui-verification-01       (19)
feature/tn-pilot-admin-operations-01            (18)
feature/tn-commercial-pilot-protocol-01         (17)
feature/tn-pilot-reliability-closure-01         (16)
feature/tn-commercial-pilot-readiness-01        (15)
feature/tn-economic-evidence-closure-01         (13)
feature/tn-measured-economic-pilot-01           (12)
feature/market-economic-scenarios-01            (11)
feature/intermediary-commission-tax-legal-01    (9)
feature/tax-market-entry-gate-01                (8)
feature/tax-remaining-51-verification-01        (7)
feature/tax-official-sources-verification-01    (6)
feature/global-tax-engine-01                    (5)
feature/market-db-validation-01                 (4)
feature/global-market-intelligence-01           (3)
preview/global-market-activation-01             (1)
```

**الحكم**: هذه الفروع **مكرّرة منطقياً** (نفس المحتوى بدرجات). لا تحمل عملاً غير محفوظ، لكن **لا تُحذف** قبل قرار المالك — فهي نقاط تفتيش زمنية مفيدة للتتبع.

**ملاحظة**: الـcommit #14 (`39b6ac5`) ليس له فرع يشير إليه — موجود داخل السلسلة فقط. لا خطر (محفوظ في `HEAD` وفي الـbundle).

---

## 4. الـ11 فرعاً ذات الأعمال الفريدة (20 commit)

| الفرع | فريدة | الموضوعات | الملفات/الأنظمة |
| --- | --- | --- | --- |
| `verify/wcdc-11-stack` | **5** | تجميع WCDC-02/04/06/08/10 على «stack» تكامل | `lib/wcdc`, `modules/security`, `tests` (18 ملفاً) |
| `pr-10-notification-preferences` | **4** | **إحياء جدول `notification_preferences`** (سطح حقيقي) + E2E + قياسات | `modules/notifications`, `web/lib`, `docs` |
| `demo/security-03` | **2** | اعتماد مستقل لكل عنصر ديمو + قطع جلساته (DEMO-SEC-03)؛ DEMO-02 (مضيف المعاينة + درج الجوال) | `web/components`, `packages`, `docs` |
| `obs-ops-01-wip` | **2** | مكتب عمليات للمدير العام بصلاحيات منفصلة + عدّ على مستوى SQL | `lib/observability`, `web/lib`, `docs` |
| `pr-02-admin-desks` | **2** | مكتب **كيانات** ومكتب **تصنيفات** (شجرة كما هي مخزّنة) | `modules/admin`, `web/lib`, `docs` |
| `demo/public-url` | **1** | DEMO-02 (مضيف المعاينة + درج الجوال) — **مشترك مع `demo/security-03`** | `web/components`, `AGENTS.md` |
| `docs/wcdc-edge-01-assessment` | **1** | تقييم الحافة الخارجية + خطة Cloudflare (EDGE-01) | `deploy`, `docs`, `AGENTS.md` |
| `preservation/persist-02` | **1** | توسيع fetch refspec + sidecar لكل bundle + إلزام الحفظ | `scripts`, `AGENTS.md` |
| `verify/wcdc-12-on-master` | **1** | تحقق WCDC-04 على `master 71e0369` | `lib/wcdc`, `modules/security`, `tests` |
| `verify/wcdc-13-on-master` | **1** | تحقق WCDC-06 على `master 311ff09` | `modules/security`, `web/lib`, `db` |
| `verify/wcdc-15-on-master` | **1** | تحقق WCDC-10 على `master 5bc5c2c` | `modules/security`, `docs`, `lib/env.ts` |

### 4.1 تفصيل الـ20 commit الفريدة

| # | SHA | التاريخ | العنوان |
| --- | --- | --- | --- |
| 1 | `178b704f` | 2026-11-29 | integration: WCDC-02 (PR #11) onto master |
| 2 | `fa3e5ba4` | 2026-11-29 | integration: WCDC-06 (PR #13) onto WCDC-02 |
| 3 | `afadca13` | 2026-11-29 | integration: WCDC-10 (PR #15) onto WCDC-06 |
| 4 | `44bd3fb5` | 2026-11-29 | integration: WCDC-04 (PR #12) onto the delegation stack |
| 5 | `6c4e94fa` | 2026-11-29 | integration: WCDC-08 (PR #14) CI filters |
| 6 | `3ba5b032` | 2026-11-22 | feat(pr-10): give notification_preferences a real surface instead of a dead table |
| 7 | `3dbaab53` | 2026-11-22 | docs(pr-10): record the full-suite result measured on this branch |
| 8 | `1d567af6` | 2026-11-25 | test(pr-10): run the notification-preferences E2E for real and record what it found |
| 9 | `3d33fdc8` | 2026-11-25 | docs(pr-10): record the full server suite measured after the concurrency case |
| 10 | `11a53f0d` | 2026-11-22 | feat(obs): give the General Manager one operations desk (OBS-OPS-01) |
| 11 | `dd06d0de` | 2026-11-22 | OBS-OPS-01 hardening: capability-separated actions, reason dialog, SQL-side counting |
| 12 | `669e69ee` | 2026-11-22 | feat(pr-02): add an entities desk so admins can see the businesses themselves |
| 13 | `666aa66f` | 2026-11-22 | feat(pr-02): add a categories desk that shows the tree as it is stored |
| 14 | `9f2d7d99` | 2026-11-22 | feat(web): derive preview hosts from the demo origin and make the nav a phone drawer (DEMO-02) |
| 15 | `85f0d37c` | 2026-11-22 | feat(demo): give every demo fixture its own credential and cut its sessions (DEMO-SEC-03) |
| 16 | `ba4d10b2` | 2026-12-02 | docs(edge): assess the external edge and design the Cloudflare protection plan (EDGE-01) |
| 17 | `54a60c0b` | 2026-11-25 | chore(preservation): widen the fetch refspec, write a sidecar per bundle (PRESERVATION-02) |
| 18 | `f39ff49a` | 2026-11-30 | verify: WCDC-04 (PR #12) on master 71e0369 |
| 19 | `c4ef5e4a` | 2026-11-29 | verify: WCDC-06 (PR #13) on master 311ff09 |
| 20 | `66bf4535` | 2026-11-30 | verify: WCDC-10 (PR #15) on master 5bc5c2c |

**ملاحظة مهمة**: الـ20 commit **أقدم** (2026-11-22 -> 2026-12-02) من سلسلة الـ27 (2026-12-03 -> 12-05)، لكنها **ليست أسلافاً** لها — أي أنها لم تُدمج ولم تُعاد كتابتها داخل السلسلة.

### 4.2 التداخل بين الفروع

- `demo/security-03` ∩ `demo/public-url` = **1 commit** (`9f2d7d99`).
- باقي الفروع: **صفر تداخل** — كل فرع يخص مساراً مستقلاً.

---

## 5. فروع بعيدة تحمل commits غير موجودة محلياً

6 مراجع بعيدة تحتوي commits لا يشير إليها أي فرع محلي:

| المرجع البعيد | commits إضافية | الحالة |
| --- | --- | --- |
| `origin/ci/repair-sandbox-2u-g-20261020-190057` | **45** | فرع قديم (2026-11-02)، متأخر 148 عن `master`، متقدّم 45. يحوي أعمال **AI Tool Gateway (G5/G7/G4/G8)** + outbox — **غير مكافئة لأي patch في `master`** (`git cherry` = 45 غير مكافئ) |
| `origin/session-selftest-20261120-192915` | 3 | فرع اختبار ذاتي (`test: push will fail`) — **مهمل** |
| `origin/session-selftest-20261120-192945` | 3 | مهمل |
| `origin/session-selftest-20261120-193115` | 3 | مهمل |
| `origin/session-selftest-20261120-193410` | 3 | مهمل |
| `origin/session-selftest-20261120-193523` | 3 | مهمل |

> `origin/ci/repair-sandbox-...` هو **أكبر خطر حفظ**: 45 commit غير موجودة في أي فرع محلي ولا في `HEAD`. محفوظة داخل الـbundle (لأن مراجع `refs/remotes/*` مشمولة)، لكنها غير قابلة للوصول من أي فرع محلي. يلزم قرار مالك: إحياء أو أرشفة موثّقة.

---

## 6. التعارضات المحتملة مع أعمال `HEAD`

قِيست بأخذ تقاطع الملفات المعدّلة في كل فرع مع الملفات الـ191 المعدّلة في `master..HEAD`:

| الفرع | ملفات معدّلة | تقاطع | أمثلة على الملفات المتعارضة | الخطورة |
| --- | --- | --- | --- | --- |
| `pr-02-admin-desks` | 19 | **6** | `AGENTS.md`, `src/app.ts`, `web/src/App.tsx`, `modules/admin` | **مرتفعة** |
| `demo/security-03` | 12 | 3 | `AGENTS.md`, `AppSidebar.tsx`, `web/lib/i18n.ts` | متوسطة |
| `demo/public-url` | 7 | 3 | نفسها | متوسطة |
| `verify/wcdc-11-stack` | 18 | 2 | `web/lib/api.ts`, `i18n.ts` | منخفضة |
| `pr-10-notification-preferences` | 11 | 2 | `web/lib/api.ts`, `i18n.ts` | منخفضة |
| `obs-ops-01-wip` | 16 | 2 | `web/lib/api.ts`, `i18n.ts` | منخفضة |
| `verify/wcdc-13-on-master` | 9 | 2 | `web/lib/api.ts`, `i18n.ts` | منخفضة |
| `docs/wcdc-edge-01-assessment` | 6 | 1 | `AGENTS.md` | منخفضة |
| `preservation/persist-02` | 2 | 1 | `AGENTS.md` | منخفضة |
| `verify/wcdc-15-on-master` | 6 | 1 | `lib/env.ts` | منخفضة |
| `verify/wcdc-12-on-master` | 9 | **0** | — | لا يوجد |

**الخلاصة**: لا يوجد فرع «جاهز للدمج بلا تعارض». `pr-02-admin-desks` سيحتاج حلاً يدوياً في `app.ts` و`App.tsx`.

---

## 7. تصنيف الفروع

### 7.1 تحمل أعمالاً فريدة — لا يجوز حذفها

`verify/wcdc-11-stack` · `pr-10-notification-preferences` · `demo/security-03` · `obs-ops-01-wip` · `pr-02-admin-desks` · `demo/public-url` · `docs/wcdc-edge-01-assessment` · `preservation/persist-02` · `verify/wcdc-12-on-master` · `verify/wcdc-13-on-master` · `verify/wcdc-15-on-master`

### 7.2 مكرّرة منطقياً (بادئات) — الحذف ممكن بعد قرار مالك

الـ24 فرعاً في §3. قيمتها الوحيدة أنها نقاط تفتيش؛ محتواها كله في `HEAD`.

### 7.3 فروع اختبار/مهملة (بعيدة)

`origin/session-selftest-*` (5 فروع، 3 commits لكل منها، عنوانها `test: push will fail`) — نفايات اختبارية، لا قيمة وظيفية. محفوظة في الـbundle، ولا يُنصح بإحيائها.

### 7.4 تحتاج مراجعة بشرية قبل أي قرار

| الفرع | السبب |
| --- | --- |
| `origin/ci/repair-sandbox-2u-g-20261020-190057` | 45 commit غير مكافئة، متأخرة 148 — قد تكون أعمالاً ماتت أو أُعيد بناؤها بمسار آخر |
| `pr-02-admin-desks` | أعلى تقاطع مع `HEAD` (6 ملفات) — دمج = حل تعارضات في `app.ts` |
| `obs-ops-01-wip` | الاسم يحمل `wip` — غير مكتمل بحكم التسمية |
| `verify/wcdc-1x-on-master` | تحققات لقطات `master` قديمة (71e0369/311ff09/5bc5c2c) — قيمتها تاريخية فقط |

---

## 8. ما لم يُفعل (بقصد)

- **لم يُنفَّذ `checkout`** لأي فرع؛ كل الفحص عبر `rev-list`, `diff --name-only`, `for-each-ref`.
- **لم يُحذف أي فرع** — لا محلي ولا بعيد.
- **لم يُدمج ولم يُعاد الأساس** (rebase) ولم يُطبَّق cherry-pick.
- **لم يُعدَّل `master` ولا `origin/master`**.
- **لم يُغيَّر `HEAD`** — بقي `f5a6aac` على `feature/wasit-complete-platform-profile-01`.
