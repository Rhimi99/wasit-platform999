# 06 — التحقق النهائي والاستعادة

**القاعدة:** نجاح `push` ليس دليلاً. كل بند أدناه تحقّق **من GitHub نفسه** (أرشيف الفرع البعيد) أو من الشجرة المحلية بعد الدفع.

---

## 1. الفحوص العشرة الإلزامية

| # | الفحص | الطريقة | النتيجة |
| --- | --- | --- | --- |
| 1 | عدد الفروع المحلية والبعيدة | `for-each-ref` مقابل `ls-remote --heads` | 80 محلي · 87 بعيد · **كل الفروع المحلية موجودة بعيداً بنفس SHA (0 اختلاف)** |
| 2 | commits الفريدة قبل/بعد | `git rev-list --count <b> --not --remotes` لكل فرع | قبل: 4 فروع/8 commits · **بعد: 0** |
| 3 | الملفات المتتبّعة وغير المتتبّعة | `git ls-files` + `status --ignored` | 637 ملفاً متتبّعاً على فرع الحفظ · لا ملف غير متتبّع متبقٍّ في `/workspace/preserve/*` |
| 4 | تعديلات worktrees | مقارنة sha256 ملفاً بملف | **89/89 متطابقة** (المستودع الأصلي) · 3/3 (p2-05) |
| 5 | المستودع الأصلي | `rev-parse` + `status` | `feat/obs-01-p2-5-monitoring-drills` @ `dbe4ac8` · **49 تغييراً كما كانت** |
| 6 | تقارير التدقيق والحفظ | استخراج أرشيف الفرع البعيد | 636/636 ملفاً موجود · البصمات مطابقة |
| 7 | ملفات البيانات والأصول | جرد + فحص حجم | لا ملف > 100 MB · الحزم 25.4/12.6 MB · المستثنى موثّق |
| 8 | SHA-256 للملفات والحزم | `sha256sum -c` على 636 صفاً من الأرشيف البعيد | **636 OK · 0 FAILED** |
| 9 | استعادة الفروع والملفات | `git bundle verify` + `git clone` + `git archive` | ✅ الحزمة كاملة (80 ref) · الاستخراج ناجح |
| 10 | مطابقة GitHub مع المحلي | `ls-remote` لكل فرع مقابل `rev-parse` | ✅ 80/80 |

## 2. تفاصيل الدليل

```
inventory_rows=636  ok=636  failed=0          # من git archive origin/preservation/complete-2026-12
identical=89        different=0               # المستودع الأصلي مقابل فرع الحفظ
local_branches=80   remote_heads=87  mismatches=0
unique_commits_branches=0
bundle_refs=80      git bundle verify → "The bundle records a complete history."
```

## 3. اختبار استعادة فعلي (نُفِّذ)

| الخطوة | النتيجة |
| --- | --- |
| `git archive origin/preservation/complete-2026-12 \| tar -x -C /tmp/verify-remote` | ✅ |
| `sha256sum -c` على 636 صفاً داخل الشجرة المستخرجة | ✅ 636/636 |
| `git clone preservation/bundles/all-refs-2026-12-10.bundle /tmp/bundle-clone` | ✅ |
| `git for-each-ref` داخل النسخة | ✅ 80 مرجعاً، منها الفروع الثمانية المفتاحية |

## 4. دليل على أن المستودع الأصلي لم يتغيّر

| القياس | قبل الجولة | بعد الجولة |
| --- | --- | --- |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` | نفسه |
| HEAD | `dbe4ac8` | نفسه |
| عدد التغييرات | 49 | 49 |
| محتوى الملفات | — | 89/89 مطابق للفرع المحفوظ |

## 5. دليل على أن `master` وPR لم يتغيّرا

| العنصر | القيمة |
| --- | --- |
| `origin/master` | `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9` (قبل وبعد) |
| PR #22 | `state=open` · `draft=true` · `merged=false` · `head=08a0423` |

## 6. إعادة التحقق لاحقاً

```bash
git clone https://github.com/Rhimi99/wasit-platform999.git w
cd w && git checkout preservation/complete-2026-12
awk -F'\t' 'NR>1{print $3"  "$1}' preservation/INVENTORY.tsv | sha256sum -c | grep -vc ': OK'   # يجب أن يكون 0
git bundle verify preservation/bundles/all-refs-2026-12-10.bundle
```
