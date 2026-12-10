# الفصل 5–8: الوظائف والوحدات

**WASIT BUSINESS GLOBAL** · إصدار 1.0 · 2026-11-20

---

# الفصل 5: وظائف B2C

| # | الوظيفة | ماذا تفعل | الحالة | الدليل |
| --- | --- | --- | --- | --- |
| 1 | تسجيل حساب فردي | إنشاء `CUSTOMER` بدور من قائمة مسموحة فقط | `IMPLEMENTED_AND_TESTED` | `modules/auth/service.ts` · `SELF_SELECTABLE_ROLES` |
| 2 | دخول/جلسة | جلسة موقّعة + كوكي `Secure` + حدّ محاولات | `IMPLEMENTED_AND_TESTED` | `modules/auth` · `middleware/rate-limit.ts` |
| 3 | استعادة كلمة المرور | مسار forgot/reset برمز محدود الصلاحية | `IMPLEMENTED_AND_TESTED` | `modules/auth/routes.ts` |
| 4 | MFA (TOTP) | تسجيل عامل ثانٍ + رموز استرداد | `IMPLEMENTED_AND_TESTED` | `lib/mfa.ts` · `modules/auth/mfa*` |
| 5 | تصفّح الكتالوج | تصنيفات + منتجات + تصفية | `IMPLEMENTED_AND_TESTED` | `modules/products`, `modules/categories` |
| 6 | بحث | بحث موحّد عبر الكيانات | `IMPLEMENTED_AND_TESTED` | `modules/search` |
| 7 | مقارنة أسعار | مقارنة منتجات بفئات | `IMPLEMENTED_AND_TESTED` | `modules/comparison` (`/`, `/categories`) |
| 8 | صفحة منتج | صور/متغيّرات/مخزون/بائع | `IMPLEMENTED_AND_TESTED` | `modules/products`, `modules/media` |
| 9 | سلة وطلب | إنشاء طلب مع حساب العمولة والرسوم | `IMPLEMENTED_AND_TESTED` | `modules/orders/service.ts` |
| 10 | دفع | إنشاء أمر دفع لدى مزوّد | `EXTERNAL_DEPENDENCY` | `modules/payments` — المزوّد `noop` |
| 11 | تتبّع | حالات الطلب + إشعارات | `IMPLEMENTED_AND_TESTED` | `modules/orders`, `modules/notifications` |
| 12 | شكوى/نزاع | فتح نزاع + رسائل + أدلّة | `IMPLEMENTED_AND_TESTED` | `modules/disputes` |
| 13 | بياناتي | تصدير/حذف/موافقات | `IMPLEMENTED_AND_TESTED` | `modules/privacy` |

**ما لا يعمل في B2C اليوم**: الدفع الحقيقي، الاسترجاع المالي الفعلي، ضمان/إرجاع معتمد (غير موجود كسياسة).

---

# الفصل 6: وظائف B2B

| # | الوظيفة | ماذا تفعل | الحالة | الدليل |
| --- | --- | --- | --- | --- |
| 1 | حساب شركة/مورّد/تاجر | كيان تجاري + ممثل قانوني | `IMPLEMENTED_AND_TESTED` | `modules/companies`, `modules/suppliers`, `modules/merchants` |
| 2 | RFQ (طلب عرض سعر) | إنشاء طلب بعناصر ومواصفات | `IMPLEMENTED_AND_TESTED` | `modules/rfq/routes.ts` (`/`) |
| 3 | صندوق العروض | استلام عروض المورّدين | `IMPLEMENTED_AND_TESTED` | `rfq` (`/inbox`) |
| 4 | تقديم عرض/مراجعة | عرض + إصدارات (revisions) | `IMPLEMENTED_AND_TESTED` | `rfq` (`/:id/quotes`, `/:id/quotes/:quoteId/revisions`) |
| 5 | مقارنة العروض | جدول مقارنة | `IMPLEMENTED_AND_TESTED` | `rfq` (`/:id/comparison`) |
| 6 | الخط الزمني | سجل أحداث RFQ | `IMPLEMENTED_AND_TESTED` | `rfq` (`/:id/timeline`) |
| 7 | تفاوض | رسائل مرتبطة بالطلب | `IMPLEMENTED_AND_TESTED` | `modules/messaging` |
| 8 | دليل الكيانات | البحث في المشترين/المورّدين/التجّار | `IMPLEMENTED_AND_TESTED` | `modules/directory` |
| 9 | علاقات الشراكة | ربط مورّد↔تاجر | `IMPLEMENTED_NOT_FULLY_VERIFIED` | `modules/partnership` (docs) |
| 10 | اشتراكات | خطط مدفوعة | `IMPLEMENTED_AND_TESTED` | `modules/subscriptions` |
| 11 | إعلانات | حملات + أحداث | `IMPLEMENTED_NOT_FULLY_VERIFIED` | `modules/ads` |

---

# الفصل 7: إدارة المنتجات والخدمات

| العنصر | التفصيل | الحالة |
| --- | --- | --- |
| المنتج | عنوان، وصف، سعر، عملة، تصنيف، علامة، بائع | `IMPLEMENTED_AND_TESTED` |
| المتغيّرات | مقاسات/ألوان بأسعار ومخزون مستقل | `IMPLEMENTED_AND_TESTED` |
| الوسائط | صور/فيديو مع تحقّق نوع وحجم | `IMPLEMENTED_AND_TESTED` |
| التصنيفات | شجرة تصنيفات | `IMPLEMENTED_AND_TESTED` |
| المخزون | سطر لكل (منتج، متغيّر، بائع) + حركات | `IMPLEMENTED_AND_TESTED` |
| حركات المخزون | حجز/بيع/شراء/تعديل/إرجاع — ذرّية | `IMPLEMENTED_AND_TESTED` |
| البحث/التصفية | بحث نصّي + فلاتر | `IMPLEMENTED_AND_TESTED` |
| المنتجات المحظورة | قائمة ممنوعات (LC-03) | `IMPLEMENTED_AND_TESTED` — `lib/prohibited-goods.ts` |
| الوثائق | مرفقات منتج/كيان | `IMPLEMENTED_AND_TESTED` — `modules/media` |
| SEO | sitemap/robots/structured-data | `IMPLEMENTED_AND_TESTED` — `modules/seo` |

**قاعدة المخزون**: لا تعديل مباشر للكمية؛ كل تغيير يمرّ بـ`applyStockMovement` (ذرّي، يرفض السالب).
المرجع: `lib/inventory-engine.ts`.

---

# الفصل 8: إدارة الطلبات والصفقات

## 8.1 حالات الطلب

```
PENDING ──► CONFIRMED ──► PAID ──► SHIPPED ──► DELIVERED ──► COMPLETED
   │            │           │          │           │
   └─► CANCELLED└─► CANCELLED└──────────┴───────────┴──► DISPUTED ──► RESOLVED
```

| الحالة | المعنى | من يحرّكها |
| --- | --- | --- |
| `PENDING` | طلب أُنشئ، لم يُدفع | المشتري/النظام |
| `CONFIRMED` | قبول البائع | البائع |
| `PAID` | تأكيد دفع من المزوّد | webhook |
| `SHIPPED` / `DELIVERED` | ناقل خارجي | البائع |
| `COMPLETED` | إتمام | النظام/المشتري |
| `CANCELLED` | إلغاء مع تحرير الحجز | الطرفان |
| `DISPUTED` → `RESOLVED` | نزاع وقرار | مركز النزاعات |

> **`PAID` ≠ `SETTLED`**: تأكيد الدفع لا يعني تسوية. التسوية تُكتب فقط من حدث `settlement.confirmed`
> صادر عن مزوّد يعلن قدرة `settlementEvidence` (مرجع: `modules/payments/service.ts`).

## 8.2 عناصر الحوكمة في الطلب

| العنصر | الوصف |
| --- | --- |
| حساب العمولة | من `commission_policies` (4% = 2%+2%) |
| رسوم الدفع | من `payment_fee_policies` |
| سجل الأحداث | `order_events` + `audit_logs` |
| الإشعارات | `modules/notifications` |
| النزاع | `modules/disputes` مع أدلّة ورسائل وقرار |
| الاسترجاع | `refunds` مع توزيع على العناصر (M2.4) |

---

# جرد الوحدات (42)

| # | الوحدة | الوظيفة | الحالة |
| --- | --- | --- | --- |
| 1 | `admin` | لوحة إدارة: إحصاءات/مستخدمون/طلبات/سجل تدقيق | `IMPLEMENTED_AND_TESTED` |
| 2 | `ads` | حملات إعلانية + أحداث (ظهور/نقر/تحويل) + إحصاءات | `IMPLEMENTED_NOT_FULLY_VERIFIED` |
| 3 | `ai` | 20 وكيلاً + مشرف + توجيه نماذج + سقوف تكلفة + مفتاح إيقاف | `IMPLEMENTED_AND_TESTED` |
| 4 | `analytics` | أحداث تحليلية + نظرة عامة | `IMPLEMENTED_AND_TESTED` |
| 5 | `auth` | تسجيل/دخول/جلسات/استعادة كلمة مرور/MFA | `IMPLEMENTED_AND_TESTED` |
| 6 | `categories` | شجرة التصنيفات | `IMPLEMENTED_AND_TESTED` |
| 7 | `companies` | كيانات الشركات وممثلوها | `IMPLEMENTED_AND_TESTED` |
| 8 | `comparison` | مقارنة أسعار المنتجات | `IMPLEMENTED_AND_TESTED` |
| 9 | `customer-library` | مكتبة المشتري (قوائم/مفضّلات) | `IMPLEMENTED_NOT_FULLY_VERIFIED` |
| 10 | `directory` | دليل المشترين/المورّدين/التجّار | `IMPLEMENTED_AND_TESTED` |
| 11 | `disputes` | نزاعات + رسائل + أدلّة + قرار إداري | `IMPLEMENTED_AND_TESTED` |
| 12 | `entities` | كيان المستخدم الحالي (مورد/تاجر/شركة) | `IMPLEMENTED_AND_TESTED` |
| 13 | `finance` | لوحة مالية إدارية | `IMPLEMENTED_NOT_FULLY_VERIFIED` |
| 14 | `geo` | دول/مدن/عملات/لغات/أسعار صرف | `IMPLEMENTED_AND_TESTED` |
| 15 | `health` | فحص صحة + قنوات التكامل | `IMPLEMENTED_AND_TESTED` |
| 16 | `inventory` | مخزون وحركات ذرّية | `IMPLEMENTED_AND_TESTED` |
| 17 | `legal` | 9 وثائق قانونية + قبول الشروط | `IMPLEMENTED_AND_TESTED` |
| 18 | `market-entry` | تقييم دخول سوق + قرارات دخول | `IMPLEMENTED_AND_TESTED` |
| 19 | `media` | رفع/تقديم الوسائط مع تحقّق النوع | `IMPLEMENTED_AND_TESTED` |
| 20 | `merchants` | كيانات التجّار | `IMPLEMENTED_AND_TESTED` |
| 21 | `messaging` | رسائل/خيوط + كشف التهرّب من العمولة | `IMPLEMENTED_AND_TESTED` |
| 22 | `notifications` | إشعارات داخلية | `IMPLEMENTED_AND_TESTED` |
| 23 | `observability` | تتبّع/مقاييس/سجلات/تنبيهات | `IMPLEMENTED_AND_TESTED` |
| 24 | `orders` | طلبات + عمولة + حالات + أحداث | `IMPLEMENTED_AND_TESTED` |
| 25 | `payments` | مزوّدو دفع + webhooks + تأكيد الدفع | `CONFIGURED_NOT_ACTIVATED` |
| 26 | `payouts` | أوامر الصرف للمزوّد | `CONFIGURED_NOT_ACTIVATED` |
| 27 | `privacy` | موافقات/تصدير/حذف بسياسة احتفاظ | `IMPLEMENTED_AND_TESTED` |
| 28 | `products` | منتجات/متغيّرات/صور | `IMPLEMENTED_AND_TESTED` |
| 29 | `reconciliation` | مطابقة مالية (ledger ↔ مزوّد) | `IMPLEMENTED_NOT_FULLY_VERIFIED` |
| 30 | `revenue` | P&L + سيناريوهات إيراد | `IMPLEMENTED_AND_TESTED` |
| 31 | `rfq` | طلبات عروض + عروض + مقارنة + خط زمني | `IMPLEMENTED_AND_TESTED` |
| 32 | `risk` | ملفات مخاطر + أحداث | `IMPLEMENTED_AND_TESTED` |
| 33 | `search` | بحث موحّد | `IMPLEMENTED_AND_TESTED` |
| 34 | `security` | WCDC: كشف/استجابة/تفويض/حظر | `IMPLEMENTED_AND_TESTED` |
| 35 | `seo` | sitemap/robots/structured-data | `IMPLEMENTED_AND_TESTED` |
| 36 | `settlements` | تسويات: تأكيد التسوية من دليل المزوّد | `IMPLEMENTED_AND_TESTED` |
| 37 | `staff` | إدارة الموظفين والأدوار | `IMPLEMENTED_AND_TESTED` |
| 38 | `subscriptions` | خطط اشتراك + اشتراك/ترقية/إلغاء | `IMPLEMENTED_AND_TESTED` |
| 39 | `suppliers` | كيانات المورّدين | `IMPLEMENTED_AND_TESTED` |
| 40 | `tax` | محرّك الضرائب + قواعد + تصنيفات | `IMPLEMENTED_AND_TESTED` |
| 41 | `trust` | درجة ثقة تفسيرية 0..100 | `IMPLEMENTED_AND_TESTED` |
| 42 | `verification` | مستويات تحقّق + طلبات + مراجعة | `IMPLEMENTED_AND_TESTED` |

> **ملاحظة على الاختبارات**: `IMPLEMENTED_AND_TESTED` تعني **وجود ملف اختبار** في `packages/server/tests`
> يغطّي المسار. لم تُشغَّل الاختبارات في هذه المهمة (تتطلّب قاعدة بيانات؛ التشغيل ممنوع في نطاق التوثيق).
> عدد ملفات الاختبار: **189**.
