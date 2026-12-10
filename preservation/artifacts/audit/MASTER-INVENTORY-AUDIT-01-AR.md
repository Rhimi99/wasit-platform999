# WASIT — جرد وتدقيق شامل للمستودع (MASTER FULL REPOSITORY INVENTORY & AUDIT 01)

> **النوع**: تشخيص فقط — لا تعديل، لا إصلاح، لا migration، لا seed، لا commit، لا push.
> **التاريخ**: 2026-11-20 · **المسار**: `/workspace/project/wasit-platform999`
> **الفرع**: `feature/wasit-complete-platform-profile-01` · **HEAD**: `f5a6aac`
> **`master` / `origin/master`**: `aa573e7` (لم يُمسّا)
> **المنهج**: قراءة الكود الفعلي + عدّ آلي (grep/python/tsx) + تشغيل فحوصات للقراءة فقط (`tsc --noEmit`, `npm audit`).

---

## 0. ما نُفِّذ وما لم يُنفَّذ

| البند | الحالة |
| --- | --- |
| قراءة/عدّ الكود والوثائق والترحيلات | ✅ نُفِّذ |
| `tsc --noEmit` (server / web) | ✅ نُفِّذ — 0 أخطاء |
| `npm audit` (prod + dev) | ✅ نُفِّذ |
| استخراج إحصاءات وقت التشغيل (وكلاء AI، قواعد ضريبية) عبر `tsx` | ✅ نُفِّذ |
| `vitest` / Playwright | ❌ لم يُنفَّذ — لا PostgreSQL في هذه الحاوية (المنفذ 5432 مغلق، لا حِزم `postgresql`) |
| أي تعديل على المستودع | ❌ لم يُنفَّذ إطلاقاً |

---

## 1. حالة Git

| القياس | القيمة |
| --- | --- |
| commits غير مدفوعة (`origin/master..HEAD`) | **27** |
| commits بعيدة غير محلية (`HEAD..origin/master`) | 0 |
| فرق المحتوى | 191 ملف، **+36,018 / −39** سطر |
| فروع محلية | 69 · منها **35 غير مدموج** في `master` |
| مراجع بعيدة | 47 |
| شجرة العمل | نظيفة (0) · stash: 0 |
| حجم `.git` | 155 MB |
| حِزم `.bundle` في مجلد العمل | 5 × ~20 MB (~103 MB) — مستثناة من git عبر `*.bundle` |

**أكبر الفروع غير المدموجة**: `…complete-platform-profile-01` (27) · `…institutional-dossier-01` (26) · `…a03-owner-decision-record-01` (25) · `…a03-launch-scope-decision-01` (24) · `…tn-phase-0-owner-actions-02` (23) … حتى 5 commits.

---

## 2. الحجم الإجمالي

| المكوّن | الأسطر |
| --- | --- |
| `packages/server/src` | 96,995 |
| `packages/server/tests` | 74,696 |
| `packages/web/src` | 41,330 |
| `packages/shared/src` | 1,305 |
| `e2e` + `e2e-ui` | 9,410 |
| `scripts/` (sh+mjs) | 8,686 |
| **الإجمالي** | **≈ 223,700** |

ملفات متتبَّعة: **1,332** (748 `.ts` · 89 `.tsx` · 203 `.md` · 57 `.sql` · 63 `.json` · 36 `.png` · 8 `.pdf` · 7 `.docx`).

---

## 3. الخادم (Backend)

- **42 وحدة** في `src/modules` + **60** ملف/مجلد في `src/lib` + **10** middleware.
- **602 تعريف مسار** (`.get/.post/.put/.patch/.delete` داخل `modules` + `app.ts`) موزّعة على **55 بادئة** مسجّلة بـ`app.route`.
- **125 جدولاً** في **37** ملف schema · **53 ترحيلاً** (0000→0052) · **52 enum**.
- تطابق تام: `schema` = 125 = `CREATE TABLE` في الترحيلات؛ `_journal.json` = 53 = ملفات SQL.
- **صفر** عبارات هدم في الترحيلات (`DROP TABLE/COLUMN`, `DELETE FROM`, `TRUNCATE` = 0) — تاريخ ترحيلات إضافي فقط.

أكبر الوحدات: `ai` (29 ملفاً / 16,745 سطراً) · `admin` (13 / 4,631) · `rfq` (10 / 3,160) · `payments` (2 / 2,534) · `security` (5 / 2,262) · `disputes` (4 / 2,020) · `auth` (2 / 1,806).

---

## 4. طبقة AI (وقت التشغيل)

| القياس | القيمة (مُستخرجة بالتنفيذ) |
| --- | --- |
| وكلاء في الكتالوج | **21** = 12 `CORE_SPECIALIST` + 8 `SUPPORTING` + 1 `GOVERNANCE` (المشرف) |
| وكلاء قابلون للتنفيذ | **20** (المشرف غير قابل للتنفيذ) |
| وكلاء خلف موافقة بشرية | **9**: sales, ads, b2b, risk, dispute-assistant, marketing-video, payment-settlement, compliance, outreach-acquisition |
| Copilot | `wasit-copilot` — طبقة حوكمة، خارج كتالوج المهام |
| منفّذون | `executors.ts` 2,985 سطراً (sales, marketing, marketing-video, ads, product, support, analytics, market-research, b2b, risk, dispute, development, finance, growth, payment-settlement) |
| طبقات السلامة | kill switch · execution switch · spend guard/limits · tool gateway (idempotency) · agent runs state machine · schedules · memory · metrics |

---

## 5. المال والتسوية

- مزوّدون بقدرات معلنة: `manual` (demo) · `open-checkout` · `flouci` · `clictopay` · `sandbox` (+`noop`).
- `Payment ≠ Settlement` مُطبَّق: `SETTLED` لا يُكتب إلا من `settlement.confirmed` لمزوّد يعلن `settlementEvidence`.
- وحدات `settlements` / `payouts` / `reconciliation` **موصولة فعلياً** عبر `modules/finance/routes.ts` (وليس dead code كما يبدو للوهلة الأولى).
- استردادات مع تخصيصات لكل بائع + `refund-integrity` + عكس العمولة/الرسوم.
- العمولة من DB: `0.04 = 0.02 + 0.02` (seed) — لا نسب في الكود.
- **لا محفظة**: 23 إشارة `wallet` كلها أنواع وسائل دفع (`MOBILE_WALLET`, `FLOUCI_WALLET`) أو تعليقات نافية.

---

## 6. الضريبة والسوق (مُستخرج بالتنفيذ)

| القياس | القيمة |
| --- | --- |
| ملفات محرّك الضريبة | 11 |
| ملفات دول | **17** (TN, FR, DE, IT, ES, GB, US, CA, AE, SA, MA, DZ, EG, TR, CN, SN, CI) |
| قواعد ضريبية | **60** |
| `VERIFIED` | **25** |
| `NEEDS_VERIFICATION` | **34** |
| `EXPIRED` | **1** |
| بوّابة دخول السوق | `market-entry` (7 مسارات) + محرّك + حوكمة + يومية |
| وضع السوق الافتراضي | `browse` (التجارة تتطلب `trade` + `tradeEnabled`) |
| مسودّات قانونية | **9** (`lib/legal/catalogue.ts`) |

---

## 7. الأمن

- **RBAC**: 10 أدوار · **119 صلاحية** (كلها فريدة، بلا تكرار) · مصفوفة صريحة `ROLE_PERMISSIONS` بلا وراثة ضمنية.
- **MFA**: TOTP RFC 6238 + `mfa_challenges` (tokenHash، أحادي، TTL) + رموز استرداد مملّحة `salt:hash`، استخدام واحد، مقارنة ثابتة الزمن.
- **WCDC**: **18 قاعدة كشف** + **18 بصمة حِمل** (7 SQLi + 6 XSS + 5 مسار/أوامر) + **8 إجراءات استجابة** + **9 إجراءات محرّمة**.
- **سلسلة تدقيق**: `audit_log_chain` + `audit_chain_state` عبر trigger + hash chain؛ الترحيل `0052` **مُعدّ ولم يُطبَّق**.
- **رؤوس/CSP/CSRF/rate-limit** (memory|postgres) + تحقق أسرار البيئة عند الإقلاع.

---

## 8. الواجهة (Web)

55 ملف صفحة · **96 مسار React** · 17 مكوّناً · `api.ts` 2,622 سطراً · i18n **10,459** سطراً / **10,324** مفتاحاً في 4 لغات (ar/fr/en/zh) · سلة عميل بلا أسعار محلية (السعر من quote الخادم).

---

## 9. الاختبارات والتحقق (دليل هذه الجلسة)

| الفحص | النتيجة |
| --- | --- |
| `tsc --noEmit` server | **0 أخطاء** (exit 0) |
| `tsc --noEmit` web | **0 أخطاء** (exit 0) |
| `packages/shared` | لا `tsconfig.json` — لا يُفحص مستقلاً (exit 1 لسبب عدم وجود الإعداد) |
| `npm audit --omit=dev` | **0** ثغرة (104 حزمة إنتاج) |
| `npm audit` (كامل) | 2 critical (`vitest`, `tinypool`) + 1 high (`vite`) + 6 moderate — dev فقط، الإصلاح semver-major |
| ملفات اختبار | **189** · **3,336** حالة · 759 `describe` |
| E2E | **46** spec + 1 في `e2e-ui` · 4 إعدادات Playwright |
| CI | `.github/workflows/ci.yml` — 4 وظائف: static · test · backup-drill · e2e |

**غير مُتحقَّق هنا**: تشغيل `vitest` وE2E — لا قاعدة بيانات في الحاوية.

---

## 10. التوثيق

- **195** ملف Markdown تحت `docs/` (115 مدخلاً في الجذر) + 4 في الجذر.
- `docs/LAUNCH-READINESS/REGISTER.md` — **57 بنداً**: 20 ✅ · 9 🟦 (كود فقط) · 7 🟨 · 7 🟧 · 5 🟫 · 4 🟥 · 3 🟪 · 2 ⬛.
- `docs/MASTER_GAP_AUDIT.md` (2026-09-24, `bada224`) — مرجع تاريخي، أُعلن أنه متجاوَز.

---

## 11. فجوات/تعارضات حقيقية مكتشفة في هذا التدقيق

| # | البند | الدليل | الأثر |
| --- | --- | --- | --- |
| 1 | `event_outbox` جدول + ترحيل `0036` + schema، **بلا منتج أو مستهلك** | `grep event_outbox` في `src` = 0 مرجع عدا قائمة أسماء في `agent-scope.ts:157` | `docs/DATABASE_SCHEMA.md:111` يصفه كـ«Outbox معاملاتي للـAI» — **غير صحيح** |
| 2 | `notification_preferences` جدول بلا أي كود | 0 مرجع في `src` و`tests` | تفضيلات الإشعارات غير منفَّذة (الجدول فقط) |
| 3 | `company_branches` جدول بلا أي كود | 0 مرجع | فروع الشركة غير منفَّذة |
| 4 | `AGENTS.md` يقول «408/408 (40 ملف)» | الواقع 189 ملفاً / 3,336 حالة | رقم قديم مضلِّل |
| 5 | Phase 14 توثّق «6 وكلاء gated» | الكتالوج الحالي **9** | توثيق قديم |
| 6 | 27 commit على فرع واحد فقط | `master` = `aa573e7` | العمل غير محفوظ على GitHub |
| 7 | 35 فرعاً غير مدموج | `git branch --no-merged master` | تشتّت/خطر ضياع |
| 8 | ازدواج ملفات: `.partner-docs/` و`docs/partnership/` | نفس PDF/DOCX مرتين | تضخّم بلا قيمة |
| 9 | 103 MB حِزم `.bundle` في مجلد العمل | مستثناة من git | استهلاك مساحة فقط |
| 10 | `packages/shared` بلا `tsconfig` | `ls packages/shared` | لا فحص نوع مستقل |

---

## 12. الحكم

- **هندسياً**: المستودع ناضج — 223 ألف سطر، 3,336 حالة اختبار، صفر أخطاء أنواع، صفر ثغرات إنتاج، ترحيلات إضافية فقط، فصل صارم بين الدفع والتسوية، ولا محفظة.
- **جاهزية الإطلاق**: غير مكتملة — العوائق تشغيلية/قانونية/قرارات مالك (الحافة، أقل صلاحيات DB + تطبيق 0052، مزوّدون، مراجعة قانونية، بنود ⬛/🟪/🟫)، و9 بنود «مغلقة بالكود» تحتاج إثباتاً على بيئة حقيقية.
- **الأولوية القصوى الآن**: حفظ العمل على GitHub (27 commit) قبل أي مهمة جديدة.
