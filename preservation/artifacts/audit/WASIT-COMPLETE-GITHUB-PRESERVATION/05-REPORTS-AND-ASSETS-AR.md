# 05 — التقارير والأصول

كل ما يلي موجود على `preservation/complete-2026-12` تحت `preservation/`، ومُدرج في `INVENTORY.tsv` ببصمة SHA-256.

---

## 1. المجموعات

| المجموعة | المصدر | الحجم | الملفات | المحتوى |
| --- | --- | --- | --- | --- |
| `artifacts/audit` | `/workspace/audit` | 8.1 MB | 498 | كل تدقيقات المراحل: AI Gateway، WCDC، OBS-01، التوحيد PHASE 2/3/4، حفظ 2026-12-09، تقارير الحفظ |
| `artifacts/reports` | `/workspace/reports` | 3.5 MB | 77 | تقارير الإطلاق، التدقيق الكامل، الأسواق العالمية، قرارات المالك |
| `artifacts/delivery` | `/workspace/delivery` | 2.4 MB | 4 | ملف المنصة الكامل (PDF/HTML) |
| `artifacts/backup` | `/workspace/backup` | 252 KB | 7 | أرشيف AI Tool Gateway |
| `artifacts/smtp-setup` | `/workspace/smtp-setup` | 16 KB | 3 | قالب + سكربتان (بلا أسرار) |
| `prior/20261209T092811Z` | `/workspace/wasit-preservation/...` | 30 MB | 28 | بيانات حفظ 2026-12-09: manifests، حزم refs، patch العمل، تقارير، بصمات أسرار، checksums للقواعد والأصول |
| `bundles` | مُنشأة | 37 MB | 2 | `all-refs-2026-12-10.bundle` (25.4 MB) + demo bundle (12.6 MB) |
| `_snapshots` | مُنشأة | 332 KB | 11 | لقطات ما قبل الالتزام لكل شجرة متسخة |
| `branches` + `worktrees` + `INVENTORY.tsv` | مُنشأة | ~120 KB | 4 | فهارس |

## 2. الحزم (Restore bundles)

| الحزمة | الحجم | التحقق |
| --- | --- | --- |
| `all-refs-2026-12-10.bundle` | 25.4 MB | `git bundle verify` → "records a complete history" · 80 ref |
| `wasit-platform999-demo-20261122T101423Z.bundle` | 12.6 MB | `git bundle verify` → complete · HEAD `9f2d7d9` |
| `prior/.../10-git/wasit-all-refs-20261209T092811Z.bundle` | 25.2 MB | حزمة حفظ 2026-12-09 (كما هي) |
| `prior/.../10-git/wasit-tax-chain-20261209T092811Z.bundle` | 2.7 MB | سلسلة الضرائب (كما هي) |

**ملاحظة دقيقة:** الحزمة `all-refs-2026-12-10` التُقطت بعد إنشاء فروع الحفظ الثلاثة، لذا
`preservation/complete-2026-12` داخلها يشير إلى `08a0423` (أساس الفرع) لا إلى رأس الالتزامات الخمسة.
هذا مقصود: الفرع نفسه (بكل ملفاته) موجود على GitHub، وإدراج حزمة تحتوي نفسها غير ممكن.

## 3. ما يُمكِن استرجاعه من هذه المجموعات

| ما | كيف |
| --- | --- |
| تاريخ Git كامل | `git clone all-refs-2026-12-10.bundle` |
| حالة العمل غير المُعمَّد | patch + untracked archive في `_snapshots/original-*` |
| كل تقرير تدقيق | نسخة طبق الأصل تحت `artifacts/audit` |
| كل أصل/تسليم | `artifacts/delivery`, `artifacts/reports` |

## 4. ما لا يُمكِن استرجاعه من GitHub

انظر `07-EXCLUSIONS-AR.md`: قواعد البيانات الفيزيائية، نسخ القواعد الاحتياطية، أرشيفات الأصول الكبيرة، ومخزن الأسرار.
