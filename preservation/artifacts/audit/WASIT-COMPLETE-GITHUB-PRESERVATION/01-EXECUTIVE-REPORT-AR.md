# WASIT — الحفظ الشامل في GitHub · التقرير التنفيذي

**التاريخ:** 2026-12-10 · **المستودع:** `Rhimi99/wasit-platform999` · **الحكم:** ✅ **اكتمل الحفظ** (مع استثناءات معلنة)

---

## 1. النتيجة في سطر

كل عمل **فريد** موجود على الجهاز أصبح الآن على GitHub: **0 فرع فيه commits غير محفوظة** (كان 4 فروع / 8 commits)،
و**89 ملفاً غير مُعمَّد** صار نسخة مستعادة كاملة، و**636 ملف توثيق/تدقيق** (+8 تقارير هذه الجولة = **644**) مع بصمات SHA-256 متطابقة على GitHub.

## 2. الفروع والروابط

| العنصر | الرابط | SHA |
| --- | --- | --- |
| فرع الحفظ الرئيسي | https://github.com/Rhimi99/wasit-platform999/tree/preservation/complete-2026-12 | `5dd8ef0` |
| حالة المستودع الأصلي غير المُعمَّدة | https://github.com/Rhimi99/wasit-platform999/tree/preservation/original-dirty-2026-12 | `b9e77cf` |
| مسودات اختبار P2-05 | https://github.com/Rhimi99/wasit-platform999/tree/preservation/wt-p2-05-audit-2026-12 | `dd2825a` |
| `verify/wcdc-11-stack` | https://github.com/Rhimi99/wasit-platform999/tree/verify/wcdc-11-stack | `6c4e94f` |
| `verify/wcdc-12-on-master` | https://github.com/Rhimi99/wasit-platform999/tree/verify/wcdc-12-on-master | `f39ff49` |
| `verify/wcdc-13-on-master` | https://github.com/Rhimi99/wasit-platform999/tree/verify/wcdc-13-on-master | `c4ef5e4` |
| `verify/wcdc-15-on-master` | https://github.com/Rhimi99/wasit-platform999/tree/verify/wcdc-15-on-master | `66bf453` |
| فرع التجميع (سابق) | https://github.com/Rhimi99/wasit-platform999/tree/integration/unification-01 | `08a0423` |
| PR #22 | https://github.com/Rhimi99/wasit-platform999/pull/22 | **open · draft · غير مدموج** |

## 3. ماذا حُفظ وأين

| العمل | قبل الحفظ | الآن | الآلية |
| --- | --- | --- | --- |
| فروع بـcommits فريدة | 4 فروع / 8 commits | **0** | رفع بأسمائها الأصلية |
| المستودع الأصلي غير المُعمَّد | 26 معدّلاً + 63 غير متتبّع | نسخة كاملة | فرع `preservation/original-dirty-2026-12` |
| worktree `p2-05-audit` | 3 ملفات اختبار | نسخة كاملة | فرع `preservation/wt-p2-05-audit-2026-12` |
| worktree `p1-iso` | node_modules فقط | موثّق | لا محتوى مؤلَّف |
| تقارير التدقيق/التسليم | 8.1M + 3.5M + 2.4M + 252K | على GitHub | `preservation/artifacts/**` |
| حفظ 2026-12-09 السابق | 30M (بيانات وصفية وحزم) | على GitHub | `preservation/prior/**` |
| حزم الاستعادة | — | 37M | `preservation/bundles/**` |

## 4. البصمات والتحقق

| الفحص | النتيجة |
| --- | --- |
| ملفات في `INVENTORY.tsv` | **644** (636 أرشيف + 8 تقارير) |
| تحقق SHA-256 من **GitHub** (استخراج أرشيف الفرع البعيد) | **644/644 ✅ · 0 فشل** |
| مقارنة ملفات المستودع الأصلي 89/89 | **89 متطابقة · 0 مختلفة** |
| الفروع التي تحمل commits غير محفوظة | **0** |
| SHAs: محلي = بعيد | ✅ لكل الفروع الثمانية |
| استعادة من الحزمة | ✅ `git bundle verify` + clone ناجح · 80 ref |
| المستودع الأصلي | ✅ `dbe4ac8` · 49 تغييراً كما كانت |
| `master` | ✅ لم يتغيّر (`dbe4ac8`) |
| PR #22 | ✅ مفتوح · draft · غير مدموج |

## 5. الاستثناءات (معلنة، غير مرفوعة)

| العنصر | الحجم | السبب |
| --- | --- | --- |
| `/workspace/secrets/` | 16 KB | بيانات اعتماد حيّة |
| مجموعات PostgreSQL الفيزيائية (`pgdata*`) | عدة GB | بيانات شخصية + حجم |
| `/workspace/backups/` | 1.2 GB | نسخ قواعد + حجم |
| `/workspace/recovery/` | 1.3 GB | أرشيفات ضخمة |
| حفظ 2026-12-09: `50-database/` | 260 MB | بيانات شخصية |
| حفظ 2026-12-09: `60-assets/` | 355 MB | حجم (piper 272M + media 98M) |
| `node_modules/` | عدة GB | تبعيات قابلة لإعادة التثبيت |

**بصمات المستثنى محفوظة**: `50-database-metadata/SHA256SUMS` و`60-assets-metadata/SHA256SUMS` على GitHub.

## 6. ما لم يحدث (التزاماً بالتفويض)

لا force push · لا حذف فروع/worktrees · لا reset/clean/checkout · لا إعادة كتابة تاريخ ·
لا دمج في `master` · لا إغلاق PR #22 · لا تشغيل قواعد بيانات أو migrations · لا تثبيت أدوات · لا رفع أسرار.

## 7. الملفات التفصيلية

`02-INVENTORY-FULL-AR.md` · `03-BRANCHES-AND-COMMITS-AR.md` · `04-WORKTREES-AND-FILES-AR.md` ·
`05-REPORTS-AND-ASSETS-AR.md` · `06-VERIFICATION-AND-RESTORE-AR.md` · `07-EXCLUSIONS-AR.md`
