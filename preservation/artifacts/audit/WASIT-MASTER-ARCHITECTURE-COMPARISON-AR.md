# WASIT — تقرير مطابقة المخطط المعماري مع المستودع (Architecture Compliance Comparison)

> **المهمة**: مقارنة المخطط المعماري الكامل «WASIT BUSINESS GLOBAL — FULL BUILD PLAN (FROM ZERO TO PRODUCTION)» مع المستودع الفعلي.
> **النوع**: تدقيق للقراءة فقط (READ-ONLY). لم يُعدَّل أي ملف في المستودع، ولم تُنشأ migrations/seeds، ولم يُنفَّذ commit/push/merge/deploy.
> **التاريخ**: 2026-11-20
> **المستودع**: `/workspace/project/wasit-platform999`
> **Git قبل الفحص**: `HEAD = f5a6aac` · `master = aa573e7` · `origin/master = aa573e7` · شجرة العمل نظيفة (0)
> **Git بعد الفحص**: `HEAD = f5a6aac` · `master = aa573e7` · `origin/master = aa573e7` · شجرة العمل نظيفة (0)
> **سجل الفجوات المرافق**: `WASIT-MASTER-ARCHITECTURE-GAP-REGISTER-AR.md` · **الملخص**: `WASIT-MASTER-ARCHITECTURE-EXECUTIVE-SUMMARY-AR.md`

---

## 1. الملخص التنفيذي

المستودع منصة **مكتوبة فعلياً وبعمق هندسي حقيقي** (≈223,700 سطر، 230 ملف اختبار، 3,336 حالة، 125 جدولاً، 602 تعريف مسار)، لكنه **ليس المخطط نفسه**:

- المخطط تصوّر **SaaS تجاري عام** (Next.js · tRPC · Redis · Kubernetes · CDN/WAF · Mobile Apps · Logistics · Support Desk).
- المستودع **منصة وساطة تجارية B2B/B2C مبنية على Hono + React/Vite + PostgreSQL/Drizzle**، بلا Redis ولا Kubernetes ولا تطبيقات جوال ولا لوجستيات ولا تذاكر دعم.

من **105 عنصراً** في الطبقات الاثنتي عشرة المطلوبة:

| الحالة | العدد | النسبة |
| --- | --- | --- |
| مكتمل وموثّق بالكود والاختبارات (COMPLETE & VERIFIED داخل المستودع) | **44** | 41.9% |
| منفَّذ جزئياً (IMPLEMENTED BUT PARTIAL) | **37** | 35.2% |
| غير موجود (MISSING) | **22** | 21.0% |
| اعتماد خارجي بحت (EXTERNAL DEPENDENCY) | **2** | 1.9% |

**هذه النسب تصف وجود البنية في الكود، لا الجاهزية للإنتاج.** الجاهزية الفعلية أقل بكثير (انظر §17).

**أخطر ثلاث فجوات وظيفية** (لأنها تمسّ جوهر «منصة تجارة»):

1. **لا لوجستيات ولا عنوان تسليم**: جدول `orders` لا يحوي أي حقل شحن/عنوان/تتبع (`packages/server/src/db/schema/commerce.ts:61-108`)، ولا وحدة `logistics`، مع أن المخطط يطلب 5 قدرات لوجستية.
2. **لا فواتير طلبات**: جدول `invoices` مربوط بالاشتراكات فقط (`src/db/schema/subscriptions.ts:77`)، ولا توليد PDF/بريد/طباعة، ولا إصدار فاتورة إلكترونية.
3. **لا دعم/تذاكر**: لا وحدة `support`/`tickets`؛ الموجود هو مراسلات ثنائية (`messaging`, 6 مسارات) ونزاعات (`disputes`).

**أخطر ثلاث فجوات بنيوية**:

1. **RLS غير مُطبَّق**: الملف `src/db/rls/market_isolation.sql` معلَّم صراحة `STATUS: NOT APPLIED` (السطر 3)، والعزل الحقيقي في كود التطبيق فقط.
2. **ترحيل `0052` (أقل صلاحيات + سلسلة التدقيق) غير مُطبَّق**، فلا سلسلة تدقيق مفروضة على مستوى القاعدة.
3. **لا بيئة staging/production قائمة**: لا نشر فعلي، ولا Kubernetes، ولا حزمة مراقبة (Prometheus/Grafana) — فقط `/metrics` من التطبيق.

---

## 2. وصف المخططين والتحقق من تطابقهما

### 2.1 التحقق من التطابق

**النتيجة: الصورتان متطابقتان.** فُحصت الصورتان عنصراً بعنصر (العنوان، الشعار، الطبقات 1–12، صندوق NOTES، شريط TECHNOLOGY STACK، مفتاح LEGEND، كل صناديق الوحدات وبنودها الفرعية، كل نصوص المراحل السبع، وكل عناصر «FINAL DELIVERABLES» و«OPERATIONS & SUPPORT»). لا فرق في أي عنصر أو نص أو ترتيب أو أيقونة.

> **حدّ الإثبات**: لا يمكن حساب بصمة (hash) لأن ملفي الصورة غير موجودين على القرص في هذه البيئة؛ التحقق بصري/عنصري كامل من النسختين المعروضتين. (بحث على القرص عن صور حديثة لم يُظهر المخططين.)

### 2.2 عناصر المخطط كما قُرِئت

**العنوان**: WASIT BUSINESS GLOBAL — FULL BUILD PLAN (FROM ZERO TO PRODUCTION) / الخطة الشاملة لبناء منصة الوسيط التجاري — من الصفر إلى الإنتاج.

| الطبقة | العناصر |
| --- | --- |
| 1 Users & Channels | Customers · Merchants · Suppliers · Administrators · Mobile Apps · Web App · Partners/API Clients · AI Agents |
| 2 Access & Edge | Global CDN · WAF/DDoS Protection · Load Balancer · API Gateway · Rate Limiting · Request Validation · Security Headers |
| 3 Application & Integration | Web App (React) · Mobile Apps (iOS/Android) · REST/tRPC API (Type Safe) · WebSocket Real-time · Third-Party Integrations |
| 4 Core Business Services | Marketplace (Products/Categories/Search/Filters/Reviews) · Orders & Transactions (Orders/Order Status/Invoices/Returns/Cancellations) · Payments No Wallet (Methods/Gateway/Status/Refunds) · Invoicing Engine (Generation/Tax by Country/PDF·Email·Print/E-Invoicing Compliance) · Logistics (Carriers/Rates/Create Shipment/Tracking/Zones) · Suppliers (Profile/Products/Orders/Analytics) · Merchants (Profile/Store Mgmt/Products/Analytics) · Customers (Profile/Addresses/Preferences/Notifications) · Digital Products (Products/Files/Secure Delivery/Download Limits) · Services (Listings/Freelance/Appointments/Access Control) · Advertising & Promotions (Ads Platform/Campaigns/Banners/Coupons) · Subscriptions (Plans/Subscriptions/Billing/Renewals) · Analytics & Reports (Dashboards/Reports/KPI/Insights) · AI & Intelligence (Recommendations/Assistant/Predictions/Agents) · Notifications (Email/SMS/Push/In-App) · Support & Tickets (Tickets/Chat/Knowledge Base/SLA) |
| 5 Data & Storage | PostgreSQL · Drizzle ORM · Row Level Security (RLS) · Redis Cache · Object Storage (S3 Compatible) · Search Engine · Real-time Subscriptions |
| 6 Infrastructure & DevOps | Docker & Containers · Kubernetes (Optional) · CI/CD Pipeline · Git Repository · Environments Dev→Staging→Production · Monitoring (Prometheus/Grafana) · Logging · Backup & DR |
| 7 Security & Compliance | Authentication (OAuth/JWT) · Authorization (RBAC) · Multi-Tenancy · Data Encryption · Audit Logs · Compliance (GDPR/ISO 27001) · Secrets Management · API Security |
| 8 External Integrations | Payment Providers · Shipping Providers · KYC/Identity Verification · Tax/E-Invoicing · Email/SMS/Push Providers · Maps/Geolocation · Social Login · Accounting/ERP |
| 9 Development Roadmap | Phase 1 الأساسية · Phase 2 التجارية · Phase 3 الأمن والدفع · Phase 4 الذكاء الاصطناعي · Phase 5 التوسع العالمي · Phase 6 التكامل · Phase 7 التوسع والتحسين |
| 10 Final Deliverables | Source Code · Schema & Migrations · API Documentation · User & Admin Panels · Mobile Apps · Deployment Scripts · Environment Configs · Test Suites · User Documentation · Technical Documentation · Training |
| 11 Operations & Support | Monitoring & Alerting · Performance Optimization · Backup & Disaster Recovery · Maintenance & Updates · Support & SLA |
| 12 Journey | Planning → Analysis → Design → Development → Testing → Security Audit → Staging → Production → Monitoring → Scaling → Continuous Improvement |
| المبادئ الأساسية | No Wallet/No Stored Money · Invoices Based on Data · Payment via External Providers · Modular & Scalable · Secure by Design · Global Ready |
| TECHNOLOGY STACK (مثال) | Next.js · TypeScript · tRPC · PostgreSQL · Redis · Docker · Kubernetes |

**ملاحظة مهمة**: الطبقة السابعة في الصورة تحوي 8 عناصر فقط (Authentication, Authorization, Multi-Tenancy, Data Encryption, Audit Logs, Compliance, Secrets Management, API Security). عناصر **WCDC · MFA · AI Kill Switch · Tool Gateway** التي طلبت مقارنتها في الطبقة 7 **ليست في الصورة**؛ قُيّمت ضمن الطبقة 7 كما وردت في طلبك، مع تمييز أنها إضافات في المستودع لا في المخطط.

---

## 3. الحالة الفعلية للمستودع (أرقام مقيسة)

| القياس | القيمة | دليل القياس |
| --- | --- | --- |
| الأسطر (server src + tests + web + shared + e2e + scripts) | ≈ 223,700 | `find … \| xargs cat \| wc -l` |
| ملفات متتبَّعة | 1,332 | `git ls-files` |
| وحدات الخادم | 42 | `ls packages/server/src/modules` |
| مسارات مسجّلة | 602 | عدّ `.get/.post/.put/.patch/.delete` في `modules` + `app.ts` |
| بادئات `app.route` | 55 | `packages/server/src/app.ts` |
| جداول / enums / ترحيلات | 125 / 52 / 53 | schema + `db/migrations` |
| اختبارات | 230 ملفاً · 3,336 حالة | `tests/**/*.test.ts` |
| E2E | 46 spec | `e2e/*.spec.ts` |
| فحص الأنواع | server 0 · web 0 | `tsc --noEmit` |
| ثغرات الإنتاج | 0 | `npm audit --omit=dev` |
| ثغرات التطوير | 2 critical + 1 high + 6 moderate | `npm audit` (vitest/tinypool/vite) |
| PostgreSQL متاح في هذه البيئة | **لا** (5432 مغلق، لا حِزم) | `pg_isready` غير موجود |

---

## 4. مصفوفة الطبقات الاثنتي عشرة

**الرموز**: ✅ مكتمل ومؤكد · 🟨 جزئي · 🟦 منفَّذ غير متصل · ❌ غير موجود · 🌐 اعتماد خارجي · ❔ غير متحقق

| # | الطبقة | ✅ | 🟨 | 🟦 | ❌ | 🌐 | الحكم |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Users & Channels | 5 | 2 | 0 | 1 | 0 | الموبايل غائب تماماً؛ الشركاء بلا مفاتيح API |
| 2 | Access & Edge | 3 | 2 | 0 | 0 | 2 | CDN/WAF خارج المستودع؛ لا موازن حمل حقيقي |
| 3 | Application & Integration | 1 | 2 | 0 | 2 | 0 | REST فقط (لا tRPC)، لا WebSocket، لا جوال |
| 4 | Core Business Services | 6 | 6 | 0 | 4 | 0 | 4 وحدات كاملة الغياب (لوجستيات، رقمي، خدمات، دعم) |
| 5 | Data & Storage | 2 | 1 | 1 | 4 | 0 | لا Redis/S3/محرك بحث/فوري؛ RLS غير مُطبَّق |
| 6 | Infra & DevOps | 4 | 3 | 0 | 1 | 0 | لا Kubernetes؛ لا بيئات قائمة |
| 7 | Security & Compliance | 8 | 4 | 0 | 0 | 0 | أقوى طبقة، لكن العزل والتشفير عند الراحة ناقصان |
| 8 | External Integrations | 0 | 4 | 0 | 4 | 0 | صفر تكامل مفعّل فعلياً |
| 9 | Development Roadmap | 2 | 5 | 0 | 0 | 0 | المراحل 5–6 ناقصة جوهرياً |
| 10 | Final Deliverables | 7 | 2 | 0 | 2 | 0 | Mobile + Training غائبان؛ API docs جزئية |
| 11 | Operations & Support | 0 | 4 | 0 | 1 | 0 | لا SLA ولا دعم |
| 12 | Journey | 6 | 2 | 0 | 3 | 0 | Staging/Production/Scaling غير موجودة |
| **الإجمالي** | **105** | **44** | **37** | **1** | **22** | **2** | — |

---

## 5. مصفوفة الوحدات الوظيفية (الطبقة 4)

| # | وحدة المخطط | الموقع في المستودع | الوظيفة الفعلية | الحالة | الاختبارات | النواقص |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Marketplace | `modules/products`, `categories`, `search`, `comparison`, `directory`, `customer-library`, `inventory` | نشر/بحث/فلاتر/مفضلة/مقارنة/دليل | 🟨 | `products.test.ts` + مسارات search | **Reviews غير موصولة**: جدول `reviews` (`schema/trust.ts:94`) بلا أي مستهلك؛ الفلاتر = q/category/seller/country فقط (لا سعر/ماركة/تقييم) |
| 2 | Orders & Transactions | `modules/orders` (5 مسارات) + `schema/commerce.ts` | إنشاء طلب، suborders متعددة البائعين، ledger، refunds | 🟨 | `orders` (2 ملفات) + `money-path-invariants` | لا Returns/RMA، لا فاتورة طلب، لا عنوان شحن، لا إلغاء مخصّص للعميل (الإلغاء عبر `PATCH /:id/status`) |
| 3 | Payments (No Wallet) | `modules/payments`, `lib/payments/providers.ts` | 5 محوّلات + webhooks HMAC + idempotency + refunds + عكس عمولة | ✅ (كود) / 🌐 (مفعّل) | `payments` 12 ملفاً + `money-path-invariants` | لا اعتماد مفعّل لأي مزوّد |
| 4 | Invoicing Engine | `lib/tax-engine/invoice.ts`, `schema/subscriptions.ts:77` | قرارات ضريبية + فواتير اشتراكات (صفوف فقط) | 🟨 | `global-tax-engine.test.ts`, `tax-engine` | **لا توليد PDF، لا بريد، لا طباعة، لا إصدار e-invoice**، لا فاتورة طلب |
| 5 | Logistics Integration | — | لا شيء | ❌ | — | كامل: شركات، أسعار، شحنة، تتبع، مناطق + عنوان تسليم في الطلب |
| 6 | Suppliers | `modules/suppliers` + `entities` | ملف، منتجات، طلبات، تحليلات | ✅ | عبر `entities`/`products`/`analytics` | لوحة تحليلات مخصّصة للمورّد غير منفصلة |
| 7 | Merchants | `modules/merchants` + `entities` | ملف، متجر، منتجات، تحليلات | ✅ | `entities` + web | إدارة متجر متقدّمة (موظفون/فروع) غائبة (`company_branches` غير مستخدم) |
| 8 | Customers | `schema/trade.ts:15` (`profiles`) | ملف مبسّط يُستخدم في privacy/messaging | 🟨 | `privacy`, `messaging` | **لا جدول عناوين**، لا تعديل ملف من المستخدم، `notification_preferences` غير مستخدم |
| 9 | Digital Products | — | لا شيء | ❌ | — | نوع منتج رقمي، ملفات، تسليم آمن، حدود تنزيل |
| 10 | Services | — | لا شيء | ❌ | — | قوائم خدمات، حجز/مواعيد، تحكم وصول |
| 11 | Advertising & Promotions | `modules/ads` | حملات، أحداث، CTR/CR، توصيات AI | 🟨 | `phase15-ads-ai.test.ts` | **لا Banners، لا Coupons** |
| 12 | Subscriptions | `modules/subscriptions` | خطط من DB، اشتراك، تغيير خطة، إلغاء، فواتير، rollover | ✅ | `subscriptions.test.ts` (10) | لا dunning engine (مؤشر `statusDueIdx` فقط) |
| 13 | Analytics & Reports | `modules/analytics`, `revenue`, `finance` | لوحات، تقارير، KPI، unit economics | ✅ | `analytics` 3 ملفات + `revenue` 3 | تصدير تقارير (CSV/PDF) غير مؤكد |
| 14 | AI & Intelligence | `modules/ai` (29 ملفاً) | 21 وكيلاً، توصيات، copilot، تنفيذ DB-backed | ✅ | 56 ملف اختبار | «Predictions» بلا محرك تنبؤ (نص كتالوج فقط) |
| 15 | Notifications | `modules/notifications`, `lib/mail`, `lib/sms` | In-App + Email (smtp/log) + SMS (http/log) | 🟨 | `messaging.test.ts` (يشمل الإشعارات) | **لا Push** (لا FCM/APNs/web-push)، تفضيلات غير منفّذة |
| 16 | Support & Tickets | — | مراسلات + نزاعات + وكيل دعم AI | ❌ | `messaging`, `disputes` | لا Tickets، لا Chat دعم، لا Knowledge Base، لا SLA |

**الحصيلة**: 6 مكتملة · 6 جزئية · 4 غائبة من 16.

---

## 6. العناصر المكتملة والمؤكدة (بأدلة)

| العنصر | الدليل |
| --- | --- |
| المصادقة والجلسات | `modules/auth` + `sessions` + cookies آمنة + Bearer؛ `tests/auth` |
| MFA (TOTP + تحدي دخول + رموز استرداد) | `lib/mfa.ts`, `schema/auth.ts:182`, `tests/mfa-login-challenge.test.ts` |
| RBAC | 10 أدوار · 119 صلاحية فريدة · `requirePermission` في كل مسار حسّاس |
| المدفوعات (لا محفظة) | `lib/payments/providers.ts` + `applyPaymentSucceeded` لا يكتب `SETTLED` |
| التسوية/السحب/المطابقة | `modules/settlements`, `payouts`, `reconciliation` موصولة عبر `modules/finance/routes.ts` |
| العمولة 4% = 2+2 من DB | `commission_policies` seed + `tests/payment-fee-policy.test.ts` |
| المخزون الذرّي | `lib/inventory-engine.ts` + حجز/تحرير/بيع + 17 اختباراً |
| الضريبة متعددة الدول | `lib/tax-engine` (17 دولة، 60 قاعدة) |
| الذكاء الاصطناعي | 21 وكيلاً + kill switch + spend guard + tool gateway + 56 ملف اختبار |
| المراقبة والسجلات | `lib/observability/{metrics,alerts,logger}.ts` + `/metrics` + `alert_events` |
| التدقيق | `audit_logs` + `lib/audit-chain.ts` + `scripts/verify-audit-chain.ts` |
| النسخ الاحتياطي | `scripts/backup-db.sh:112` (`pg_dump -Fc`) + `restore-db.sh` + `backup-restore.test.sh` + مهمة CI |
| CI/CD | `.github/workflows/ci.yml` — 4 وظائف: static, test, backup-drill, e2e |
| الحاويات | `Dockerfile`, `Dockerfile.web`, `docker-compose.yml` (db/api/web/backup/edge) |
| الحماية من هجمات الحِمل | WCDC: 18 قاعدة + 18 بصمة + 8 إجراءات استجابة + 9 محرّمة |

---

## 7. العناصر المكتملة جزئياً

| العنصر | ما هو موجود | ما ينقص تحديداً |
| --- | --- | --- |
| Marketplace | نشر/بحث/فلاتر/مفضلة | تقييمات (جدول بلا كود)، فلاتر سعر/ماركة/تقييم، سلة بأسعار محلية |
| Orders | طلب + suborders + ledger + refunds | عنوان تسليم، RMA/مرتجع، فاتورة، إلغاء عميل مخصّص |
| Invoicing | فواتير اشتراك + قرار ضريبي | PDF/بريد/طباعة/e-invoice، فاتورة طلب |
| Customers | `profiles` | عناوين، تعديل ملف، تفضيلات إشعارات |
| Advertising | حملات + أحداث + AI | بانرات، كوبونات، استهداف، فوترة إعلانات |
| Notifications | In-App/Email/SMS | Push، تفضيلات، قوالب لكل لغة |
| Subscriptions | دورة حياة كاملة | dunning/تحصيل متأخرات |
| Analytics | لوحات/KPI/إيرادات | تصدير، تقارير مجدولة |
| AI | 21 وكيلاً وتنفيذ حقيقي | تنبؤات كمية، تقييم جودة الإجابات |
| Multi-tenancy | عزل في كود التطبيق (`market-scope`, `agent-scope`) | RLS غير مُطبَّق |
| Encryption | TLS/HSTS + أسرار بيئة | تشفير أعمدة عند الراحة (لا pgcrypto) |
| Compliance | Privacy/Consent/Retention + DPA مسودة | ISO 27001، تقييم أثر، مراجعة قانونية |
| Secrets | env + تحقق إقلاع + منع placeholders | Vault/KMS، تدوير آلي |
| Environments | `dev`/`staging` إعدادات + compose | بيئة staging/production قائمة فعلاً |
| Monitoring | `/metrics` + تنبيهات داخلية | Prometheus/Grafana/Loki، لوحات، on-call |
| Backup & DR | pg_dump + تدريب استعادة + CI | PITR/WAL، نسخ خارج الموقع، RPO/RTO موثّق |
| Performance | 243 فهرساً + `explain-hot-queries.ts` + `load-smoke.ts` | اختبار حِمل موثّق بنتائج، CDN، ضبط استعلامات |
| Maintenance | Rollback في `docs/DEPLOYMENT.md` | سياسة تحديث/نوافذ صيانة/إدارة إصدارات |
| API docs | `docs/API_SPECIFICATION.md` (38 مساراً موثّقاً) | 602 مساراً فعلياً؛ لا OpenAPI آلي |
| User docs | `WASIT_ADMINISTRATIVE_PLATFORM_GUIDE.md` (803 سطراً) | دليل مستخدم/بائع/مورّد |

---

## 8. العناصر غير المتصلة (موجودة لكن لا تعمل)

| العنصر | الموقع | حالة عدم الاتصال |
| --- | --- | --- |
| `event_outbox` | `schema/outbox.ts` + ترحيل `0036` | صفر منتج/مستهلك — نمط Outbox غير منفَّذ (يوثّقه `docs/DATABASE_SCHEMA.md:111` كأنه منفَّذ) |
| `notification_preferences` | `schema/messaging.ts:92` | صفر قراءة/كتابة |
| `company_branches` | `schema/trade.ts` | صفر قراءة/كتابة |
| `reviews` | `schema/trust.ts:94` | مستورد في `ai/executors.ts:17` لكنه مُظلَّل بمتغير محلي — لا ميزة تقييمات |
| RLS | `src/db/rls/market_isolation.sql` | معلَّم `NOT APPLIED` (السطر 3)؛ يحتاج `APPLY_MARKET_RLS=yes` + دور غير مالك + `set_config` لكل معاملة |
| ترحيل `0052` | `db/migrations/0052_wcdc_f07_audit_integrity.sql` | مُعدّ وغير مُطبَّق → سلسلة التدقيق غير مفروضة على مستوى القاعدة |
| Redis | — | لا حزمة، لا اتصال؛ البديل `lib/cache/memory.ts` (ذاكرة العملية) |
| Object Storage | `lib/media/resolve.ts` | الحالة الوحيدة `local` — لا مشغّل S3 |

---

## 9. العناصر غير الموجودة (MISSING)

| العنصر | الأثر |
| --- | --- |
| Mobile Apps (iOS/Android) | لا مشروع React Native/Expo/Flutter في المستودع |
| Logistics (Carriers/Rates/Shipment/Tracking/Zones) | لا كود؛ الطلبات بلا عنوان تسليم |
| Digital Products | لا نوع منتج رقمي ولا تسليم ملفات |
| Services (Listings/Appointments/Access) | لا كود |
| Support & Tickets (Tickets/Chat/KB/SLA) | لا كود |
| Reviews | لا كود (جدول معزول) |
| Coupons / Banners | لا كود |
| Redis Cache | لا كود |
| Search Engine | لا كود (PostgreSQL `ILIKE` فقط) |
| Real-time (WebSocket/SSE) | لا كود |
| Object Storage S3 | لا كود |
| Row Level Security مُطبَّق | ملف فقط، غير مُطبَّق |
| Kubernetes | لا manifests/Helm |
| Prometheus/Grafana stack | لا إعداد سحب/لوحات |
| CDN / WAF / DDoS | خارج المستودع (دليل Cloudflare فقط) |
| Maps/Geolocation | لا كود |
| Social Login | لا كود |
| Accounting/ERP | لا كود |
| Training | لا مواد تدريب |

---

## 10. التكاملات الخارجية المطلوبة

| التكامل | الحالة في الكود | ما يلزم للتفعيل |
| --- | --- | --- |
| Payment Providers | 5 محوّلات (`manual` ديمو، `open-checkout`, `flouci`, `clictopay`, `sandbox`) + تحقق قدرات | عقود تجارية، مفاتيح، webhooks عامة، شهادة TLS، اختبار sandbox حقيقي |
| Shipping | ❌ | مزوّد/اتفاقية + واجهة أسعار وتتبع + عنوان في الطلب |
| KYC/Identity | 🟨 تحقق مستندات داخلي (`verification`) | مزوّد هوية (وثائق/حيوية) + التزام بيانات |
| Tax/E-Invoicing | 🟨 سجل قواعد + قرارات | اعتماد رسمي للنظام التونسي + إصدار فعلي |
| Email | ✅ smtp/log | نطاق + SPF/DKIM/DMARC + مزوّد |
| SMS | ✅ http/log | حساب مزوّد + قوالب معتمدة |
| Push | ❌ | FCM/APNs + شهادات |
| Maps | ❌ | مزوّد خرائط + عنوان جغرافي |
| Social Login | ❌ | تطبيقات OAuth لدى المزوّدين |
| Accounting/ERP | ❌ | تكامل/تصدير |

---

## 11. الفجوات الأمنية

| # | الفجوة | الدليل | الشدة |
| --- | --- | --- | --- |
| S1 | RLS غير مُطبَّق → العزل بالكود فقط | `db/rls/market_isolation.sql:3` | High |
| S2 | `0052` غير مُطبَّق → لا منع تعديل/حذف سجلات التدقيق على مستوى DB | `db/migrations/0052_*.sql` | High |
| S3 | لا تشفير أعمدة عند الراحة (PII: هاتف، عنوان، مستندات) | لا `pgcrypto` ولا أعمدة مشفّرة | High |
| S4 | لا إدارة أسرار مركزية (Vault/KMS)؛ env + تحقق فقط | `lib/env.ts`, `lib/secret-validation.ts` | Medium |
| S5 | لا مفاتيح API للشركاء → لا مصادقة آلة-إلى-آلة | لا `api_keys` | Medium |
| S6 | ثغرات dev (2 critical: vitest/tinypool) | `npm audit` | Medium |
| S7 | لا WAF/CDN مفعّل في المستودع | `deploy/nginx/*` + دليل Cloudflare | Medium |
| S8 | لا تحديد معدل موزّع في الإنتاج افتراضياً | `RATE_LIMIT_STORE=memory` افتراضي | Medium |

**ما هو قوي فعلاً**: رؤوس الأمان + CSP محصّن + CSRF + WCDC + MFA + رموز استرداد مملّحة + سلسلة هاش للتدقيق + منع أسرار placeholder + `/metrics` محمي اختيارياً.

---

## 12. الفجوات التشغيلية

| # | الفجوة | الأثر |
| --- | --- | --- |
| O1 | لا بيئة staging/production قائمة | لا يمكن إثبات أي سلوك إنتاجي |
| O2 | لا Kubernetes/Helm (والمخطط يطلبها اختيارياً) | نشر يدوي/حاويات مفردة |
| O3 | لا حزمة مراقبة (Prometheus/Grafana/Loki) | لا لوحات ولا تنبيهات خارجية |
| O4 | لا PITR/WAL ولا نسخ خارج الموقع | RPO غير مضمون |
| O5 | لا SLA ولا تذاكر دعم | لا مسار شكوى تشغيلي |
| O6 | لا سياسة تحديث/صيانة/إصدارات | خطر ترقيات غير منضبطة |
| O7 | 103 MB حِزم `.bundle` في مجلد العمل | فوضى تشغيلية |
| O8 | 35 فرعاً غير مدموج، 27 commit غير مدفوع | خطر فقدان عمل |

---

## 13. الفجوات القانونية والتجارية

| # | الفجوة | الحالة |
| --- | --- | --- |
| L1 | 9 مسودّات قانونية موجودة (`lib/legal/catalogue.ts`) | مسودّات داخلية، **لا مراجعة محامٍ** |
| L2 | DPA + سياسة خصوصية + شروط | مسودّات فقط |
| L3 | الامتثال الضريبي التونسي | 60 قاعدة: 25 مؤكدة، **34 تحتاج تحققاً**، 1 منتهية |
| L4 | الفاتورة الإلكترونية | غير مفعّلة |
| L5 | KYC/AML | تحقق مستندات داخلي فقط، بلا مزوّد |
| L6 | عقود مزوّدي الدفع | غير موجودة |
| L7 | تسجيل النشاط/الوساطة التجارية في تونس | قرار مالك |
| L8 | حماية المعطيات الشخصية (INPDP) | غير مُثبت |

---

## 14. التعارضات بين المخطط والكود

| # | المخطط | الكود | التقييم |
| --- | --- | --- | --- |
| C1 | Next.js | React + Vite (`packages/web`) | تعارض تقني مقصود — لا أثر وظيفي مباشر |
| C2 | tRPC (Type Safe APIs) | REST + Hono + zod | تعارض نمطي؛ النوعية محققة عبر zod + shared types |
| C3 | Redis Cache | ذاكرة عملية + مخزن rate-limit في Postgres | تعارض بنيوي (لا كاش موزّع) |
| C4 | Kubernetes | Docker Compose فقط | تعارض نشر |
| C5 | Mobile Apps | لا شيء | **غياب كامل** |
| C6 | WebSocket Real-time | لا شيء (لا WS/SSE) | **غياب كامل** |
| C7 | Search Engine | `ILIKE` في Postgres | تعارض وظيفي (جودة بحث) |
| C8 | S3 Object Storage | تخزين محلي | تعارض بنيوي |
| C9 | RLS | عزل بالكود؛ RLS معلَّق | تعارض أمني |
| C10 | Logistics/Support/Digital/Services | غير موجودة | غياب وظيفي |
| C11 | Invoicing PDF/Email/Print | لا توليد | غياب وظيفي |
| C12 | Reviews | جدول معزول | «موجود شكلاً، غائب فعلاً» |
| C13 | OAuth/Social Login | TOTP فقط | غياب |
| C14 | Payment via External Providers | محوّلات جاهزة بلا اعتماد | تطابق معماري، تعطّل تشغيلي |

**عناصر في الكود ليست في المخطط** (إضافات مشروعة): `rfq` (طلب عروض B2B)، `comparison`, `directory`, `customer-library`, `market-entry`, `market-economics`, `revenue`, `payouts`, `settlements`, `reconciliation`, `privacy`, `wcdc`, `seo`, `entities`, `companies`, `legal`, `observability`.

---

## 15. قائمة الأعمال المتبقية

القائمة الكاملة (41 مهمة، بمعايير إنجاز واختبارات مطلوبة) في: **`WASIT-MASTER-ARCHITECTURE-GAP-REGISTER-AR.md`**.
ملخص التوزيع:

| الأولوية | العدد | أمثلة |
| --- | --- | --- |
| P0 (مانع إطلاق) | 9 | عنوان تسليم + لوجستيات، فاتورة طلب، تطبيق RLS، تطبيق 0052، تشفير PII، دفع حقيقي، بيئة staging، نسخ خارج الموقع، إغلاق ثغرات dev |
| P1 (قبل التشغيل التجاري) | 12 | تقييمات، كوبونات، Push، تفضيلات، دعم/تذاكر، SLA، KYC مزوّد، فاتورة إلكترونية، API keys، OpenAPI، دليل مستخدم، dunning |
| P2 (توسّع) | 12 | Digital Products، Services، Search engine، Redis، S3، WebSocket، Grafana، K8s، ERP، Maps، Social login، Mobile |
| P3 (تحسين) | 8 | تصدير تقارير، تنبؤات، فلاتر متقدمة، dunning، تنظيف الحِزم، دمج الفروع، تدريب، تصحيح التوثيق |

---

## 16. الأولويات المقترحة

1. **إثبات القدرة على البيع فعلياً في تونس**: عنوان تسليم + شحن/تتبع + فاتورة طلب + دفع حقيقي.
2. **إغلاق المخاطر الأمنية**: RLS + 0052 + تشفير PII + مفاتيح شركاء.
3. **تشغيلية**: staging حقيقي + مراقبة + نسخ خارج الموقع + SLA.
4. **امتثال**: مراجعة قانونية + KYC + فاتورة إلكترونية + تحقق القواعد الضريبية الـ34.
5. **اكتمال المنتج**: تقييمات، كوبونات، دعم، Push.

---

## 17. تقييم جاهزية المنصة للإطلاق في تونس

| المحور | التقييم | الأساس |
| --- | --- | --- |
| A. Architectural Compliance | **~55%** | بنية نظيفة ووحدات صارمة، لكن بدائل تقنية عن المخطط (Vite/REST/بلا Redis/K8s) |
| B. Functional Completeness | **42% مكتمل** (44/105) · 6/16 وحدة كاملة | لا لوجستيات/دعم/رقمي/خدمات |
| C. Integration Completeness | **~20%** | محوّلات دفع بلا اعتماد؛ صفر تكامل شحن/KYC/ERP |
| D. Test Evidence | **قوي داخل المستودع، صفر تنفيذ هنا** | 3,336 حالة + 46 E2E؛ لم تُشغَّل لعدم وجود PostgreSQL |
| E. Production Readiness | **~25%** | لا بيئة قائمة، RLS/0052 معلّقان، لا مراقبة مركزية، لا PITR |
| F. External & Legal Readiness | **~15%** | مسودّات قانونية، لا عقود، 34 قاعدة ضريبية غير محققة |

**الحكم على إطلاق تونس**: **غير جاهز**. يمكن بيع «رقمي/خدمي» نظرياً، لكن **بيع سلع مادية غير ممكن** بلا عنوان تسليم وشحن، و**لا يمكن تحصيل مبالغ حقيقية** بلا مزوّد مفعّل، و**لا يمكن إصدار فاتورة** بلا محرك فواتير.

---

## 18. المسافة بين المنصة الحالية والمخطط النهائي

| البعد | المسافة |
| --- | --- |
| الوظائف الأساسية للتجارة | متوسطة: ينقص التسليم والفاتورة والمرتجعات |
| الوحدات الكاملة الغائبة | 4 وحدات (لوجستيات، رقمي، خدمات، دعم) |
| البنية التحتية | كبيرة: لا CDN/WAF/K8s/Redis/S3/Search/Realtime |
| التكاملات | كبيرة: صفر تكامل مفعّل |
| الامتثال والتشغيل | كبيرة: لا SLA، لا staging، لا مراجعة قانونية |
| نضج الهندسة الداخلية | **مرتفع** (يفوق كثيراً ما توحي به نسب الاكتمال) |

**الخلاصة**: الفجوة ليست في «جودة البناء» بل في **نطاق البناء** — منصة قوية بُنيت حول نواة وساطة + دفع + ثقة، ولم تُبنَ حول تجارة مادية كاملة ولا حول تشغيل مؤسسي.

---

## 19. توصيات التنفيذ المستقبلية

1. **لا تُوسِّع المخطط الآن**: أغلق مسار «بيع مادي في تونس» أولاً (عنوان → شحن → فاتورة → دفع).
2. **اعتبر RLS + 0052 + تشفير PII شرطاً واحداً غير قابل للتجزئة** قبل أي بيانات عملاء حقيقية.
3. **أوقف العمل على وحدات جديدة** حتى تُدفع الـ27 commit وتُدمج الفروع (خطر فقدان أكبر من خطر التأخير).
4. **وحّد مصدر الحقيقة للتوثيق**: `docs/LAUNCH-READINESS/REGISTER.md` فقط؛ وأصلح الادعاءات المخالفة (`DATABASE_SCHEMA.md:111` عن outbox، `AGENTS.md` عن 408 اختباراً).
5. **لا تعتمد نسبة اكتمال واحدة** في أي عرض للمالك؛ استخدم المحاور الستة أعلاه.
6. **أي عنصر «مكتمل» في هذا التقرير يعني: كود + اختبار داخل المستودع**، لا تشغيلاً إنتاجياً.

---

### ملحق: حالة Git

| | قبل | بعد |
| --- | --- | --- |
| HEAD | `f5a6aac` | `f5a6aac` |
| master | `aa573e7` | `aa573e7` |
| origin/master | `aa573e7` | `aa573e7` |
| شجرة العمل | 0 | 0 |
| commits غير مدفوعة | 27 | 27 |

**لم يُنفَّذ أي push/merge/commit/deploy. لم يُعدَّل أي ملف داخل المستودع.**
