# WASIT — UNIFICATION PHASE 1 — التقرير النهائي

**التاريخ:** 2026-12-09 · **المستودع:** `/workspace/project/wasit-platform999` · **مرجع السلامة:** `/workspace/wasit-preservation/20261209T092811Z`

---

## 1. ما نُفِّذ

أُنشئ worktree مستقل `/workspace/integration` على فرع جديد `integration/unification-01` من `master@dbe4ac8`.
مساحة العمل الأصلية **لم تُلمس**: `HEAD=dbe4ac8`، `dirty=49`، نفس SHA للحالة.

| الخطوة | النتيجة |
| --- | --- |
| حفظ الـ49 تغييراً غير ملتزم | commit `1b77b0c` — 89 ملفاً، تطابق SHA-256 مع المصدر **89/89** |
| دمج 7 فروع معتمدة | 7 merge commits + 2 إصلاح/توثيق |
| إصلاح ما كسره الدمج | `aef76fd` |
| توثيق البنية والقرارات | `583cfc4` (`docs/UNIFICATION-01.md` + قسم في `AGENTS.md`) |
| مجموع الـcommits فوق master | **50** |

## 2. الفروع المدمجة

`docs/wcdc-edge-01-assessment` · `preservation/persist-02` · `demo/security-03` ·
`pr-02-admin-desks` · `pr-10-notification-preferences` · `obs-ops-01-wip` ·
`feature/wasit-complete-platform-profile-01` (+27 commitاً).

لكل فرع: `merge-base --is-ancestor` = صحيح، وعدد الملفات الموجودة في الفرع والغائبة عن HEAD = **0**.

## 3. قرارات الدمج (ملخّص)

- **`scheduler.ts`:** أُعيد بناؤه ليجمع مهام master الأحدث (WCDC sweep، RFQ expiry، heartbeat) مع
  `trackJob`/`markSchedulerStarted` من OBS-OPS-01؛ كل المهام صارت في خريطة `tracked`.
- **`backupStatus`:** نُقل إلى `lib/observability/backup-status.ts` وحده، وحُدِّث مستهلكه في GM.
- **`killSwitch`:** `await getAiExecutionSwitchState(db)` بمصدر `database|env|unavailable` (مفاتيح i18n موجودة).
- **`resolveAllowedHosts`:** صار يقبل env، ويقرأ `CORS_ORIGIN`، ويجرّد scheme/port؛ الاختبار `preview-hosts` يعمل.
- **الضرائب:** طبقتان بعقد صريح (P1 قرار + محرّك قواعد + جسر `integration.ts`)، لا نظامان متوازيان.
- **AI:** كل فروع AI مدمجة أصلاً؛ السطح واحد (`/api/ai` + `/api/admin/ai` + copilot) وبوابة أدوات واحدة.

## 4. غير المدمج — بقرار موثّق

| العنصر | السبب |
| --- | --- |
| `verify/wcdc-{11,12,13,15}` | إعادات تحقّق لـ PRs مدمجة؛ المحتوى حاضر (0 ملف غائب) |
| `origin/ci/repair-sandbox-2u-g-20261020-190057` | تفرّع قديم توقّف عند الترحيل 0026 (master عند 0052) |
| `origin/session-selftest-*` (5) | التزامات اختبار أدوات جلسة |
| `tests/_p205-*.test.ts` | ترويسة الملفات: «never committed» |
| `p1-test-isolation-01` dirty | `node_modules` فقط |

## 5. التحقق

| الفحص | النتيجة |
| --- | --- |
| `packages/server` tsc | 0 أخطاء |
| `packages/web` tsc | 0 أخطاء |
| `packages/web` vitest | 122/122 |
| `packages/web` vite build | ناجح |
| علامات تعارض | 0 |
| سطور D1 المفقودة بعد الدمج | 0 (سطر واحد تغيّر موضعه فقط) |
| شجرة `integration` | نظيفة |

**لم يُشغَّل:** `npm test` للخادم و`db:migrate` — يحتاجان قاعدة اختبار قابلة للتدمير وموافقة منفصلة.

## 6. ما تبقّى

1. وصل جسر الضرائب بـ`resolveTax` (يغيّر سلوك التشغيل — يحتاج اختبارات ومراجعة).
2. إعادة حساب عدّادات `docs/GAP_REGISTER.md` بعد PR-02 وPR-10.
3. تشغيل حزمة الخادم كاملة على `wasit_test` معزولة.
4. مراجعة بشرية لـ`AGENTS.md` و`docs/CHECKPOINT.md` بعد الاتحاد.
