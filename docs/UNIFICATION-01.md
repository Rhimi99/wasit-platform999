# UNIFICATION-01 — توحيد العمل المعتمد في مستودع واحد

**التاريخ:** 2026-12-09 · **الفرع:** `integration/unification-01` · **الأساس:** `master` عند `dbe4ac8`
**مرجع السلامة:** `/workspace/wasit-preservation/20261209T092811Z` (D1 + D2)

---

## 1. الهدف

جمع كل عمل **معتمد** موزّع على فروع محلية/بعيدة و worktrees و49 تغييراً غير ملتزم في شجرة واحدة
قابلة للبناء والاختبار، دون:
- إنشاء مستودع جديد أو استبدال مساحة العمل،
- force push أو إعادة كتابة تاريخ،
- تشغيل migrations أو لمس قواعد البيانات،
- نقل عمل غير موثّق باعتباره معتمداً.

---

## 2. نقطة البداية

| العنصر | القيمة |
| --- | --- |
| HEAD | `dbe4ac8` (Close the AI Tool Gateway release gate) |
| الفروع المحلية / البعيدة | 76 / 46 |
| worktrees | 15 |
| تغييرات غير ملتزمة | 49 (26 معدَّل + 63 ملفاً غير متعقَّب) |
| ترحيلات | حتى `0052_wcdc_f07_audit_integrity.sql` |

---

## 3. ما دُمج (7 فروع)

| الفرع | المضمون | ملاحظات الدمج |
| --- | --- | --- |
| `docs/wcdc-edge-01-assessment` | تقييم/تصميم الحافة الخارجية (EDGE-01) | تعارض `AGENTS.md` حُلّ بالاحتفاظ بالقسمين |
| `preservation/persist-02` | أدوات جلسة/استمرارية | دمج نظيف |
| `demo/security-03` | بيانات اعتماد Demo مستقلة + تدوير (DEMO-03) | أُبقيت واجهة master الأحدث (drawer + `resolveAllowedHosts`) لأنها تنفّذ نية الفرع وتتجاوزها |
| `pr-02-admin-desks` | مكاتب الإدارة: Entities + Categories | اتحاد في `app.ts`/`App.tsx`/`AppSidebar`/`api.ts`/`i18n` |
| `pr-10-notification-preferences` | تفضيلات الإشعارات + E2E موثّق | `GAP_REGISTER` أُخذ صف PR-10 مع الإبقاء على عدّادات master الأحدث |
| `obs-ops-01-wip` | مكتب العمليات (job registry + snapshot) | `scheduler.ts` أُعيد بناؤه: كل المهام الجديدة (WCDC، RFQ، heartbeat) صارت مُتتبَّعة |
| `feature/wasit-complete-platform-profile-01` | 27 commitاً: محرّك الضرائب، استخبارات السوق، بوّابة الدخول للسوق، البروتوكول التجاري التونسي | تعارضات `api-error.ts` / `i18n.ts` / `AGENTS.md` حُلّت كاتحاد |

**دليل الاكتمال:** `git merge-base --is-ancestor <branch> HEAD` = صحيح للسبعة، و«ملفات موجودة في الفرع وغائبة عن HEAD» = **0** لكل فرع.

---

## 4. ما لم يُدمج — وقرار كل حالة

| العنصر | القرار | السبب |
| --- | --- | --- |
| `verify/wcdc-11-stack`, `-12-`, `-13-`, `-15-` | لا دمج | إعادات تحقّق (rebase replays) لـ PRs #11–#21 المدمجة أصلاً؛ المحتوى حاضر في master (0 ملف غائب) ودمجها يكرّر التاريخ |
| `origin/ci/repair-sandbox-2u-g-20261020-190057` | لا دمج | تفرّع قديم (2026-10-20) توقّف عند الترحيل `0026` بينما master وصل `0052`؛ 85 ملفاً «غائباً» كلها نُفِّذت لاحقاً بصيغة أخرى أو استُبدلت. محفوظ في حزمة D1 |
| `origin/session-selftest-*` (5 فروع) | لا دمج | التزامات اختبار أدوات جلسة (`test: push will fail`, `test: local-only commit`) — ليست عملاً |
| `packages/server/tests/_p205-*.test.ts` (worktree `p2-05-audit`) | لا التزام | ترويسة الملفات نفسها: «Temporary audit harness: deleted after the audit run, never committed»؛ محفوظة في D1 وفي الـworktree |
| `p1-test-isolation-01` (worktree dirty=2) | لا شيء | المتغيّران `node_modules` فقط |
| باقي 69 فرعاً محلياً و40 بعيداً | لا شيء | `ahead=0` — مدمجة أصلاً في master |

---

## 5. قرار طبقة الضرائب (لا نظامان متوازيان)

التداخل الظاهري بين تنفيذين ليس تكراراً، بل طبقتان بعقد صريح:

| الطبقة | الملفات | الدور |
| --- | --- | --- |
| **P1 — قرار الالتزام الضريبي** | `lib/tax.ts` + `modules/tax/*` + `db/schema/tax.ts` | يحكم على الطلب: `DECISION_REQUIRED` / `CONFIGURED` / `PROVIDER_MANAGED`، ويحفظ القرار. لا يخترع نسبة أبداً |
| **المحرّك العالمي** | `lib/tax-engine/*` (سجل 17 سوقاً، قواعد مُصدَّرة بمصادر، مسؤولية، حساب، فاتورة، امتثال، تدقيق، تقارير) | مصدر القاعدة عند وجودها، مع اقتباس رسمي وحالة `ACTIVE` صريحة |
| **الجسر** | `lib/tax-engine/integration.ts` | `toLegacyRule()` / `resolveRegistryTax()` — لا يعبر إلا قاعدة `ACTIVE`، وكل ما عداه يعود `DECISION_REQUIRED` |

**المركزي للتنفيذ = P1.** المحرّك العالمي مزوّد خلفه، لا مسار موازٍ.

**الوصل أُنجز في UNIFICATION-02:** `resolveTax` يستدعي `PolicyThenRegistryProvider`
(`ConfiguredTaxRuleProvider` أولاً، ثم `RegistryTaxRuleProvider` بوضع `commit` ⇒ `ACTIVE` فقط).
النتيجة العملية اليوم: **صفر قاعدة `ACTIVE`** في السجل ⇒ لا تغيير في أي قرار ضريبي حتى يفعّل المالك قاعدة.
الاختبارات: `tests/unit/tax-bridge.test.ts` (24) نقي بلا DB، و3 حالات DB في `tests/tax-engine.test.ts` بانتظار بيئة الاختبار المعتمدة.

---

## 6. قرار توحيد أسطح AI

كل فروع AI مدمجة مسبقاً (`ahead=0`): `ai-llm-01`, `ai-spend-guard-01`, `ai-rate-limit-01`,
`ai-rate-limit-hardening-01`, `ai-first-completion`, `wasit-copilot-01`,
`wasit-ai-killswitch-fleet-01`, `GM-ACCESS-01`, `feat/ai-tool-gateway-enforcement-01`.

السطح واحد فعلياً:

- **مدخل العملاء/الطاقم:** `/api/ai` (`modules/ai/routes.ts`).
- **مدخل الإدارة + Copilot:** `/api/admin/ai` بما فيه `/api/admin/ai/copilot` (`modules/admin/ai-routes.ts:369`).
- **التنفيذ:** بوابة أدوات واحدة `lib/ai/tool-gateway.ts` + سجل `tool-registry.ts`؛ لا استدعاء منفّذ مباشرة (حارس `gateway-scope.ts`).
- **التحكم:** مفتاح إيقاف واحد `ai_execution_switches` يُقرأ وقت التنفيذ.
- **الكلفة:** سقف واحد `lib/ai/cost-control.ts`.

لم يُنشأ أي نظام موازٍ؛ العمل المدمج أضاف قدرات داخل هذه الأسطح.

---

## 7. البنية الموحدة (مختصر)

```
packages/
  shared/            عقد مشترك (أدوار، صلاحيات، أخطاء، حدود)
  server/src/
    lib/             نطاق تقني: ai/, media/, observability/, tax.ts, tax-engine/,
                     intermediary-tax/, market-entry/, market-economics/,
                     commercial-pilot/, rate-limit/, payments/, net/
    modules/         نطاق أعمال: ai/, orders/, payments/, tax/, market-entry/,
                     notifications/, security/, privacy/, observability/,
                     admin/, subscriptions/, disputes/, trust/, verification/…
    db/              schema/ + migrations/ (حتى 0052) + rls/
  web/src/
    pages/, components/, features/, lib/ (api.ts, i18n.ts, types.ts)
e2e/                 Playwright ضد قاعدة معزولة
watchdog/            مراقب خارجي مستقل (OBS P2)
```

قاعدة الفصل: `lib/` لا يعرف HTTP؛ `modules/` يملك المسار + الصلاحية + التدقيق.

---

## 8. التحقق المنفَّذ

| الفحص | النتيجة |
| --- | --- |
| `packages/server` → `tsc --noEmit` | **0 أخطاء** |
| `packages/web` → `tsc --noEmit` | **0 أخطاء** |
| `packages/web` → `vitest run` | **122/122** (11 ملفاً) |
| `packages/web` → `vite build` | ناجح |
| `packages/server` — ملفات لا تحتاج قاعدة | **72/73 ملفاً · 1086 اختباراً ناجحاً · 14 متخطّى · 0 فاشل** (2026-12-09، `SKIP_DB_SETUP=1`) |
| حزمة الخادم الكاملة | **محظورة** — تحتاج `127.0.0.1:5434/wasit_test` وموافقة مستقلة |
| علامات تعارض في الشجرة | **0** |
| ملفات الفرع المدمجة الغائبة عن HEAD | **0** |
| سطور العمل المحفوظ (D1) الغائبة بعد الدمج | **0** (سطر واحد تغيّر موضعه: `PRODUCT_IMAGE_REQUIRED` صار بدون `;` لأن رمز الاتحاد انتقل لنهايته) |

**لم يُشغَّل:** `npm test` للخادم (يحتاج قاعدة `wasit_test` قابلة للتدمير — تغيير بيئي يحتاج موافقة)، و`db:migrate` (ممنوع).

---

## 9. ما تبقّى قبل الاعتماد

1. ~~وصل جسر الضرائب~~ — **أُنجز في UNIFICATION-02** (24 اختباراً نقياً؛ 3 حالات DB بانتظار البيئة).
2. ~~إعادة حساب عدّادات `GAP_REGISTER`~~ — **أُنجز** (§38: 61/5/16/4 = 86).
3. تشغيل حزمة الخادم كاملة على قاعدة اختبار معزولة — **محظورة** حتى موافقة المالك (خطة التشغيل في تقرير PHASE 2 §03).
4. `npm run db:migrate` على بيئة اختبار للتحقق من ترحيلات الفرع المدمج — **لم يُنفَّذ عمداً**.
5. تفعيل أول قاعدة ضريبية `ACTIVE` — قرار مالك بعد اعتماد قانوني (لا يفعّلها الكود).
