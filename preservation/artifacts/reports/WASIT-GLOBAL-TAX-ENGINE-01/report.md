# WASIT — تقرير WASIT-GLOBAL-TAX-ENGINE-01

**النظام الضريبي العالمي للدول الـ17 — محرك + دراسة + اختبارات**

- **التاريخ:** 2026-11-20
- **الفرع:** `feature/global-tax-engine-01`
- **Commit التسليم:** `b985f6c`
- **التقرير:** `/workspace/reports/WASIT-GLOBAL-TAX-ENGINE-01/report.md`

---

## 1. SHA قبل العمل وبعده

| البند | القيمة |
| --- | --- |
| SHA قبل العمل (HEAD) | `84d6c906cfa66628e9231da21e42faa4ae29e8e7` |
| SHA بعد العمل (HEAD) | `b985f6ca707cefdc401e9000b98bf180d8652d84` |
| SHA الأساس (base) | `84d6c90` |
| عدد الملفات المضافة | 37 ملفاً · 4046 سطراً |

تم التحقق قبل البدء من: المسار `/workspace/project/wasit-platform999`، الفرع، HEAD = `84d6c90`، شجرة عمل نظيفة (0 تعديلات)، ووجود أعمال المراحل السابقة (`86a702e`، `9118a9a`، `ae46d85`).

## 2. اسم الفرع

`feature/global-tax-engine-01` — أُنشئ من `84d6c90` (وليس من master)، ولم يُعدَّل أي فرع سابق.

## 3. حالة master و origin/master

| المرجع | SHA | الحالة |
| --- | --- | --- |
| `master` | `aa573e7` | **لم يُلمس** |
| `origin/master` | `aa573e7` | **لم يُلمس** |
| `feature/market-db-validation-01` | `84d6c90` | **لم يُلمس** |
| `feature/global-market-intelligence-01` | `86a702e` | **لم يُلمس** |

لم يُنفَّذ: push · merge · force · إعادة كتابة تاريخ · migrations · seeds · تعديل قاعدة بيانات · تفعيل سوق · أي عملية دفع أو تسوية.

**النسخة الاحتياطية:** `/workspace/backups/wasit-tax-engine-20261204T205658Z.bundle` (22MB، جميع المراجع، `git bundle verify` = "records a complete history").

## 4. الملفات والوحدات التي أُنشئت

### 4.1 الوحدات العشر المطلوبة

| الوحدة | الملف | الوظيفة |
| --- | --- | --- |
| Country Tax Registry | `registry/index.ts` + `registry/rules/*.ts` | 17 ملفاً مستقلاً، ملف لكل دولة |
| Official Tax Sources Registry | `types.ts` (`TaxSourceCitation`) | مصدر + مادة + رابط + تاريخ نشر + تاريخ تحقق + درجة يقين، على كل قاعدة |
| Tax Rules Engine | `rules-engine.ts` | اختيار القاعدة، الأولوية، تواريخ السريان، كشف التعارض |
| Tax Responsibility Resolver | `responsibility.ts` | التزام كل طرف + بوابة موافقة المالك |
| Tax Calculation Engine | `calculation.ts` | حساب، تقريب HALF_UP، شمول/استثناء، عملات، منع الازدواج |
| Tax Invoice Rules | `invoice.ts` | متطلبات الفاتورة، الفوترة الإلكترونية، Mentions |
| Tax Compliance Validator | `compliance.ts` | منع إتمام المعاملة عند أي غياب/تعارض/انتهاء |
| Tax Audit Trail | `audit.ts` | سلسلة hash متصلة + Snapshot مجمّد للقاعدة |
| Tax Rule Versioning | `versioning.ts` | دورة حياة صارمة، إصدار جديد DRAFT دائماً |
| Tax Reporting | `reporting.ts` | جاهزية كل سوق + الثغرات الحاجزة |

### 4.2 ملفات مساندة

- `types.ts` — العقود (7 حالات، 5 أنواع معاملات، 5 أطراف).
- `integration.ts` — جسر إلى طبقة P1 الحالية (`lib/tax.ts`) + إثبات فصل العمولة عن الضريبة.
- `index.ts` — السطح العام.
- `src/scripts/tax-engine-report.ts` — تقرير جاهزية (قراءة فقط).
- `tests/global-tax-engine.test.ts` — 55 اختباراً.
- `docs/TAX-ENGINE/{README,SOURCES,DECISIONS,COUNTRY_MATRIX}.md`.

## 5. جدول الدول الـ17 ومصادرها الرسمية

| # | الدولة | السلطة الضريبية | المصدر | حالة المصدر |
| --- | --- | --- | --- | --- |
| 1 | تونس TN | Direction Générale des Impôts | impots.finances.gov.tn | لم تُسترجع الصفحة |
| 2 | فرنسا FR | DGFiP | impots.gouv.fr — Fiscalité des entreprises | **مؤكد رسمياً** |
| 3 | ألمانيا DE | BMF / Landesfinanzämter | bundesfinanzministerium.de | لم تُسترجع الصفحة |
| 4 | إيطاليا IT | Agenzia delle Entrate | agenziaentrate.gov.it | لم تُسترجع الصفحة |
| 5 | إسبانيا ES | Agencia Tributaria | sede.agenciatributaria.gob.es — Tipos impositivos de IVA | **مؤكد رسمياً** |
| 6 | المملكة المتحدة GB | HMRC | gov.uk/vat-rates | **مؤكد رسمياً** |
| 7 | الولايات المتحدة US | IRS + State DORs | irs.gov | لا نسبة وطنية أصلاً |
| 8 | كندا CA | CRA | canada.ca/en/revenue-agency | لم تُسترجع الصفحة |
| 9 | الإمارات AE | Federal Tax Authority | tax.gov.ae | لم تُسترجع الصفحة |
| 10 | السعودية SA | ZATCA | zatca.gov.sa | لم تُسترجع الصفحة |
| 11 | المغرب MA | DGI | tax.gov.ma | لم تُسترجع الصفحة |
| 12 | الجزائر DZ | DGI | mfdgi.gov.dz | لم تُسترجع الصفحة |
| 13 | مصر EG | Egyptian Tax Authority | eta.gov.eg | لم تُسترجع الصفحة |
| 14 | تركيا TR | GİB | gib.gov.tr | لم تُسترجع الصفحة |
| 15 | الصين CN | State Taxation Administration | chinatax.gov.cn | لم تُسترجع الصفحة |
| 16 | السنغال SN | DGID | impotsetdomaines.gouv.sn | لم تُسترجع الصفحة |
| 17 | ساحل العاج CI | DGI | dgi.gouv.ci + tresor.gouv.ci | **مؤكد رسمياً** (قاعدة عمولة المنصة) |

## 6. القواعد التي تم التحقق منها والقواعد التي تحتاج مراجعة

| التصنيف | العدد | التفصيل |
| --- | --- | --- |
| **VERIFIED** (مصدر رسمي مسترجع) | **11** | FR: 20/10/5.5/2.1 · ES: 21/10/4 · GB: 20/5/0 · CI: 18% على عمولة المنصة |
| **NEEDS_VERIFICATION** | **49** | كل النسب الأخرى في 13 سوقاً — مسجّلة كدراسة، **غير قابلة للحساب** |
| **APPROVED** | **0** | لم يُعتمد شيء |
| **ACTIVE** | **0** | **لا قاعدة مفعّلة** |
| **إجمالي القواعد** | **60** | موزعة على 17 ملف دولة |

## 7. القواعد التي لم يتم اعتمادها

**جميع القواعد الستين** غير معتمدة. هذا مقصود وليس نقصاً في التنفيذ:

- `VERIFIED` = «تم التحقق من الاستشهاد».
- `APPROVED`/`ACTIVE` = «WASIT تعتمد هذا الموقف الضريبي في معاملة حقيقية» — قرار مالك/قانوني.
- المحرك **لا يملك أي مسار** يرقّي قاعدة إلى `ACTIVE` تلقائياً (مُختبر: `canTransition('VERIFIED','ACTIVE') === false`).

## 8. نتائج الاختبارات

| الاختبار | النتيجة |
| --- | --- |
| `tests/global-tax-engine.test.ts` | **PASS — 55/55** |
| `npx tsc --noEmit` (server) | **PASS — 0 أخطاء** |
| اختبارات قاعدة البيانات | **NOT RUN** — لم تُشغَّل عمداً (المحرك نقي، والمهمة تمنع تغيير قاعدة البيانات) |
| E2E | **NOT RUN** — لا مسار HTTP جديد في هذه المرحلة |

### التغطية مقابل المتطلبات الإلزامية (13 بنداً)

| المطلوب | الاختبار | النتيجة |
| --- | --- | --- |
| الدول الـ17 | مطابقة القائمة حرفياً + وجود ملف/سلطة/قاعدة لكل دولة | PASS |
| عادي/مخفض/معفى | FR 20% · FR 5.5% · EG EXEMPT | PASS |
| B2B / B2C | تفضيل قاعدة B2B على العامة | PASS |
| محلي / عبر الحدود | قاعدة محلية لا تجيب سؤال cross-border | PASS |
| مسؤولية كل طرف | بائع ي owed/collects/reports، مشتري بلا filing، reverse charge | PASS |
| انتهاء الصلاحية | `RULE_EXPIRED` + إغلاق `effectiveTo` عند EXPIRED | PASS |
| تعارض المصادر | قاعدتان بنفس التخصيص ⇒ `AMBIGUOUS_RULES` | PASS |
| قواعد مفقودة/غير مؤكدة | `NO_RULE` · `RULE_NOT_VERIFIED` · `RULE_DATE_UNKNOWN` | PASS |
| اختلاف تاريخ المعاملة عن تحديث القاعدة | 2018/2024/2025 تختار القاعدة الصحيحة زمنياً | PASS |
| دقة التقريب والعملات | HALF_UP 4 خانات · inclusive/exclusive · رفض جمع عملتين | PASS |
| منع قاعدة دولة في دولة أخرى | `COUNTRY_MISMATCH` | PASS |
| منع احتساب الضريبة مرتين | `DOUBLE_TAXATION` بالمعرّف وبـ(country/tax/scope) | PASS |
| الفصل التام بين العمولة والضريبة | `commissionBase()` + `assertCommissionIndependent()` + كشف عمولة 4.8% | PASS |

## 9. الثغرات والقيود المعروفة

1. **49 قاعدة بلا مصدر رسمي مسترجع** — الرقم الحقيقي للفجوة، وليس عيباً في المحرك. كل سوق غير قابلة للحساب اليوم.
2. **49 قاعدة بلا تاريخ سريان مثبت** (`effectiveFrom: null`) — المحرك يرفضها حتى في وضع `preview`، لأن تاريخاً مُختلقاً يغيّر أي قاعدة تُطبَّق على طلب قديم.
3. **الولايات المتحدة**: لا نسبة وطنية؛ القاعدة مخزّنة بـ`rate: null` عمداً. تحتاج سجلاً لكل ولاية (51+ نطاقاً).
4. **كندا**: GST فيدرالي فقط؛ HST/QST يحتاجان صفوفاً لكل مقاطعة.
5. **الفوترة الإلكترونية**: 5 أسواق `MANDATORY` (SA, EG, IT, CN, TR) تتطلب مزوّداً معتمداً وشهادات — قرار شراء وتكامل، لا كود.
6. **المحرك غير موصول بالطلبات**: `orders/service.ts` لم يُعدّل. الطبقة P1 (`order_tax_decisions`) تبقى المسار المخزَّن الوحيد.
7. **الاقتطاع الضريبي** غير محسوم في أي سوق (`applies: null`) — يعتمد على إقامة الطرفين والاتفاقيات.
8. **لا تحويل عملات**: المحرك يعلّم `requiresConversion` ولا يحوّل (لا أسعار صرف في النطاق).

## 10. ما يحتاج إلى قرار المالك

| # | القرار | الأثر إن لم يُتخذ |
| --- | --- | --- |
| D1 | من يعتمد قاعدة `VERIFIED → ACTIVE` وبأي مستند | كل الأسواق تبقى `DECISION_REQUIRED` |
| D2 | اعتماد تواريخ سريان موثّقة للقواعد الـ49 | لا حساب حتى في المعاينة |
| D3 | في أي سوق تُحصّل WASIT الضريبة (deemed supplier) | لا مسار تحصيل؛ كل قاعدة من هذا النوع محجوبة بـ`requiresOwnerApproval` |
| D4 | الولايات المتحدة: سجل لكل ولاية أم ترك الضريبة للبائع | معاملات US بلا ضريبة منصة |
| D5 | كندا: HST/QST لكل مقاطعة | ضريبة فيدرالية فقط |
| D6 | الفوترة الإلكترونية: مزوّد معتمد لكل سوق | لا فاتورة مطابقة في 5 أسواق |
| D7 | تسلسل ربط المحرك بالطلبات (معاينة → حساب → تخزين) | المحرك يبقى طبقة قراءة |
| D8 | الاقتطاع على المدفوعات عبر الحدود | مخاطر عدم امتثال على المدفوعات للموردين |

كل قرار موثّق في `docs/TAX-ENGINE/DECISIONS.md`.

## 11. مسار التقرير والنسخة الاحتياطية

- **التقرير:** `/workspace/reports/WASIT-GLOBAL-TAX-ENGINE-01/report.md`
- **النسخة الاحتياطية:** `/workspace/backups/wasit-tax-engine-20261204T205658Z.bundle`
- **التوثيق داخل المستودع:** `docs/TAX-ENGINE/` (README · SOURCES · DECISIONS · COUNTRY_MATRIX)
- **تقرير الجاهزية القابل لإعادة التوليد:** `npx tsx src/scripts/tax-engine-report.ts`

---

## الفصل الصريح بين مستويات الإنجاز

| المستوى | الحالة |
| --- | --- |
| دراسة قانونية موثقة | ✅ 17 ملفاً، 60 قاعدة، مع سلطة كل سوق ووصف نظام الفوترة والجمارك والاقتطاع |
| قواعد ضريبية تم التحقق منها | ⚠️ **11 من 60** فقط (FR, ES, GB, CI) بمصدر رسمي مسترجع |
| محرك برمجي تم اختباره | ✅ 10 وحدات، 55/55 اختباراً، tsc = 0 |
| قواعد تمت الموافقة عليها | ❌ **صفر** — قرار مالك |
| قواعد مفعّلة فعلياً | ❌ **صفر** — لا `ACTIVE`، ولا مسار يفعلها تلقائياً |

**لم تُعتبر المهمة مكتملة لمجرد وجود الملفات:** المحرك مُثبت بالاختبار، لكن لا سوق واحدة قابلة للحساب فعلياً، وهذا موثق في تقرير الجاهزية لكل دولة على حدة.
