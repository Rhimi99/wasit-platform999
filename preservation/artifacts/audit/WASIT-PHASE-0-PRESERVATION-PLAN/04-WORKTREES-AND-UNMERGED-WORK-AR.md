# 04 — worktrees والأعمال غير المدموجة

---

## 1. الفروع غير المدموجة (35)

| الفرع | الرأس | تقدّم على master | نسخة بعيدة | مرات الظهور في bundles |
| --- | --- | --- | --- | --- |
| `feature/wasit-complete-platform-profile-01` | `f5a6aac` | 27 | ❌ **محلي فقط** | 1 |
| `feature/wasit-institutional-dossier-01` | `50d4dee` | 26 | ❌ **محلي فقط** | 4 |
| `feature/wasit-a03-owner-decision-record-01` | `b30942e` | 25 | ❌ **محلي فقط** | 6 |
| `feature/wasit-a03-launch-scope-decision-01` | `27be2be` | 24 | ❌ **محلي فقط** | 8 |
| `feature/tn-phase-0-owner-actions-02` | `7b64b3b` | 23 | ❌ **محلي فقط** | 10 |
| `feature/tn-phase-0-owner-actions-01` | `f499117` | 22 | ❌ **محلي فقط** | 12 |
| `feature/tn-owner-action-pack-01` | `36c6ad5` | 21 | ❌ **محلي فقط** | 14 |
| `feature/external-launch-readiness-closure-01` | `4b7e42c` | 20 | ❌ **محلي فقط** | 15 |
| `feature/tn-pilot-admin-ui-verification-01` | `365e2fc` | 19 | ❌ **محلي فقط** | 17 |
| `feature/tn-pilot-admin-operations-01` | `8ee6277` | 18 | ❌ **محلي فقط** | 19 |
| `feature/tn-commercial-pilot-protocol-01` | `026acef` | 17 | ❌ **محلي فقط** | 21 |
| `feature/tn-pilot-reliability-closure-01` | `062e82b` | 16 | ❌ **محلي فقط** | 23 |
| `feature/tn-commercial-pilot-readiness-01` | `81c32a3` | 15 | ❌ **محلي فقط** | 25 |
| `feature/tn-economic-evidence-closure-01` | `36f2dd7` | 13 | ❌ **محلي فقط** | 28 |
| `feature/tn-measured-economic-pilot-01` | `2d287a2` | 12 | ❌ **محلي فقط** | 29 |
| `feature/market-economic-scenarios-01` | `8fe234d` | 11 | ❌ **محلي فقط** | 30 |
| `feature/intermediary-commission-tax-legal-01` | `1c663ee` | 9 | ❌ **محلي فقط** | 32 |
| `feature/tax-market-entry-gate-01` | `83a7d48` | 8 | ❌ **محلي فقط** | 33 |
| `feature/tax-remaining-51-verification-01` | `cf20159` | 7 | ❌ **محلي فقط** | 34 |
| `feature/tax-official-sources-verification-01` | `a17eedf` | 6 | ❌ **محلي فقط** | 35 |
| `verify/wcdc-11-stack` | `6c4e94f` | 5 | ❌ **محلي فقط** | 41 |
| `feature/global-tax-engine-01` | `b985f6c` | 5 | ❌ **محلي فقط** | 36 |
| `pr-10-notification-preferences` | `3d33fdc` | 4 | ✅ origin/pr-10-notification-pr | — |
| `feature/market-db-validation-01` | `84d6c90` | 4 | ❌ **محلي فقط** | 37 |
| `feature/global-market-intelligence-01` | `86a702e` | 3 | ❌ **محلي فقط** | 39 |
| `pr-02-admin-desks` | `666aa66` | 2 | ✅ origin/pr-02-admin-desks  | — |
| `obs-ops-01-wip` | `dd06d0d` | 2 | ✅ origin/obs-ops-01-wip  | — |
| `demo/security-03` | `85f0d37` | 2 | ✅ origin/demo/security-03  | — |
| `verify/wcdc-15-on-master` | `66bf453` | 1 | ❌ **محلي فقط** | 41 |
| `verify/wcdc-13-on-master` | `c4ef5e4` | 1 | ❌ **محلي فقط** | 41 |
| `verify/wcdc-12-on-master` | `f39ff49` | 1 | ❌ **محلي فقط** | 41 |
| `preview/global-market-activation-01` | `ae46d85` | 1 | ❌ **محلي فقط** | 40 |
| `preservation/persist-02` | `54a60c0` | 1 | ✅ origin/preservation/persist- | — |
| `docs/wcdc-edge-01-assessment` | `ba4d10b` | 1 | ✅ origin/docs/wcdc-edge-01-ass | — |
| `demo/public-url` | `9f2d7d9` | 1 | ✅ origin/demo/public-url origi | — |

**قراءة:** 28 فرعاً محلياً فقط (بلا نسخة على GitHub) — لكن **كلها موجودة في bundle واحد على الأقل** عدا ما لا يحتوي تغييرات (0 تقدّم).

---

## 2. سلسلة العمل الواحدة

الفروع الـ35 ليست 35 عملاً مستقلاً، بل **سلسلة واحدة متتابعة** بُنيت 2026-12-03 → 12-05:

```
master (aa573e7)
 └─ market-economic-scenarios-01      (11)
     └─ tn-measured-economic-pilot-01 (12)
         └─ tn-economic-evidence-closure-01 (13)
             └─ tn-commercial-pilot-readiness-01 (15)
                 └─ tn-pilot-reliability-closure-01 (16)
                     └─ tn-commercial-pilot-protocol-01 (17)
                         └─ tn-pilot-admin-operations-01 (18)
                             └─ tn-pilot-admin-ui-verification-01 (19)
                                 └─ external-launch-readiness-closure-01 (20)
                                     └─ tn-owner-action-pack-01 (21)
                                         └─ tn-phase-0-owner-actions-01 (22)
                                             └─ tn-phase-0-owner-actions-02 (23)
                                                 └─ wasit-a03-launch-scope-decision-01 (24)
                                                     └─ wasit-a03-owner-decision-record-01 (25)
                                                         └─ wasit-institutional-dossier-01 (26)
                                                             └─ wasit-complete-platform-profile-01 (27) ★
```

بالإضافة إلى سلسلة الضرائب الفرعية (6–9) وسلسلة WCDC verify (1–5).

**★ = أعلى نقطة.** حفظ هذا الفرع وحده يحفظ **كل** commits السلسلة.

---

## 3. worktrees (14)

| worktree | الفرع | الرأس | تقدّم | تغييرات | الحجم | نسخة بعيدة |
| --- | --- | --- | --- | --- | --- | --- |
| `p1-iso` | `p1-test-isolation-01` | `6b21027` | 0 | 2 | 44M | 19 |
| `p2-01-hono` | `wasit-p2-01-hono-security` | `e4cc3c8` | 0 | 0 | 258M | 17 |
| `p2-02-pr4` | `wasit-p2-02-pr4-conflicts` | `c184890` | 0 | 0 | 264M | 16 |
| `p2-05-audit` | `HEAD` | `a7fa4e7` | 0 | 3 | 334M | 1 |
| `voice-pack-01` | `fix/voice-pack-repair-01` | `b797be3` | 0 | 0 | 646M | 15 |
| `wcdc-01` | `feat/wcdc-02-security-read-delegation` | `6693101` | 0 | 0 | 269M | 11 |
| `wcdc-04` | `fix/wcdc-hardening-01` | `78fc83d` | 0 | 0 | 353M | 9 |
| `wcdc-06` | `fix/wcdc-06-review-followups` | `fd722db` | 0 | 0 | 350M | 9 |
| `wcdc-08` | `fix/wcdc-08-ci-branch-filters` | `7a70a2b` | 0 | 0 | 333M | 8 |
| `wcdc-10` | `fix/wcdc-10-delegation-cap` | `4f696a0` | 0 | 0 | 325M | 9 |
| `wcdc-11-integration` | `verify/wcdc-11-stack` | `6c4e94f` | 5 | 0 | 325M | 0 |
| `wcdc-12-verify` | `verify/wcdc-12-on-master` | `f39ff49` | 1 | 0 | 325M | 0 |
| `wcdc-13-verify` | `verify/wcdc-13-on-master` | `c4ef5e4` | 1 | 0 | 325M | 0 |
| `wcdc-15-verify` | `verify/wcdc-15-on-master` | `66bf453` | 1 | 0 | 325M | 0 |

| الإجمالي | 14 worktree | — | **8 commits** غير مدموجة | 5 ملفات | **2.9GB** | 10 منها على GitHub |
| --- | --- | --- | --- | --- | --- | --- |

---

## 4. الأعمال غير الملتزمة داخل worktrees

| worktree | الفرع | الملف | الحجم | SHA-256 |
| --- | --- | --- | --- | --- |
| `p2-05-audit` | **detached HEAD** (`a7fa4e7`) | `packages/server/tests/_p205-a-admin-ai.test.ts` | 10,587B | `1dcc03b4e481e415…` |
| `p2-05-audit` | detached | `packages/server/tests/_p205-b-commerce-b2b.test.ts` | 16,195B | `85eaa7be975415c0…` |
| `p2-05-audit` | detached | `packages/server/tests/_p205-c-security-ops.test.ts` | 6,130B | `a8920e200c3bbc35…` |
| `p1-iso` | `p1-test-isolation-01` | `node_modules/` (مجلدان) | — | قابل للتوليد — **ليس عملاً** |

**الخطر:** الملفات الثلاثة في **detached HEAD** — أي `git checkout` أو `git clean` يفقدها نهائياً، ولا نسخة لها في أي bundle.

---

## 5. مصفوفة التغطية

| العمل | في master؟ | على GitHub؟ | في bundle؟ | نسخ | الخطر |
| --- | --- | --- | --- | --- | --- |
| سلسلة الضرائب/الطيار (27 commit) | ❌ | ❌ | ✅ (6–39 مرة) | 2 محلياً | 🟡 |
| `verify/wcdc-11/12/13/15` (8 commit) | ❌ (مكرر فعلياً) | ❌ | ✅ (41 مرة) | 2 محلياً | 🟢 |
| `ci/repair-sandbox` (45 commit) | ❌ | ✅ | ✅ | 3 | 🟢 |
| 8 فروع بعيدة قديمة | ❌ | ✅ | جزئياً | 2 | 🟢 |
| **3 ملفات p2-05** | ❌ | ❌ | ❌ | **1** | 🔴 |
| **49 تغييراً في الشجرة** | ❌ | ❌ | ❌ | **1** | 🔴 |

---

## 6. خطة الحفظ

| # | الخطوة | الناتج |
| --- | --- | --- |
| 4.1 | `git bundle create git/wasit-all-refs-<stamp>.bundle --all` | كل الفروع + refs/backup + refs/recovery + tag |
| 4.2 | `git bundle create git/wasit-tax-chain-<stamp>.bundle master..feature/wasit-complete-platform-profile-01` | سلسلة الـ27 commit مستقلة |
| 4.3 | أرشيف الملفات الثلاثة | `worktrees/p205-tests.tar.gz` + بصمات |
| 4.4 | `git worktree list --porcelain > worktrees/list.txt` | جرد قابل للاستعادة |
| 4.5 | تصدير كل worktree متسخ كـpatch | `worktrees/<name>.patch` |
| 4.6 | (اختياري) دفع الفروع المحلية كفروع بعيدة | `git push origin feature/...` — **بقرار مالك** |

**معيار القبول:** `git bundle verify` ناجح + `git bundle list-heads` يحتوي 76 head + `refs/backup/*` + `refs/recovery/*` + `refs/tags/*`.

---

## 7. الاستعادة

```bash
git clone /workspace/wasit-preservation/git/wasit-all-refs-<stamp>.bundle wasit-restore
cd wasit-restore && git branch -a | wc -l     # يجب = 76 + البعيدة
git checkout feature/wasit-complete-platform-profile-01
git log --oneline -1                           # f5a6aac
```
