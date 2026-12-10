# 03 — تحليل أمني لتغيير `agent-scope.ts`

**الملف:** `packages/server/src/modules/ai/agent-scope.ts` · **mtime:** 2026-12-08 16:54 · **SHA-256:** `d25a4e5ad0b1…`
**الـdiff الكامل:** `evidence/agent-scope.diff` (+5/−4)

---

## 1. الـdiff الدقيق

```diff
@@ -207,10 +207,11 @@ export const AGENT_SCOPE_CONTRACTS: Record<string, AgentScopeContract> = {
     agentKey: 'marketing-video-agent',
     specialization: 'Marketing video planning',
     allowedDomains: ['MARKETPLACE', 'MEDIA', 'B2B'],
-    allowedTables: ['products', 'media_assets', 'suppliers', 'merchants', 'companies'],
+    allowedTables: ['products', 'product_images', 'media_assets', 'suppliers', 'merchants', 'companies'],
     readOnly: true,
```

**التغيير الفعلي:** إضافة اسم جدول واحد (`product_images`) إلى قائمة مسموحة. لا تغيير في `readOnly`، لا في `ownerScoped`، لا في `canDelegate`، لا في `prohibitedDomains`، لا في أي وكيل آخر.

---

## 2. الوكيل والعمليات

| البند | القيمة |
| --- | --- |
| الوكيل | `marketing-video-agent` (وحده) |
| العملية | `read` فقط — `assertTableAccess` يرمي `AgentScopeError` على أي `write` |
| الاستعلام الوحيد | `select url, isPrimary, sortOrder from product_images where product_id = $1` |
| مكان الاستعلام | `lib/media/product-image-source.ts:145-147` عبر `loadProductImages(db, product.id, …)` |
| مسار ثانٍ | `agent-implementations.ts:1099` (وكيل `product-agent` — كان مسموحاً قبل التغيير) |

---

## 3. هل يمكن الوصول إلى بيانات مستخدم آخر؟

### 3.1 مسار الاستدعاء الكامل

```
input.productId
  → pickProduct(db, input.productId, productScope(scope))     // agent-implementations.ts:1069
  → product.id                                                // الصف المسموح فقط
  → loadProductImages(db, product.id, …)                      // 723
  → select … from product_images where product_id = product.id
```

### 3.2 `productScope` (السطور 303–307)

```ts
function productScope(scope: RequesterScope): SQL | undefined {
  if (scope.isStaff) return undefined;                       // staff: كل المنصة — بالتصميم
  if (scope.sellerIds.length === 0) return sql`false`;       // لا كيانات → لا صفوف
  return inArray(products.sellerId, scope.sellerIds);        // كيانات الطالب فقط
}
```

### 3.3 الحكم

| السيناريو | النتيجة |
| --- | --- |
| طالب عادي يمرّر `productId` لمنتج غيره | `pickProduct` يعيد `null` → لا استعلام على `product_images` |
| طالب بلا كيانات بائع | `sql\`false\`` → لا صفوف |
| موظف (`isStaff`) | يرى كل المنتجات — سلوك مقصود وموجود قبل التغيير |
| تمرير `productId` غير موجود | لا استعلام |

**لا يوجد مسار جديد لتجاوز حدود المستأجر.** الجدول يُقرأ دائماً عبر `product_id` مشتق من صف مُصفّى بملكية البائع.

### 3.4 ما لا يمنعه التغيير

`product_images` لا تحمل عمود مستأجر؛ العزل كله مشتق من `products.seller_id`. أي كود مستقبلي يمرّر `productId` بلا `productScope` سيتجاوز العزل — لكن هذا صحيح قبل التغيير أيضاً لأي جدول مسموح.

---

## 4. هل التوسيع مطلوب فعلاً لوظيفة Marketing Video Agent؟

| السؤال | الجواب | الدليل |
| --- | --- | --- |
| هل الوكيل يقرأ `product_images`؟ | **نعم، إلزامياً** | `loadProductImages` يُستدعى بلا شرط عند `render !== false` |
| ماذا يحدث بلا الإذن؟ | `assertTableAccess` يرمي: `Agent "marketing-video-agent" is not permitted to access "product_images"` | `agent-scope.ts:540` |
| هل هناك بديل؟ | لا — الفيديو يجب أن يُظهر صورة المنتج (ثابت `PRODUCT_IMAGE_REQUIRED`) | `agent-implementations.ts:723-737` |
| هل الجدول مسموح لوكيل آخر؟ | **نعم** — `product-agent` (سطر 235) | `allowedTables` هناك تتضمن `product_images` |

**الخلاصة:** التوسيع **ضروري تقنياً** للوظيفة، وليس اختيارياً. لكنه **انحراف عن التفويض** لأنه لم يُعتمد صراحةً.

---

## 5. المخاطر

### 5.1 مخاطر الإبقاء

| # | الخطر | الشدة |
| --- | --- | --- |
| K1 | سطح قراءة أوسع بجدول واحد لوكيل واحد | منخفض |
| K2 | `product_images` قد يحمل `storage_key`/`url` لصور غير منشورة | منخفض (بيانات منتج لا بيانات شخصية) |
| K3 | سابقة: توسيع النطاق بلا تفويض مكتوب | **متوسط (تنظيمي)** |
| K4 | لا اختبار انحدار يثبّت قائمة الجداول (F6 في المراجعة المستقلة) | منخفض |

### 5.2 مخاطر الإرجاع

| # | الخطر | الشدة |
| --- | --- | --- |
| R1 | تعطّل وظيفة الفيديو كلياً (كل render يفشل) | **مرتفع وظيفياً** |
| R2 | فشل اختبارات `p2-video-image-render` و`p2-product-image-source` | متوسط |
| R3 | بقاء `render-image.ts` / `product-image-source.ts` ككود ميت | منخفض |
| R4 | إرجاع الملف وحده يترك بقية تغييرات P2 غير متسقة | متوسط |

### 5.3 مخاطر الحل الثالث (تضييق بدل التوسيع)

بدلاً من منح الجدول كاملاً، يمكن تمرير الصور عبر `media_assets` (المسموح أصلاً) بدل `product_images`. يتطلب تغيير الاستعلام — **لم يُنفَّذ ولا يُنفَّذ هنا**.

---

## 6. الحكم

| البند | النتيجة |
| --- | --- |
| تصنيف التفويض | **UNAUTHORIZED** (لا نص تفويض) |
| تصنيف الأثر الأمني | **منخفض** (لا تجاوز عزل مثبت) |
| الضرورة التقنية | **مؤكدة** |
| القرار | **للمالك** — انظر `10-OWNER-DECISIONS-REQUIRED-AR.md` |

**لم تُمنح صلاحية ولم تُسحب، ولم يُعدَّل الملف.**
