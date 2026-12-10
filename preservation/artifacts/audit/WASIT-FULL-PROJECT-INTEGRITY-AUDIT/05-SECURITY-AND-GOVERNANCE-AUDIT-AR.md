# 05 — تدقيق الأمن والحوكمة

**النطاق:** RBAC · WCDC · Policy Engine · Audit · Kill Switch · عزل المستأجرين · مسارات التجاوز.

---

## 1. RBAC

| البند | القيمة | الدليل |
| --- | --- | --- |
| الأدوار | **10**: CUSTOMER, MERCHANT, SUPPLIER, COMPANY, MARKETER, SUPPORT, RISK, DISPUTE, ADMIN, SUPER_ADMIN | `shared/constants/roles.ts` |
| `OWNER` / `PLATFORM_OWNER` | **غير موجودين** | `grep -rniE "PLATFORM_OWNER\|'OWNER'"` = صفر |
| الصلاحيات | **119** مفتاحاً | `shared/constants/permissions.ts` |
| المصفوفة | صريحة، **بلا وراثة ضمنية** (مبدأ أقل صلاحية) | `shared/constants/rbac.ts:9-12` |
| الأدوار القابلة للاختيار الذاتي | CUSTOMER, MERCHANT, SUPPLIER, COMPANY فقط | `SELF_SELECTABLE_ROLES` — allow-list |
| الأدوار الإدارية | تُمنح خارج النطاق (seed/bootstrap) فقط | تعليق `roles.ts` |
| الفرض | `requireAuth` / `requireRole` / `requirePermission` في الخادم | `middleware/auth.ts` |

**ملاحظة معمارية سليمة:** إخفاء الواجهة لا يُعتبر صلاحية — كل قرار في الخادم.

---

## 2. تغطية الحرّاس على المسارات

| النمط | العدد |
| --- | --- |
| وحدات بحارس على مستوى الوحدة `.use('*', requireAuth…)` | **30** |
| وحدات بحرّاس لكل مسار | 7 (products, suppliers, merchants, companies, entities, subscriptions, customer-library…) |
| وحدات عامة بالتصميم | **4**: `health`, `geo`, `seo`, `comparison` |
| مسارات إدارية | كلها تحت `requireAuth` + `requireRole`/`requirePermission` |

### 2.1 الوحدات العامة — هل هي مقصودة؟

| الوحدة | المحتوى | التقييم |
| --- | --- | --- |
| `health` | فحص صحة/قنوات | ✅ مقصود |
| `geo` | دول/مدن/عملات/لغات | ✅ بيانات مرجعية |
| `seo` | sitemap/robots | ✅ مقصود |
| `comparison` | مقارنة أسعار عامة | ⚠️ **يحتاج تأكيد مالك**: كشف الأسعار للزوار بلا تسجيل |

**لا مسار إداري بلا حارس. لا مسار مالي بلا حارس.**

---

## 3. WCDC (طبقة الدفاع)

| المكوّن | الموقع | الوظيفة |
| --- | --- | --- |
| `wcdcGuard()` | `middleware/` عبر `app.ts:83` | فحص عام لكل طلب |
| `modules/security` (5 ملفات، 2,262 سطراً) | `/api/admin/security` | قواعد، نظرة عامة، حوادث، إجراءات، جلسات معرّضة، استرداد، حظر |
| تفويضات قراءة مؤقتة | `security/delegations.ts` | `createSecurityReadGrant` + حد أقصى للأيام |
| حظر طارئ | `emergencyUnblockLimit()` | سقف + نافذة زمنية |
| استرداد | `/recovery`, `/blocks/:id/revoke` | `SECURITY_RESPOND` |
| تدقيق الرفض | `refusalAuditGate()` | يمنع إغراق سجل التدقيق |

**الحكم:** WCDC ليست اسماً على وحدة فارغة — لها مسارات، صلاحيات، حدود، وتدقيق.

---

## 4. Policy Engine

| البند | القيمة |
| --- | --- |
| الموقع | `lib/policy-engine.ts` |
| الدقة | `COUNTRY` → `GLOBAL` (merge) |
| الاستخدام | الاحتفاظ بالبيانات، التوثيق، النزاعات، الضرائب، العمولة، رسوم الدفع |
| عند غياب سياسة | تسجيل `DECISION_REQUIRED` في `country_policy_gaps` — **لا اختراع قيمة** |
| تعديل السياسة | Admin + Audit (who/what/old/new/when/reason) + bump version |

**لا نسبة مالية في الكود:** العمولة من `commission_policies`، رسوم الدفع من `payment_fee_policies`.

---

## 5. Audit

| البند | القيمة |
| --- | --- |
| الكاتب | `writeAudit(db, ctx, {action, entityType, entityId, before, after, metadata})` |
| السلسلة | `lib/audit-chain.ts` — hash chain بـ`prev_hash` (v1) |
| الحصانة | Migration `0052`: triggers تمنع `UPDATE`/`DELETE`/`TRUNCATE` على `audit_logs` و`audit_log_chain` |
| التحقق | `src/scripts/verify-audit-chain.ts` |
| التغطية | كل تغيير مهم: طلبات، مدفوعات، تسويات، صلاحيات، AI، خصوصية، أمن |

**ملاحظة:** `audit_logs` **محظورة على كل الوكلاء** (ضمن `HARD_DENY_TABLES`) — لا وكيل يقرأ مسار المشغّل.

---

## 6. Kill Switch

| البند | القيمة |
| --- | --- |
| المخزن | `ai_execution_switches` (DB) — يبقى بعد إعادة التشغيل |
| النطاق | عام (`*`) + لكل وكيل |
| السلوك | **fail-closed**: تعذّر القراءة ⇒ منع التنفيذ |
| الطبقة | `kill-switch.ts` واجهة توافق فوق `execution-switch.ts` |
| الأثر | يوقف التنفيذ ولا يغيّر الصلاحيات (مقصود) |

---

## 7. عزل المستأجرين

| المسار | الآلية | التقييم |
| --- | --- | --- |
| ملكية كيان البائع | `resolveOwnedSellerIds` / `resolveOwnedSellerId` | ✅ مع **تكرار** (A1) |
| منتجات البائع | `productScope()` → `inArray(products.sellerId, scope.sellerIds)` | ✅ |
| وسائط/صور | نفس النطاق عبر `pickProduct` | ✅ |
| نزاعات | `isOrderParticipant` + `owned.length===0 ⇒ false` | ✅ |
| رسائل | عضوية الخيط | ✅ |
| وكلاء | `withAgentDataScope` Proxy | ✅ |
| إشعارات | `resolveSellerUserId` للتسليم | ✅ |
| أرشيف/مكتبة | `userId` من الجلسة فقط | ✅ |

**قاعدة موحّدة:** لا معرّف كيان يُقبل من الطلب بلا تحقق ملكية.

---

## 8. الحمايات العرضية

| الحماية | الحالة |
| --- | --- |
| Security headers | ✅ `securityHeaders` |
| CSRF | ✅ `csrfProtection()` |
| Rate limit | ✅ مخزن `memory`/`postgres`، موضوع `user:<id>` أو `ip:<ip>` |
| Staff MFA | ✅ `requireStaffMfa()` على `/api/*` |
| قبول قانوني | ✅ `requireLegalAcceptance()` على `/api/*` |
| MFA login challenge | ✅ جدول `mfa_challenges` (tokenHash، TTL، عدّاد) |
| Demo/sandbox | ✅ محمي برايات؛ `manual` provider مرفوض في production |
| أسرار | ✅ صفر في الكود؛ `.gitignore` شامل |
| كشف التهرب من العمولة | ✅ `scanMessageForFeeEvasion` على كل مسار كتابة رسالة |

---

## 9. النتائج

| # | النتيجة | التصنيف | الأولوية |
| --- | --- | --- | --- |
| S-1 | لا تجاوز RBAC مثبت؛ لا دور OWNER؛ لا مسار إداري مكشوف | CORE | — |
| S-2 | Audit غير قابل للتعديل/الحذف (triggers) + سلسلة تجزئة | CORE | — |
| S-3 | Kill switch fail-closed بمخزن دائم | CORE | — |
| S-4 | `agent-scope.ts` وُسّع بلا تفويض (جدول `product_images`) — أثر منخفض، ضرورة تقنية | RISK | P2 |
| S-5 | `observability.test.ts` +360 سطراً بلا تفويض | RISK (حوكمة) | P2 |
| S-6 | تكرار مساعد الملكية ⇒ خطر انحراف مستقبلي في العزل | RISK | P2 |
| S-7 | `comparison` عام بلا مصادقة — كشف أسعار للزوار | UNVERIFIED (قرار مالك) | P3 |
| S-8 | 5 فروع selftest على origin تحمل fixtures — لا بيانات | ORPHANED | P2 |

---

## 10. الحكم

| السؤال | الجواب |
| --- | --- |
| هل توجد صلاحية تتجاوز التصميم؟ | **لا** |
| هل يوجد مسار يسمح بتجاوز العزل؟ | **لا مثبت** — التكرار A1 خطر مستقبلي لا حالي |
| هل WCDC فعالة؟ | **نعم** — مسارات + حدود + تدقيق |
| هل Audit موثوق؟ | **نعم** — سلسلة + منع تعديل على مستوى DB |
| هل الحوكمة قابلة للتجاوز عبر وكيل؟ | **لا** — جداول محظورة + أدوات قراءة فقط + ميزانية + kill switch |
