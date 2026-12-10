# WASIT — سجل المصادر القانونية والتقنية

**الوثيقة المرافقة**: `WASIT-COMPLETE-PLATFORM-PROFILE-AR` · إصدار **1.0** · تاريخ الإعداد: **2026-11-20**

## كيف يُقرأ هذا السجل

| الحقل | المعنى |
| --- | --- |
| **درجة الثقة** | عالية = نصّ معروف ومستقرّ · متوسطة = نصّ معروف لكن التفاصيل تحتاج تأكيداً · منخفضة = إشارة غير مؤكَّدة |
| **حالة الوصول** | `FETCHED` = فُتح من بيئة الإعداد · `DNS_UNRESOLVED` = لم يُحلّ الاسم من هذه البيئة · `NOT_PUBLIC` = غير منشور |
| **الحالة** | `VERIFIED` / `SOURCE_NOT_VERIFIED` |

> **إفصاح مهم**: بيئة إعداد هذه الوثيقة لا تُحلّ أسماء بعض النطاقات الرسمية (نتيجة قيود شبكة داخلية، وليست
> دليلاً على غياب الموقع). لذلك تظهر بعض الروابط بحالة `DNS_UNRESOLVED`: الرابط صحيح كمرجع، لكن **لم يُفتح
> ولم يُقرأ نصّه** — ولذلك وُسم المرجع `SOURCE_NOT_VERIFIED` ولم يُبنَ عليه أي التزام.

---

## 1. النصوص القانونية التونسية

| # | النص | الموضوع | الرابط الرسمي | الوصول | الثقة | الحالة |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | القانون عدد 83 لسنة 2000 (التجارة الإلكترونية) | التجارة الإلكترونية والتوقيع | https://www.jort.gov.tn/ | `DNS_UNRESOLVED` | عالية | `SOURCE_NOT_VERIFIED` (النصّ لم يُقرأ هنا) |
| L2 | القانون الأساسي عدد 63 لسنة 2004 (حماية المعطيات الشخصية) | حماية المعطيات | https://www.inpdp.nat.tn/ | `DNS_UNRESOLVED` | عالية | `SOURCE_NOT_VERIFIED` |
| L3 | القانون عدد 48 لسنة 2016 (البنوك ومؤسسات الدفع) | نشاط الدفع | https://www.bct.gov.tn/ | `FETCHED` | عالية | `VERIFIED` (بوابة BCT متاحة) |
| L4 | القانون عدد 51 لسنة 2005 (تحويل الأموال) | التحويل | https://www.bct.gov.tn/ | `FETCHED` | متوسطة | `SOURCE_NOT_VERIFIED` |
| L5 | المرسوم عدد 17 لسنة 2023 (السلامة السيبرنية) | الأمن السيبرني | https://www.legislation-securite.tn/ | `DNS_UNRESOLVED` | عالية | `SOURCE_NOT_VERIFIED` |
| L6 | القانون عدد 117 لسنة 1992 (حماية المستهلك) | المستهلك | https://www.commerce.gov.tn/ | `FETCHED` | عالية | `VERIFIED` (بوابة الوزارة متاحة) |
| L7 | قانون المالية 2026 (الفوترة الإلكترونية) | الفوترة | https://www.dgi.gov.tn/ | `DNS_UNRESOLVED` | متوسطة | `SOURCE_NOT_VERIFIED` |
| L8 | منشور BCT عدد 2026-10 (الدفع عبر الهاتف) | الدفع | https://www.bct.gov.tn/ | `FETCHED` (البوابة) · النصّ `NOT_PUBLIC` | منخفضة | `SOURCE_NOT_VERIFIED` |
| L9 | القانون عدد 44 لسنة 2018 | غير مؤكَّد | https://www.jort.gov.tn/ | `DNS_UNRESOLVED` | منخفضة | `SOURCE_NOT_VERIFIED` |
| L10 | مجلة الشركات التجارية | الشكل القانوني | https://www.jort.gov.tn/ | `DNS_UNRESOLVED` | عالية | `SOURCE_NOT_VERIFIED` |
| L11 | مجلة الحقوق والإجراءات الجبائية | الالتزامات الجبائية | https://www.dgi.gov.tn/ | `DNS_UNRESOLVED` | عالية | `SOURCE_NOT_VERIFIED` |

### 1.1 ما يجب فعله بخصوص هذه الجدول

| الخطوة | من |
| --- | --- |
| تنزيل النصّ الرسمي (PDF) من JORT وحفظه في `docs/sources/` | محامٍ |
| مقارنة الفصول المذكورة في الوثيقة بالنصّ | محامٍ |
| تحويل `SOURCE_NOT_VERIFIED` إلى `VERIFIED` بعد القراءة | فريق التوثيق |
| تحديث الإصدار إلى 1.1 | فريق التوثيق |

---

## 2. الجهات الرسمية

| # | الجهة | الاختصاص | الرابط | الوصول |
| --- | --- | --- | --- | --- |
| A1 | البنك المركزي التونسي (BCT) | الدفع/التسوية/العملة | https://www.bct.gov.tn/ | `FETCHED` |
| A2 | الهيئة الوطنية لحماية المعطيات (INPDP) | المعطيات الشخصية | https://www.inpdp.nat.tn/ | `DNS_UNRESOLVED` |
| A3 | الهيئة الوطنية للسلامة السيبرنية (ANCS) | الأمن السيبرني | https://www.ancs.tn/ | `FETCHED` |
| A4 | المديرية العامة للضرائب (DGI) | الجباية/الفوترة | https://www.dgi.gov.tn/ | `DNS_UNRESOLVED` |
| A5 | وزارة التجارة | حماية المستهلك | https://www.commerce.gov.tn/ | `FETCHED` |
| A6 | المركز الوطني للتكنولوجيات (ANCE سابقاً) | التجارة الإلكترونية | https://www.ance.tn/ | `DNS_UNRESOLVED` |
| A7 | وكالة النهوض بالصناعة (APII) | تأسيس | https://www.apii.nat.tn/ | `DNS_UNRESOLVED` |
| A8 | الصندوق الوطني للضمان الاجتماعي (CNSS) | اجتماعي | https://www.cnss.tn/ | لم يُختبر |

**ملاحظة**: لا يعني `FETCHED` أن الجهة «وافقت» أو «أقرّت» شيئاً — فقط أن بوابتها متاحة.

---

## 3. المصادر التقنية الداخلية (قابلة للتحقّق داخل المستودع)

| # | المصدر | ما يُثبته |
| --- | --- | --- |
| T1 | `packages/server/src/modules/` | 42 وحدة |
| T2 | `packages/server/src/db/schema/` | 125 جدولاً (`pgTable(`) |
| T3 | `packages/server/src/db/migrations/` | 53 ترحيلاً |
| T4 | `packages/server/tests/` | 189 ملف اختبار |
| T5 | `packages/web/src/pages/` | 55 صفحة |
| T6 | `packages/shared/src/constants/roles.ts` | 10 أدوار |
| T7 | `packages/shared/src/constants/permissions.ts` | 119 صلاحية |
| T8 | `packages/server/src/scripts/seed.ts:230-232` | العمولة 4% = 2% + 2% |
| T9 | `packages/server/src/lib/market-policy.ts:33-34` | `mode: browse`, `tradeEnabled: false` |
| T10 | `packages/server/src/lib/tax-engine/registry/rules/tn.ts` | 4 قواعد، 0 `ACTIVE` |
| T11 | `packages/server/src/lib/legal/catalogue.ts` | 9 وثائق، كلها `LEGAL_REVIEW_REQUIRED` |
| T12 | `packages/server/src/lib/wcdc/types.ts` | 18 قاعدة كشف + 8 إجراءات + 5 محظورات |
| T13 | `packages/server/src/modules/ai/catalogue.ts` | 20 وكيلاً + مشرف (`agentCount()` = 21) |
| T14 | `packages/server/src/lib/payments/providers.ts` | `noop`/`manual` + قدرات المزوّدين |
| T15 | `packages/server/src/middleware/security-headers.ts` | رؤوس الأمان |
| T16 | `packages/server/src/middleware/csrf.ts` | حماية CSRF |
| T17 | `packages/server/src/lib/net/client-ip.ts` | ثقة البروكسي |
| T18 | `deploy/nginx.conf` + `deploy/nginx/wasit-real-ip.conf` | الحافة |
| T19 | `scripts/backup-db.sh` · `scripts/restore-db.sh` | النسخ/الاستعادة |
| T20 | `docs/DEPLOYMENT.md` | النشر والمتغيّرات |
| T21 | `docs/EDGE-02_TRUSTED_PROXY_AND_CF_LAB.md` | مختبر الحافة |
| T22 | `docs/OWNER-ACTION-PACK/PHASE-0/OWNER-DECISIONS.md` | قرار `OD-01` |

---

## 4. المراجع التقنية العامة (معايير، لا نصوص قانونية)

| # | المرجع | الاستخدام |
| --- | --- | --- |
| R1 | RFC 6238 (TOTP) | رموز MFA |
| R2 | RFC 6265 (Cookies) | الجلسات |
| R3 | W3C Trace Context | `traceparent` |
| R4 | OWASP ASVS (مرجعي) | قائمة تحقّق أمني — **لم يُدَّع الالتزام** |
| R5 | Prometheus exposition format | `/metrics` |
| R6 | OpenAPI 3.1 | مخطَّط (`PLANNED`) |

> الإشارة إلى معيار ليست ادّعاء مطابقة. لا شهادة، لا تدقيق، لا اعتماد.

---

## 5. ما لم يُتحقَّق — قائمة صريحة

| # | البند | السبب | الأثر على الوثيقة |
| --- | --- | --- | --- |
| U1 | نصّ منشور BCT 2026-10 | غير منشور علنياً | كل ما يتعلق به `SOURCE_NOT_VERIFIED` |
| U2 | الفصل 44 من قانون مالية 2018 | لم يُقرأ | حُذف الاستناد إليه |
| U3 | شروط TEIF التفصيلية | تحتاج DGI | `OFFICIAL_CONFIRMATION_REQUIRED` |
| U4 | متطلبات INPDP العملية | تحتاج مراسلة | `OFFICIAL_CONFIRMATION_REQUIRED` |
| U5 | تصنيف العمولة جبائياً | يحتاج رأياً | `TAX_ADVICE_REQUIRED` |
| U6 | حدود التعامل مع مزوّد الدفع | يحتاج BCT | `OFFICIAL_CONFIRMATION_REQUIRED` |
| U7 | التزامات ANCS للمنصات | يحتاج تأكيداً | `OFFICIAL_CONFIRMATION_REQUIRED` |
| U8 | مواعيد سريان بعض النصوص | تحتاج JORT | `SOURCE_NOT_VERIFIED` |

---

## 6. قواعد تحديث السجل

1. كل مرجع جديد يحتاج: رابطاً + تاريخ اطّلاع + درجة ثقة + ما استُخلص منه.
2. لا يُرقّى مرجع إلى `VERIFIED` بلا نصّ محفوظ في `docs/sources/`.
3. كل ردّ رسمي (بريد/خطاب) يُحفظ ويُشار إليه برقم.
4. عند تغيير نصّ قانوني: إصدار جديد للوثيقة + قسم «ما تغيّر».
5. لا يُحذف مرجع قديم — يُوسم `SUPERSEDED`.
