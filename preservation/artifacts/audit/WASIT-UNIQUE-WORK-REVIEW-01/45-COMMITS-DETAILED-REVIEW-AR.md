# مراجعة تفصيلية للـ45 commit — فرع `ci/repair-sandbox-2u-g-20261020-190057`

> **المهمة**: WASIT-UNIQUE-WORK-REVIEW-01 · مراجعة هندسية للقراءة فقط.
> **المرجع المفحوص**: `origin/ci/repair-sandbox-2u-g-20261020-190057` = `0c3d2391b2781fd663fe140a550c5a35602037cd`
> **نقطة التفرّع عن master**: `e43dee4` · **أمام master**: 45 · **خلف master**: 148
> **النطاق الزمني**: 2026-10-12 → 2026-11-02 · **دمج**: 0 (سلسلة خطية)
> **الحجم**: 169 ملفاً · **+42,545 / −1,802** · 63 ملف اختبار · ≈863 حالة اختبار
> **التاريخ**: 2026-12-06

---

## 1. كيف قُرئ هذا الفرع

لم يُفترض أن وجود الكود = وجود الوظيفة. لكل commit:

1. `git show` الكامل (الملفات، الأسطر، الاختبارات، الرسالة).
2. البحث عن **المكافئ الفعلي في `master`** (الذي تقدّم 148 commit بعد التفرّع) بأربع طرق:
   - وجود الملف نفسه في شجرة `master`،
   - وجود الرموز المضافة (`export function/const/class`) في شجرة `master`،
   - وجود المسار/الواجهة الفعلية (route) أو المكوّن،
   - وجود جدول/خدمة/اختبار يعالج نفس الوظيفة ولو باسم آخر.
3. عند الشك، قُرئ كود `master` نفسه (لا grep فقط).

> **النتيجة العامة**: 30 من 45 **استُبدلت بعمل لاحق في `master`** (أفضل عادةً). **15 commit تحمل قيمة متبقية حقيقية** — إما لأن `master` يملك المخطط/التصميم بلا تنفيذ، أو لأن العيب الذي أصلحته ما زال قائماً، أو لأن قدرة إدارية كاملة غائبة.

---

## 2. جدول القرار السريع

| # | SHA | العنوان | الوظيفة | مكافئ في master؟ | التصنيف |
| --- | --- | --- | --- | --- | --- |
| 1 | `255c9432` | preserve specialized agent layer | طبقة الوكلاء + migrations 0027–0029 | نعم (executors/catalogue أحدث + 0033) | **C** |
| 2 | `c181be15` | fail-closed self-repair sandbox job | مهمة CI + أداة إصلاح ذاتي | **لا** (`self-repair-tool.ts` غائب) | **B/E** |
| 3 | `cb4e3086` | surface H container output | تشخيص CI | لا | **E** |
| 4 | `9fe20820` | expose sandbox test output | تشخيص CI | لا | **E** |
| 5 | `d5d8ab8e` | clean container cache | تشخيص CI | لا | **E** |
| 6 | `4af09b7d` | remove obsolete agent definitions | حذف 416 سطراً | نعم (catalogue جديد) | **C** |
| 7 | `e38d1fa2` | harden AI task execution | runner + singleflight | نعم (`dispatcher.fencedStepWrite`) | **C** |
| 8 | `039c8f20` | trust recompute from empty state | إصلاح إعادة حساب الثقة | نعم (`adminRecomputeFor`) | **C** |
| 9 | `b0da5ec7` | commission ascending priority | إصلاح ترتيب سياسات العمولة | **لا — العيب قائم** (`desc` في master) | **B** |
| 10 | `d63f2b08` | guarded manual payment completion | إكمال دفع يدوي محروس | نعم (PS-02 تحت `/api/admin`) | **C** |
| 11 | `a828ae39` | cookie consent interface | واجهة موافقة الكوكيز | نعم (`CookieConsent.tsx`) | **C** |
| 12 | `fc0e1cdb` | trade administration desk | مكتب إدارة الموردين/التجار/الشركات | **لا** (لا API ولا UI) | **B** |
| 13 | `e777cb41` | single-use verification tokens | رموز تحقق أحادية | نعم (`auth/service.ts` يُبطل السابق) | **C** |
| 14 | `62fd6a20` | login account lockout | قفل الحساب | نعم (`lib/lockout.ts`) | **C** |
| 15 | `d4ff41d2` | atomic verification lifecycle | دورة حياة ذرّية | نعم | **C** |
| 16 | `9fa85ae4` | stabilize lockout + verification | استقرار التدفق | نعم | **C** |
| 17 | `aec833b4` | reconcile settlement gap audit | وثيقة | نعم (docs أحدث) | **C** |
| 18 | `efb723e7` | e2e finance settlement/payout | اختبارات E2E | نعم (`e2e/admin-finance.spec.ts`) | **C** |
| 19 | `07f2320e` | finance management page | صفحة مالية | نعم (`AdminFinancePages.tsx`) | **C** |
| 20 | `3bd4488b` | reconciliation + receipt desks | مكاتب تسوية/إيصال | نعم (وحدات finance/reconciliation) | **C** |
| 21 | `ed70171f` | paginated payout list | قائمة تحويلات | نعم (`modules/payouts`) | **C** |
| 22 | `b48372e5` | missing Chinese date label | `common.date` في zh | **لا — ما زال ناقصاً** | **B** |
| 23 | `12149d95` | reconciliation file import | استيراد ملفات التسوية | نعم (`importReconciliationFeed`) | **C** |
| 24 | `f0a90146` | PS-08A payment-proof gate | منع تأكيد طلب غير مدفوع | نعم وأقوى (`assertPaymentConfirmedForOrder`) | **C** |
| 25 | `22f4b87a` | multi-channel delivery engine | محرك إشعارات متعدد القنوات | **لا** (mail/sms منفصلان فقط) | **B** |
| 26 | `3ba538dc` | template vars + stored copy | إكمال المحرك | لا | **B** |
| 27 | `08ee4c39` | budget guard + tool gateway + copilot | تكامل AI | نعم (`tool-gateway`, `spend-guard`, `copilot/*`) | **C** |
| 28 | `3e02a3b4` | GM orchestrator | منسّق عام | نعم (`modules/admin/gm/*`) | **C** |
| 29 | `1cccbe8c` | agent memory metrics | ذاكرة وقياسات الوكلاء | نعم (`agent-metrics.ts`, `memory.ts`) | **C** |
| 30 | `8d971ad0` | unified master reference | وثيقة مرجعية | نعم (docs أحدث) | **C** |
| 31 | `4e82ab5c` | GM run retrieval | استرجاع دورات GM | نعم (`run-state-machine`, `getRunWithSteps`) | **C** |
| 32 | `db4b9d29` | GM operations desk (web) | مكتب GM | نعم (`AdminGmPage.tsx`) | **C** |
| 33 | `9d2994ac` | agent operations desk (web) | مكتب الوكلاء | نعم (`AdminAiPage.tsx`) | **C** |
| 34 | `3431abca` | transactional outbox (AI-08.0) | Outbox كامل: repo + worker + routes + ربط الطلب + 21 اختباراً | **لا** (مخطط 0036 فقط بلا كود) | **A/B** |
| 35 | `0d927235` | GM on-demand agent cycle (G8) | دورة عند الطلب | نعم (`scheduling.ts`, `supervisor.ts`) | **C** |
| 36 | `769a97cf` | G8 verification gaps | اختبارات kill switch | نعم | **C** |
| 37 | `841ba846` | execute GM proposed actions (G4) | تنفيذ الإجراءات المقترحة | نعم (`dispatcher.approveRunStep`) | **C** |
| 38 | `c329c8be` | read-only memory surface (G7) | سطح ذاكرة للقراءة | نعم (`modules/ai/memory.ts`) | **C** |
| 39 | `fe75f144` | ads+development via gateway | ربط المنفّذات بالبوابة | **لا — البوابة غير مستخدمة في master** | **B** |
| 40 | `4588388b` | docs G7 + executor count | وثيقة | نعم | **C** |
| 41 | `0dfbc8e5` | supplier via gateway | ربط | **لا** | **B** |
| 42 | `4a7cf79e` | merchant via gateway | ربط | **لا** | **B** |
| 43 | `23282d98` | sales via gateway | ربط | **لا** | **B** |
| 44 | `4de4caf7` | product via gateway | ربط | **لا** | **B** |
| 45 | `0c3d2391` | marketing via gateway | ربط | **لا** | **B** |

**الخلاصة العددية**: A/B = **15** (2–5، 9، 12، 22، 25، 26، 34، 39، 41–45) · C = **30**.

---

## 3. المراجعة التفصيلية

### 3.1 طبقة الوكلاء والـCI (1–7)

#### #1 `255c9432` — 2026-10-12 — feat(ai): preserve specialized agent layer on rescue branch
- **الحجم**: 33 ملفاً · +5,765/−86 · 11 ملف اختبار (~115 حالة).
- **ماذا يفعل**: لقطة إنقاذ كاملة لطبقة الوكلاء: migrations `0027_agent_layer_integration` و`0028_agent_task_dedupe_open_unique` و`0029_agent_metrics_memory`، مخطط `agents.ts`، `lib/ai/types.ts`، `lib/scheduler.ts`، ومحرّكات الوكلاء.
- **المكافئ في master**: `schema/agents.ts` يحمل `dedupeKey` + الفهرس الجزئي `agent_tasks_dedupe_idx`؛ migration `0033_agent_metrics_memory`؛ `executors.ts` أحدث بكثير (يشمل الفيديو والـLLM).
- **القيمة المتبقية**: تاريخية فقط — تثبت من أين جاءت الجداول. لا كود فريد.
- **التصنيف**: **C** (مكرر/مُستبدل).

#### #2 `c181be15` — 2026-10-20 — ci(repair): fail-closed self-repair sandbox job + shared sources
- **الحجم**: 5 ملفات · +2,022 · 1 ملف اختبار (~59 حالة).
- **ماذا يفعل**: `Dockerfile` + `.github/workflows/ci.yml` يضيفان مهمة «صندوق إصلاح ذاتي» fail-closed، و`lib/ai/agent-run-context.ts`، و`lib/ai/self-repair-tool.ts` (أداة الإصلاح الذاتي).
- **المكافئ في master**: `lib/ai/agent-run-context.ts` موجود؛ **`self-repair-tool.ts` غير موجود**، ولا مهمة sandbox في CI.
- **القيمة المتبقية**: فكرة «الوكيل يصلح نفسه داخل حاوية معزولة مع منع الفشل المفتوح» غير موجودة في master. لكنها مرتبطة بـworkflow قديم وبتصميم agent-run-context تغيّر.
- **التصنيف**: **B** (مفيد، يحتاج إعادة بناء على CI الحالي) — و**E** لأجزاء التشخيص #3–5.

#### #3 `cb4e3086` / #4 `9fe20820` / #5 `d5d8ab8e` — تشخيص CI
- **الحجم**: 9+7+45 سطراً، ملف واحد لكل منها (workflow أو اختبار الأداة).
- **ماذا تفعل**: إظهار مخرجات الحاوية عند الفشل، وكشف تقرير JSON، وتنظيف cache كتبته الحاوية.
- **المكافئ**: لا (لكنها بلا قيمة مستقلة خارج #2).
- **التصنيف**: **E** (تجريبي/تشخيصي).

#### #6 `4af09b7d` — fix(ai): remove obsolete agent definitions
- **الحجم**: ملف واحد · −416 سطراً.
- **ماذا يفعل**: يحذف تعريفات وكلاء مهجورة من `modules/ai/agents.ts`.
- **المكافئ**: `master` أعاد بناء الكتالوج (`catalogue.ts`, `executors.ts`) — التعريفات القديمة غير موجودة أصلاً.
- **التصنيف**: **C**.

#### #7 `e38d1fa2` — fix(ci): harden AI task execution and repair test setup
- **الحجم**: 6 ملفات · +590/−34 · 3 ملفات اختبار (~12 حالة) — منها `agent-run-singleflight.test.ts`.
- **ماذا يفعل**: يشدّد تنفيذ مهام AI (singleflight/ذرّية) ويهيّئ اختبار الإصلاح.
- **المكافئ**: `master` يملك `dispatcher.ts` مع `fencedStepWrite` و`reconcileRun`/`recoverStuckSteps` — أي ضمانات أقوى.
- **التصنيف**: **C**.

---

### 3.2 الأمان والهوية والمصادقة (8، 11، 13–16)

#### #8 `039c8f20` — fix(admin-trust): enable recompute from empty state
- **الحجم**: 5 ملفات · +155/−50 · اختبار واحد.
- **ماذا يفعل**: يجعل إعادة حساب الثقة تعمل لحساب بلا معاملات (بدل الفشل/صفر مضلِّل)، ويصلح زر الإدارة في `AdminEnginesPages.tsx`.
- **المكافئ**: `master` يملك `recomputeTrust` + `adminRecomputeFor` + `computeTrustScore` بمنطق عوامل كامل.
- **التصنيف**: **C** — مع ملاحظة تحقّق: عند لمس الثقة لاحقاً، تأكّد أن `computeTrustScore` يتعامل مع الحالة الفارغة (لم يُقرأ كامل جسمه هنا).

#### #11 `a828ae39` — feat(privacy): add cookie consent interface
- **الحجم**: 15 ملفاً · +738/−4 · 4 ملفات اختبار.
- **ماذا يفعل**: مكوّن موافقة كوكيز + ربطه بـ`modules/privacy` + E2E.
- **المكافئ**: `packages/web/src/components/CookieConsent.tsx` موجود في `master` + `e2e/cookie-consent.spec.ts` موجود.
- **التصنيف**: **C**.

#### #13 `e777cb41` — fix(auth): enforce single-use verification tokens
- **الحجم**: 3 ملفات · +361/−41 · 11 حالة اختبار.
- **ماذا يفعل**: يمنع إعادة استخدام رمز تحقق بريد (استهلاك ذرّي).
- **المكافئ**: `master:modules/auth/service.ts` يُصدر رمزاً جديداً ويُبطل كل الرموز السابقة (تعليق صريح في السطور 220+)، ومسار الهاتف كذلك.
- **التصنيف**: **C**.

#### #14 `62fd6a20` — fix(auth): enforce login account lockout
- **الحجم**: 6 ملفات · +428 · migration `0030_login_lockout.sql` · 12 حالة.
- **ماذا يفعل**: قفل الحساب بعد محاولات فاشلة (أعمدة + منطق + اختبارات).
- **المكافئ**: `master:lib/lockout.ts` + أعمدة في `schema/auth.ts` + `LOCKOUT_*` في `lib/env.ts`.
- **التصنيف**: **C**.

#### #15 `d4ff41d2` / #16 `9fa85ae4` — دورة حياة ذرّية واستقرار التدفق
- **الحجم**: 4+2 ملفاً · 16+2 حالة.
- **المكافئ**: موجود في `master` ضمن نفس مسار المصادقة.
- **التصنيف**: **C**.

> **تقييم الهوية**: لا شيء في هذه المجموعة يخرق هوية WASIT (وسيط فقط، لا محفظة). كلها إصلاحات أمان مشروعة، لكنها **مُستبدلة**.

---

### 3.3 المال والعمولة (9، 10، 24)

#### #9 `b0da5ec7` — fix(commission): resolve policies by ascending priority — **قيمة متبقية**
- **الحجم**: 3 ملفات · +218/−11 · 6 حالات (`commission-policy-priority.test.ts`).
- **ماذا يفعل**: يغيّر ترتيب تقييم سياسات العمولة من `desc(priority)` إلى `asc(priority), asc(id)` (الأدق أولاً + كسر تعادل حتمي).
- **المكافئ في master**: **لا**. `master:lib/commission.ts:97` ما زال `.orderBy(desc(commissionPolicies.priority))`، بينما تعليق الدالة نفسه (السطور 76–77) يقول «**lowest number first**». أي أن **الكود يخالف عقده الموثّق**.
- **الأثر العملي اليوم**: كامن — الـseed يزرع سياسة واحدة بـ`priority: 1000`، ولا توجد واجهة إدارية تنشئ سياسات بأرقام أدنى. لكن أول سياسة خاصة (مثلاً 100 لدولة/نوع حساب) ستخسر أمام 1000.
- **الأثر إذا تُجوهل**: خطأ مالي صامت عند إدخال سياسات متعددة — وهو بالضبط السيناريو الذي تستهدفه المنصة (أسواق/دول متعددة).
- **التصنيف**: **B** (إصلاح صغير، عالي القيمة، منخفض المخاطر).

#### #10 `d63f2b08` — feat(payments): guarded manual payment completion
- **الحجم**: 10 ملفات · +661/−10 · 9 حالات + E2E.
- **ماذا يفعل**: مسار `POST /api/payments/orders/:orderId/complete-manual` بصلاحية `REFUND_MANAGE`، يرفض خارج وضع الديمو (503)، يقبل `manual` فقط، ويفوّض إلى `applyPaymentSucceeded` **دون** كتابة `SETTLED`.
- **المكافئ في master**: **نعم** — PS-02: `manual-payment-completion.test.ts` موجود، والمسار تحت `/api/admin` بحراسة أقوى.
- **ملاحظة**: التنفيذ في الفرع **متوافق** مع ثوابت مسار المال الحالية (لا SETTLED) — لا خطر معماري، لكنه مكرر.
- **التصنيف**: **C**.

#### #24 `f0a90146` — PS-08A: prevent order confirmation before payment proof
- **الحجم**: 7 ملفات · +432 · 8 حالات (`order-confirmation-gate.test.ts`).
- **ماذا يفعل**: يمنع `CONFIRMED` قبل `paymentStatus='PAID'` (409) قبل أي أثر مخزون.
- **المكافئ في master**: **أقوى** — `PAYMENT_REQUIRED_STATUSES` + `assertPaymentConfirmedForOrder` قبل كل انتقال تحصيل، مع تجاهل الانتقالات المتطابقة (idempotent).
- **التصنيف**: **C**.

> **تقييم الهوية**: الثلاثة لا تخرق «لا محفظة/لا حيازة أموال»: #10 يوثّق الدفع فقط ولا يسوّي، #24 بوابة منع، #9 تصحيح ترتيب سياسة.

---

### 3.4 الإدارة والمالية (12، 17–21)

#### #12 `fc0e1cdb` — feat(admin): complete trade administration desk — **قيمة متبقية**
- **الحجم**: 14 ملفاً · +984/−1 · 13 حالة + E2E (`admin-trade.spec.ts`).
- **ماذا يفعل**: `admin/trade-routes.ts` + `admin/trade-service.ts`: `listTradeEntities` (موردون/تجار/شركات في استعلام واحد مع فلاتر) و`updateTradeStatus` (تغيير حالة/تحقق مع Audit)، + صفحة إدارية.
- **المكافئ في master**: **لا**.
  - `modules/admin/` في master: ai-provider, ai, ai-spend, analytics, country, engines, gm, policy, routes — **لا trade-routes ولا entities**.
  - `modules/suppliers|merchants|companies/routes.ts`: واجهات عامة/ذاتية (`GET /` بـ`optionalAuth`, `PATCH` للمالك) — **لا واجهة إدارية**.
  - `packages/web/src/pages/AdminPages.tsx`: لا ذكر لمورد/تاجر.
- **الأثر إذا تُجوهل**: لا يستطيع موظف WASIT مراجعة الموردين/التجار/الشركات وتغيير حالتهم من لوحة الإدارة — قدرة تشغيلية أساسية لسوق وسيط.
- **التصنيف**: **B** (مفيد، يحتاج مواءمة مع بنية `modules/admin` الحالية وRBAC).

#### #17 `aec833b4` — docs: reconcile settlement gap audit
- وثيقة (`MASTER_GAP_AUDIT`, `PILOT_EXECUTION_PLAN`) · **C**.

#### #18 `efb723e7` — test(e2e): admin finance settlement/payout routes
- `e2e/admin-finance.spec.ts` موجود في master → **C**.

#### #19 `07f2320e` — feat(admin): finance management page
- `AdminFinancePages.tsx` موجود في master (وهو أكبر) → **C**.

#### #20 `3bd4488b` — reconciliation + receipt desks
- `modules/reconciliation/{service,receipt-service,engine,provenance}` موجودة في master → **C**.

#### #21 `ed70171f` — paginated payout list
- `modules/payouts/{service,engine,provider-service}` موجودة في master → **C**.

---

### 3.5 i18n والوثائق (22، 30)

#### #22 `b48372e5` — fix(i18n): add missing Chinese common date label — **قيمة متبقية**
- **الحجم**: ملفان · +66 · 3 حالات (`i18n-locale-parity.test.ts`).
- **ماذا يفعل**: يضيف `common.date` إلى القاموس الصيني ويضيف اختبار تكافؤ مفاتيح بين اللغات.
- **المكافئ في master**: **لا** — `packages/web/src/lib/i18n.ts` يحوي 4 لغات (`ar`, `en`, `fr`, `zh`) لكن `'common.date'` يظهر **3 مرات فقط** (السطور 202، 2720، 5229) ⇒ **zh بلا `common.date`**. العيب ما زال قائماً بعد أكثر من 40 يوماً.
- **الأثر**: يظهر المفتاح الخام أو فراغ في الواجهة الصينية عند أي جدول تواريخ.
- **التصنيف**: **B** (إصلاح تافه الحجم، مؤكد، ومعه اختبار تكافؤ يمنع التكرار).

#### #30 `8d971ad0` — docs(reference): unified master reference
- وثيقة واحدة (718 سطراً) — `docs/reference/` غير موجود في master (استُبدل بوثائق أحدث) → **C**.

---

### 3.6 محرك الإشعارات متعدد القنوات (25–26) — **قيمة متبقية**

#### #25 `22f4b87a` — feat(notifications): multi-channel delivery engine (PR-09)
- **الحجم**: 22 ملفاً · +1,491/−10 · 12 حالة.
- **ماذا يفعل**:
  - migration `0031_notification_deliveries` + مخطط في `schema/messaging.ts`،
  - `lib/notifications/engine.ts` + `templates.ts`،
  - توزيع إشعارات دورة الحياة (طلب/دفع/استرداد) على **in-app + email + SMS + push + webhook**،
  - سجل تسليم لكل قناة + إعادة محاولة محدودة + جدولة عبر الـscheduler،
  - **بوابة موافقة إنتاجية**: `NOTIFICATION_EXTERNAL_APPROVED=false` ⇒ القنوات الخارجية تُسجّل `SKIPPED` ولا تلمس الشبكة.
- **المكافئ في master**: **جزئي وغير مكافئ**:
  - `lib/notifications-service.ts` = إدراج in-app فقط (دالة واحدة `createNotification`)،
  - `lib/mail/*` و`lib/sms/*` موجودة كمنافذ منفصلة تُستخدم للتحقق،
  - جدول `notification_deliveries` موجود (migration `0035`) لكن استخدامه في `modules/ai/escalations.ts` فقط.
  - **لا يوجد محرك موحّد يوزّع إشعار دورة حياة على عدة قنوات ويسجّل كل محاولة.**
- **الأثر إذا تُجوهل**: يبقى كل إشعار in-app فقط؛ لا بريد/SMS تلقائي لطلب أو استرداد؛ لا سجل تسليم قابل للتدقيق لكل قناة.
- **التصنيف**: **B**.

#### #26 `3ba538dc` — fix(notifications): populate template vars and deliver stored copy
- **الحجم**: 7 ملفات · +223/−9 · 3 حالات.
- **ماذا يفعل**: يملأ متغيرات القوالب ويسلّم النص المخزَّن (بدل إعادة توليده)، ويربط الإشعارات بطلبات/مدفوعات حقيقية.
- **التصنيف**: **B** (امتداد لـ#25؛ لا معنى له منفرداً).

> **تقييم الهوية**: المحرك لا يمسّ الأموال ولا يخلق محفظة؛ بوابة الموافقة الإنتاجية تحترم «لا قناة خارجية بلا اعتماد».

---

### 3.7 منصة الذكاء الاصطناعي (27–33، 35–38، 40) — **مُستبدلة بتصميم أحدث**

#### #27 `08ee4c39` — feat(ai): integrate budget guard, tool gateway, agent reasoning and copilot
- **الحجم**: 35 ملفاً · +6,337/−470 · 11 ملف اختبار (~136 حالة) — أكبر commit في الفرع.
- **ماذا يفعل**: يقدّم Tool Gateway + حارس ميزانية + استدلال الوكيل + copilot + `agent-run-context`.
- **المكافئ في master**: `lib/ai/tool-gateway.ts` (نسخة R2 أحدث وأقوى: A1/A2، kill switch، scope، RBAC، audit، idempotency cache)، `lib/ai/spend-guard.ts`, `modules/ai/copilot/*` (6 ملفات)، `lib/ai/agent-run-context.ts`.
- **التصنيف**: **C** — **لكن انظر #39/#41–45: البوابة في master موجودة ولا يستدعيها كود إنتاج.**

#### #28 `3e02a3b4` — GM orchestrator (AI-05.0)
- 7 ملفات · +1,314 · 20 حالة.
- **المكافئ**: `modules/admin/gm/{routes,service,types}` + `modules/ai/{planner,supervisor,dispatcher,run-state-machine}.ts`.
- **التصنيف**: **C**.

#### #29 `1cccbe8c` — agent memory metrics and monitoring (AI-06.0/06.1)
- 16 ملفاً · +2,184/−54 · 47 حالة.
- **المكافئ**: `modules/ai/agent-metrics.ts`, `memory.ts`, `metrics.ts`, migration `0033`.
- **التصنيف**: **C**.

#### #31 `4e82ab5c` — GM run retrieval via versioned audit snapshot (AI-07.0)
- 4 ملفات · +610 · 13 حالة.
- **المكافئ**: `agent_runs`/`agent_run_steps` + `dispatcher.getRunWithSteps` + `run-state-machine`.
- **التصنيف**: **C**.

#### #32 `db4b9d29` — GM operations desk (web, AI-07.1)
- 11 ملفاً · +1,150 · 11 حالة + E2E.
- **المكافئ**: `packages/web/src/pages/AdminGmPage.tsx` (1,006 سطراً).
- **التصنيف**: **C**.

#### #33 `9d2994ac` — agent operations desk (web, AI-06.2)
- 9 ملفات · +1,271 · 10 حالات + E2E.
- **المكافئ**: `AdminAiPage.tsx` + `agent-metrics.ts`.
- **التصنيف**: **C**.

#### #35 `0d927235` — GM on-demand AI agent cycle (G8)
- 11 ملفاً · +1,173 · 16 حالة.
- **المكافئ**: `modules/ai/scheduling.ts` + `supervisor.ts` + `dispatchStep`.
- **التصنيف**: **C**.

#### #36 `769a97cf` — close G8 verification gaps (kill switch + no money-path write)
- 3 ملفات · +76/−8 · حالتان.
- **المكافئ**: `tests/ai-killswitch-fleet-01.test.ts` + `tests/r2-tool-gateway.test.ts` في master.
- **التصنيف**: **C**.

#### #37 `841ba846` — execute GM proposed actions as real agent tasks (G4)
- 12 ملفاً · +1,213 · 27 حالة.
- **المكافئ**: `dispatcher.approveRunStep` + `escalation-policy.ts` + `supervisor-policy.ts`.
- **التصنيف**: **C**.

#### #38 `c329c8be` — read-only operational memory surface (G7)
- 9 ملفات · +796 · 16 حالة.
- **المكافئ**: `modules/ai/memory.ts`.
- **التصنيف**: **C**.

#### #40 `4588388b` — docs G7 + executor count fix
- 3 ملفات · +96/−10 · **C**.

---

### 3.8 ربط المنفّذات بالبوابة (39، 41–45) — **القيمة الأهم بعد الـOutbox**

#### السياق الحاسم
`master` يملك بوابة أدوات مكتملة (`lib/ai/tool-gateway.ts`, `tool-registry.ts` بـ40+ أداة, `tool-handlers.ts`) وتعليقها يقول إنها «**the single, mandatory chokepoint every agent tool invocation must pass through**». لكن:

```
$ git grep -n "invokeTool" master -- '*.ts'
master:packages/server/src/lib/ai/tool-gateway.ts:170:export async function invokeTool(...)
master:packages/server/tests/ai-killswitch-fleet-01.test.ts:...   ← اختبار
master:packages/server/tests/r2-tool-gateway.test.ts:...          ← اختبار
```
**لا يوجد أي استدعٍ إنتاجي.** `modules/ai/executors.ts` في master يستورد مخططات Drizzle ويستعلم من الجداول مباشرة (34 استيراداً في أعلى الملف)، ولا يمرّ عبر البوابة.

#### #39 `fe75f144` — ads + development executors through the Gateway (G5 Phase 1)
- 8 ملفات · +555/−82 · 19 حالة (`g5-phase1-tool-unification.test.ts`).
- **ماذا يفعل**: يضيف أدوات `ads.read_campaigns` و`development.read_platform` إلى السجل، ويحوّل منفّذي الإعلانات والتطوير للاستدعاء عبر `invokeTool`، ويسجّل الفشل في البوابة كـ`ToolGatewayError`.
- **المكافئ**: **لا** (الأدوات موجودة في سجل master، لكن الربط غائب).

#### #41 `0dfbc8e5` — supplier agent through the gateway
- 9 ملفات · +579/−29 · 21 حالة.

#### #42 `4a7cf79e` — merchant agent through the gateway (A2)
- 9 ملفات · +690/−32 · 29 حالة.

#### #43 `23282d98` — sales agent through the gateway (A3)
- 9 ملفات · +1,103/−70 · 40 حالة.

#### #44 `4de4caf7` — product agent through the gateway (A4)
- 9 ملفات · +1,082/−118 · 40 حالة.

#### #45 `0c3d2391` — marketing agent through the gateway (A5)
- 9 ملفات · +1,157/−50 · 40 حالة.

**التحقق من قابلية النقل**:
- أسماء الأدوات التي يستدعيها الفرع (`sales.read_orders_platform`, `sales.read_orders_owned`, `sales.read_market_totals`, `supplier.read_owned`, `product.read_owned/platform/public`, `marketing.read_*`, `ads.read_campaigns`, `development.read_platform`, `risk.read_overview`, `disputes.read_summary`, `platform.metrics`, `market.read_*`, `finance.read_ledger`) **كلها موجودة في سجل master**.
- التوقيع متوافق: `invokeTool(db, toolId, args)` في الاثنين (master يضيف معامل خيارات اختياري).
- إذن الربط **قابل للنقل**، وليس إعادة كتابة من الصفر — لكن يجب مواءمته مع `executors.ts` الجديد (فيديو/LLM/agent-run-context) و`ToolGatewayError`.

**الأثر إذا تُجوهل**: تبقى «البوابة الإلزامية» في master **زخرفة معمارية**: كل وكيل يقرأ قواعد البيانات مباشرة، فلا kill-switch موحّد، ولا data-scope موحّد، ولا audit موحّد لكل استدعاء أداة — وهي بالضبط الضمانات التي تطلبها قواعد WASIT (أقل صلاحيات، لا تجاوز، كل عملية حساسة مدقّقة).

**التصنيف**: **B** (مفيد جداً، لكنه يتطلب نقلاً لا دمجاً).

---

### 3.9 الـOutbox المعاملاتي (34) — **القيمة الأولى**

#### #34 `3431abca` — feat(ai): transactional outbox for order.placed (AI-08.0)
- **الحجم**: 13 ملفاً · +1,311/−4 · **21 حالة اختبار** (`ai08-outbox.test.ts`، 629 سطراً).

**ماذا يفعل (تفصيل)**:

| المكوّن | الملف | الوظيفة |
| --- | --- | --- |
| المخطط | `db/schema/outbox.ts` + migration `0032` | `event_outbox` بفهرس فريد على `dedupe_key`، حالات PENDING/PROCESSING/PROCESSED/FAILED، `attempts/max_attempts`, `available_at`, `locked_at` |
| المستودع | `modules/ai/outbox-repo.ts` (202 سطراً) | `enqueueEvent` داخل معاملة العمل (idempotent عبر `ON CONFLICT DO NOTHING`)، `claimDueEvents` بـ`UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)`، `reapStaleEvents` لاستعادة الـlease، backoff أسّي |
| العامل | `modules/ai/outbox-worker.ts` (144 سطراً) | يسحب المستحق ويوجّهه إلى الوكيل عبر `createAgentTask` نفسه؛ **exactly-once** عبر `correlationId = outbox row id` (فحص قبل الإنشاء)؛ فشل ⇒ إعادة إلى PENDING مع backoff |
| المسارات | `modules/ai/outbox-routes.ts` | جدول التوجيه المصرّح: `event → (agent, taskType)` |
| الهوية | `runner.ts` | `OUTBOX_PRINCIPAL` اسمي غير قابل للتزوير، يُمنح أدواراً فقط إذا حمل المهمة علامة provenance **وكان الوكيل على قائمة السماح** |
| المنتِج | `modules/orders/service.ts` | يُدرج `order.placed` **داخل** معاملة `createOrder` (الطلب + العناصر + المعاملة + السجل + التدقيق + الإشعار + الحدث: كلها تنجح أو تفشل معاً) |
| الجدولة | `lib/scheduler.ts` | نبضة دورية تُفرّغ الـoutbox (اختيارية للصحة؛ لا تؤثر على صحة الطلب) |

**المكافئ في master**: **مخطط فقط، صفر تنفيذ.**
- `schema/outbox.ts` موجود بتعليق تصميمي مطابق (at-least-once، lease، watchdog، dedupeKey فريد).
- migration `0036_event_outbox.sql` **مطابقة حرفياً** لـmigration الفرع `0032` (نفس الأعمدة والفهارس).
- `git grep "claimDueEvents|enqueueEvent|outbox-worker" master -- '*.ts'` ⇒ **صفر**.
- `orders/service.ts` في master لا يُدرج أي حدث.
- استخدام `event_outbox` الوحيد في master: إدراجه في قائمة جداول `agent-scope.ts`.

**الأثر إذا تُجوهل**: master يعلن في تعليق المخطط ضمانة **لا يقدّمها**: لا منتِج، لا مستهلك، لا عامل، لا اختبار. أي «حدث طلب» لا وجود له فعلياً؛ وأي محاولة لاحقة لبناء تدفق AI على الطلبات ستبدأ من الصفر.

**التصنيف**: **A/B** — الكود مكتمل ومُختبَر ومتوافق مع مخطط master، لكنه يحتاج نقلًا وليس دمجًا (يعتمد على `runner.ts` القديم).

---

## 4. تقييم الالتزام بهوية WASIT ومعاييرها

| المعيار | النتيجة عبر الـ45 | الدليل |
| --- | --- | --- |
| لا محفظة / لا حيازة أموال | **لا خرق** | لا جدول أرصدة؛ #10 يوثّق الدفع ولا يكتب SETTLED |
| لا تنفيذ تحويلات | **لا خرق** | `payouts` في الفرع إداري/سجل، لا تحويل فعلي |
| لا بائع/مشتري أصيل | **لا خرق** | لا تغيير لنموذج الطلب |
| أقل صلاحيات للوكلاء | **تحسين مطلوب** | #39/#41–45 تُمرّر كل قراءة عبر بوابة واحدة؛ master لا يفعل |
| لا تجاوز صلاحيات | **جيد** | `OUTBOX_PRINCIPAL` مربوط بقائمة سماح + provenance |
| SUPER_ADMIN أعلى صلاحية | **متوافق** | لا دور أعلى منه في أي commit |
| ADMIN لا يأخذ SECURITY_* تلقائياً | **متوافق** | لا منح تلقائي في الـ45 |
| كل عملية حساسة مدقّقة | **جيد** | `writeAudit` في الدفع/الإدارة/الـoutbox |

**لا يوجد commit واحد يستحق التصنيف D** (متعارض مع الهوية). المخالفة الوحيدة المحتملة هي **معمارية**: ربط الأدوات عبر البوابة (#39/41–45) يتعارض مع أسلوب master الحالي (استعلام مباشر) — وهذا قرار مالك، لا خرق هوية.

---

## 5. الأمان والبيانات الحساسة في الـ45

| الفحص | النتيجة |
| --- | --- |
| مفاتيح خاصة / AWS / GitHub / OpenAI / Slack / JWT | **0** |
| `password/secret/token` بقيمة | 44 موضعاً — **كلها في `packages/server/tests/*`** (بيانات اختبار) |
| كلمة مرور الديمو المنشورة | 0 في كود الإنتاج |
| ملفات `.env` مضافة | لا (فقط `.env.example` بقيم فارغة + بوابة `NOTIFICATION_EXTERNAL_APPROVED=false`) |
| بيانات عملاء حقيقية | 0 (كل الاختبارات تُنشئ حسابات `e2e-`/`audit-`) |

**الخلاصة**: الفرع **آمن للحفظ والنقل**، ولا يحتوي أسراراً.

---

## 6. ما الذي نخسره فعلياً إذا تجاهلنا الفرع بالكامل

| # | الخسارة | الحجم | الأثر |
| --- | --- | --- | --- |
| 1 | تنفيذ الـOutbox (repo+worker+routes+ربط الطلب+21 اختباراً) | ~1,300 سطر | غياب أي ضمان «لا يُفقد حدث» بين الطلب وطبقة AI |
| 2 | ربط 8 منفّذات بالبوابة (G5) | ~5,200 سطر + 189 حالة | البوابة تبقى غير مستخدمة ⇒ لا kill-switch/scope/audit موحّد |
| 3 | محرك الإشعارات متعدد القنوات | ~1,700 سطر + 15 حالة | إشعارات in-app فقط |
| 4 | مكتب الإدارة التجاري | ~1,000 سطر + 13 حالة | لا إدارة للموردين/التجار/الشركات |
| 5 | إصلاح ترتيب العمولة | ~220 سطراً + 6 حالات | خطأ مالي كامن عند تعدد السياسات |
| 6 | تصحيح `common.date` الصيني + اختبار التكافؤ | ~66 سطراً | مفتاح ناقص في واجهة zh |
| 7 | أداة الإصلاح الذاتي في CI | ~2,000 سطر | لا صندوق إصلاح fail-closed |
| 8 | توثيق G4/G5/G7/G8 وقرارات AI | وثائق | ضياع سياق القرارات (يمكن استرجاعه من الرسائل) |
