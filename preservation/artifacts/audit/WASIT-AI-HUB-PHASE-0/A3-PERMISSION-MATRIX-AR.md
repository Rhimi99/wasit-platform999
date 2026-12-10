# A3 — مصفوفة الصلاحيات: المستخدمون × الوكلاء

**مفتاح الرموز:** ✅ مسموح · ⛔ ممنوع · 👁 عرض فقط (بلا تنفيذ) · ⚠️ مسموح حالياً بالكود لكنه غير مقصود

> **مهم:** الجدول (1) هو **المقترح**. الجدول (2) هو **الواقع اليوم**. الفرق بينهما هو عمل P8.

---

## 1. المصفوفة المقترحة — الرؤية وفتح المحادثة

| الوكيل | CUSTOMER | MERCHANT | SUPPLIER | COMPANY | MARKETER | SUPPORT | RISK | DISPUTE | ADMIN | SUPER_ADMIN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sales | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| marketing | ⛔ | ✅ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| ads | ⛔ | ✅ | ⛔ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| product | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| support | ⛔ | ✅ | ✅ | ✅ | ⛔ | ✅ | ⛔ | ⛔ | ✅ | ✅ |
| analytics | ⛔ | ✅ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| market-research | ⛔ | ✅ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| b2b | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| risk | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ⛔ | ✅ | ✅ |
| dispute | ✅ | ✅ | ✅ | ✅ | ⛔ | ✅ | ⛔ | ✅ | ✅ | ✅ |
| development | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| marketing-video | ⛔ | ✅ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| finance | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| payment-settlement | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| compliance | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| supplier | ⛔ | ⛔ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| merchant | ⛔ | ✅ | ⛔ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| customer-intelligence | ⛔ | ✅ | ⛔ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| operations | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| outreach | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| **copilot** | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| **supervisor** | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ✅ |

**ملاحظات:**
- `CUSTOMER` يرى `dispute` فقط (لأنه طرف في نزاع).
- `development` و`finance` و`payment-settlement` و`operations` و`outreach` إدارية حصراً.
- `supervisor` لـSUPER_ADMIN فقط (أعلى من ADMIN).

---

## 2. الواقع اليوم — ما يحدث فعلاً

| البند | الواقع | الأثر |
| --- | --- | --- |
| `GET /api/ai/agents` | يعيد **21** لأي حامل `ai:use` | كل الأدوار ترى كل الوكلاء |
| `ai:use` | ممنوح لـ10/10 أدوار | لا تصفية بالدور |
| `marketing-agent` | `permissionsRequired: ['ai:use']` | CUSTOMER يستطيع إنشاء مهمة ⚠️ |
| `sales-agent` | `['ai:use']` | CUSTOMER يستطيع ⚠️ |
| `product-agent` | `['ai:use']` | CUSTOMER يستطيع ⚠️ |
| `ads-agent` | `['ai:use','ad:create']` | MERCHANT/MARKETER/ADMIN فقط ✅ |
| `analytics-agent` | `['ai:use','analytics:read:own']` | الأدوار التجارية ✅ |
| `risk-agent` | `['risk:read']` | RISK/ADMIN ✅ |
| `dispute-assistant` | `['dispute:read']` | DISPUTE/SUPPORT/ADMIN ✅ |
| `finance-agent` | `['ai:use','revenue:read']` | ADMIN ✅ |
| `compliance-agent` | `['ai:use','order:read']` | الأدوار التي تملك `order:read` (تجارية + إدارية) ⚠️ |
| `outreach` | `['ai:use']` | الكل ⚠️ |
| الوكلاء بنطاق منصة | `platformScoped` | ADMIN فقط ✅ |

---

## 3. التنفيذ: ما يفعله الوكيل فعلياً

| الوكيل | بيانات (عقد النطاق) | أدوات مربوطة/معلنة | موافقة | كتابة |
| --- | --- | --- | --- | --- |
| sales | orders, order_items, products, suppliers, merchants, companies, trust_scores | 5/6 | ✅ | ⛔ |
| marketing | products, categories, media_assets, suppliers, merchants, companies | 4/6 | ⛔ | ⛔ |
| ads | campaigns, ad_events | 3/4 | ✅ | ⛔ |
| product | products, categories, product_variants, product_images, inventory_items, suppliers, merchants, companies | 4/6 | ⛔ | ⛔ |
| support | threads, messages, users | 2/3 | ⛔ | ⛔ |
| analytics | users, products, suppliers, merchants, companies, orders, order_items, daily_kpis | 2/3 | ⛔ | ⛔ |
| market-research | products, categories, orders, suppliers, merchants | 3/5 | ⛔ | ⛔ |
| b2b | suppliers, merchants, companies, products | 2/3 | ✅ | ⛔ |
| risk | risk_profiles, risk_events | 3/4 | ✅ | ⛔ |
| dispute | disputes, dispute_messages, dispute_evidence, dispute_events, dispute_appeals, orders | 3/4 | ✅ | ⛔ |
| development | users, products, orders, campaigns, daily_kpis, agent_tasks, agent_runs, agent_run_steps | 2/3 | ⛔ | ⛔ |
| marketing-video | products, product_images, media_assets, suppliers, merchants, companies | 1/6 | ✅ | ⛔ (ملف فقط) |
| finance | orders, campaigns, ad_events | 2/3 | ⛔ | ⛔ |
| payment-settlement | orders, suppliers, merchants, companies | 2/4 | ✅ | ⛔ |
| compliance | suppliers, merchants, companies, risk_profiles, risk_events, disputes, country_policy_gaps | 1/1 | ✅ | ⛔ |
| supplier | suppliers, merchants, companies, products, trust_scores | 2/4 | ⛔ | ⛔ |
| merchant | merchants, suppliers, companies, products, trust_scores | 2/4 | ⛔ | ⛔ |
| customer-intelligence | orders, order_items, products, suppliers, merchants, companies | 2/3 | ⛔ | ⛔ |
| operations | orders, agent_tasks, agent_runs, inventory_items, messages, suppliers, merchants, companies | 2/4 | ⛔ | ⛔ |
| outreach | countries, categories, products, suppliers, merchants, companies, orders | **0/9** | ✅ | ⛔ |
| supervisor | — (لا Executor) | — | ⛔ | إداري (احتواء) |
| copilot | — (منسّق) | 2 | ⛔ | ⛔ |

**الحقيقة الجامعة:** `readOnly: true` في 20/20 · `canDelegate: false` في 20/20 · لا وكيل يكتب صفاً تجارياً.

---

## 4. أربعة أسئلة لكل خلية (يجب أن تُجاب قبل P8)

| السؤال | أين يُجاب |
| --- | --- |
| من يستطيع رؤية الوكيل؟ | جدول 1 (مقترح) |
| من يستطيع فتح محادثة؟ | جدول 1 + حد معدل |
| ما البيانات التي يقرأها؟ | جدول 3 (موجود) ∩ ملكية المستخدم |
| ما العمليات المسموحة؟ | أدوات + موافقة (موجود) |

---

## 5. قرار مطلوب

الجدول (1) يتطلب إحدى آليتين:
- **(أ)** تعديل `shared/rbac.ts` — يمسّ نظام الصلاحيات العام.
- **(ب)** جدول `agent_visibility` جديد — معزول، قابل للتعديل بلا نشر.

**التوصية: (ب)** — لا نلمس RBAC، ونحفظ مصفوفة العرض كسياسة بيانات.
