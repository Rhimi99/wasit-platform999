# WASIT — جرد جنائي للفروع المحلية الستة

**المعرّف:** `WASIT-LOCAL-BRANCHES-FORENSIC-INVENTORY-01`
**التاريخ:** 2026-12-06 (UTC)
**المستودع:** `/workspace/project/wasit-platform999` (الريموت `Rhimi99/wasit-platform999`)
**النوع:** قراءة فقط — لا كتابة على الريموت، لا تعديل للفروع، لا دمج.

---

## 0) ملخص تنفيذي

| السؤال | الجواب |
| --- | --- |
| هل يوجد عمل محلي غير محفوظ؟ | **نعم — 23 commit فريدة** (تُحتسب 27 إذا حسبنا كل فرع على حدة، لأن 4 منها مكررة بين الفروع) |
| هل أي منها موجود في `master`؟ | **لا** — صفر commit من الـ27 موجود في `master` لا بالـSHA ولا بالـpatch-id (`git cherry` يعطي `+` للجميع) |
| أكبر كتلة عمل | `feature/external-launch-readiness-closure-01` — 20 commit، 135 ملفاً، ‎+26,241/−39 سطراً |
| هل توجد تعارضات محتملة؟ | لا للفروع المبنية على رأس `master` (ELRC/GMI/Gateway = 0 خلف)؛ نعم للفروع القديمة (demo/* = 88 خلف، edge = 4 خلف) |
| هل يوجد تكرار بين الفروع؟ | نعم: `GMI ⊂ ELRC`، و`demo/public-url ⊂ demo/security-03` |
| هل يوجد عمل «مدفوع مسبقاً» لكن برسائل أخرى؟ | نعم: **DEMO-03** موجود في `master` بنفس بصمات الملفات، و**DEMO-02** موجود وظيفياً عبر `a5773e6` و`acb4aa0` |
| هل نُفِّذ أي push/merge/حذف؟ | **لا** — انظر قسم التحقق النهائي |

**اكتشاف جوهري لم يكن في تصوّر المهمة:** الرقم «27» هو مجموع عدّادات الفروع (20+3+2+1+1)، لكن **الفريدة 23 فقط**. الأربعة المكررة هي 3 commits من `feature/global-market-intelligence-01` (موجودة بنفس الـSHA داخل ELRC)، وcommit واحد من `demo/public-url` (موجود داخل `demo/security-03`).

**اكتشاف ثانٍ:** `feature/external-launch-readiness-closure-01` ليس فرعاً واحداً، بل **فرع تكامل** يحتوي بالكامل 15 فرعاً محلياً آخر (كل فروع الضرائب والتجربة التونسية والأسواق). دمجُه لاحقاً يُغني عن دمج تلك الفروع فرداً فرداً.

---

## 1) النطاق والقيود الملتزم بها

الفروع المشمولة: `feature/external-launch-readiness-closure-01`, `feature/global-market-intelligence-01`, `demo/security-03`, `demo/public-url`, `docs/wcdc-edge-01-assessment`, `feat/ai-tool-gateway-enforcement-01`.

القيود التي التزمتُ بها حرفياً:

| # | القيد | الحالة |
| --- | --- | --- |
| 1 | لا `git push` / `force push` | ✅ لم يُنفَّذ أي push |
| 2 | لا تعديل على `master`/`origin/master` | ✅ البصمة نفسها قبل وبعد: `aa573e7` |
| 3 | لا merge/rebase/cherry-pick | ✅ |
| 4 | لا حذف فرع أو commit | ✅ 70 فرعاً قبل و70 بعد بنفس البصمات |
| 5 | لا reset/clean/stash | ✅ |
| 6 | لا تعديل قاعدة بيانات ولا migrations/seeds | ✅ لم يُشغَّل أي أمر DB في هذه المهمة |
| 7 | لا تغيير لملفات المشروع | ✅ لم يُكتب أي ملف داخل المستودع (التقرير والأدلة خارج المستودع) |
| 8 | لا بدء OBS-01 | ✅ |

> **ملاحظة شفافية:** التقرير والأدلة مكتوبة في `/workspace/audit/WASIT-LOCAL-BRANCHES-FORENSIC-INVENTORY-01/` **خارج** شجرة المشروع، التزاماً بالقيد 7. إن أراد المالك نقل التقرير إلى `docs/` فذلك قراره.

---

## 2) المرحلة الأولى — تثبيت الحالة (قبل أي تحليل)

الأوامر: `git rev-parse HEAD|master|origin/master`، `git branch -vv`، `git branch -a -vv`، `git status --porcelain -uall`، `git branch --merged|--no-merged origin/master`.
الأدلة الخام: `evidence/01-state-before.txt`، `evidence/02-branches.txt`.

| البند | القيمة |
| --- | --- |
| HEAD | `d62fe9aa06dd11f838ba54d534646c4154db7c47` |
| الفرع الحالي | `feat/ai-tool-gateway-enforcement-01` |
| `master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |
| `origin/master` | `aa573e702b4ccca9f23283e08c21a08c074e13c0` |
| commits غير مدفوعة على master | **0** |
| عدد الفروع المحلية | **70** |
| عدد مراجع `refs/remotes` | **47** (بما فيها 5 فروع `session-selftest-*` اختبارية) |
| شجرة العمل | نظيفة من التعديلات المتعقَّبة |
| ملفات untracked موجودة مسبقاً | `docs/COMPLETE-PLATFORM-PROFILE/print/brief.html`، `docs/COMPLETE-PLATFORM-PROFILE/print/main.html` (ملفان فقط، لا أكثر) |

### مواضع الفروع الستة بالنسبة إلى `master`

| الفرع | Tip | فريدة | خلف master | merge-base |
| --- | --- | --- | --- | --- |
| `feature/external-launch-readiness-closure-01` | `4b7e42c` | 20 | **0** | `aa573e7` (رأس master) |
| `feature/global-market-intelligence-01` | `86a702e` | 3 | **0** | `aa573e7` |
| `demo/security-03` | `85f0d37` | 2 | 88 | `2780e3f` |
| `demo/public-url` | `9f2d7d9` | 1 | 88 | `2780e3f` |
| `docs/wcdc-edge-01-assessment` | `ba4d10b` | 1 | 4 | `ad2cc00` |
| `feat/ai-tool-gateway-enforcement-01` | `d62fe9a` | 1 | **0** | `aa573e7` |

**المجموع:** 20+3+2+1+1 = **27** (المطلوب)، منها **23 فريدة**.

---

## 3) المرحلة الثانية — تحليل كل فرع مقابل `master` فعلياً

المنهج (لا يعتمد على الأسماء أو الرسائل):

1. `git rev-list --count origin/master..<b>` — العدد الفعلي.
2. `git log origin/master..<b>` — القائمة والرسائل.
3. `git diff --name-status origin/master...<b>` — الملفات (A/M/D) مقابل `merge-base`.
4. **مقارنة البصمات لكل مسار**: `git rev-parse <b>:<path>` مقابل `git rev-parse origin/master:<path>` → `ABSENT` (غير موجود في master) / `SAME` (نفس المحتوى) / `DIFF` (مختلف).
5. `git cherry -v origin/master <b>` — هل يوجد patch مكافئ في master.
6. `git merge-base` + تقاطع ملفات الفرع مع ملفات تغيّرت في master منذ `merge-base` → سطح التعارض.
7. قراءة الكود الحقيقي للأجزاء الحساسة (مسارات المال، RBAC، CSP، السكربتات).

الأدلة الخام: `evidence/branch-*.txt`، `evidence/paths-*.txt`، `evidence/03-overlap.txt`، `evidence/04-deps-migrations-tests.txt`، `evidence/05-conflict-surface.txt`، `evidence/08-elrc-superset.txt`.

---

### 3.1 `feature/external-launch-readiness-closure-01` — 20 commit

**الموضع:** tip `4b7e42c`، **0 خلف master** (merge-base = رأس master). أي أن الفرع مبني على `master` الحالي ⇒ **لا تعارض ممكن**.

**الـcommits (بالترتيب الزمني):**

| # | SHA | الموضوع |
| --- | --- | --- |
| 1 | `ae46d85` | feat(markets): selectable global markets with per-market currency and language |
| 2 | `9118a9a` | feat(markets): enforce per-market trade mode and add the market desk |
| 3 | `86a702e` | feat(markets): complete the market desk, market scope and enforcement tests |
| 4 | `84d6c90` | test(market): prove RLS isolation and remove the gate's regressions |
| 5 | `b985f6c` | feat(tax): add the global tax engine for the 17 WASIT markets |
| 6 | `a17eedf` | chore(tax): verify the 60 registry rules against official sources |
| 7 | `cf20159` | chore(tax): verify 16 more rules against official gazettes and tax administrations |
| 8 | `83a7d48` | feat(tax): add the tax and market entry gate |
| 9 | `1c663ee` | feat(tax): study the VAT treatment of the WASIT commission in 17 markets |
| 10 | `763e5e1` | feat(tax): add the market economic scenario engine |
| 11 | `8fe234d` | feat(tax): make the economic assumptions editable and show who is liable |
| 12 | `2d287a2` | feat(tax): measure Tunisia instead of assuming it |
| 13 | `36f2dd7` | fix(tax): read the Tunisian code instead of citing it |
| 14 | `39b6ac5` | feat(pilot): an instrument that refuses numbers without evidence |
| 15 | `81c32a3` | fix(pilot): four holes found by validating the instrument, and closed |
| 16 | `062e82b` | fix(pilot): close R1–R4 — idempotency, concurrent writers, roles, cost double-count |
| 17 | `026acef` | feat(pilot): Tunisian commercial pilot protocol, rehearsed end to end |
| 18 | `8ee6277` | feat(pilot): admin operations centre over the existing engines |
| 19 | `365e2fc` | test(pilot-ui): verify the operations centre in a real browser |
| 20 | `4b7e42c` | feat(pilot): send stable codes beside every server sentence and close the launch-readiness audit |

**حجم التغيير:** 135 ملفاً، ‎+26,241/−39، منها **110 ملفاً جديداً** و**25 معدلاً** و**0 محذوف**.

**ملخص المحتوى الفعلي (بقراءة الكود لا الرسائل):**

- **محرك ضريبي لـ17 سوقاً**: `src/lib/tax-engine/{registry,rules-engine,calculation,compliance,invoice,reporting,responsibility,versioning,audit}.ts` + `registry/rules/{ae,ca,ci,cn,de,dz,eg,es,fr,gb,it,ma,sa,sn,tn,tr,us}.ts`. القواعد تُصنَّف `VERIFIED`/`NEEDS_VERIFICATION`/`EXPIRED`، و«غير المتحقق لا ينتج بنداً ضريبياً».
- **بوابة دخول السوق**: `src/lib/market-entry/{engine,catalog,governance,journal,types}.ts` + `modules/market-entry/{routes,service}.ts`.
- **سياسة السوق ونطاقه**: `src/lib/market-policy.ts` (452 سطراً) و`market-scope.ts`، و`db/rls/market_isolation.sql` (RLS على مستوى الصفوف).
- **حُرّاس على مسار المال (إضافيون لا استبداليون)**: `orders/service.ts` يستدعي `resolveOrderMarket` ويُثبّت لقطة السوق في `orders.metadata.market`؛ `payments/service.ts` يستدعي `assertMarketTradeEnabled` قبل إنشاء نية الدفع؛ `products/service.ts` يرفض النشر في سوق غير مفتوح. **لم تُمس معادلة العمولة ولا التسوية** (لا `0.02`/`0.04` في الكود).
- **البروتوكول التجاري التونسي**: `src/lib/commercial-pilot/{protocol,engine,gate,metrics,operations,scenarios,store,types}.ts` (~3,800 سطر) + `modules/admin/pilot-routes.ts` (580 سطراً) + `src/lib/tn-pilot/*`.
- **تقوية CSP**: `middleware/security-headers.ts` يضيف `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`.
- **واجهات**: `AdminMarketsPage`, `AdminMarketEntryPage`, `AdminMarketEconomicsPage`, `AdminPilotCenterPage`, `AdminPilotPage`, `MarketSwitcher`, `market-context.tsx`، وi18n ‎+1,300 سطر.
- **أكواد أخطاء جديدة** في `packages/shared`: `MARKET_NOT_FOUND|INACTIVE|BROWSE_ONLY|MIXED_BASKET|UNRESOLVED|READINESS_INCOMPLETE|CONFIG_INVALID`.

**هل التغييرات في master؟** **لا.**
`git cherry -v origin/master ELRC` = 20 سطراً كلها `+`. ومقارنة المسارات: 110 `ABSENT` + 25 `DIFF`، وصفر `SAME`.

**التداخل مع الفروع الأخرى:** يحتوي بالكامل 15 فرعاً محلياً:

```
IN-ELRC  feature/global-tax-engine-01 (b985f6c)
IN-ELRC  feature/intermediary-commission-tax-legal-01 (1c663ee)
IN-ELRC  feature/market-db-validation-01 (84d6c90)
IN-ELRC  feature/market-economic-scenarios-01 (8fe234d)
IN-ELRC  feature/tax-market-entry-gate-01 (83a7d48)
IN-ELRC  feature/tax-official-sources-verification-01 (a17eedf)
IN-ELRC  feature/tax-remaining-51-verification-01 (cf20159)
IN-ELRC  feature/tn-commercial-pilot-protocol-01 (026acef)
IN-ELRC  feature/tn-commercial-pilot-readiness-01 (81c32a3)
IN-ELRC  feature/tn-economic-evidence-closure-01 (36f2dd7)
IN-ELRC  feature/tn-measured-economic-pilot-01 (2d287a2)
IN-ELRC  feature/tn-pilot-admin-operations-01 (8ee6277)
IN-ELRC  feature/tn-pilot-admin-ui-verification-01 (365e2fc)
IN-ELRC  feature/tn-pilot-reliability-closure-01 (062e82b)
IN-ELRC  preview/global-market-activation-01 (ae46d85)
```

**الاعتماديات والمتطلبات:**

| المتطلب | التفصيل |
| --- | --- |
| حزم npm جديدة | **لا شيء** (`package.json`/lockfile غير متغيرين في الفرع) |
| migrations drizzle | **لا شيء** — يوجد SQL خام واحد `src/db/rls/market_isolation.sql` يُطبَّق بسكربت `apply-market-rls.ts` (خطوة تشغيل يدوية) |
| بيانات إلزامية | `seed-global-markets.ts` — بدونه كل سوق بلا `policy_config.market` يُقرأ **browse-only**، فتُرفض المنتجات/الطلبات بـ`MARKET_BROWSE_ONLY` |
| تهيئة اختبارات | الفرع يعدّل `tests/setup.ts` ليفتح TN تجارياً في `wasit_test` فقط (محمي بمسار قاعدة `_test`) |
| متغيرات بيئة | `PILOT_DATA_PATH` لمخزن التجربة (JSON على القرص، `0600`) |

**المخاطر التقنية والأمنية:**

1. **Fail-closed تجاري (خطورة عالية عند النشر):** دمج الفرع دون تشغيل `seed-global-markets` + ضبط `policy_config.market` يجعل المنصة كلها browse-only — تُرفض إنشاءات المنتجات والطلبات والدفع. اختبارات الفرع «تنجح» لأنها تفتح TN صراحةً في `setup.ts`؛ بيئة staging/production لا تفعل ذلك.
2. **CSP `form-action 'self'`:** قد يقطع تحويلات مزوّدي الدفع الذين يستخدمون POST إلى نطاق خارجي. يحتاج تحققاً مع مزوّد الدفع الفعلي قبل النشر.
3. **مخزن التجربة على القرص:** `commercial-pilot/store.ts` يكتب JSON ذرياً (`rename`) مع أقفال داخل العملية — آمن لعقدة واحدة، **غير آمن لتشغيل متعدد النسخ**.
4. **RLS يدوي:** `market_isolation.sql` ليس migration، فقد تُشغَّل البيئة بلا RLS دون أن يلاحظ أحد.
5. **حجم المراجعة:** 26 ألف سطر في دفعة واحدة — مراجعة بشرية كاملة غير واقعية؛ تحتاج مراجعة موجّهة (مسارات المال، RLS، CSP).
6. **`packages/shared` متغير** ⇒ يجب إعادة بناء الحزمة قبل تشغيل الويب.

**الاختبارات المتاحة:** 15 ملف اختبار خادم جديد + `e2e/admin-markets.spec.ts` + `e2e-ui/pilot-admin-center.spec.ts` مع `playwright.ui.config.ts`:

```
commercial-pilot · global-tax-engine · intermediary-commission-tax · market-economic-scenarios
market-enforcement · market-entry-gate · market-isolation · market-policy
pilot-admin-operations · pilot-operational-validation · pilot-protocol · pilot-reliability-closure
security-headers · tn-evidence-closure · tn-pilot-evidence
```

**نتائج موثّقة داخل الفرع (AGENTS.md):** محرك الضرائب **68/68**، بوابة دخول السوق **47/47**، ونتائج مراحل السوق/التجربة موثقة مرحلةً مرحلة.
**لم أُعِد تشغيلها** لأن ذلك يتطلب تهيئة قاعدة بيانات وmigrations (القيد 6) وتغيير شجرة العمل (القيد 7).

---

### 3.2 `feature/global-market-intelligence-01` — 3 commit

**الموضع:** tip `86a702e`، 0 خلف master.

| SHA | الموضوع |
| --- | --- |
| `ae46d85` | feat(markets): selectable global markets with per-market currency and language |
| `9118a9a` | feat(markets): enforce per-market trade mode and add the market desk |
| `86a702e` | feat(markets): complete the market desk, market scope and enforcement tests |

**حجم التغيير:** 32 ملفاً، ‎+2,941/−28 (14 جديداً، 18 معدلاً).

**في master؟** لا (3 × `+` في `git cherry`).

**التداخل:** `git rev-list --count GMI..ELRC = 0` ⇒ **الفرع كله مضمَّن داخل ELRC بنفس الـSHAs**. أي أنه **مجموعة جزئية** من ELRC.

**الاعتماديات/المخاطر:** نفس مخاطر ELRC (هي مصدرها)، لكن بلا طبقة الضرائب/التجربة.

**الاختبارات:** `market-enforcement`, `market-isolation`, `market-policy` + `e2e/admin-markets.spec.ts`.

---

### 3.3 `demo/security-03` — 2 commit

**الموضع:** tip `85f0d37`، **88 خلف** master، merge-base `2780e3f`.

| SHA | الموضوع |
| --- | --- |
| `9f2d7d9` | feat(web): derive preview hosts from the demo origin and make the nav a phone drawer (DEMO-02) |
| `85f0d37` | feat(demo): give every demo fixture its own credential and cut its sessions (DEMO-SEC-03) |

**حجم التغيير:** 12 ملفاً، ‎+707/−41.

**النتيجة الحاسمة — مقارنة البصمات مع master:**

| الملف | في master؟ |
| --- | --- |
| `docs/DEMO-03_CREDENTIAL_ROTATION.md` | **SAME** (محتوى مطابق) |
| `packages/server/src/lib/demo-credentials.ts` | **SAME** |
| `packages/server/src/scripts/rotate-demo-credentials.ts` | **SAME** |
| `packages/server/tests/demo-credentials.test.ts` | **SAME** |
| `packages/server/src/scripts/seed-demo.ts` | **SAME** |
| `docs/DEMO-02_PUBLIC_DEMO_RESTART.md` | ABSENT |
| `packages/web/tests/preview-hosts.test.ts` | ABSENT |
| `AGENTS.md`, `AppLayout.tsx`, `AppSidebar.tsx`, `i18n.ts`, `vite.config.ts` | DIFF |

**الدليل من تاريخ master:** `git log origin/master --grep DEMO` يُظهر `73cf2a4 feat(demo): give every demo fixture its own credential and cut its sessions (DEMO-SEC-03)` — أي أن **DEMO-03 دخل master عبر مسار آخر بنفس المحتوى**.

**DEMO-02 أيضاً موجود وظيفياً في master، بتنفيذ مختلف:**

- `a5773e6` (MEDIA-01) أضاف درج التنقل للهاتف `data-testid="dashboard-nav-drawer"` في `AppLayout.tsx` ومفتاح `nav.openMenu`.
- `acb4aa0` أضاف كشف «الأصل الذاتي» في `vite.config.ts` (`WEB_PROXY_TARGET`, `sameOrigin(apiUrl, APP_URL)`, `WEB_PORT`).
- ما يبقى فريداً فعلاً: مفتاح i18n `nav.closeMenu`، وملف توثيق `DEMO-02_PUBLIC_DEMO_RESTART.md`، و`allowedHosts()` في الفرع الذي يستبدل wildcard master بقائمة نطاقات **مثبتة يدوياً** (تراجع جودة، لا تقدّم).

**التداخل:** `demo/security-03` ⊃ `demo/public-url` (`rev-list --count demo/public-url..demo/security-03 = 0`).

**سطح التعارض:** 10 من 12 ملفاً عدّلها master منذ `merge-base` ⇒ تعارضات مؤكدة لو حُاول الدمج.

**الاختبارات:** `tests/demo-credentials.test.ts` (موجود في master)، `packages/web/tests/preview-hosts.test.ts` (فريد).

**المخاطر:** منخفضة — لا كود إنتاجي فريد ذا قيمة؛ الخطر الحقيقي هو **إعادة تطبيق نسخة أقدم** من `vite.config.ts` تُلغي إصلاح `acb4aa0`.

---

### 3.4 `demo/public-url` — 1 commit

**الموضع:** tip `9f2d7d9`، 88 خلف master.

| SHA | الموضوع |
| --- | --- |
| `9f2d7d9` | feat(web): derive preview hosts from the demo origin and make the nav a phone drawer (DEMO-02) |

**حجم التغيير:** 7 ملفات، ‎+237/−15 (2 جديدان، 5 معدلة).

**في master؟** لا بالـSHA/الـpatch، **لكن الوظيفة موجودة** عبر `a5773e6` (الدرج) و`acb4aa0` (كشف الأصل الذاتي للـproxy).
**التداخل:** مضمَّن بالكامل داخل `demo/security-03`.
**سطح التعارض:** 5 ملفات مشتركة مع تغييرات master ⇒ تعارض لو دُمج.
**المخاطر:** `RUNTIME_HOSTS` المثبتة يدوياً (8 نطاقات من جلسات سابقة) — master يستخدم wildcard `.prod-runtime.all-hands.dev` وهو أنظف وأكثر أماناً.
**الاختبارات:** `preview-hosts.test.ts` (يختبر دالة الفرع نفسها، لا سلوك master).

---

### 3.5 `docs/wcdc-edge-01-assessment` — 1 commit

**الموضع:** tip `ba4d10b`، **4 خلف** master، merge-base `ad2cc00`.

| SHA | الموضوع |
| --- | --- |
| `ba4d10b` | docs(edge): assess the external edge and design the Cloudflare protection plan (EDGE-01) |

**حجم التغيير:** 6 ملفات، ‎+820/−0:

```
A deploy/edge/README.md
A deploy/edge/nginx-edge.conf.example      (134 سطراً — قالب)
A deploy/edge/sync-cloudflare-ranges.sh    (99 سطراً)
A docs/EDGE-01_EXTERNAL_EDGE_PROTECTION.md (414 سطراً)
A scripts/edge/verify-edge.mjs             (146 سطراً)
M AGENTS.md
```

**في master؟** لا — الخمسة الجديدة كلها `ABSENT`. (master يملك **EDGE-02** فقط: `docs/EDGE-02_TRUSTED_PROXY_AND_CF_LAB.md` + `scripts/edge/lab/*` — وهو عمل مكمّل لا مكرر.)

**التداخل:** لا شيء مع الفروع الخمسة الأخرى (عدا `AGENTS.md`).
**سطح التعارض:** ملف واحد (`AGENTS.md`) ⇒ تعارض تافه.

**الاعتماديات:** لا كود تطبيق، لا حزم، لا DB. السكربت:
- `curl -fsS --max-time 20 --retry 2` لجلب قوائم Cloudflare الرسمية (`ips-v4`/`ips-v6`)،
- يتحقق من صحة كل CIDR ومن عدد معقول (يمنع صفحة HTML/خطأ)،
- **يكتب في `/tmp` افتراضياً** ولا يلمس nginx/الجدار الناري (مصرّح في رأس السكربت).

**المخاطر الأمنية:** منخفضة جداً — لا `sudo`, لا `eval`, لا كتابة على مسارات نظام، لا أسرار. الخطر الوحيد: قالب nginx يحتاج مراجعة بشرية قبل استخدامه في الإنتاج (سياسة `real_ip` يجب أن تطابق نطاقات Cloudflare المولّدة).
**الاختبارات:** لا اختبارات آلية؛ يوجد `verify-edge.mjs` كأداة تحقق يدوية.

---

### 3.6 `feat/ai-tool-gateway-enforcement-01` — 1 commit (خارج مجموعة الـ27)

**الموضع:** tip `d62fe9a`، **0 خلف** master (متفرّع من `aa573e7`).
**الحجم:** 16 ملفاً (4 جديدة، 12 معدلة).

| SHA | الموضوع |
| --- | --- |
| `d62fe9a` | Enforce the AI Tool Gateway on every agent run |

**المحتوى:** كل تشغيل وكيل صار استدعاء أداة بوابة `agent.<key>.run` (20 أداة قراءة + 20 أداة وكيل)، مع حارس `AsyncLocalStorage` يرفض الاستدعاء المباشر خارج البوابة، وإزالة الاعتماد على `input.__userId`، ومنح الوكيل أداته فقط، ومهلة 180 ثانية.
**في master؟** لا.
**التداخل:** مستقل تماماً عن الفروع الخمسة.
**المخاطر:** متوسط — يغيّر مسار تنفيذ كل الوكلاء؛ لكنه مغطّى بـ21 حالة اختبار، ومبني على رأس master ⇒ لا تعارض.
**الاختبارات:** `tests/ai-gateway-enforcement-01.test.ts` (21) + 5 ملفات اختبار معدّلة. آخر تشغيل كامل: **2985/2990 ناجحة**، و4 فشل موجودة **أيضاً على `master`** (اختبارات فيديو تعتمد `vendor/` غير المتعقَّب).

---

## 4) المرحلة الثالثة — التصنيف

| الفرع | التصنيف | الأساس |
| --- | --- | --- |
| `feature/external-launch-readiness-closure-01` | **UNIQUE_WORK_READY** | 20 commit فريدة، 0 خلف master ⇒ صفر تعارض، 15 ملف اختبار، RBAC+Audit على المسارات الجديدة. «جاهز» مشروط بمتطلبات نشر (قسم 5.1) |
| `feature/global-market-intelligence-01` | **DUPLICATE_OR_OVERLAPPING** | مضمَّن بالكامل في ELRC (`rev-list GMI..ELRC = 0`) |
| `demo/security-03` | **ALREADY_IN_MASTER** | DEMO-03 بنفس بصمات الملفات في master (`73cf2a4`)، وDEMO-02 منفّذ في master عبر `a5773e6`+`acb4aa0`؛ لا يبقى سوى `nav.closeMenu` + وثيقة |
| `demo/public-url` | **ALREADY_IN_MASTER** | مجموعة جزئية من `demo/security-03`، ووظيفته في master بتنفيذ آخر |
| `docs/wcdc-edge-01-assessment` | **UNIQUE_WORK_READY** | 5 ملفات توثيق/قوالب فريدة، لا كود، تعارض واحد تافه (`AGENTS.md`) |
| `feat/ai-tool-gateway-enforcement-01` (خارج الـ27) | **UNIQUE_WORK_READY** | 1 commit على رأس master، 21 اختباراً، لا تعارض |

لا فرع صُنِّف `UNIQUE_WORK_NEEDS_FIX` (لم أجد عيباً مؤكداً في الكود)، ولا `NEEDS_MANUAL_REVIEW` (كل الحالات حُسمت بأدلة بصرية على مستوى البصمات).

---

## 5) المرحلة الرابعة — التوصيات (توصيات فقط، لا تنفيذ)

### 5.1 `feature/external-launch-readiness-closure-01` — **الاحتفاظ + دمج مستقبلي بخطة نشر**

التوصية: **دمجه مستقبلاً** (أوّلاً، لأنه يحمل أكبر قيمة ويحتوي 15 فرعاً)، بشرط تنفيذ هذه الخطوات **قبل** أي دمج إلى master:

1. **قرار مالك** على نموذج «السوق المغلق افتراضياً»: هل تقبل أن كل سوق غير مضبوط يصبح browse-only؟ إن نعم، فخطة الترحيل إلزامية: تشغيل `seed-global-markets.ts` + ضبط `policy_config.market` لكل دولة نشطة (TN على الأقل) **قبل** النشر.
2. **قرار على RLS**: تطبيق `market_isolation.sql` عبر `apply-market-rls.ts` كخطوة نشر موثّقة، أو تحويله إلى migration حقيقية.
3. **التحقق من CSP**: اختبار دفع حقيقي مع `form-action 'self'` قبل الإنتاج.
4. **قرار على مخزن التجربة**: عقدة واحدة (مقبول) أو إعادة تصميم قبل التوسع الأفقي.
5. **إعادة بناء `@wasit/shared`** بعد الدمج (أكواد أخطاء جديدة).

### 5.2 `feature/global-market-intelligence-01` — **لا حاجة إليه منفصلاً**

عمله بالكامل داخل ELRC بنفس الـSHAs. التوصية: **إبقاؤه كأرشيف مرجعي** (أو حذفه لاحقاً بقرار مالك) بعد دمج ELRC — لا دمج مستقل، تفادياً لتكرار التاريخ.

### 5.3 `demo/security-03` — **لا حاجة إليه**

كل ما فيه ذو قيمة موجود في master. التوصية: **عدم الدمج**؛ والاكتفاء بنقل مفتاح `nav.closeMenu` (إن لزم) ووثيقة `DEMO-02_PUBLIC_DEMO_RESTART.md` كتعديل صغير لاحق. **تحذير:** دمج الفرع كما هو يُعيد `vite.config.ts` إلى نسخة أقدم ويُلغي إصلاح `acb4aa0`.

### 5.4 `demo/public-url` — **لا حاجة إليه**

مجموعة جزئية من 5.3. التوصية: **عدم الدمج**. القيمة الوحيدة المحتملة (كشف نطاقات التشغيل) منفَّذة في master بـwildcard أنظف.

### 5.5 `docs/wcdc-edge-01-assessment` — **الاحتفاظ + دمج بعد موافقة المالك على خطة الحافة**

توثيق وقوالب فقط، بلا أثر على وقت التشغيل. التوصية: دمج بعد قرار المالك على تبنّي Cloudflare، مع مراجعة قالب nginx بشرياً.

### 5.6 `feat/ai-tool-gateway-enforcement-01` — **الاحتفاظ + دمج مستقل**

عمل مستقل تماماً (بوابة الأدوات للوكلاء)، على رأس master، مغطّى باختبارات. التوصية: دمج مستقل (PR صغير) لا ينتظر ELRC.

**ترتيب مقترح (للمالك فقط، لا يُنفَّذ الآن):** gateway (مستقل وسريع) → ELRC (بخطة النشر) → edge (توثيق) → أرشفة demo/* وGMI.

---

## 6) مصير كل commit من الـ27

العمود «مكرر في» يعني أن نفس الـSHA موجود في فرع آخر (لا نسخة، بل نفس الكائن).

| # | SHA | الفرع | الموضوع | في master؟ | مكرر في | المصير المقترح |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `ae46d85` | ELRC | markets: selectable global markets | لا | GMI + `preview/global-market-activation-01` | يُحفظ داخل ELRC |
| 2 | `9118a9a` | ELRC | markets: enforce trade mode + market desk | لا | GMI | يُحفظ داخل ELRC |
| 3 | `86a702e` | ELRC | markets: desk, scope, enforcement tests | لا | GMI | يُحفظ داخل ELRC |
| 4 | `84d6c90` | ELRC | market: RLS isolation proof | لا | `feature/market-db-validation-01` | يُحفظ داخل ELRC |
| 5 | `b985f6c` | ELRC | tax: global tax engine (17 markets) | لا | `feature/global-tax-engine-01` | يُحفظ داخل ELRC |
| 6 | `a17eedf` | ELRC | tax: verify 60 registry rules | لا | `feature/tax-official-sources-verification-01` | يُحفظ داخل ELRC |
| 7 | `cf20159` | ELRC | tax: verify 16 more rules | لا | `feature/tax-remaining-51-verification-01` | يُحفظ داخل ELRC |
| 8 | `83a7d48` | ELRC | tax: market entry gate | لا | `feature/tax-market-entry-gate-01` | يُحفظ داخل ELRC |
| 9 | `1c663ee` | ELRC | tax: VAT on WASIT commission | لا | `feature/intermediary-commission-tax-legal-01` | يُحفظ داخل ELRC |
| 10 | `763e5e1` | ELRC | tax: economic scenario engine | لا | `feature/market-economic-scenarios-01` (سلف) | يُحفظ داخل ELRC |
| 11 | `8fe234d` | ELRC | tax: editable assumptions | لا | `feature/market-economic-scenarios-01` | يُحفظ داخل ELRC |
| 12 | `2d287a2` | ELRC | tax: measure Tunisia | لا | `feature/tn-measured-economic-pilot-01` | يُحفظ داخل ELRC |
| 13 | `36f2dd7` | ELRC | tax: read the Tunisian code | لا | `feature/tn-economic-evidence-closure-01` | يُحفظ داخل ELRC |
| 14 | `39b6ac5` | ELRC | pilot: instrument refusing unevidenced numbers | لا | `feature/tn-commercial-pilot-readiness-01` (سلف) | يُحفظ داخل ELRC |
| 15 | `81c32a3` | ELRC | pilot: four holes closed | لا | `feature/tn-commercial-pilot-readiness-01` | يُحفظ داخل ELRC |
| 16 | `062e82b` | ELRC | pilot: R1–R4 reliability | لا | `feature/tn-pilot-reliability-closure-01` | يُحفظ داخل ELRC |
| 17 | `026acef` | ELRC | pilot: TN commercial protocol | لا | `feature/tn-commercial-pilot-protocol-01` | يُحفظ داخل ELRC |
| 18 | `8ee6277` | ELRC | pilot: admin operations centre | لا | `feature/tn-pilot-admin-operations-01` | يُحفظ داخل ELRC |
| 19 | `365e2fc` | ELRC | pilot-ui: browser verification | لا | `feature/tn-pilot-admin-ui-verification-01` | يُحفظ داخل ELRC |
| 20 | `4b7e42c` | ELRC | pilot: stable codes + launch-readiness closure | لا | — (فريد) | يُحفظ داخل ELRC |
| 21 | `ae46d85` | GMI | (مكرر #1) | لا | ELRC | يُؤرشف بعد دمج ELRC |
| 22 | `9118a9a` | GMI | (مكرر #2) | لا | ELRC | يُؤرشف بعد دمج ELRC |
| 23 | `86a702e` | GMI | (مكرر #3) | لا | ELRC | يُؤرشف بعد دمج ELRC |
| 24 | `9f2d7d9` | demo/security-03 | DEMO-02 preview hosts + drawer | لا | demo/public-url | لا يُدمج (منفَّذ في master) |
| 25 | `85f0d37` | demo/security-03 | DEMO-SEC-03 per-account credentials | لا (لكن المحتوى في master) | — | لا يُدمج |
| 26 | `9f2d7d9` | demo/public-url | (مكرر #24) | لا | demo/security-03 | لا يُدمج |
| 27 | `ba4d10b` | docs/edge | EDGE-01 external edge assessment | لا | — | يُحفظ ويُدمج بعد موافقة المالك |
| — | `d62fe9a` | gateway | AI Tool Gateway enforcement | لا | — | **خارج الـ27** — دمج مستقل |

**الإحصاء النهائي:** 27 موضعاً = **23 commit فريدة** + 4 مكررة. لا commit مفقود، ولا commit موجود في master.

---

## 7) المرحلة الخامسة — التحقق النهائي (بعد الجرد)

| المطلوب إثباته | الدليل | النتيجة |
| --- | --- | --- |
| `master` لم يتغير | `git rev-parse master` قبل/بعد | `aa573e7` = `aa573e7` ✅ |
| `origin/master` لم يتغير | `git rev-parse origin/master` + `git ls-remote origin refs/heads/master` | `aa573e7` في الثلاثة ✅ |
| لم يحدث أي push | لم يُنفَّذ أي أمر push؛ والريموت يطابق المحلي | ✅ |
| لم يُحذف أي فرع | `git for-each-ref refs/heads` قبل/بعد | **70 = 70** بنفس البصمات (`diff` فارغ) ✅ |
| لم تُفقد أي commit | كل SHAs الـ27 موجودة وقابلة للقراءة؛ `git cherry` يقرأ كل فرع | ✅ |
| لم تتغير ملفات المشروع | `git status --porcelain -uall` قبل/بعد | نفس الملفين untracked فقط ✅ |
| لم تُمس قواعد البيانات | لم يُشغَّل أي `psql`/migration/seed/vitest في هذه المهمة | ✅ |

الأدلة الخام: `evidence/01-state-before.txt` و`evidence/07-state-after.txt` (متطابقان)، `evidence/02-branches.txt` مقابل لقطة المراجع الحالية.

> ملاحظة: مجموعة PostgreSQL على المنفذ 5434 أُنشئت في **المهمة السابقة** (بوابة الأدوات) ولا علاقة لها بهذا الجرد؛ لم يُنفَّذ عليها أي أمر هنا.

---

## 8) ملاحظات عابرة للمالك

1. **«32 commit» في T5.2 ليست هذه الـ27.** الـ27 هنا فروع لم تُدمج أبداً؛ أما `f9ebec6` ورفاقه فموجودون في تاريخ `origin/master` بالفعل.
2. **خمسة فروع `session-selftest-*`** على الريموت برسالة `test: push will fail` — بقايا اختبارات مصادقة، مرشحة للتنظيف بقرار مالك (لم أمسّها).
3. **`origin/ci/repair-sandbox-2u-g-20261020-190057`** يحمل رسالة `feat(ai): route marketing agent through tool gateway (G5 Phase 2 / A5)` — قد يتقاطع مفهوماً مع فرع البوابة؛ لم أُدرجه لأنه ليس ضمن النطاق.
4. **تكرار التوثيق:** `AGENTS.md` معدَّل في 5 من الفروع الستة ⇒ أي دمج متتالٍ سيولّد تعارضات توثيقية متكررة؛ يُفضَّل حلّها مرة واحدة عند أول دمج.

---

## 9) ما لم يُنفَّذ (صراحةً)

- ❌ لم يُشغَّل أي اختبار (يتطلب قاعدة بيانات/`vendor` وتغيير شجرة العمل — ممنوع بالقيدين 6 و7). أوردتُ نتائج الفروع الموثّقة داخل نفسها، وميّزتها بوضوح عن نتائجي.
- ❌ لم يُنشأ worktree ولا checkout لأي فرع.
- ❌ لم يُحلَّل الفرق سطراً بسطر لكل 26 ألف سطر؛ راجعتُ المسارات الحساسة (المال، RBAC، CSP، السكربتات، RLS) والبنية العامة.
- ❌ لم يُعدَّل أي ملف داخل المستودع؛ التقرير في `/workspace/audit/WASIT-LOCAL-BRANCHES-FORENSIC-INVENTORY-01/`.

---

## 10) التوقف

انتهى الجرد. **لا إجراء تالٍ دون قرار المالك.** الخيارات المعروضة عليه، بالترتيب المقترح:

1. دمج `feat/ai-tool-gateway-enforcement-01` (مستقل، صغير، مختبَر).
2. قرار على نموذج «السوق المغلق افتراضياً» + خطة نشر، ثم دمج ELRC.
3. دمج `docs/wcdc-edge-01-assessment` بعد قرار الحافة.
4. أرشفة `demo/security-03`، `demo/public-url`، `feature/global-market-intelligence-01` بعد (2).

**OBS-01 لم يبدأ.**
