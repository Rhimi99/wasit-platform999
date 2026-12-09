# WASIT — سجل جاهزية الإطلاق الخارجي (Launch Readiness Register)

> **المهمة**: `WASIT-EXTERNAL-LAUNCH-READINESS-CLOSURE-01`
> **التاريخ**: 2026-11-20 · **الفرع**: `feature/external-launch-readiness-closure-01`
> **نقطة الأساس**: `365e2fc` (فرع `feature/tn-pilot-admin-ui-verification-01`)
> **`master` / `origin/master`**: `aa573e7` — لم يُمسّا.
>
> **قاعدة الإثبات**: لا يُعدّ بند «مغلقاً» إلا بدليل من الكود الحالي أو اختبار شُغّل فعلياً في هذه الجلسة.
> الوثائق السابقة (ومنها `MASTER_GAP_AUDIT.md` بتاريخ 2026-09-24) أصبحت **قديمة جزئياً**؛ هذا السجل يحلّ محلها
> كمرجع للحالة الفعلية، ويشير صراحةً إلى ما تغيّر.

---

## 0. مفاتيح الحالة

| الرمز | المعنى |
| --- | --- |
| ✅ مغلق | مُتحقَّق في هذه الجلسة: إمّا أمر شُغّل فعلياً، أو قراءة كود مباشرة مع مرجع ملف:سطر |
| 🟦 مغلق (كود) | منفَّذ في الكود، لكن اختباره يحتاج قاعدة بيانات/بيئة غير متاحة هنا — الدليل كودي فقط |
| 🟨 جزئي | جزء منفَّذ وجزء ناقص، ومحدَّد بدقة |
| 🟥 مفتوح — تقني | نقص تقني داخل المستودع، قابل للإصلاح لاحقاً |
| 🟧 مفتوح — تشغيلي | يحتاج خادماً/نطاقاً/مزوّداً/تعاقداً خارج المستودع |
| ⬛ يحتاج قرار المالك | قرار تجاري/تشغيلي لا يجوز للوكيل افتراضه |
| 🟪 يحتاج مراجعة قانونية | مسودّة جاهزة، تحتاج محامياً مرخّصاً |
| 🟫 يحتاج مزوّد | ينتظر وثائق/اعتماد مزوّد خارجي |
| ⚪ غير قابل للاختبار هنا | قيد بيئي (لا قاعدة بيانات، لا شبكة، لا مفاتيح) — وليس حكماً على الجودة |

**قيد بيئي عام**: PostgreSQL غير مشغَّل في هذه الجلسة، وممنوع تشغيله/إنشاء قاعدة. لذلك:
- كل ما هو **نقي** (بلا DB) شُغّل فعلياً: **8 ملفات · 215 اختباراً ناجحاً** + **26 اختبار Playwright** + **25 اختبار headers/CSRF**.
- **10 ملفات** أمنية تحتاج DB ولم تُشغَّل هنا (تفصيلها في §7).

---

## 1. تحصين WCDC (الأمن/البنية)

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| A1 | WAF / CDN / DDoS | 🟧 | لا إعداد حافة في المستودع؛ `docs/EDGE-02_TRUSTED_PROXY_AND_CF_LAB.md` يوثّق المختبر | تفعيل الحافة فعلياً + ضبط `TRUSTED_PROXY_HOPS`/`TRUSTED_PROXY_CIDRS` على الخادم الحقيقي | تشغيل |
| A2 | TLS + HSTS | 🟦 | `middleware/security-headers.ts:20` يرسل HSTS سنة كاملة مع `includeSubDomains` عند `cookieSecure` وفقط على غير localhost | شهادة إنتاجية + إعادة توجيه 80→443 على الخادم | تشغيل |
| A3 | CSP | ✅ **حُصِّن في هذه المهمة** | كان: `default/script/style/img` فقط. أُضيف: `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'` | لا شيء | — |
| A4 | رؤوس أساسية | ✅ | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` — `tests/security-headers.test.ts` (4 حالات) | — | — |
| A5 | ثغرات الحزم — الإنتاج | ✅ | `npm audit --omit=dev` → **0 critical / 0 high / 0 moderate** | — | — |
| A6 | ثغرات الحزم — أدوات التطوير | 🟥 | `npm audit` → **2 critical** (`vitest`, `tinypool`) + **1 high** (`vite`). كلها dev-only، والإصلاح **semver-major** (`vitest@5`, `vite@8`) | ترقية كبرى منفصلة مع إعادة تشغيل كل الاختبارات — لا تُنفَّذ داخل مهمة توثيقية | تقني + قرار المالك بالتوقيت |
| A7 | أسرار افتراضية | ✅ | `lib/env.ts:764-786`: يرفض الإقلاع في production/staging إذا كان `JWT_SECRET` أو أي سر مزوّد بصيغة placeholder (`lib/secret-validation.ts`)، + `tests/p0-02-env-secrets.test.ts` | — | — |
| A8 | كلمات مرور قاعدة البيانات | ✅ | `docker-compose.yml:19,43`: `${POSTGRES_PASSWORD:?...}` — لا قيمة افتراضية، والبناء يفشل بدونها | — | — |
| A9 | تحديد المعدل | 🟦 | مخزن `memory`/`postgres` (`lib/rate-limit/*`)، موضوع لكل مستخدم/عنوان، `/api/health/channels` يعرض `durable` | ضبط `RATE_LIMIT_STORE=postgres` في الإنتاج (نسخة واحدة = memory مقبول) | تشغيل |
| A10 | أقل صلاحيات لقاعدة البيانات | 🟧 | `docs/WCDC-F07…`: الأدوار الثلاثة + `scripts/db/01..03` + الترحيل `0052_wcdc_f07_audit_integrity.sql` **مُعدّ ولم يُطبَّق** | إنشاء الأدوار، تطبيق 0052، نقل الملكية، تدوير `DATABASE_URL` | قرار المالك (§8 في الوثيقة) |
| A11 | سلامة سجل التدقيق | 🟦 | سلسلة تجزئة + `audit_chain_state` + `verify-audit-chain.ts` + `tests/f07-audit-chain.test.ts` (**✅ شُغّل هنا**) | السلسلة تُفعَّل مع 0052؛ فرض عدم التعديل يحتاج دور `wasit_app` | تشغيل |
| A12 | دليل التعافي/فك الحظر الطارئ | 🟦 | `docs/WCDC-F08…` + `tests/wcdc-emergency-unblock-hardening.test.ts` + `wcdc-f08-recovery-ui.test.ts` (تحتاج DB) | تدريب بشري على السيناريو قبل الإطلاق | تشغيل |
| A13 | CSRF | ✅ | `middleware/csrf.ts` (Origin/Referer allow-list، يُفعَّل تلقائياً في production/staging) + `tests/csrf.test.ts` **21/21**، ومنها اختبار على التطبيق الحقيقي | — | — |
| A14 | رموز وسائط موقّعة | 🟦 | `modules/media/service.ts` + `tests/media-storage-isolation.test.ts` (تحتاج DB) | تخزين كائنات خارجي عند التوسع (E6) | تشغيل |
| A15 | حماية `/metrics` | ✅ | `modules/observability/routes.ts:29-36`: معطّل افتراضياً، ويقبل `Bearer METRICS_TOKEN` عند ضبطه؛ التوكن يُفحص عند الإقلاع ضد placeholder | ضبط توكن قوي على الخادم | تشغيل |
| A16 | كل مداخل `/api/admin` محمية | ✅ | `app.ts:264-288` + كل ملف admin يستخدم `use('*', requireAuth, requireRole/Permission)`؛ فحص آلي: `admin/routes.ts`, `security/routes.ts` (24 حارساً/21 مساراً) | — | — |
| A17 | قفل الحساب بعد محاولات فاشلة (LC-07) | 🟦 | `modules/auth/service.ts:591-655`: `failedLoginAttempts` + `lockedUntil` + تصفير عند النجاح | ضبط الحدود في الإنتاج | تشغيل |
| A18 | إلزام MFA للموظفين (LC-06) | 🟦 | `lib/env.ts:808` `staffMfaEnforced()` + `middleware/mfa.ts` + `modules/auth/service.ts:547,922`؛ مفعّل تلقائياً في production | ضبط `STAFF_MFA_ENFORCEMENT=on` في أي staging غير ديمو | تشغيل |

---

## 2. المدفوعات

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| B1 | واجهة مزوّد موحّدة | ✅ | `lib/payments/port.ts` + `resolve.ts`؛ `PAYMENT_PROVIDER` يختار المزوّد، ومزوّد `demo` يُرفض إلا مع `DEMO_PAYMENT_MODE=true` | — | — |
| B2 | Flouci (إنشاء/تحقق/استرداد) | 🟫 | `lib/payments/flouci.ts` (199 سطراً) — `generate_payment`, `verify_payment`, `refund_payment`, `requiresStatusRecheck=true` | مفاتيح TEST APP ثم الإنتاج (KYB) | مزوّد |
| B3 | ClicToPay (تسجيل/استعلام) | 🟫 | `lib/payments/clictopay.ts` — `register.do`/`getOrderStatus.do`، تعيين الحالات 0/1/3/4/5/6 | host + اعتماد من SPS/البنك | مزوّد |
| B4 | استرداد ClicToPay | 🟫 | `clictopay.ts:127-129` يرمي `503` صراحةً لأن الـAPI غير موثّق | تأكيد الـendpoint تعاقدياً | مزوّد |
| B5 | Split لدى المزوّد (PS-03) | 🟫 | غير موثّق في `docs/PAYMENT_PROVIDERS.md` §2 | عقد يسمح بـsplit أو قبول نموذج الحامل | مزوّد + قانوني |
| B6 | Webhook: توقيع + إعادة تحقق + idempotency | ✅ | `payments/service.ts` + `webhook-retry.ts` + `tests/payments.test.ts`, `p6-p7-dispute-webhook.test.ts`, `obs01-webhook-recovery.test.ts` | — | — |
| B7 | **Payment ≠ Settlement** | ✅ | `applyPaymentSucceeded` لا يكتب `SETTLED`؛ الكاتب الوحيد `applySettlementConfirmed` ولا يُستدعى إلا من `settlement.confirmed` لمزوّد يعلن `settlementEvidence`؛ `tests/money-path-invariants.test.ts` + `scripts/verify-money-path.ts` | — | — |
| B8 | Settlement / Payout / Reconciliation | 🟦 | `modules/settlements`, `modules/payouts`, `modules/reconciliation` + `tests/m22-*`, `m23-*`, `m24-*`, `payout-engine.test.ts` | لا شيء تقنياً؛ التشغيل يحتاج مزوّداً حقيقياً | — |
| B9 | إتمام الدفع اليدوي/offline | 🟦 | `manual-payment-completion.test.ts`, `manual-payment-completion-guard.test.ts`؛ `manual` ديمو فقط | لا شيء | — |
| B10 | اعتمادات إنتاجية | 🟧 | `.env.demo` يستخدم `manual`؛ لا مفاتيح حقيقية | تعاقد + KYB | تشغيل + مزوّد |
| B11 | عمولة 4% = 2%+2% من Policy Engine | ✅ | `commission_policies` (لا Hardcode)؛ `tests/payment-fee-policy.test.ts` | — | — |

---

## 3. الضرائب

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| C1 | محرّك ضرائب + دورة حياة | ✅ | `lib/tax-engine/*` — لا ترقية ذاتية إلى `ACTIVE` (`versioning.ts:9-18`) | — | — |
| C2 | تغطية الأسواق | 🟨 | `docs/TAX-ENGINE/COUNTRY_MATRIX.md`: **17 سوقاً**، **0 سوق قابل للحساب** (`computable: no`) | تفعيل قواعد لكل سوق | مالك + قانوني |
| C3 | حالة القواعد | 🟪 | `docs/TAX-ENGINE/SOURCES.md`: **25 VERIFIED · 34 NEEDS_VERIFICATION · 1 EXPIRED · 0 APPROVED · 0 ACTIVE** | اعتماد قانوني ثم `APPROVED` ثم `ACTIVE` بقرار مالك | قانوني + مالك |
| C4 | تونس | 🟨 | 4 قواعد: 3 VERIFIED (19% / 13% / 7% — Loi 2017-66) + `TN-VAT-EXPORT-ZERO` **NEEDS_VERIFICATION** (`registry/rules/tn.ts:89-100`, `effectiveFrom: null`) | تاريخ سريان التصدير + قرار «هل تجمع المنصة الضريبة؟» | قانوني + مالك |
| C5 | ضريبة عمولة الوساطة (HT/TTC/SPLIT) | ⬛ | `docs/INTERMEDIARY-COMMISSION-TAX.md`؛ شرط البروتوكول `TAX_COMMISSION_TREATMENT_UNRESOLVED` ما زال مفتوحاً | قرار المستشار الجبائي + دليل يُرفق بالشرط | مالك + قانوني |

---

## 4. القانوني والامتثال

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| D1 | 9 وثائق قانونية | 🟪 | `docs/legal/01…09` + `docs/legal/00-README.md` | مراجعة محامٍ مرخّص لكل سوق | قانوني |
| D2 | كتالوج الوثائق في الكود | ✅ | `lib/legal/catalogue.ts`: كل الوثائق التسع `LEGAL_REVIEW_REQUIRED`، لا نشر قبل `PUBLISHED` | تحويل الحالة بعد الاعتماد | قانوني |
| D3 | مسارات عامة + بوابة قبول | ✅ | `app.ts:251-259` (`/api/public/legal`, `/api/legal`) + `requireLegalAcceptance` + `LegalPage.tsx` / `LegalAcceptancePage.tsx`؛ الفرض `LEGAL_ACCEPTANCE_ENFORCEMENT=on` فقط | ضبط العلَم بعد النشر | تشغيل |
| D4 | موافقة الكوكيز (LC-02) | ✅ | `components/CookieConsent.tsx` + `PUT /api/privacy/consents` | — | — |
| D5 | السلع المحظورة (LC-03) | ✅ | `lib/prohibited-goods.ts` (تصنيف PROHIBITED/RESTRICTED/ALLOWED، fail-closed، تطبيع عربي/فرنسي) موصول بـ`modules/products/service.ts:23` | مراجعة قائمة القواعد من محامٍ | قانوني |
| D6 | معلومات الكيان القانوني | ⬛ | `docs/LC-01_LEGAL_INFO_REQUIRED.md`: كل الحقول `—` | تعبئة الاسم/RNE/العنوان/المعرّف الجبائي/DPO | مالك |
| D7 | KYC/KYB/AML/فحص العقوبات | 🟫 | لا مزوّد هوية في الكود؛ `lib/market-policy.ts:351` يطلب «مزوّد فحص AML/عقوبات» ضمن بوابات السوق؛ `lib/env.ts:94` يعلن التعاقد | اختيار مزوّد + تعاقد + تكامل | مالك + مزوّد |
| D8 | DPA / PCI | 🟪 | `docs/legal/08-data-processing-agreement.md` مسودّة | اعتماد + توقيع | قانوني |

---

## 5. التشغيل والبنية التحتية

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| E1 | بيئة إنتاج/Staging | 🟧 | لا بيئة مستضافة في المستودع؛ `docker-compose.yml` + `.github/workflows/ci.yml` جاهزان | خادم + نشر | تشغيل |
| E2 | نطاق/DNS/TLS | 🟧 | لا إعداد | نطاق + شهادة | تشغيل |
| E3 | النسخ الاحتياطي | 🟨 | `scripts/backup-db.sh` + `restore-db.sh` + `BACKUP_ENCRYPTION=age` (اختياري، افتراضيًا off) | تفعيل التشفير + نقل offsite + اختبار استعادة دوري | تشغيل |
| E4 | المراقبة والتنبيه | 🟨 | `/metrics` (Prometheus) + سجلات JSON + محرك تنبيهات + `alert_events` | ضبط قناة `OBS_ALERT_NOTIFY=webhook` + endpoint حقيقي | تشغيل |
| E5 | تتبّع الأخطاء (Sentry/Datadog) | 🟥 | لا تكامل | إضافة SDK أو اعتماد السجلات الحالية | تقني + مالك |
| E6 | تخزين الوسائط | 🟨 | `local` فقط (`lib/media/resolve.ts`) | Object Storage عند التوسع | تشغيل |
| E7 | Scheduler أحادي النسخة | 🟨 | `lib/scheduler.ts` بقفل optimistic | قفل موزّع قبل تعدد النسخ | تقني |
| E8 | بريد/SMS | 🟧 | `MAIL_TRANSPORT=log`, `SMS_TRANSPORT=log` افتراضياً؛ المنافذ SMTP/HTTP جاهزة | مزوّد + اعتماد | تشغيل |
| E9 | HA/DR | 🟧 | لا إعداد | خطة تعافٍ متعددة المناطق | تشغيل |
| E10 | سكربتات التحقق | ✅ | `verify-money-path.ts`, `verify-audit-chain.ts`, `verify-market-isolation.ts`, `verify-marketing-videos.ts` | تشغيلها في CI | تقني |

---

## 6. واجهة المستخدم

| # | البند | الحالة | الدليل | ما يتبقى | المالك |
| --- | --- | --- | --- | --- | --- |
| F1 | **F-01: جُمل إنجليزية داخل واجهة عربية** | ✅ **أُصلح في هذه المهمة** | الخادم يرسل الآن أكواداً ثابتة بجانب كل جملة (`reasonCodes`, `blockerCodes`, `gateBlockerCodes`)، والواجهة تترجمها (ar/en/fr) مع fallback إلى نص الخادم عند غياب الترجمة. 26/26 اختبار Playwright | لا شيء | — |
| F2 | انحراف الـfixtures عن العقد الحقيقي | ✅ **أُصلح** | كانت `sample.checks` تستخدم `COMPLETED_ORDERS/WINDOW_DAYS/…` بينما الخادم يرسل `SAMPLE_*`، و`condition.owner` نصاً بدل رمز (`TAX_ADVISER`). صُحّحت لتطابق `protocol.ts` | — | — |
| F3 | سلة/دفع متعدد البنود (PR-01) | 🟥 | `CheckoutPage` يشتري منتجاً واحداً | سلة + دفع متعدد | تقني |
| F4 | مكاتب Admin ناقصة (PR-02) | 🟨 | توجد مكاتب users/products/orders/ledger/audit/engines؛ لا merchants/suppliers/companies/commissions | بناء المكاتب | تقني |
| F5 | أسطح Placeholder (PR-03/04) | 🟥 | Branches/Employees/Sales/Finance/Reports | تنفيذ أو إخفاء صريح | تقني + مالك |

---

## 7. الاختبارات — ما شُغّل فعلاً في هذه الجلسة

| الأمر | النتيجة |
| --- | --- |
| `vitest run` على 8 ملفات نقية (pilot ×5 + csrf + f07-audit-chain + wcdc-01-rules) | **215/215 ✅** · 8 ملفات |
| `tests/security-headers.test.ts` + `tests/csrf.test.ts` | **25/25 ✅** |
| `playwright test -c playwright.ui.config.ts` | **26/26 ✅** (كانت 24) |
| `tsc --noEmit` (server) | **0 أخطاء** |
| `tsc --noEmit` (web) | **0 أخطاء** |
| `npm run build -w @wasit/web` | **نجح** (3.07s) |
| `npm audit --omit=dev` | **0** ثغرة |
| `npm audit` (كامل) | 2 critical + 1 high — **dev-only** (vitest/vite) |

**لم تُشغَّل — تحتاج قاعدة بيانات (10 ملفات)**: `wcdc-01`, `wcdc-02-delegation`, `wcdc-06-review-followups`,
`wcdc-10-delegation-cap`, `wcdc-hardening`, `wcdc-emergency-unblock-hardening`, `wcdc-f08-recovery-ui`,
`media-quarantine`, `media-storage-isolation`, `security-privacy`. سبب الامتناع: PostgreSQL متوقف، وتشغيله
أو إنشاء قاعدة خارج نطاق هذه المهمة (§قيود المالك).

---

## 8. الخلاصة الرقمية

| التصنيف | العدد |
| --- | --- |
| ✅ مُغلقة ومُتحقَّقة في هذه الجلسة | 20 |
| 🟦 مُغلقة كودياً وتحتاج بيئة للتحقق | 9 |
| 🟨 جزئية | 7 |
| 🟥 مفتوحة تقنياً (داخل المستودع) | 4 |
| 🟧 مفتوحة تشغيلياً (خارج المستودع) | 7 |
| ⬛ تحتاج قرار المالك | 2 |
| 🟪 تحتاج مراجعة قانونية | 3 |
| 🟫 تحتاج مزوّداً/تعاقداً | 5 |
| **الإجمالي** | **57** |

> الأعداد محسوبة صفاً بصف من الجداول أعلاه: 18 (WCDC) + 11 (مدفوعات) + 5 (ضرائب) + 8 (قانوني) + 10 (تشغيل) + 5 (واجهة) = **57**.

**الحكم**: المنصة **جاهزة تقنياً للتحضير**، و**غير جاهزة للإطلاق الخارجي** لسببين لا يملكهما الكود:
(1) لا قاعدة ضريبية `ACTIVE` في أي سوق — فلا يمكن حساب ضريبة على أي طلب حقيقي؛
(2) لا وثيقة قانونية معتمدة ولا مزوّد دفع متعاقد. كل ما تبقّى داخل المستودع موثّق أعلاه بمالكه.
