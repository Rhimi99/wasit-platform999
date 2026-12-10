# WASIT — استكمال التحكم بالأسواق
## WASIT-GLOBAL-MARKET-CONTROL-COMPLETION-01

| البند | القيمة |
| --- | --- |
| التاريخ | 2026-12-04 |
| الفرع | `feature/global-market-intelligence-01` |
| HEAD | `86a702e` (فوق `9118a9a` و`ae46d85`) |
| `master` | `aa573e7` — **لم يتغيّر** |
| `origin/master` | `aa573e7` — لا تغيير |
| push / deploy / merge | **لا شيء** (لا upstream للفرع) |
| قاعدة البيانات | **غير متاحة** (`pgdata` غير قابل للقراءة، لا `psql`، لا Docker daemon) |
| نسخة احتياطية | `/workspace/backups/wasit-market-control-20261204T185949Z.bundle` (22 MB, `--all`) |
| migrations / seeds | **لم تُنشأ ولم تُطبَّق** |

---

## 1. ملخص تنفيذي

1. **قرارات المالك D1–D5 مُنفَّذة في الكود**، ما عدا ما يتطلب قاعدة بيانات أو تعاقدًا خارجيًا (موضّح أدناه).
2. **D1**: النشر في سوق `browse` مرفوض دائمًا — أُزيل خيار `allowListingsInBrowse` نهائيًا، فلا يوجد تجاوز حتى بتعديل `policy_config` مباشرة.
3. **D2**: السلة المختلطة مرفوضة بـ`409 MARKET_MIXED_BASKET`، ولا يوجد مسار API بديل (الحسم داخل `createOrder` قبل أي كتابة).
4. **D3**: التكامل مصمّم كبوابة واحدة (`AML_PROVIDER`) تُفعّل عند التعاقد؛ **لا مزوّد وهمي، ولا ادعاء تغطية**. غياب المزوّد = التجارة مغلقة.
5. **D4**: تونس هي السوق المستهدف، والمغرب يبقى `browse` بلا أي تفعيل تلقائي.
6. **D5**: `AdminMarketsPage` مكتملة، طبقة RLS مكتوبة (DDL + مساعدات + سكربتات تحقق)، والاختبارات مكتوبة — لكن **RLS غير مُطبَّق** و**اختبارات DB لم تُشغَّل** (لا قاعدة بيانات).

---

## 2. المعرفة الفعلية للأسواق الـ17

الملف: `WASIT-GLOBAL-MARKET-INTELLIGENCE-01/01-MARKET-MATRIX.md` (جديد، 17 قسمًا).

لكل سوق: الفرصة، القطاعات، المنافسون، الضرائب/الفوترة، الدفع، الامتثال (خصوصية + AML + صرف)، المخاطر، عدد المصادر، والنواقص. مستخرج من قراءة الملفات بندًا بندًا، مع تمييز `NEEDS VERIFICATION`.

| السوق | التصنيف | المصادر | الناقص الحاسم |
| --- | --- | --- | --- |
| TN | B | 9 | PSP، AML، صف ضريبي، بائع موثّق، عقد |
| FR | C | 12 | فوترة 2026-09، DSA/GPSR، VAT |
| DE | C | 11 | لغة ألمانية، GwG، فوترة |
| IT | C | 14 | SdI، لغة، AML |
| ES | C | 13 | VeriFactu، لغة، SEPBLAC |
| GB | C | 13 | مسؤولية VAT ≤£135، FCA/MSB |
| US | D | 11 | 50 نظامًا ضريبيًا، MTL ولاية-بولاية |
| CA | D | 14 | RPAA + FINTRAC + Loi 25 |
| AE | C | 11 | goAML/CBUAE، PDPL، فوترة 2027 |
| SA | C | 8 | MISA، Fatoorah، SABER، رأس مال 30م |
| MA | B | 18 | COD 84%، فوترة غير محسومة، صرف |
| DZ | D | 13 | 51/49، .com.dz، تحصيل |
| EG | D | 13 | clearance، PDPC، عملة |
| TR | C | 12 | MASAK على البائع، 35% بيع عملة |
| CN | D | 13 | سقف ICP 50%، CBEC، PIPL |
| SN | C | 15 | CDP للنقل، محافظ، تحصيل 100% |
| CI | C | 13 | FNE، ARTCI خارج CEDEAO |

**الخلاصة**: صفر أسواق A؛ سوقان B (TN، MA)؛ عشرة C؛ خمسة D. النواقص المشتركة سبعة، ستة منها تعاقدية/قانونية وواحد تقني (RLS).

---

## 3. لوحة الإدارة — مكتملة

**الصفحة**: `packages/web/src/pages/AdminMarketsPage.tsx` — المسار `/admin/markets`، عنصر في الشريط الجانبي.

| العنصر | السلوك |
| --- | --- |
| بطاقات الملخّص | إجمالي/تجارة/جاهز/غير متاح |
| صف لكل سوق | الشيفرة + الاسم + العملة + اللغة |
| شارات | نشط/غير نشط، تجارة/تصفح، جاهز/غير جاهز، افتراضي |
| أسباب المنع | شرائح مترجمة لكل فحص فاشل (`market-missing-<CODE>`) |
| قائمة الفحوص | 7 إلزامية + الكتالوج (اختياري)، ✓/✕ لكل فحص |
| تغيير الوضع | **SUPER_ADMIN فقط**: اختيار الوضع + سبب (≥20) + تأكيد صريح + إرسال |
| رسائل | نجاح، خطأ السيرفر (نص الرفض)، أخطاء تحقق محلية |
| i18n | 38 مفتاحًا × 4 لغات (ar/fr/en/zh) |
| اختبارات | `data-testid` لكل عنصر تفاعلي |

**الحماية على الطرفين**: الواجهة تُخفي الأزرار لغير SUPER_ADMIN، والسيرفر يفرض `requireRole('SUPER_ADMIN')` على `PUT /:code/mode` — إخفاء الواجهة ليس صلاحية.

**الـAPI**: `GET /api/admin/markets` (admin:policies)، `GET /:code`، `PUT /:code/mode` (SUPER_ADMIN + سبب + `confirm: true` + تدقيق `MARKET.TRADE_ENABLED/DISABLED`).

---

## 4. RLS — مكتوبة، غير مُطبَّقة

| المكوّن | الملف | الحالة |
| --- | --- | --- |
| مساعدات النطاق | `src/lib/market-scope.ts` | ✅ منفَّذ (normalize/withMarketScope/assertRowInMarket) |
| سياسات SQL | `src/db/rls/market_isolation.sql` | ✅ مكتوب — **لم يُطبَّق** |
| تطبيق يدوي | `src/scripts/apply-market-rls.ts` | ✅ جاهز، يرفض بدون `APPLY_MARKET_RLS=yes` |
| تحقق | `src/scripts/verify-market-isolation.ts` | ✅ جاهز (قراءة فقط، exit≠0 عند تسريب) |
| اختبارات العزل | `tests/market-isolation.test.ts` | ✅ مكتوبة، مشروطة بـ`MARKET_RLS_APPLIED=1` |

**التصميم**: جدولان من الأوضاع — `compat` (نطاق غير محدد = غير مقيّد، للوظائف الإدارية) و`enforce` (نطاق غير محدد = صفر صفوف). السياسة `app_market_row_visible(country_id)` على 7 جداول: `products`, `suppliers`, `merchants`, `companies`, `policies`, `country_policy_gaps`, `tax_jurisdictions` مع `ENABLE` + `FORCE`.

**لماذا لم يُطبَّق**: التقييد يمنع migrations دون موافقة صريحة، ولا قاعدة بيانات. **لا يُعدّ العزل قائمًا** حتى يُنفَّذ السكربت ويخرج التحقق بـexit 0.

**الحد المعروف**: اليوم العزل المُنفَّذ فعليًا هو على مستوى الخدمة (حسم السوق + حجب النشر + فحص الدفع)، لا على مستوى الصفوف.

---

## 5. نتائج الاختبارات — PASS مقابل NOT RUN

| # | الاختبار | الأداة | النتيجة |
| --- | --- | --- | --- |
| 1 | فحوص منطق السوق والنطاق (32 فحصًا) | `tsx` فعلي | **PASS 32/32** |
| 2 | `tsc --noEmit` (server) | tsc | **PASS 0 أخطاء** |
| 3 | `tsc --noEmit` (web) | tsc | **PASS 0 أخطاء** |
| 4 | `vite build` (web) | vite | **PASS** (135 وحدة، 3.40s) |
| 5 | `tests/market-policy.test.ts` | vitest | **NOT RUN** — لا DB |
| 6 | `tests/market-enforcement.test.ts` (12 حالة) | vitest | **NOT RUN** — لا DB |
| 7 | `tests/market-isolation.test.ts` (7 نقية + 3 DB) | vitest | **NOT RUN** — لا DB |
| 8 | `e2e/admin-markets.spec.ts` (5 حالات) | Playwright | **NOT RUN** — يحتاج خوادم + DB |
| 9 | `verify-market-isolation.ts` | tsx | **NOT RUN** — RLS غير مُطبَّق |
| 10 | مجموعة الانحدار 408 اختبارًا | vitest | **NOT RUN** — لا DB |

**لماذا لا DB**: `pgdata` مملوك لمستخدم آخر وغير قابل للقراءة، لا `psql`/`pg_ctlcluster`، وDocker daemon غير متاح. لم تُعَد القاعدة ولم تُنشأ — التزامًا بالقيد.

---

## 6. تونس

الملف: `WASIT-GLOBAL-MARKET-CONTROL-COMPLETION-01/TN-READINESS.md`.

- **جاهز**: حجب النشر، رفض السلة المختلطة، فحص الدفع، مركز الأسواق، RLS مكتوب.
- **مؤجّل تقنيًا**: تطبيق RLS، تشغيل الاختبارات، إدخال صف ضريبي (يحتاج موافقة seed + مصدرًا رسميًا).
- **تعاقدي**: PSP، تسوية، AML/عقوبات.
- **قانوني**: INPDP، CTAF، el-Fatoora، مجلة الصرف، عقد الوسيط.
- **قرار مالك**: COD.

**الحكم**: TN جاهزة تقنيًا، غير مؤهلة قانونيًا/تعاقديًا. **لم يُفتح أي سوق.**

---

## 7. الملفات المتغيّرة (commit `86a702e`)

**جديد (8)**
- `packages/server/src/lib/market-scope.ts`
- `packages/server/src/db/rls/market_isolation.sql`
- `packages/server/src/scripts/apply-market-rls.ts`
- `packages/server/src/scripts/verify-market-isolation.ts`
- `packages/server/tests/market-enforcement.test.ts`
- `packages/server/tests/market-isolation.test.ts`
- `packages/web/src/pages/AdminMarketsPage.tsx`
- `e2e/admin-markets.spec.ts`

**معدّل (9)**
- `packages/server/src/lib/market-policy.ts` — `isTradeEnabled` يطلب تطابق mode+flag؛ إزالة تجاوز النشر
- `packages/server/src/modules/products/service.ts` — حجب النشر بلا استثناء
- `packages/server/src/modules/admin/market-routes.ts` — إضافة العملة/اللغة
- `packages/server/tests/market-policy.test.ts` — تحديث حالات التجاوز
- `packages/web/src/App.tsx` — مسار `/admin/markets`
- `packages/web/src/components/layouts/AppSidebar.tsx` — عنصر القائمة
- `packages/web/src/lib/api.ts` — `adminMarkets` + `setAdminMarketMode`
- `packages/web/src/lib/i18n.ts` — 38 مفتاحًا × 4 لغات

**المخرجات خارج الريبو**
- `/workspace/reports/WASIT-GLOBAL-MARKET-INTELLIGENCE-01/01-MARKET-MATRIX.md` (جديد)
- `/workspace/reports/WASIT-GLOBAL-MARKET-CONTROL-COMPLETION-01/TN-READINESS.md` (جديد)
- هذا التقرير

---

## 8. ما لم يُنفَّذ (بصراحة)

| البند | السبب | الأثر |
| --- | --- | --- |
| تطبيق RLS على القاعدة | لا DB + منع migrations | العزل الصفّي غير فعّال |
| تشغيل اختبارات vitest | لا DB | سلوك SQL غير مُثبت بالتنفيذ |
| تشغيل e2e | لا خوادم/DB | الصفحة مُثبتة بالبناء فقط |
| صف ضريبي لتونس | منع seed + يحتاج مصدرًا رسميًا | الشرط 3 مفتوح |
| فتح تونس | ممنوع في هذه المرحلة | مقصود |
| مزوّد دفع/AML | تعاقد خارجي | الشروط 4/5/7 مفتوحة |
| واجهة تحرير `policy_config` | خارج النطاق | لا يوجد مسار لتعديل مفاتيح أخرى |

---

## 9. الخطوات التالية

1. توفير DB ثم: `npm test` (10 ملفات/408+) — أول خطر: تغيير `listProducts`.
2. `APPLY_MARKET_RLS=yes npx tsx src/scripts/apply-market-rls.ts` ← `verify-market-isolation.ts` (exit 0).
3. `npx playwright test e2e/admin-markets.spec.ts` ضد `wasit_dev`.
4. إدخال صف ضريبي TN بمصدر رسمي (بعد موافقة صريحة على seed).
5. تعاقد PSP + AML ثم إعادة تقييم الجاهزية عبر `GET /api/admin/markets`.
6. فتح TN عبر المركز بسبب مكتوب — فقط بعد بنود 2–5.

---

## 10. تأكيدات

- ✅ `master` = `aa573e7` قبل العمل وبعده.
- ✅ لا `push`، لا `merge`، لا `deploy`.
- ✅ لا migrations، لا seeds، لا تعديل على `_journal.json`.
- ✅ لا مزوّد دفع/AML وهمي، ولا ادعاء امتثال.
- ✅ لم يُفتح أي سوق، ولم تُنشأ أي حيازة أموال أو محفظة.
- ✅ شجرة العمل نظيفة؛ كل العمل محفوظ في `86a702e` + bundle احتياطي.
