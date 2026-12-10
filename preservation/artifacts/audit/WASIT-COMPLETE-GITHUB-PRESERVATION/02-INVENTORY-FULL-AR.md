# 02 — الجرد الكامل

جرد فعلي جديد (لا يعتمد على تقرير سابق). كل صف له حالة حفظ وحالة تحقق.

---

## 1. نطاق الجرد

| النوع | العدد | التفصيل |
| --- | --- | --- |
| Worktrees | **19** | 16 قبل الجولة + 3 أنشئت للحفظ |
| فروع محلية | **80** | 77 قبل + 3 حفظ |
| فروع بعيدة (قبل) | **48** | — |
| فروع بعيدة (بعد) | **54** | +6 (3 حفظ + 3 verify… انظر §3) |
| Tags | 1 محلي / 1 بعيد | `v1.0.0` |
| فروع بـcommits فريدة | **4 → 0** | 8 commits |
| Worktrees متسخة | **3** | 49 + 2 + 3 ملفاً |
| مجلدات تقارير | 5 | audit · reports · delivery · backup · smtp-setup |
| حفظ سابق | 1 | `wasit-preservation/20261209T092811Z` |
| حزم Git | 3 | حزمة جديدة + حزمتان سابقتان + حزمة demo |

## 2. جدول الجرد المركزي

| # | المسار | النوع | الفرع/worktree | SHA | حالة الحفظ | حالة التحقق |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `integration/` (worktree) | شجرة عمل | `integration/unification-01` | `08a0423` | `GITHUB` | ✅ diff = 0 |
| 2 | `project/wasit-platform999` (worktree) | شجرة عمل متسخة | `feat/obs-01-p2-5-monitoring-drills` | `dbe4ac8` | `GITHUB` (فرع حفظ) | ✅ 89/89 |
| 3 | `wt/p1-iso` | شجرة عمل | `p1-test-isolation-01` | `6b21027` | موثّق فقط | ✅ لا محتوى |
| 4 | `wt/p2-05-audit` | شجرة عمل متسخة | detached | `a7fa4e7` | `GITHUB` (فرع حفظ) | ✅ 3/3 |
| 5 | `wt/p2-01-hono` … `wt/wcdc-15-verify` (12 worktree) | أشجار نظيفة | فروعها | متنوّع | `GITHUB` (الفروع مرفوعة) | ✅ 0 تغييرات |
| 6 | `verify/wcdc-11-stack` | فرع | — | `6c4e94f` | `GITHUB` | ✅ |
| 7 | `verify/wcdc-12-on-master` | فرع | — | `f39ff49` | `GITHUB` | ✅ |
| 8 | `verify/wcdc-13-on-master` | فرع | — | `c4ef5e4` | `GITHUB` | ✅ |
| 9 | `verify/wcdc-15-on-master` | فرع | — | `66bf453` | `GITHUB` | ✅ |
| 10 | `audit/` | تقارير | — | — | `GITHUB` | ✅ 498 ملفاً |
| 11 | `reports/` | تقارير | — | — | `GITHUB` | ✅ 77 ملفاً |
| 12 | `delivery/` | تسليمات | — | — | `GITHUB` | ✅ 4 ملفات |
| 13 | `backup/` | أرشيف هندسي | — | — | `GITHUB` | ✅ 7 ملفات |
| 14 | `smtp-setup/` | سكربتات | — | — | `GITHUB` | ✅ 3 ملفات |
| 15 | `wasit-preservation/20261209T092811Z/` | حفظ سابق | — | — | جزئي `GITHUB` | ✅ 28 ملفاً |
| 16 | `backups/` | نسخ قواعد | — | — | `LOCAL_ONLY` | موثّق |
| 17 | `recovery/` | أرشيفات | — | — | `LOCAL_ONLY` | موثّق |
| 18 | `pgdata*` (10) | قواعد فيزيائية | — | — | `LOCAL_ONLY` | موثّق |
| 19 | `secrets/` | أسرار | — | — | `EXCLUDED_SECRET` | موثّق |
| 20 | `wasit-platform999-demo-*.bundle` | حزمة | — | `9f2d7d9` | `GITHUB` | ✅ verify |
| 21 | `pglog-rl01/`, `pgsock-rl01/` | سجلات تشغيل | — | — | `LOCAL_ONLY` | موثّق |

## 3. ملاحظة على عدد الفروع البعيدة

قبل الجولة: 48. رُفع 6 فروع جديدة (`preservation/complete-2026-12`, `preservation/original-dirty-2026-12`,
`preservation/wt-p2-05-audit-2026-12`, و3 من `verify/*`… الرابع `verify/wcdc-11-stack` أيضاً جديد) ⇒ **54**.

## 4. البصمات

الملف المرجعي: `preservation/INVENTORY.tsv` على فرع `preservation/complete-2026-12`
(636 صفاً: المسار، الحجم، SHA-256، المصدر، الحالة، التحقق).

## 5. ما لم يُعثر عليه

لا يوجد عمل مؤلَّف بلا مرجع: كل فرع له HEAD مسجَّل، وكل ملف متسخ إما حُفظ أو وُثّق كـ`LOCAL_ONLY`.
