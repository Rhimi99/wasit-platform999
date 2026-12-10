# 04 — قائمة الاختبارات التكاملية المنتظرة

**الحزمة:** `packages/server` · **التاريخ:** 2026-12-09

| التصنيف | العدد |
| --- | --- |
| ملفات اختبار كلية | **240** |
| تعمل **بلا قاعدة** (مُثبتة في PHASE 2: 72 ناجح · 1 متخطّى · 1086 حالة) | **73** |
| **تحتاج قاعدة بيانات** (هذا التقرير) | **167** |
| حالات `it/test` داخل ملفات القاعدة (عدّ نصّي، `it.each` يتوسّع) | **≈ 2493** |

---

## 1. المجموعات ذات الأولوية (التي طلبها المالك)

| المجموعة | الملفات | ملاحظة |
| --- | --- | --- |
| **الضرائب** | `tax-engine.test.ts` (P1، **26 حالة قائمة + 3 حالات الجسر الجديدة**) | الحالات الثلاث تثبت `PROVIDER_MANAGED` و`DECISION_REQUIRED` + `providerReason` وفوز السياسة على السجل |
| **Tool Gateway** | `r2-tool-gateway.test.ts` · `ai-gateway-enforcement-01.test.ts` · `ai-killswitch-fleet-01.test.ts` | بوابة أدوات واحدة + مفتاح إيقاف واحد |
| **RBAC / العزل** | `perm01a-staff-desk-access` · `perm01c-rbac-cleanup` · `rbac02-staff-management` · `sec04b-entity-read-access` · `unit/agent-scope-enforcement` · `a2-agent-scope` · `ai-agent-data-scope` · `ai-platform-scope` · `ai-support-scope` | تُثبت أن الصلاحية تُفرض في الخادم لا في الواجهة |
| **WCDC** | `wcdc-01` · `wcdc-02-delegation` · `wcdc-06-review-followups` · `wcdc-10-delegation-cap` · `wcdc-hardening` · `wcdc-emergency-unblock-hardening` · `wcdc-f08-recovery-ui` | + النسخة النقية `wcdc-01-rules` (13/13) نجحت في PHASE 2 |
| **المسار المالي** | `money-path-invariants` · `payments` · `settlement-ledger` · `payout-provider` · `m22/m23/m24-*` · `refund-*` · `manual-payment-completion*` | `Payment ≠ Settlement` مُثبت هنا |
| **الويب** | 11 ملفاً · **122/122** | شُغّلت فعلاً في PHASE 2 (لا تحتاج قاعدة) |

## 2. التوزيع الكامل (167 ملفاً، تجميع بالاسم)

> التجميع آلي بالاسم — قد يقع ملف في غير مجموعته الدقيقة؛ القائمة نفسها دقيقة.

| المجموعة | العدد | الملفات |
| --- | --- | --- |
| AI / الوكلاء | 52 | `a2-agent-scope` · `a3-agent-metrics` · `admin-ai` · `afc09-ai-providers` · `afc10-ai-spend` · `agent-video-download` · `agent-video-retention` · `ai-agent-data-scope` · `ai-agent-merge-01` · `ai-arch-align-copilot` · `ai-core` · `ai-dispute-assistant` · `ai-first-04` · `ai-gateway-enforcement-01` · `ai-killswitch-fleet-01` · `ai-llm-01` · `ai-maintenance-rootcause` · `ai-mem01-agent-memory` · `ai-met01-agent-metrics` · `ai-platform-scope` · `ai-provider-routing` · `ai-rate-limit-01` · `ai-rate-limit-hardening-01` · `ai-reg01-agent-layer` · `ai-spend-guard` · `ai-sup02-escalations` · `ai-support-scope` · `ai-video-agent` · `ai01-agent-scheduling` · `ai018-scheduler-request-ownership` · `ai021-agent-runs` · `ai022-planning` · `ai023-dispatch` · `ai0231-reliability` · `ai0232-concurrency` · `ai0232-fencing` · `ai024-supervisor-routes` · `ai024-supervisor` · `ai029-agent-registry-seeding` · `ai029-agent-registry-seeding-unit` · `ai029-migration-key-unique` · `ai02p0-approval-guard` · `lc04-dispute-rails` · `mail` · `phase14-agents` · `phase15-ads-ai` · `r2-tool-gateway` · `unit/agent-metrics` · `unit/agent-run-budget-runtime` · `unit/agent-run-context-wiring` · `unit/agent-scope-enforcement` · `unit/ai-reg01-agent-layer` |
| متنوّع | 27 | `a1-kill-switch` · `ads` · `analytics` · `copilot-01` · `customer-library` · `fee-evasion` · `finance-routes` · `lc01-legal-framework` · `lc011-legal-consent-gate` · `lc03-enforcement` · `lc03-prohibited-goods` · `m25-tx-seller-attribution` · `market-enforcement` · `market-isolation` · `marketing-video` · `obs-operations` · `p2-1-heartbeat-emitter` · `persistence-invariants` · `pr02-entities-desk` · `price-comparison` · `read-cache` · `sandbox-provider` · `seo` · `sms` · `unit-economics` · `unit/executor-action-gate` · `vertical-slice` |
| المال | 19 | `lc04-refund-external-proof` · `m22-t1-payout-schema` · `m22-t2-suborder-payout` · `m23-t2-suborder-settlement` · `m24-t21..t24` · `manual-payment-completion` · `manual-payment-completion-guard` · `money-path-invariants` · `order-commission-rate-fields` · `order-confirmation-payment-guard` · `payment-fee-policy` · `payment-methods` · `payments` · `payout-provider` · `revenue` · `settlement-ledger` |
| الهوية/الأمن | 15 | `account-lockout` · `cors` · `csrf` · `demo-auto-login` · `demo-email-verification` · `mfa-login-challenge` · `perm01a-staff-desk-access` · `perm01c-rbac-cleanup` · `privacy-retention-policy` · `privacy-retention-sweep` · `rbac02-staff-management` · `security-privacy` · `staff-mfa-enforcement` · `staff-mfa-login` · `unit/account-lockout-flow` |
| العمليات | 14 | `admin-access` · `gm-access-01/02/04/05` · `gm-dashboard-01` · `messaging` · `obs01-webhook-recovery` · `observability` · `p6-p7-dispute-webhook` · `pr10-notification-preferences` · `rate-limit` · `sec0114-rate-limit-resource` · `super-admin-bootstrap` |
| الطلبات/المخزون | 8 | `b2b01d-award-order` · `cart01-multi-product-cart` · `inventory` · `m2-multi-seller-order` · `m21-cancel-inventory` · `order-buyer-identity` · `perm01b-inventory-product-permissions` · `unit/order-mixed-seller-guard` |
| الكاتالوج/الكيانات | 8 | `directory` · `entity-profile` · `media-quarantine` · `p2-product-image-source` · `pr02-categories-desk` · `product-images` · `product-suspension` · `sec04b-entity-read-access` |
| WCDC | 7 | `wcdc-01` · `wcdc-02-delegation` · `wcdc-06-review-followups` · `wcdc-10-delegation-cap` · `wcdc-emergency-unblock-hardening` · `wcdc-f08-recovery-ui` · `wcdc-hardening` |
| النزاعات/الثقة | 5 | `afc08-dispute-assistant-automation` · `disputes` · `edge-trusted-proxy` · `lc04-dispute-enforcement` · `verification-trust` |
| الجغرافيا/العملات | 5 | `country-activation` · `dispute-country-policy` · `geo` · `p5-currency-scoping` · `reporting-currency` |
| B2B/RFQ | 4 | `b2b01-rfq-isolation` · `b2b01b-rfq-lifecycle` · `b2b01c-comparison-expiry` · `b2b01e-journey` |
| الاشتراكات | 2 | `subscriptions` · `subscriptions-collection` |
| الضرائب | 1 | `tax-engine` (+3 حالات الجسر) |

## 3. اعتماد على أدوات خارجية (يؤثر في النتيجة المتوقعة)

| الأداة | الحالة الآن | الأثر |
| --- | --- | --- |
| `ffmpeg` (ffmpeg-static) | **غير مثبّت** (`npm run media:setup` يثبّته) | `marketing-video.test.ts:162` **يفشل** بلا الأداة: `expect(rendererAvailable).toBe(true)` |
| `ffmpeg` + libass + خطوط | غير مثبّت | اختبارات الفيديو التي تستخدم `skipIf` **تتخطّى** لا تفشل |
| `piper` + الأصوات | غير مثبّت | `voice-piper-integration` **يتخطّى** (7) |
| `argon2` (native) | مثبّت (مُستخدم في PHASE 2) | لازم للمصادقة |

**الخلاصة:** إن أُريد «حزمة خضراء بالكامل» يجب تثبيت `npm run media:setup` قبل التشغيل؛ وإلا فالفشل
المتوقّع محصور في `marketing-video` (وهو فشل مقصود ومعلن في الاختبار نفسه).

## 4. ما ليس في هذه القائمة

- **E2E (Playwright)**: `e2e/*.spec.ts` — يحتاج خادمين + متصفح + `wasit_dev`، خارج بوابة قاعدة الاختبار.
- **`watchdog`**: 16 ملفاً / 115 حالة — شُغّلت فعلاً في PHASE 2، لا تحتاج قاعدة.
