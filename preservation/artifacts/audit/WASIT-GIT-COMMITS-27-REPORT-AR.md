# WASIT — تقرير الـ27 commit غير المدفوعة

> **المهمة**: WASIT-GIT-WORK-PRESERVATION-01 · تدقيق وحفظ فقط (READ-ONLY).
> **المستودع**: `/workspace/project/wasit-platform999`
> **النطاق**: `origin/master..HEAD` = `aa573e7..f5a6aac` · الفرع `feature/wasit-complete-platform-profile-01`
> **التاريخ**: 2026-12-06
> **لم يُعدَّل أي commit، ولم يُنفَّذ push/merge/rebase/reset/cherry-pick.**

---

## 1. المنهجية

- استُخرجت القائمة بـ `git log --reverse origin/master..HEAD`.
- لكل commit: `git show --numstat --format=` للملفات والإضافات/الحذف، و`git diff --name-only` لتصنيف الوحدات.
- فحص الأسرار: مسح **كل سطر مضاف** في الـ27 commit بأنماط (مفاتيح خاصة، AWS، GitHub، OpenAI، Slack، JWT، إسناد `password/secret/token/api_key`، كلمة مرور الديمو المنشورة).
- الاعتماديات: فحص `%p` لكل commit — السلسلة **خطية بالكامل**.

## 2. الإحصاءات الإجمالية

| القياس | القيمة |
| --- | --- |
| عدد الـcommits | **27** |
| النطاق الزمني | 2026-12-03 20:36 → 2026-12-05 21:48 (≈ 49 ساعة) |
| الملفات المتأثرة (فريدة، تراكمي) | **191** |
| الإضافات (صافي `master..HEAD`) | **+36,018** |
| الحذف (صافي `master..HEAD`) | **−39** |
| مجموع الحركة عبر الـ27 commit | **+36,682 / −703** (يشمل ما أُضيف ثم عُدّل داخل السلسلة) |
| commit دمج | **0** |
| بنية التاريخ | **خطية 100%** (كل commit أبوه السابق) |
| أسرار مكتشفة | **0 حقيقية** (سطر اختبار واحد اصطناعي) |
| ملفات ثنائية مضافة | 6 (PDF/DOCX للملفات التعريفية — مقصودة) |

### التوزيع حسب النوع

| النوع | العدد | الـcommits |
| --- | --- | --- |
| `feat` | **13** | 1، 2، 3، 5، 8، 9، 10، 11، 12، 14، 17، 18، 20 |
| `fix` | **3** | 13، 15، 16 |
| `test` | **2** | 4، 19 |
| `chore` | **2** | 6، 7 |
| `docs` | **7** | 21، 22، 23، 24، 25، 26، 27 |

### التوزيع حسب النظام

| النظام | الـcommits | الوزن |
| --- | --- | --- |
| الأسواق العالمية (markets) | 1–4 | 3,285 سطراً |
| محرك الضريبة العالمي (tax-engine) | 5–7 | 4,676 سطراً |
| بوابة دخول السوق (market-entry) | 8، 9، 10، 11 | 6,032 سطراً |
| قياس تونس (tn-pilot) | 12، 13 | 2,048 سطراً |
| البروتوكول التجاري التجريبي (commercial-pilot) | 14–20 | 10,839 سطراً |
| حزمة المالك والقرارات (docs) | 21–25 | 2,166 سطراً |
| الملفات المؤسسية (dossiers) | 26، 27 | 7,636 سطراً |

---

## 3. الجدول التفصيلي (بالترتيب الزمني)

**العمود «يعتمد على»**: رقم الـcommit السابق في السلسلة (كلها خطية). «—» = أول commit فوق `aa573e7`.

| # | SHA | التاريخ | العنوان | ملفات | +/− | الوحدات / الأنظمة | يعتمد على |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `ae46d85070a8c37dd524efde69a438cadd672efb` | 2026-12-03 20:36 | feat(markets): selectable global markets with per-market currency and language | 12 | +722/−21 | `modules/geo`, `web/components` (MarketSwitcher)، `web/lib`، `scripts/seed-global-markets.ts` | — (فوق `aa573e7`) |
| 2 | `9118a9a6c65785072baa13db3a02b7e85b1713a8` | 2026-12-04 18:13 | feat(markets): enforce per-market trade mode and add the market desk | 11 | +888/−29 | `modules/admin` (market-routes, country-routes)، `lib/market-policy.ts`، `lib/env.ts`، `app.ts`، `modules/orders` | 1 |
| 3 | `86a702e24b5ee587a2cb89af0a5391f249c21d59` | 2026-12-04 18:59 | feat(markets): complete the market desk, market scope and enforcement tests | 16 | +1,364/−11 | `lib/market-scope.ts`، `db/rls/market_isolation.sql`، `modules/admin/market-routes`، `products/service`، `e2e/admin-markets.spec.ts` | 2 |
| 4 | `84d6c906cfa66628e9231da21e42faa4ae29e8e7` | 2026-12-04 20:13 | test(market): prove RLS isolation and remove the gate's regressions | 8 | +311/−90 | `tests/{market-isolation,market-enforcement,country-activation,read-cache}`، `scripts/verify-market-isolation.ts` | 3 |
| 5 | `b985f6ca707cefdc401e9000b98bf180d8652d84` | 2026-12-04 21:09 | feat(tax): add the global tax engine for the 17 WASIT markets | 37 | +4,046/−0 | `lib/tax-engine` (30 ملفاً)، `docs/TAX-ENGINE/*` | 4 |
| 6 | `a17eedf6117412362d5e21fc2a869ffc0eefbf46` | 2026-12-04 21:46 | chore(tax): verify the 60 registry rules against official sources | 23 | +390/−145 | `lib/tax-engine/registry/rules/*`، `docs/TAX-ENGINE/SOURCES.md` | 5 |
| 7 | `cf20159e3c67896b5a30380099a05e98d7c04d21` | 2026-12-05 05:14 | chore(tax): verify 16 more rules against official gazettes and tax administrations | 14 | +240/−172 | `lib/tax-engine/registry/rules/*`، `docs/TAX-ENGINE/*` | 6 |
| 8 | `83a7d48ff5054503d9105cf6c8b3bf308fabebba` | 2026-12-05 05:30 | feat(tax): add the tax and market entry gate | 17 | +2,603/−0 | `lib/market-entry/{catalog,engine,governance}`، `modules/market-entry`، `app.ts` | 7 |
| 9 | `1c663eee401c78dfb9bd413cb9f166fbbf6668f2` | 2026-12-05 05:45 | feat(tax): study the VAT treatment of the WASIT commission in 17 markets | 13 | +1,539/−6 | `lib/intermediary-tax/*`، `modules/market-entry`، `web/lib` | 8 |
| 10 | `763e5e15e9869940bd1e46a80716fd409612f30f` | 2026-12-05 06:52 | feat(tax): add the market economic scenario engine | 17 | +1,468/−5 | `lib/market-economics/*`، `modules/market-entry` | 9 |
| 11 | `8fe234d00814779af1c99bc516c8186e3b605572` | 2026-12-05 07:58 | feat(tax): make the economic assumptions editable and show who is liable | 10 | +422/−8 | `lib/market-economics`، `modules/market-entry/{routes,service}`، `web/lib` | 10 |
| 12 | `2d287a26586d8169c91698f9d523dcefb8ff8f69` | 2026-12-05 16:52 | feat(tax): measure Tunisia instead of assuming it | 8 | +1,371/−0 | `lib/tn-pilot/{analysis,evidence,inputs}`، `docs/TAX-ENGINE/TN-MEASURED-PILOT.md` | 11 |
| 13 | `36f2dd7a9bf00c380151ac9673b5c0ff6a24ebdb` | 2026-12-05 17:08 | fix(tax): read the Tunisian code instead of citing it | 10 | +677/−26 | `lib/tn-pilot/*`، `lib/intermediary-tax/profiles.ts`، `tests` | 12 |
| 14 | `39b6ac57bfa21924d8e6a7f17a0cfa824f823574` | 2026-12-05 17:26 | feat(pilot): an instrument that refuses numbers without evidence | 18 | +2,418/−0 | `lib/commercial-pilot/{engine,gate,store}`، `app.ts`، `docs/TN-COMMERCIAL-PILOT.md` | 13 |
| 15 | `81c32a3711ca9d8d8b3186ccb0fa6355174fd80a` | 2026-12-05 17:40 | fix(pilot): four holes found by validating the instrument, and closed | 13 | +937/−62 | `lib/commercial-pilot/{gate,metrics,store}`، `modules/admin`، `tests` | 14 |
| 16 | `062e82bf51963299f03348a18724fe3ededde889` | 2026-12-05 17:55 | fix(pilot): close R1–R4 — idempotency, concurrent writers, roles, cost double-count | 12 | +774/−52 | `lib/commercial-pilot`، `modules/admin`، `tests` | 15 |
| 17 | `026acef97a8ef3597c99ee698b435fc11bd27fa8` | 2026-12-05 18:30 | feat(pilot): Tunisian commercial pilot protocol, rehearsed end to end | 8 | +1,931/−6 | `lib/commercial-pilot/{protocol,scenarios}`، `scripts` | 16 |
| 18 | `8ee6277eeb0301433bc3a16cc6facdbaa2642c1f` | 2026-12-05 19:02 | feat(pilot): admin operations centre over the existing engines | 14 | +3,394/−3 | `lib/commercial-pilot/operations.ts`، `modules/admin`، `web` | 17 |
| 19 | `365e2fc1c284dd80474a53d65ad6adc036e2e312` | 2026-12-05 19:16 | test(pilot-ui): verify the operations centre in a real browser | 6 | +855/−2 | `e2e-ui/pilot-admin-center.spec.ts`، `AdminPilotCenterPage.tsx`، `playwright.ui.config.ts` | 18 |
| 20 | `4b7e42c75954cea9ad6af5368dd073738f71c773` | 2026-12-05 19:40 | feat(pilot): send stable codes beside every server sentence and close the launch-readiness audit | 14 | +530/−40 | `lib/commercial-pilot`، `docs/LAUNCH-READINESS/REGISTER.md`، `e2e-ui`، `AGENTS.md` | 19 |
| 21 | `36c6ad53bdf58be67fec0c32c5613554e9ea8a68` | 2026-12-05 19:50 | docs(owner-pack): turn the launch register into 53 executable owner actions | 7 | +729/−0 | `docs/OWNER-ACTION-PACK/*` (53 إجراءً) | 20 |
| 22 | `f499117b4b7e8522aa899bce2803ba0cde6a7aa2` | 2026-12-05 19:57 | docs(phase-0): record the scope conflict instead of guessing seven actions | 1 | +66/−0 | `docs/OWNER-ACTION-PACK/PHASE-0/CONFLICT-REPORT.md` | 21 |
| 23 | `7b64b3b006e08bcbaef5236c739d9f9549767a4e` | 2026-12-05 20:30 | docs(phase-0): prepare the ten approved owner actions, nothing sent or bought | 12 | +999/−0 | `docs/OWNER-ACTION-PACK/PHASE-0/A-01…C-02` | 22 |
| 24 | `27be2be165ed8af78495b605f2d46aff0a2276ad` | 2026-12-05 20:38 | docs(a03): put the launch-scope decision on evidence instead of intuition | 2 | +252/−1 | `A03-LAUNCH-SCOPE-DECISION-BRIEF.md`، `STATUS-REGISTER.md` | 23 |
| 25 | `b30942e66f2f4d0c048f41ef06b14a09387597bf` | 2026-12-05 20:45 | docs(a03): record the owner's decision - S3, B2B and B2C inside Tunisia | 6 | +120/−24 | `A-03-LAUNCH-SCOPE-OPTIONS.md`، `OWNER-DECISIONS.md` | 24 |
| 26 | `50d4dee3b58933e4128ff522e83d76822f4d8fd7` | 2026-12-05 21:12 | docs(dossier): add the institutional, legal and technical reference dossier | 23 | +4,965/−0 | `docs/INSTITUTIONAL-DOSSIER/*` + PDF/DOCX | 25 |
| 27 | `f5a6aac0d2ebb4ec90d36b03fe1a436c812d842b` | 2026-12-05 21:48 | docs(profile): ship the complete Arabic platform dossier as print-ready PDF and DOCX | 12 | +2,671/−0 | `docs/COMPLETE-PLATFORM-PROFILE/*` + 3×PDF + 3×DOCX | 26 |

---

## 4. تفصيل الوظائف المضافة/المعدَّلة

### 4.1 الأسواق العالمية (1–4)

- **1**: محدد سوق في الواجهة (`MarketSwitcher`)، عملة ولغة لكل سوق، توسيع `geo/service` و`geo/routes`، seed أسواق عالمية.
- **2**: فرض «وضع التجارة» لكل سوق (`lib/market-policy.ts`)، مكتب إداري للأسواق (`admin/market-routes`, `admin/country-routes`)، متغيرات بيئة جديدة.
- **3**: `lib/market-scope.ts` (نطاق السوق في كل استعلام)، سياسة RLS كملف، إكمال مكتب السوق، اختبارات فرض.
- **4**: إثبات عزل RLS، `scripts/verify-market-isolation.ts`، إزالة انحدارات البوابة، إصلاح `read-cache`.

### 4.2 محرك الضريبة (5–7)

- **5**: `lib/tax-engine` كامل: سجل قواعد (17 دولة × ~60 قاعدة)، حاسبة، مدقق، `invoice.ts` لقرارات الفاتورة، `unverifiedRules()`.
- **6–7**: التحقق من القواعد مقابل المصادر الرسمية (60 قاعدة ثم 16 إضافية)، تحديث `SOURCES.md`/`COUNTRY_MATRIX.md`.

### 4.3 بوابة دخول السوق والاقتصاد (8–11)

- **8**: `lib/market-entry/{catalog,engine,governance}` + وحدة `market-entry` + تسجيل في `app.ts`.
- **9**: `lib/intermediary-tax` — معالجة ضريبة القيمة المضافة على عمولة WASIT في 17 سوقاً.
- **10–11**: محرك سيناريوهات اقتصادية للسوق، إتاحة تعديل الافتراضات، إظهار من يتحمل الضريبة، واجهة API.

### 4.4 قياس تونس والبروتوكول التجريبي (12–20)

- **12–13**: `lib/tn-pilot` — قياس تونس بأدلة بدل الافتراض، قراءة النص القانوني التونسي.
- **14–16**: `lib/commercial-pilot` — أداة ترفض الأرقام بلا دليل، سد 4 ثقوب، إغلاق R1–R4 (idempotency، كتّاب متزامنون، أدوار، احتساب تكلفة مزدوج).
- **17**: بروتوكول تجريبي تونسي مُتدرَّب عليه من طرف إلى طرف.
- **18–19**: مركز عمليات إداري فوق المحركات القائمة + تحقق في متصفح حقيقي (`e2e-ui`).
- **20**: أكواد خطأ ثابتة بجانب كل رسالة خادم + إغلاق تدقيق جاهزية الإطلاق.

### 4.5 حزمة المالك والملفات التعريفية (21–27)

- **21**: تحويل سجل الإطلاق إلى **53 إجراءً مالكياً** قابلاً للتنفيذ.
- **22–23**: تسجيل تعارض النطاق، ثم تجهيز **عشرة إجراءات معتمدة** (لم يُرسل أو يُشترى شيء).
- **24–25**: قرار نطاق الإطلاق على أدلة، ثم **تسجيل قرار المالك: S3 + B2B + B2C داخل تونس**.
- **26–27**: ملف مؤسسي/قانوني/تقني مرجعي، ثم الملف الكامل للعرض بصيغة PDF/DOCX جاهزة للطباعة.

---

## 5. الترتيب الزمني (Timeline)

```
2026-12-03 20:36  #1  markets: selectable global markets
2026-12-04 18:13  #2  markets: per-market trade mode + market desk
2026-12-04 18:59  #3  markets: market scope + enforcement tests
2026-12-04 20:13  #4  markets: RLS isolation proof
2026-12-04 21:09  #5  tax: global tax engine (17 markets)
2026-12-04 21:46  #6  tax: verify 60 rules
2026-12-05 05:14  #7  tax: verify 16 more rules
2026-12-05 05:30  #8  tax: market entry gate
2026-12-05 05:45  #9  tax: intermediary commission VAT
2026-12-05 06:52  #10 tax: economic scenario engine
2026-12-05 07:58  #11 tax: editable assumptions + liability
2026-12-05 16:52  #12 tax: measure Tunisia
2026-12-05 17:08  #13 fix: read the Tunisian code
2026-12-05 17:26  #14 pilot: evidence-refusing instrument
2026-12-05 17:40  #15 fix: four holes closed
2026-12-05 17:55  #16 fix: R1–R4 closed
2026-12-05 18:30  #17 pilot: Tunisian pilot protocol
2026-12-05 19:02  #18 pilot: admin operations centre
2026-12-05 19:16  #19 test: pilot UI in a real browser
2026-12-05 19:40  #20 pilot: stable codes + launch-readiness closure
2026-12-05 19:50  #21 docs: 53 owner actions
2026-12-05 19:57  #22 docs: scope conflict recorded
2026-12-05 20:30  #23 docs: ten approved owner actions
2026-12-05 20:38  #24 docs: A03 decision on evidence
2026-12-05 20:45  #25 docs: owner decision recorded (S3, B2B, B2C)
2026-12-05 21:12  #26 docs: institutional dossier
2026-12-05 21:48  #27 docs: complete platform profile (PDF/DOCX)
```

**قراءة التتابع**: بناء تقني كثيف (1–20) ثم تحوّل كامل إلى التوثيق والقرارات (21–27). لا فترة ركود ولا commits «تجريبية» مهدورة داخل السلسلة.

---

## 6. فحص البيانات الحساسة

| النمط | النتائج |
| --- | --- |
| مفاتيح خاصة (`BEGIN … PRIVATE KEY`) | 0 |
| AWS (`AKIA…`) | 0 |
| GitHub tokens (`ghp_/gho_/ghu_/ghs_/ghr_`) | 0 |
| OpenAI (`sk-…`) | 0 |
| Slack (`xox…`) | 0 |
| JWT حرفي | 0 |
| إسناد `password/secret/token/api_key` بقيمة | **1** — `packages/server/tests/pilot-operational-validation.test.ts:266` |
| كلمة مرور الديمو المنشورة (`Passw0rd!2026`) | 0 |
| ملفات `.env` مضافة | 0 |

**تفصيل النتيجة الوحيدة**: السطر `const secret = 'sensitive-looking-value-42';` — **قيمة اختبار اصطناعية** تُستخدم للتحقق من أن رسائل الأخطاء لا تُسرّب محتوى الملف. ليست سراً.

**خلاصة**: الـ27 commit **خالية من الأسرار**. الملفات الثنائية المضافة هي PDF/DOCX لملفات العرض (مقصودة، لا تحتوي بيانات اعتماد).

---

## 7. الاعتماديات بين الـcommits

- **لا توجد commits دمج** (`--merges` = 0).
- السلسلة خطية: `aa573e7 → ae46d85 → 9118a9a → … → f5a6aac`.
- **الأثر**: لا يمكن دفع/دمج commit واحد بمعزل عن سابقيه دون حلّ؛ أي دفع يجب أن يكون **لكامل السلسلة** أو من نقطة تفرّع.
- الاعتماد المنطقي: 5–13 تعتمد على 3 (`market-scope`)؛ 14–20 تعتمد على 5–13 (الضريبة)؛ 21–27 تعتمد على 20 (تدقيق الجاهزية).

---

## 8. ما يجب فعله بهذه الـcommits

| الخيار | الأثر |
| --- | --- |
| **دفع الفرع كما هو** (`git push origin feature/wasit-complete-platform-profile-01`) | يحفظ الـ27 كاملة على GitHub دون لمس `master` — **الأنسب** |
| دمج في `master` | يتطلب مراجعة 191 ملفاً + 36 ألف سطر — قرار مالك |
| إعادة تنظيم (rebase/squash) | **ممنوع** في هذه المهمة، ويُفقد التتبع |

> التفاصيل الكاملة لخطة الرفع في `WASIT-GIT-PRESERVATION-FINAL-REPORT-AR.md` §7.
