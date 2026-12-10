# WASIT — جرد وحدات المنصة وحالتها
### PLATFORM INVENTORY

> تدقيق قراءة فقط · 2026-11-20 · الفرع `feat/obs-01-p2-5-monitoring-drills` · `HEAD = master = origin = dbe4ac8`
> لم يُعدَّل أي ملف في المشروع. كل رقم في هذا الملف مأخوذ من المستودع بأمر قابل لإعادة التنفيذ (انظر `EVIDENCE-AND-UNVERIFIED-ITEMS-AR.md`).

---

## 0. مقياس الحالة المستخدم

| الرمز | المعنى الدقيق | ما يلزم لإثباته |
| --- | --- | --- |
| ✅ **مكتمل** | كود + مسار API/واجهة + اختبارات قائمة + سلوك مطابق للعقد | وجود `it()` يثبت السلوك |
| 🟡 **جزئي** | الوظيفة تعمل لكن نطاقها محدود، أو مزوّدها غير مفعّل، أو تغطي جزءاً من الحالة | تحديد الجزء الناقص بدقة |
| 🟠 **شكلي** | جدول/ملف/اسم موجود بلا قدرة تشغيلية مثبتة (لا منفّذ، لا مسار، لا اختبار) | غياب المسار أو المنفّذ |
| ❌ **غير موجود** | لا كود ولا جدول | بحث شامل |
| ❓ **غير قابل للتحقق** | يحتاج قاعدة بيانات/بيئة/عقداً خارجياً غير متاح في هذا التدقيق | يُسجَّل، لا يُخمَّن |

**قاعدة صارمة اتُّبعت:** اسم الملف أو اسم الوحدة **لا يُحتسب دليلاً**. كل «✅» أسفل مبني على مسار مسجّل في `app.ts` + اختبار أو E2E قائم.

---

## 1. الأرقام الكلية (مقيسة)

| البعد | العدد | كيف قيس |
| --- | --- | --- |
| وحدات الخادم | **40** | `ls packages/server/src/modules` |
| مجموعات API مسجّلة | **34** | `grep -c "app.route('/api" src/app.ts` (52 استدعاءً شاملاً) |
| معالجات مسارات | **492** | `grep -E "\.(get|post|patch|put|delete)\('"` في `modules/**` |
| جداول قاعدة البيانات | **125** | استخراج `pgTable('...')` من `src/db/schema/*.ts` |
| Enums | **52** | `pgEnum(` |
| ترحيلات | **53** | `src/db/migrations/*.sql` (آخرها `0052_wcdc_f07_audit_integrity`) |
| ملفات مخطط | **40** | `src/db/schema` |
| مسارات الواجهة | **92** | `<Route>` في `packages/web/src/App.tsx` |
| ملفات الصفحات | **51** | `packages/web/src/pages` |
| اختبارات الخادم | **176 ملفاً · ~2,543 حالة** | `tests/*.test.ts` + عدّ `it(` |
| اختبارات المراقب | **16 ملفاً · 115 حالة** | `watchdog/tests` (نُفِّذت: 115/115 ✅) |
| اختبارات الواجهة | **10 ملفات · 118 حالة** | `packages/web/tests` (نُفِّذت: 118/118 ✅) |
| اختبارات E2E | **45 ملفاً** | `e2e/*.spec.ts` |
| وثائق | **121** | `docs/` (+10 وثائق قانونية في `docs/legal`) |
| أدوار | **10** | `packages/shared/src/constants/roles.ts` |
| صلاحيات | **97** | `constants/permissions.ts` |

---

## 2. خريطة الوحدات (40 وحدة)

### 2.1 التجارة والبيع

| الوحدة | الحالة | ما هو موجود فعلاً | الدليل |
| --- | --- | --- | --- |
| `products` | ✅ | CRUD + variants + صور + حالة نشر | `modules/products`, `e2e/marketplace.spec.ts`, `product-images.spec.ts` |
| `categories` | ✅ | شجرة تصنيفات | `modules/categories`, `e2e/categories` |
| `search` | 🟡 | بحث موحّد بـ`ILIKE` فقط — لا FTS ولا ترتيب صلة | `modules/search/service.ts` |
| `comparison` | ✅ | مقارنة أسعار بين عروض | `modules/comparison`, `e2e/price-comparison.spec.ts` |
| `directory` | ✅ | دليل شركات/موردين | `modules/directory`, `e2e/directory.spec.ts` |
| `customer-library` | ✅ | محفوظات/مفضلات/سجل بحث | `modules/customer-library`, `e2e/library.spec.ts` |
| `orders` | 🟡 | طلب أب + طلبات بائع (`seller_orders`)، عمولة، مخزون، حارس دفع | **لا مصفوفة انتقالات** (انظر §4.2) |
| `rfq` | ✅ | طلب عرض سعر، عروض، قبول، انتهاء صلاحية، مقارنة (10 ملفات) | `modules/rfq/*`, `tests/rfq*` |
| `inventory` | ✅ | حركة مخزون ذرّية + إشعار نقص | `lib/inventory-engine.ts`, `tests/inventory` |
| `cart` | ✅ | سلة في الواجهة + checkout | `e2e/cart01.spec.ts`, `CheckoutPage.tsx` |
| `ads` | ✅ | حملات + أحداث + مراجعة | `modules/ads`, `e2e/ads.spec.ts`, `admin-ads.spec.ts` |
| `reviews` | 🟠 | **جدول `reviews` فقط، بلا كود** | جدول في `schema/commerce_extras.ts` بلا وحدة |
| `subscriptions` | ✅ | خطط من DB + دورة حياة + فواتير | `modules/subscriptions`, `tests/subscriptions` |

### 2.2 الأطراف والهوية

| الوحدة | الحالة | التفصيل | الدليل |
| --- | --- | --- | --- |
| `auth` | ✅ | تسجيل/دخول/جلسات + **MFA (TOTP)** + رموز استرداد | `modules/auth`, `lib/mfa.ts`, `e2e/mfa.spec.ts` |
| `entities` | ✅ | مورد/تاجر/شركة + فروع + موظفون | `modules/entities` (5 ملفات) |
| `suppliers` / `merchants` / `companies` | ✅ | ملفات الكيانات وربطها بالمستخدم | 3 وحدات + E2E |
| `staff` | ✅ | إدارة الموظفين والأدوار الداخلية | `modules/staff`, `e2e/rbac02-staff.spec.ts` |
| `verification` | 🟡 | طلب توثيق + مراجعة إدارية **يدوية**؛ لا مزوّد KYC | `modules/verification` |
| `trust` | ✅ | درجة ثقة قابلة للتفسير من عوامل حقيقية | `lib/trust-engine.ts`, `tests/verification-trust` |
| `risk` | ✅ | ملفات مخاطر + أحداث + إعادة تقييم | `lib/risk-engine.ts`, `e2e/admin-*` |

### 2.3 المال والمحاسبة

| الوحدة | الحالة | التفصيل | الدليل |
| --- | --- | --- | --- |
| `payments` | 🟡 | 5 محوّلات (ClicToPay, Flouci, open-checkout, sandbox, manual) — **لا اعتماد تجاري** | `lib/payments/*` |
| `settlements` | ✅ | **الكاتب الوحيد** لـ`SETTLED`، بدليل تسوية من مزوّد | `modules/settlements/service.ts:150` |
| `payouts` | 🟡 | محرّك دفع للموردين + مزوّد sandbox — لا قناة حقيقية | `modules/payouts`, `lib/payments/payout-*` |
| `refunds` (داخل payments) | ✅ | تخصيص استرداد لكل بند + حالة | `tests/m24-t2*` |
| `reconciliation` | ✅ | استيراد كشوف + مطابقة + قرارات (5 ملفات) | `modules/reconciliation` |
| `revenue` | ✅ | P&L + سيناريوهات من `transaction_ledger` | `modules/revenue`, `tests/revenue` |
| `tax` | 🟡 | محرّك ضريبي + `tax_jurisdictions`؛ **بيانات تونس غير قابلة للتحقق بلا DB** | `lib/tax.ts`, `tests/tax-engine` |
| `finance` | 🟡 | وحدة رقيقة (ملف واحد)؛ العمل المالي الفعلي في الوحدات أعلاه | `modules/finance` |
| `transaction_ledger` | ✅ | قيود مزدوجة + حالة `PENDING/SETTLED` | `schema/commerce.ts:355` + `tests/money-path-invariants` |

### 2.4 الثقة والنزاعات والدعم

| الوحدة | الحالة | التفصيل |
| --- | --- | --- |
| `disputes` | ✅ | فتح/رسائل/أدلة/أحداث/استئناف + قرار إداري (`modules/disputes` 4 ملفات + `e2e/disputes.spec.ts`) |
| `messaging` | ✅ | خيوط + رسائل + **كشف التهرب من العمولة** (`lib/fee-evasion.ts`) |
| `notifications` | 🟡 | داخل التطبيق + بريد/SMS عبر محوّلات؛ **بلا Push**، والتفضيلات غير مطبّقة كاملة |
| `support tickets` | ❌ | لا وحدة تذاكر/SLA — النزاعات تغطي جزءاً فقط |
| `privacy` | ✅ | تصدير/حذف/موافقات + سياسات احتفاظ من DB |
| `legal` | ✅ | قبول الشروط بإصدارات + سجل موافقة |

### 2.5 التشغيل والبنية

| الوحدة | الحالة | التفصيل |
| --- | --- | --- |
| `observability` | ✅ | trace/metrics/logger/alerts (P0-3, C2) |
| `health` | ✅ | `/api/health` + `/api/health/ai` + `channels` |
| `security` (WCDC) | ✅ | مركز أمني: أحداث/حوادث/حظر/جلسات معرّضة/استرداد طارئ |
| `admin` | ✅ | 9 ملفات: مستخدمون/طلبات/سجل/إحصاءات/AI/سياسات |
| `geo` | ✅ | دول/مدن/عملات/لغات/أسعار صرف |
| `media` | 🟡 | رفع/تحقق/تخزين **محلي فقط** (لا S3)، مولّد فيديو «structural» |
| `seo` | ✅ | sitemap/robots/meta |
| `analytics` | ✅ | أحداث + KPIs يومية |
| `ai` | ✅ | 20 وكيلاً + Copilot + بوابة أدوات + مشرف + جدولة (25 ملفاً) |
| `watchdog` (حزمة مستقلة) | 🟡 | مراقب خارجي يعمل ويُختبر؛ **قاعدة DB غائبة** وS9 يفشل (P2-5 FAIL) |

---

## 3. الواجهة (Web)

**92 مساراً** في 4 عائلات:

| العائلة | أمثلة | العدد التقريبي |
| --- | --- | --- |
| عامة | `/`, `/marketplace`, `/search`, `/price-comparison`, `/products/:id`, `/suppliers`, `/merchants`, `/companies`, `/legal` | 16 |
| هوية | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` | 5 |
| لوحة المستخدم | `/dashboard/*` — profile, orders, products, inventory, rfqs, disputes, ads, ai, video-studio, finance, reports, trust, verification, subscriptions, partners | 38 |
| الإدارة | `/admin/*` — users, staff, products, orders, transactions, ledger, finance, audit, verification, trust, risk, disputes, policies, subscriptions, ai, gm, observability, monitoring, security, privacy, ads, reports | 22 |
| Demo | `/demo/customer`, `/demo/owner` | 2 |

**ملاحظة:** وجود المسار لا يعني وجود وظيفة. الوظائف المثبتة بـE2E هي: marketplace, cart, checkout, orders lifecycle, payments (sandbox/manual), disputes, refunds, RFQ (عبر واجهات), ads, admin (14 ملف E2E), security, MFA, privacy, subscriptions, AI surfaces.

---

## 4. قاعدة البيانات والعلاقات

### 4.1 التجميع الموضوعي (125 جدولاً)

| المجموعة | أمثلة | العدد |
| --- | --- | --- |
| هوية وصلاحيات | `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `sessions`, `mfa_challenges`, `authenticator_apps` | 12 |
| تجارة | `products`, `product_variants`, `orders`, `order_items`, `seller_orders`, `inventory_*`, `rfqs`, `rfq_*` | 20 |
| مال | `payments`, `payment_intents`, `payment_webhook_*`, `refunds`, `refund_allocations`, `payouts`, `seller_settlements`, `transaction_ledger`, `invoices`, `commissions`, `commission_policies` | 18 |
| محاسبة/ضريبة | `reconciliation_*`, `tax_jurisdictions`, `order_tax_decisions`, `revenue_accounts`, `scenario_reports` | 10 |
| ثقة/مخاطر | `trust_scores`, `risk_profiles`, `risk_events`, `verification_*`, `security_*` | 14 |
| تواصل | `threads`, `messages`, `notifications`, `notification_*`, `disputes`, `dispute_*` | 12 |
| AI | `agent_registry`, `agent_tasks`, `agent_runs`, `agent_run_steps`, `agent_memory`, `agent_metrics`, `agent_schedules`, `ai_*` (12) | 20 |
| مراقبة/تدقيق | `audit_logs`, `audit_log_chain`, `audit_chain_state`, `alert_events`, `rate_limit_counters`, `event_outbox` | 8 |
| مرجعية | `countries`, `cities`, `regions`, `currencies`, `languages`, `exchange_rates`, `policies`, `country_policy_gaps` | 11 |

### 4.2 ثغرة بنيوية في نموذج الطلب

`orders` يحمل: المشتري، البائع، المجاميع، العمولة (إجمالي + حصة المشتري)، رسوم الدفع، الحالات، `parentOrderId` للطلبات متعددة البائعين.

**لا يوجد أي حقل عنوان** (لا عنوان شحن، لا مدينة، لا هاتف تسليم) — تحقّق: لا `address|city|postal|shipping` في كتلة `orders`، ولا جدول `order_addresses`.

**ولا توجد مصفوفة انتقالات**: `updateOrderStatus` يتحقق فقط أن الحالة ضمن قائمة (7 حالات) + أن الدفع مؤكَّد قبل التسليم + تأثير المخزون. لا شيء يمنع `COMPLETED → PENDING` أو `CANCELLED → SHIPPED` لطلب مدفوع. (المقارنة: `modules/ai/run-state-machine.ts` **يملك** `canTransitionRun` — أي أن النمط معروف ومطبَّق في AI لا في الطلبات.)

---

## 5. المدفوعات والتسوية — الفصل الصحيح

| الخاصية | الحالة | الدليل |
| --- | --- | --- |
| الدفع ≠ التسوية | ✅ منفّذ | `applyPaymentSucceeded` لا يكتب `SETTLED` (`payments/service.ts:1099-1100`) |
| كاتب `SETTLED` وحيد | ✅ | `settlements/service.ts:150` فقط |
| رفض مزوّد ديمو على الأموال الحقيقية | ✅ | `resolve.ts` يرفض `demo: true` إلا مع `DEMO_PAYMENT_MODE` |
| عمولة 4% من DB (2%+2%) | ✅ | `lib/commission.ts` (لا نسبة ثابتة)، seed سطر 218 |
| لا محفظة/رصيد | ✅ | لا جدول wallet/balance؛ `schema/commerce.ts:355` يوثّق أن الجدول ليس محفظة |
| استرداد موزّع على البنود | ✅ | `refund_allocations` + 4 اختبارات |
| مزوّد دفع حقيقي مفعّل | ❌ | الكود جاهز؛ لا اعتماد ولا مفاتيح ولا عقد |

---

## 6. الأنظمة الخارجية

| النظام | الحالة | ملاحظة |
| --- | --- | --- |
| ClicToPay (تونس) | 🟡 كود كامل، غير مفعّل | `lib/payments/clictopay.ts` — `settlementEvidence: true` |
| Flouci (تونس) | 🟡 كود كامل، غير مفعّل | `lib/payments/flouci.ts` |
| Open-checkout عام | 🟡 كود، بلا مزوّد | عقد JSON بسيط |
| Sandbox/manual | ✅ للتطوير فقط | يُرفض في الإنتاج |
| SMTP | 🟡 محوّل موجود، بلا اعتماد → يسقط إلى `log` | `lib/mail/resolve.ts` |
| SMS | 🟡 نفس النموذج | `lib/sms/resolve.ts` |
| Push (FCM/APNs) | ❌ | غير موجود |
| KYC | ❌ | مراجعة مستندات يدوية |
| تخزين كائنات (S3) | ❌ | محلي فقط |
| فيديو توليدي | 🟠 | `StructuralVideoProvider` (ليس مولّداً حقيقياً) |
| مراقب خارجي | 🟡 | مستقل بنيوياً، لكن بلا نشر وبلا قاعدة DB |

---

## 7. ملخص الجرد

| الحالة | العدد | أمثلة |
| --- | --- | --- |
| ✅ مكتمل | **~29 وحدة** | auth, orders (باستثناء الانتقالات), rfq, inventory, payments (كود), settlements, reconciliation, disputes, privacy, admin, ai, security... |
| 🟡 جزئي | **~9** | search, notifications, verification, tax, finance, media, payouts, payments-activation, watchdog |
| 🟠 شكلي | **1** | reviews |
| ❌ غير موجود | **5** | support tickets/SLA, push, KYC provider, S3, logistics (ليس مطلوباً لنموذج الوسيط) |

**الاستنتاج (لا الحقيقة):** المنصة **أوسع بكثير** مما يوحي سجل الفجوات السابق (41 بنداً) — 40 وحدة و125 جدولاً و492 مساراً. الفجوات الحقيقية ليست في «الوظائف» بل في: **التشغيل المنشور، الاعتمادات الخارجية، الكيان القانوني، وبعض الثغرات البنيوية (عنوان الطلب، انتقالات الحالة، قاعدة DB في المراقب).**
