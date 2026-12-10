# 04 — Worktrees والملفات المحفوظة

---

## 1. جدول الـ19 worktree

| # | المسار | الفرع | HEAD | متسخ | الحفظ |
| --- | --- | --- | --- | --- | --- |
| 1 | `/workspace/project/wasit-platform999` | `feat/obs-01-p2-5-monitoring-drills` | `dbe4ac8` | **49** | `preservation/original-dirty-2026-12` |
| 2 | `/workspace/integration` | `integration/unification-01` | `08a0423` | 0 | مرفوع |
| 3 | `/workspace/wt/p1-iso` | `p1-test-isolation-01` | `6b21027` | 2 | موثّق (node_modules) |
| 4 | `/workspace/wt/p2-05-audit` | detached | `a7fa4e7` | **3** | `preservation/wt-p2-05-audit-2026-12` |
| 5–16 | 12 worktree نظيفة: `/workspace/wt/{p2-01-hono,p2-02-pr4,voice-pack-01,wcdc-01,wcdc-04,wcdc-06,wcdc-08,wcdc-10,wcdc-11-integration,wcdc-12-verify,wcdc-13-verify,wcdc-15-verify}` | فروعها | متنوّع | 0 | الفروع مرفوعة |
| 17–19 | `/workspace/preserve/{complete,original,p205}` | فروع الحفظ | — | 0 | أُنشئت للجولة |

## 2. المستودع الأصلي — 89 ملفاً

| الفئة | العدد | أمثلة |
| --- | --- | --- |
| ملفات معدّلة | 26 | `src/lib/observability/alerts.ts`, `src/lib/media/*`, `modules/ai/*`, `web/src/App.tsx`, `AGENTS.md` |
| ملفات غير متتبّعة | 63 | `watchdog/**` (28 ملفاً), `docs/AD-P2-0*.md` (8), `features/monitoring/**` (4), اختبارات P2 (5) |

**الالتزام:** `b9e77cf` — 89 ملفاً · +13,169 / −66.
**التحقق:** 89/89 ملفاً متطابقة بايتاً ببايت مع الشجرة الأصلية (sha256).
**لقطة ما قبل الالتزام:** `_snapshots/original-20261210T121527Z/` (patch 139 KB + أرشيف 137 KB + status + SHA256SUMS).

## 3. `wt/p2-05-audit` — 3 ملفات

| الملف | الأسطر |
| --- | --- |
| `_p205-a-admin-ai.test.ts` | 233 |
| `_p205-b-commerce-b2b.test.ts` | 376 |
| `_p205-c-security-ops.test.ts` | 147 |

**الالتزام:** `dd2825a` (+756). اللقطة: `_snapshots/p205-20261210T121542Z/`.

## 4. `wt/p1-iso` — لا محتوى مؤلَّف

الملفان غير المتتبّعين كانا `node_modules` و`packages/server/node_modules`. حُفظ `status.txt` و`HEAD.txt` فقط.

## 5. لماذا لم نُعدّل أي worktree

كل الالتزامات بُنيت في **worktrees جديدة** (`/workspace/preserve/*`) من نفس HEAD المصدر:
- `git apply` للـpatch + فكّ الأرشيف غير المتتبّع.
- لا `checkout`، لا `reset`، لا `clean`، لا `stash` في الأشجار الأصلية.

النتيجة: الأشجار الثلاث المتسخة ما زالت متسخة كما كانت (49 / 2 / 3)، والمحتوى محفوظ في Git.
