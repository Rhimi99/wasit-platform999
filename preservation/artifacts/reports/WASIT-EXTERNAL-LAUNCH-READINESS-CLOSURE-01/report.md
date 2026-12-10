# WASIT — إغلاق جاهزية الإطلاق الخارجي · تقرير المهمة

**المهمة**: `WASIT-EXTERNAL-LAUNCH-READINESS-CLOSURE-01`
**التاريخ**: 2026-11-20
**الفرع**: `feature/external-launch-readiness-closure-01`
**نقطة الأساس**: `365e2fc` — فرع `feature/tn-pilot-admin-ui-verification-01`
**`master` / `origin/master`**: `aa573e7` — **لم يُمسّا** (لا push، لا merge، لا إعادة كتابة تاريخ).

---

## 1. ملخّص تنفيذي

طُلب إغلاق أكبر قدر ممكن من العمل التقني والوثائقي والتشغيلي قبل الإطلاق الخارجي، مع الامتناع عن
أي تغيير في العمولة أو قاعدة البيانات أو المدفوعات الحقيقية. ما نُفِّذ:

1. **تحقق فعلي** من 57 بنداً موزّعة على ستة محاور (تحصين WCDC، المدفوعات، الضرائب، القانوني، التشغيل، الواجهة)،
   كل بند بدليل `ملف:سطر` أو بأمر شُغّل في هذه الجلسة — لا نقل عن وثائق قديمة.
2. **إصلاح F-01**: كانت واجهة مركز التجربة العربية تعرض جملاً إنجليزية آتية من الخادم
   (`statusNote`, `gate.reasons`, `requirement`, `owner`, `blockers`, `gateBlockers`, أكواد فحوص العينة).
   صار الخادم يرسل **كوداً ثابتاً بجانب كل جملة**، والواجهة تترجمه (ar/en/fr) وتقع على نص الخادم عند غياب الترجمة.
3. **تحصين CSP**: أربع توجيهات كانت غائبة (`object-src`, `base-uri`, `frame-ancestors`, `form-action`).
4. **إصلاح انحراف في عدّة الاختبار** (اكتُشف أثناء العمل): الـfixtures كانت تستخدم أكواد فحوص وقيم `owner`
   لا يرسلها الخادم أصلاً — أُعيد ضبطها على `protocol.ts` الحقيقي.
5. **تسجيل** النتيجة في `docs/LAUNCH-READINESS/REGISTER.md`، وتأشير `docs/MASTER_GAP_AUDIT.md` كمرجع تاريخي،
   واستكمال سجل مصادر الضرائب بصف تونس الناقص.

**النتيجة الصريحة**: المنصة **ليست جاهزة لإطلاق خارجي**، والسبب ليس نقصاً في الكود بل في ثلاثة أشياء لا يملكها الوكيل:
قاعدة ضريبية `ACTIVE` (صفر في 17 سوقاً)، ووثائق قانونية معتمدة (9 مسودّات بلا اعتماد)، ومزوّد دفع متعاقد.

---

## 2. ما جرى التحقق منه فعلياً (لا نقلاً)

### 2.1 أوامر شُغّلت في هذه الجلسة

| الأمر | النتيجة |
| --- | --- |
| `npx vitest run` على 8 ملفات نقية (pilot ×5 + `csrf` + `f07-audit-chain` + `wcdc-01-rules`) | **215/215 ✅** |
| `tests/security-headers.test.ts` + `tests/csrf.test.ts` | **25/25 ✅** |
| `npx playwright test -c playwright.ui.config.ts` (Chromium النظامي) | **26/26 ✅** |
| `npx tsc --noEmit` (server) | **0 أخطاء** |
| `npx tsc --noEmit` (web) | **0 أخطاء** |
| `npm run build -w @wasit/web` | **نجح** — 3.07s |
| `npm audit --omit=dev` | **0** ثغرة في شجرة الإنتاج |
| `npm audit` (كامل) | 2 critical + 1 high — **أدوات تطوير فقط** |

### 2.2 ما لم يُشغَّل، ولماذا

PostgreSQL غير مشغَّل، وتشغيله أو إنشاء قاعدة **خارج نطاق المهمة** (قيد المالك: لا migrations/seeds/prod DB).
لذلك **10 ملفات اختبار أمنية** لم تُشغَّل: `wcdc-01`, `wcdc-02-delegation`, `wcdc-06-review-followups`,
`wcdc-10-delegation-cap`, `wcdc-hardening`, `wcdc-emergency-unblock-hardening`, `wcdc-f08-recovery-ui`,
`media-quarantine`, `media-storage-isolation`, `security-privacy`.
حالتها في السجل 🟦 «مغلق كودياً، يحتاج بيئة للتحقق» — وليست «مغلقاً» ولا «فاشلاً».

---

## 3. التغييرات في الكود

### 3.1 F-01 — جُمل الخادم تصل إلى الواجهة بلغة واحدة

**قبل**: `operationsDashboard` و`eventLog` يرسلان جملاً إنجليزية جاهزة، و`AdminPilotCenterPage` يعرضها كما هي.
النتيجة: واجهة عربية فيها «The measured sample does not meet the protocol yet.».

**بعد**: عقد **إضافي** (لا كسر خلفي) — الجمل تبقى، ويُضاف بجانبها كود:

| الملف | التغيير |
| --- | --- |
| `packages/server/src/lib/commercial-pilot/protocol.ts` | `GateReasonCode` + `reasonCodes[]` بنفس ترتيب `reasons` (5 أكواد) |
| `packages/server/src/lib/commercial-pilot/operations.ts` | `OperationView.blockerCodes` + `EventLog.gateBlockerCodes` |
| `packages/web/src/lib/api.ts` | الحقول الجديدة اختيارية (`?`) حتى لا يُكسر أي عميل قديم |
| `packages/web/src/pages/AdminPilotCenterPage.tsx` | `useCodeText()`: يترجم الكود، ويقع على نص الخادم إن غاب |
| `packages/web/src/lib/i18n.ts` | 25 مفتاحاً × 3 لغات (ar/en/fr): `statusNote.*`, `gateReason.*`, `check.*`, `condOwner.*`, `cond.*.requirement`, `blocker.*` |

**قرارات تصميم مقصودة**:
- **لا حكم جديد في الواجهة**: كل ما تفعله الواجهة هو اختيار النص؛ `decision` و`activation` و`capabilities` تبقى من الخادم كما هي.
- **العدد يُحسب من البيانات لا من نص الخادم**: جملة «{n} شرط انتقال مفتوح» تأخذ `n` من `gate.conditions` الفعلية.
  كشف ذلك انحرافاً في الـfixtures (كانت تقول 3 بينما الشروط المفتوحة 5) — صُحّح.
- **fallback صريح**: كود غير مترجم ⇒ يُعرض نص الخادم، لا مفتاح خام. مُختبَر.

### 3.2 CSP

`packages/server/src/middleware/security-headers.ts`: أُضيف `object-src 'none'`, `base-uri 'self'`,
`frame-ancestors 'none'`, `form-action 'self'`. لا تغيير في `script-src`/`style-src`/`connect-src`،
ولا توسيع في بيئة التطوير.

### 3.3 الاختبارات المضافة/المعدَّلة

| الملف | الحالة |
| --- | --- |
| `packages/server/tests/security-headers.test.ts` | **جديد** — 4 حالات (رؤوس أساسية، سدّ ثغرات CSP، HSTS حسب البيئة، لا توسيع خارج dev) |
| `packages/server/tests/pilot-admin-operations.test.ts` | +1 حالة: كل `reason` له كود بنفس الترتيب، والأكواد معرّفات لا نثر؛ + تحقق من `gateBlockerCodes` |
| `e2e-ui/pilot-admin-center.spec.ts` | +2 حالة (F-01 عربي كامل، وfallback لكود مجهول)، وتصحيح 3 تأكيدات كانت تعتمد النص الإنجليزي |
| `e2e-ui/fixtures.ts` | تصحيح `sample.checks` إلى `SAMPLE_*`، و`owner` إلى رموز، وإضافة الأكواد |

---

## 4. السجل: 57 بنداً في ستة محاور

المرجع الكامل: `docs/LAUNCH-READINESS/REGISTER.md`.

| المحور | ✅ | 🟦 | 🟨 | 🟥 | 🟧 | ⬛ | 🟪 | 🟫 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WCDC (18) | 8 | 7 | 0 | 1 | 2 | 0 | 0 | 0 |
| المدفوعات (11) | 4 | 2 | 0 | 0 | 1 | 0 | 0 | 4 |
| الضرائب (5) | 1 | 0 | 2 | 0 | 0 | 1 | 1 | 0 |
| القانوني (8) | 4 | 0 | 0 | 0 | 0 | 1 | 2 | 1 |
| التشغيل (10) | 1 | 0 | 4 | 1 | 4 | 0 | 0 | 0 |
| الواجهة (5) | 2 | 0 | 1 | 2 | 0 | 0 | 0 | 0 |
| **المجموع** | **20** | **9** | **7** | **4** | **7** | **2** | **3** | **5** |

### 4.1 ما تغيّر في فهمنا مقارنةً بالوثائق القديمة

`docs/MASTER_GAP_AUDIT.md` (2026-09-24) يصف بنوداً بأنها مفتوحة وهي مغلقة اليوم — وُضع تنبيه في رأسه:

| البند القديم | الحالة الفعلية اليوم | الدليل |
| --- | --- | --- |
| LC-01 لا وثائق قانونية | 9 مسودّات + كتالوج + مسارات عامة + بوابة قبول | `docs/legal/*`, `lib/legal/catalogue.ts`, `app.ts:251-259` |
| LC-02 لا التقاط موافقة كوكيز | بانر + API | `components/CookieConsent.tsx` |
| LC-03 لا سياسة سلع محظورة | محرّك تصنيف موصول بإنشاء المنتج | `lib/prohibited-goods.ts`, `modules/products/service.ts:23` |
| LC-06 MFA غير مُلزم | مفعّل تلقائياً في production | `lib/env.ts:808`, `middleware/mfa.ts` |
| LC-07 لا قفل حساب | `failedLoginAttempts`/`lockedUntil` | `modules/auth/service.ts:591-655` |
| PS-01/02/04 لا Settlement/Payout/Reconciliation | ثلاث وحدات + اختبارات m22/m23/m24 | `modules/settlements|payouts|reconciliation` |
| PS-05 لا إتمام دفع يدوي | اختبارات إتمام + حارس | `manual-payment-completion*.test.ts` |
| PR-02 مكاتب Admin ناقصة | ما زال ناقصاً (merchants/suppliers/companies/commissions) | — |

---

## 5. ما يمنع الإطلاق فعلاً (بترتيب الأثر)

| # | المانع | لماذا لا يُحلّ بالكود | من يملكه |
| --- | --- | --- | --- |
| 1 | **صفر قاعدة ضريبية `ACTIVE`** في 17 سوقاً (`computable: no` لكل سوق) | الترقية إلى `ACTIVE` قرار مالك بعد اعتماد قانوني؛ المحرّك يرفض الترقية الذاتية بالتصميم | مالك + مستشار جبائي |
| 2 | **9 وثائق قانونية مسودّة** بلا اعتماد، وبيانات الكيان القانوني فارغة | تحتاج محامياً مرخّصاً وبيانات RNE/العنوان/DPO | مالك + قانوني |
| 3 | **لا مزوّد دفع متعاقد** (Flouci/ClicToPay جاهزان كودياً بلا مفاتيح) | تعاقد + KYB + اعتماد تقني | مالك + مزوّد |
| 4 | **لا بيئة إنتاج/نطاق/TLS** | خادم ونطاق | تشغيل |
| 5 | **KYC/AML بلا مزوّد** | تعاقد + تكامل | مالك + مزوّد |
| 6 | **أقل صلاحيات DB غير مُطبَّق** (`0052` مُعدّ، الأدوار غير منشأة) | يمسّ قاعدة قائمة، ويحتاج تدوير `DATABASE_URL` | مالك |
| 7 | **Split لدى المزوّد غير مؤكد** (PS-03) | بند تعاقدي لا برمجي | مزوّد + قانوني |
| 8 | **ثغرات dev-only** (vitest/vite، إصلاح semver-major) | ترقية كبرى تستحق مهمة مستقلة | تقني + مالك |

---

## 6. ما لم أفعله (صراحةً)

- **لم أشغّل** PostgreSQL ولا أي migration/seed، ولم ألمس أي قاعدة بيانات.
- **لم أغيّر** العمولة (4% = 2% + 2%) ولا أي سياسة مالية أو ضريبية.
- **لم أفعّل** أي مزوّد دفع أو سوق، ولم أجرِ أي معاملة مالية.
- **لم أرقِّ** الحزم (vite/vitest) رغم أن الإصلاح متاح — الترقية الكبرى تحتاج موافقة وتشغيل كل الاختبارات.
- **لم ألمس** `master` ولا `origin/master`، ولم أدفع أي شيء.
- **لم أحذف** أي تقرير أو نسخة احتياطية سابقة.
- **لم أخترع** أي قيمة قانونية أو ضريبية أو بيانات كيان — كل ما هو مجهول بقي مجهولاً ومسجّلاً كـ«يحتاج قراراً».

---

## 7. الملفات المتغيّرة في هذه المهمة

```
packages/server/src/lib/commercial-pilot/protocol.ts        (+ GateReasonCode, reasonCodes)
packages/server/src/lib/commercial-pilot/operations.ts      (+ blockerCodes, gateBlockerCodes)
packages/server/src/middleware/security-headers.ts          (+ 4 توجيهات CSP)
packages/server/tests/security-headers.test.ts              (جديد)
packages/server/tests/pilot-admin-operations.test.ts        (+1 حالة)
packages/web/src/lib/api.ts                                 (+ الحقول الاختيارية)
packages/web/src/lib/i18n.ts                                (+75 مفتاحاً: 25 × ar/en/fr)
packages/web/src/pages/AdminPilotCenterPage.tsx             (useCodeText + الترجمات)
e2e-ui/fixtures.ts                                          (مطابقة العقد الحقيقي)
e2e-ui/pilot-admin-center.spec.ts                           (+2 حالة، تصحيح 3)
docs/LAUNCH-READINESS/REGISTER.md                           (جديد — 57 بنداً)
docs/MASTER_GAP_AUDIT.md                                    (تنبيه «مرجع تاريخي»)
docs/TAX-ENGINE/SOURCES.md                                  (+ صف TN الناقص في §4)
```

---

## 8. توصية للخطوة التالية

قبل أي إطلاق خارجي، المسار الأقصر هو:

1. **جلسة مالك** تُغلق ثلاث نقاط: الكيان القانوني (بيانات RNE)، قرار «هل تجمع المنصة الضريبة؟»، والموافقة على
   ترقية قواعد TN إلى `APPROVED` ثم `ACTIVE` بعد اعتماد المستشار الجبائي.
2. **جلسة مزوّد** لـFlouci TEST APP (فورية بعد RNE) ثم ClicToPay — لتشغيل `payment-adapters` ضد بيئة حقيقية.
3. **جلسة تشغيل** لبيئة staging بنطاق وTLS، مع `RATE_LIMIT_STORE=postgres`، `METRICS_TOKEN`، `OBS_ALERT_NOTIFY=webhook`.
4. **مهمة تقنية منفصلة** لترقية `vitest`/`vite` وإعادة تشغيل المجموعة الكاملة على قاعدة اختبار.

> **تنبيه**: `OBS-01` لم يُبدأ، كما طُلب.
