# 02 — نموذج الاستحقاقات (O2): الأدلة، الشكل، والمصفوفة

---

## 1. هل O2 ممكن بلا DDL؟ — الدليل

| # | الدليل | الموضع | ماذا يعني |
| --- | --- | --- | --- |
| 1 | `features` عمود `jsonb` قابل للـnull | `db/schema/subscriptions.ts:43` | أي مفتاح يُخزَّن بلا تغيير مخطط |
| 2 | القراءة تحوّل إلى `Record<string, unknown>` | `modules/subscriptions/service.ts:39` | لا مخطط صارم، لا حذف مفاتيح |
| 3 | لا كتابة لـ`subscriptionPlans` في أي module | `grep` على `modules/` → صفر (عدا `setPlanActive`) | لا zod يرفض المفاتيح |
| 4 | `setPlanActive` يغيّر `isActive` فقط | `service.ts:338` | لا مسار آخر يكتب `features` |
| 5 | لا قيد DB على شكل `features` | المخطط | لا check constraint |
| 6 | الإرجاع يمرّر `features` كما هو | `service.ts:39` + `toPlanView` | الواجهة ترى الاستحقاقات |
| 7 | الخطط تُنشأ من seed فقط | `scripts/seed.ts:465-490` | التعديل = بيانات، لا DDL |

### الحكم

> **O2 ممكن فعلياً بلا DDL.** لا حاجة لجدول بديل، ولا لتعديل `subscriptions` schema.
> المطلوب: (أ) تعديل **بيانات** الخطط (فئة G)، (ب) **قارئ** في طبقة التفويض (فئة B).

### التحفظات (لا تُبطل الاستنتاج)

| # | التحفظ | المعالجة |
| --- | --- | --- |
| T1 | `features` قد يكون `null` | deny (قاعدة 2) |
| T2 | `agents` قد يكون غير مصفوفة/مفاتيح مجهولة | تحقق صارم، تجاهل المجهول + تسجيل |
| T3 | لا واجهة إدارة لتعديل الاستحقاقات | تعديل عبر seed/SQL → مخاطرة تشغيلية (P8) |
| T4 | لا سجل تدقيق لتغيير `features` | **فجوة**: يجب تسجيل تغييرات الاستحقاق (P8 أو G-02) |
| T5 | لا قيد يمنع `agents: []` بالخطأ | اختبار + مراجعة بيانات |

---

## 2. شكل البيانات المقترح

```jsonc
// subscription_plans.features
{
  "products": 50,
  "aiCosts": 50,
  "support": "basic",
  "agents": ["sales-agent", "product-agent", "..."]   // ← جديد
}
```

| القاعدة | التفصيل |
| --- | --- |
| النوع | مصفوفة سلاسل من مفاتيح الكتالوج |
| الغياب | = لا استحقاق (لا وراثة، لا fallback) |
| `[]` | لا استحقاق صريح |
| مفاتيح مجهولة | تُتجاهل + تُسجَّل (`unknown_agent_key`) |
| الترتيب | لا قيمة دلالية |
| لا wildcards | ممنوع `*` أو `all` |

**لماذا لا `tier: "A"`؟** لأن القاعدة 4 تفرض «لكل وكيل لكل خطة» صراحةً، والتيار يسمح بإضافة وكيل دون منحه للجميع.

---

## 3. قواعد الـresolver

| # | القاعدة |
| --- | --- |
| R1 | `subscription.status ∈ {ACTIVE, TRIAL}` وإلا deny |
| R2 | `cancelledAt IS NULL` |
| R3 | `endsAt IS NULL OR endsAt > now()` |
| R4 | `plan.isActive = true` |
| R5 | `planTarget` يجب أن يطابق نوع المستأجر/الدور |
| R6 | `features.agents` يحتوي `agentKey` حرفياً |
| R7 | `ai:use` ضرورية وغير كافية |
| R8 | أي خطأ/استثناء → deny (fail-closed) |

**فجوة C11:** `getMySubscription` الحالي (`service.ts:100-118`) **لا يفحص `status` ولا `endsAt`** — يعيد الأحدث غير الملغى. إعادة استخدامه كما هو = منح اشتراك منتهٍ. لذلك:

> **مطلوب دالة قراءة مستقلة** في `authorization/` (`resolveActivePlanEntitlements`) تنفّذ R1–R5 — **بلا تعديل** `subscriptions/service.ts`.

---

## 4. حالة «لا اشتراك» — أكبر فجوة (DEC-01)

**الواقع:** `seed-demo.ts` لا ينشئ أي اشتراك. 4 ملفات اختبار فقط تنشئ اشتراكاً. أي مستخدم جديد بلا خطة.

| الخيار | السلوك | الأثر |
| --- | --- | --- |
| **A. رفض كامل** | لا وكيل بلا خطة | يكسر demo + ~15 ملف اختبار فوراً |
| **B. خطة افتراضية** | استخدام `isDefault` لنفس `planTarget` | CUSTOMER فقط لديه `isDefault`؛ MERCHANT/SUPPLIER/COMPANY بلا افتراضي |
| **C. خطة FREE صريحة لكل نوع مستأجر** | 4 صفوف FREE ببيانات استحقاق | يحتاج بيانات مرجعية + قرار محتوى |
| **D. استحقاق افتراضي في الكود** | ممنوع — يخالف القاعدة 2 | ❌ |

**توصية (ليست قراراً):** C — لأنها الطريقة الوحيدة التي تجعل «الرفض عند الغياب» متوافقاً مع وجود مستخدمين بلا دفع. وتتطلب 4 قرارات محتوى (§6).

---

## 5. مصفوفة الأدوار والمستأجرين

> **تنبيه:** لا يوجد دور `SELLER` في `USER_ROLES`. الأدوار الفعلية: CUSTOMER · MERCHANT · SUPPLIER · COMPANY · MARKETER · SUPPORT · RISK · DISPUTE · ADMIN · SUPER_ADMIN.
> «SELLER» مفهوم مستأجر (MERCHANT | SUPPLIER | COMPANY) لا دور. **لا يُنشأ دور جديد بلا قرار (DEC-07).**

| الدور | نوع المستأجر | `planTarget` المتوقع | ملاحظة |
| --- | --- | --- | --- |
| CUSTOMER | PERSONAL | CUSTOMER | — |
| MERCHANT | MERCHANT entity | MERCHANT | — |
| SUPPLIER | SUPPLIER entity | SUPPLIER | — |
| COMPANY | COMPANY entity + موظفون | COMPANY | المستأجر = الشركة، المستخدم = الموظف |
| MARKETER | تابع لكيان | يتبع كيان صاحب العمل | **يحتاج قرار (DEC-08)** |
| SUPPORT / RISK / DISPUTE | منصة | — | وكلاء بأدوار لا خطط |
| ADMIN / SUPER_ADMIN | منصة | GLOBAL | كل الوكلاء + الداخلي |
| **SELLER** | — | — | ❌ غير موجود |

### 5.1 مصفوفة الأدوار × مجموعات الوكلاء

| الدور | S1 بائع | S2 نمو | S3 متقدم | C1 عميل | I1 داخلي | G1 حكم | D1 تطوير | المصدر |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CUSTOMER | ✗ | ○ | ✗ | ○ | ✗ | ✗ | ✗ | الخطة |
| MERCHANT («SELLER») | ✓ | ○ | ⚠ | ✗ | ✗ | ✗ | ✗ | الخطة |
| SUPPLIER | ✓ | ○ | ✗ | ✗ | ✗ | ✗ | ✗ | الخطة |
| COMPANY | ✓ | ✓ | ⚠ | ✗ | ✗ | ✗ | ✗ | الخطة |
| MARKETER | ✗ | ○ | ○ | ✗ | ✗ | ✗ | ✗ | **DEC-08** |
| SUPPORT | ✗ | ✗ | ✗ | ✓ | ○ (support/dispute) | ✗ | ✗ | **DEC-10** |
| RISK | ✗ | ✗ | ✗ | ✗ | ○ (risk) | ✗ | ✗ | DEC-10 |
| DISPUTE | ✗ | ✗ | ✗ | ✗ | ○ (dispute) | ✗ | ✗ | DEC-10 |
| ADMIN | ✓ | ✓ | ✓ | ✓ | ✓ (بلا تطوير؛ outreach ○) | ✓ | ✗ | **DEC-11** |
| SUPER_ADMIN | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ○ | DEC-11 |

**ملاحظات:**
- الموظفون (SUPPORT/RISK/DISPUTE/ADMIN) **لا يملكون اشتراكاً** ولا `planTarget` — استحقاقهم لا يمكن أن يأتي من `features.agents`.
- لذلك يلزم **مصدر ثانٍ صريح** للاستحقاق المنصّي (قائمة داخلية بالدور)، لا استنتاج من `ai:use`.
- `S3` للبائع يعتمد على `ad:create` (يملكها MERCHANT) وعلى قرار DEC-04.
- لا توجد خلية `✓` لـ`D1` إلا `SUPER_ADMIN` (○ = قرار).

---

## 6. مصفوفة الاستحقاق المقترحة (تحتاج اعتماداً — ليست نافذة)

**المجموعات:**
- **S1 بائع أساسي**: sales · product · supplier · merchant · b2b · operations
- **S2 بائع نمو**: marketing · market-research · customer-intelligence · analytics
- **S3 بائع متقدم**: ads · marketing-video
- **C1 عميل**: support
- **I1 داخلي**: finance · payment-settlement · compliance · risk · outreach-acquisition · dispute-assistant
- **G1 حكم**: wasit-copilot · agent-supervisor
- **D1 تطوير**: development-agent

| الخطة | S1 | S2 | S3 | C1 | I1 | G1 | D1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **CUSTOMER_FREE** | ✗ | ○ | ✗ | ○ | ✗ | ✗ | ✗ |
| **SMALL_MERCHANT** | ✓ | ○ | ⚠ | ✗ | ✗ | ✗ | ✗ |
| **COMPANY** | ✓ | ✓ | ⚠ | ✗ | ✗ | ✗ | ✗ |
| **PRO_MAX** | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| **بلا خطة** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

✓ مقترح للشمول · ○ يحتاج قرار محتوى · ⚠ يحتاج قراراً (تعارض مع `ad:create` في S3) · ✗ ممنوع

> **استثناء CUSTOMER_FREE:** لا يتبع المجموعات — محتواه محدد وكيلاً بوكيل في §7 (F1–F4). لذلك تظهر `product-agent` كـ○ هناك بينما S1 = ✗ للعميل.

### 6.1 لماذا `✗` للداخلي في كل الخطط

`finance-agent` يتطلب `revenue:read`، و`risk-agent` يتطلب `risk:read`، و`dispute-assistant` يتطلب `dispute:read` (وليس `own`) — لا يملكها أي دور تجاري. الاستحقاق لا يتجاوز الصلاحيات، لكن **حتى ذكره** في خطة تجارية يخلق التباساً.

`development-agent` يتطلب `ai:use` فقط لكنه `platformScoped` — **القاعدة 6** تجعله ممنوعاً حتى لو أُدرج بالخطأ. يُضاف حارس ثانٍ: قائمة داخلية ثابتة.

`outreach-acquisition-agent` و`compliance-agent` و`wasit-copilot` و`agent-supervisor`: داخلية بحكم الوظيفة.

---

## 7. CUSTOMER_FREE — وضع صريح

| البند | القيمة |
| --- | --- |
| `aiCosts` | `0` — **لا يُستخدم للاستنتاج** (قاعدة 3) |
| `aiPerDay` | `5` — **حد استهلاك** لا استحقاق |
| `agents` | **فارغة أو محددة صراحةً** — تحتاج قرارك |
| الافتراضي الحالي | `isDefault: true` لـ`CUSTOMER` |

**الخيارات أمامك:**

| الخيار | المحتوى | الأثر |
| --- | --- | --- |
| F1 | `[]` | العميل لا يستخدم أي وكيل — mail support فقط |
| F2 | `["support-agent"]` | دعم أساسي |
| F3 | `["support-agent","market-research-agent"]` | + بحث سوق |
| F4 | `["support-agent","market-research-agent","product-agent"]` | + مقارنة منتجات |

**ملاحظة صلاحية:** `dispute-assistant` غير قابل للعميل تقنياً (`dispute:read` غير ممنوحة). إدراجه = أثر صفري.

---

## 8. قرارات إضافية مطلوبة (لا تُفترض)

| ID | السؤال | لماذا |
| --- | --- | --- |
| **DEC-01** | سلوك «بلا اشتراك» | يكسر demo/15 ملف اختبار إن كان رفضاً |
| **DEC-02** | محتوى CUSTOMER_FREE (F1–F4) | يحدد تجربة العميل كاملة |
| **DEC-03** | خطط MERCHANT/SUPPLIER/COMPANY بلا `isDefault` | مستخدم جديد بلا خطة = مرفوض |
| **DEC-04** | `ads-agent` في SMALL_MERCHANT؟ | MERCHANT يملك `ad:create` اليوم — تغييره سلوك قائم |
| **DEC-05** | `support-agent` للعميل؟ | هل هو وكيل دعم عملاء أم دعم بائعين؟ |
| **DEC-06** | تأكيد قائمة الوكلاء الداخلية | development · copilot · supervisor · outreach · compliance · finance · payment · risk · dispute |
| **DEC-07** | لا دور `SELLER` | تأكيد أن «SELLER» مفهوم لا دور |
| **DEC-08** | MARKETER تابع لأي مستأجر/خطة | لا `planTarget` له |
| **DEC-09** | هل `TRIAL` استحقاق كامل؟ | `subscribe` ينشئ `TRIAL` افتراضياً |
| **DEC-10** | مصدر استحقاق الموظفين (SUPPORT/RISK/DISPUTE) بلا اشتراك | لا `planTarget` لهم — لا يجوز استنتاجه من `ai:use` |
| **DEC-11** | ADMIN/SUPER_ADMIN: كل الوكلاء، ومن يملك `development-agent` | القاعدة 6 تمنعه عن التجار/العملاء فقط |
| **DEC-12** | وكلاء النمو في SMALL_MERCHANT (marketing · market-research) | السلة الحالية تراها أساسية |
| **DEC-13** | وكلاء البيانات في SMALL_MERCHANT (analytics · customer-intelligence) | `analytics:read:own` متوفرة |
| **DEC-15** | `marketing-video-agent` في COMPANY | مكلف + موافقة بشرية |
| **DEC-16** | محتوى استحقاق SUPPORT | 4 وكلاء مرشحون |

---

## 9. أثر على الاختبارات والتشغيل

| البند | العدد | الأثر |
| --- | --- | --- |
| ملفات اختبار تلامس مهام الوكلاء | 15 | تحتاج إسناد خطة/استحقاق صريح |
| اختبارات `sales-agent` | 9 | تتطلب خطة فيها sales |
| اختبارات `marketing-agent` | 8 | تتطلب خطة فيها marketing |
| demo seed | 0 اشتراكات | كل حسابات العرض سترى كتالوجاً فارغاً إن طُبّق الرفض |

**الخلاصة:** بدون DEC-01/DEC-02/DEC-03، لا يمكن تنفيذ AUTH-01 دون كسر العرض والاختبارات.
