# 07 — قائمة تنفيذ الحفظ

**الحالة:** جاهزة للتنفيذ — **بانتظار موافقة المالك**.
**المدة المقدرة:** 60–90 دقيقة (بدون تثبيت PostgreSQL) · +30 دقيقة مع تثبيته.
**المساحة المطلوبة:** ~700MB (المتاح 16GB).

---

## المرحلة أ — التحقق قبل البدء (5 دقائق)

| # | الأمر | معيار القبول |
| --- | --- | --- |
| A1 | `cd /workspace/project/wasit-platform999 && git rev-parse HEAD` | `dbe4ac8…` |
| A2 | `git status --porcelain \| wc -l` | **49** |
| A3 | `git status --porcelain \| sha256sum` | `185fffd9…48a5` |
| A4 | `git for-each-ref \| wc -l` | **127** |
| A5 | `git worktree list \| wc -l` | **15** |
| A6 | `df -h /workspace \| tail -1` | ≥ 5GB متاح |

**إذا اختلف أي رقم → توقف. لا تُنشئ أي حزمة.**

---

## المرحلة ب — إنشاء المخزن (دقيقة)

```bash
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BASE=/workspace/wasit-preservation/$STAMP
mkdir -p $BASE/{00-MANIFEST,10-git,20-worktree,30-reports,40-worktrees,50-database,60-assets,70-secrets,90-verify}
```

| معيار القبول |
| --- |
| 9 مجلدات منشأة تحت مسار يحمل طابعاً زمنياً جديداً |

---

## المرحلة ج — Git (5 دقائق)

| # | الأمر | الناتج | القبول |
| --- | --- | --- | --- |
| C1 | `git bundle create $BASE/10-git/wasit-all-refs-$STAMP.bundle --all` | ~25–30MB | `git bundle verify` = OK |
| C2 | `git bundle list-heads … \| wc -l` | — | **≥ 80** |
| C3 | `git bundle create $BASE/10-git/wasit-tax-chain-$STAMP.bundle master..feature/wasit-complete-platform-profile-01` | ~24MB | 27 commit |
| C4 | `sha256sum $BASE/10-git/*.bundle > $BASE/10-git/SHA256SUMS` | — | ملفان |
| C5 | `git for-each-ref --format='%(refname) %(objectname)' > $BASE/00-MANIFEST/REFS-$STAMP.tsv` | — | 127 سطراً |

**ملاحظة:** `--all` يضم `refs/heads/*` + `refs/remotes/*` + `refs/backup/*` + `refs/recovery/*` + `refs/tags/*` — أي يشمل الـ3 مراجع الفريدة (`88a1832`, `737a674`, `a8cdb67`).

---

## المرحلة د — الشجرة العاملة (5 دقائق)

| # | الأمر | الناتج |
| --- | --- | --- |
| D1 | `git diff HEAD --binary > $BASE/20-worktree/10-modified.patch` | 26 ملفاً |
| D2 | `git ls-files --others --exclude-standard -z \| tar -czf $BASE/20-worktree/11-untracked.tar.gz --null -T -` | 63 ملفاً |
| D3 | `git stash create` → `git update-ref refs/preserved/wip-$STAMP <sha>` | commit لقطة |
| D4 | `sha256sum` للملفات الـ63 → `12-worktree-sha256.txt` | — |
| D5 | `git write-tree > 13-index-tree.txt` | بصمة الفهرس |

**قبول:** `git apply --check` على استنساخ نظيف = نجاح · `tar -tzf` = 63 سطراً.

**تحذير:** D3 يُنشئ commit داخل `.git` فقط (بلا تغيير للشجرة/الفهرس) — لا `git stash push`.

---

## المرحلة هـ — التقارير (3 دقائق)

| # | الأمر | الناتج |
| --- | --- | --- |
| E1 | `tar -czf $BASE/30-reports/ALL-AUDIT-$STAMP.tar.gz -C /workspace audit/` | ~2MB |
| E2 | `find /workspace/audit -type f -exec sha256sum {} + > $BASE/30-reports/FILES-sha256.txt` | 340+ سطراً |
| E3 | توليد `INDEX.tsv` (مجلد، ملفات، بصمة، تاريخ) | — |

**قبول:** `tar -tzf \| wc -l` = 352 · استعادة مجلد واحد يطابق بصماته.

---

## المرحلة و — worktrees (3 دقائق)

| # | الأمر | الناتج |
| --- | --- | --- |
| F1 | `git worktree list --porcelain > $BASE/40-worktrees/list.txt` | 15 مدخلاً |
| F2 | `tar -czf $BASE/40-worktrees/p205-tests.tar.gz -C /workspace/wt/p2-05-audit packages/server/tests/_p205-*.test.ts` | 3 ملفات |
| F3 | `sha256sum` للملفات الثلاثة | — |
| F4 | لكل worktree متسخ: `git -C <wt> diff > patches/<name>.patch` | p1-iso (node_modules فقط → يُسجَّل كمستثنى) |

**قبول:** بصمات الملفات الثلاثة = `1dcc03b4…`, `85eaa7be…`, `a8920e20…`.

---

## المرحلة ز — الأصول (10 دقائق)

| # | الأمر | الناتج |
| --- | --- | --- |
| G1 | `tar -czf $BASE/60-assets/vendor-piper-$STAMP.tar.gz -C packages/server vendor/` | ~150MB |
| G2 | `tar -czf $BASE/60-assets/wasit-media-$STAMP.tar.gz -C packages/server .wasit-media/ artifacts/` | ~90MB |
| G3 | `sha256sum` للاثنين | — |

**قبول:** حجم الأرشيف ≤ 300MB · عدد الملفات المستخرجة = 370 + 114.

---

## المرحلة ح — قواعد البيانات (20–50 دقيقة · **بقرار منفصل**)

| # | الأمر | ملاحظة |
| --- | --- | --- |
| H1 | `sudo apt-get install -y postgresql-17 postgresql-client-17` | يثبّت الثنائيات (لا يشغّل خدمة) |
| H2 | لكل عنقود: `sudo tar -czf $BASE/50-database/<cluster>-$STAMP.tar.gz --exclude=postmaster.pid --exclude=postmaster.opts --exclude=pg_stat_tmp -C /workspace <cluster>` | ×10 |
| H3 | نسخ عنقود واحد إلى `/tmp` وتشغيله على 5439 | **على النسخة فقط** |
| H4 | `psql -p 5439 -c "select datname from pg_database"` → `DATABASES.md` | يحلّ ألغاز OIDs |
| H5 | `pg_dump -Fc` لكل قاعدة أعمال + `pg_dumpall --globals-only` | 3–5 ملفات |
| H6 | إيقاف نسخة `/tmp` وحذفها | لا مساس بالأصل |

**قبول:** 10 أرشيفات + ≥4 dumps + `DATABASES.md` بأسماء مؤكدة.

**⚠️ H1–H6 تتطلب موافقة منفصلة** (تثبيت حزم + تشغيل عملية).

---

## المرحلة ط — الأسرار (اختياري · دقيقتان)

```bash
tar -czf - .env.demo .env.demo.secrets | gpg -c --batch --passphrase-fd 3 3< <(pass show wasit/preservation) > $BASE/70-secrets/env-$STAMP.tar.gz.gpg
```
**بديل آمن:** تسجيل الأسماء والبصمات فقط دون المحتوى.

---

## المرحلة ي — البيان والتحقق (5 دقائق)

| # | الأمر | القبول |
| --- | --- | --- |
| Y1 | `cd $BASE && find . -type f -exec sha256sum {} + \| sort -k2 > 00-MANIFEST/SHA256-MASTER.txt` | يغطي 100% |
| Y2 | `sha256sum -c 00-MANIFEST/SHA256-MASTER.txt` | كل الأسطر OK |
| Y3 | `git bundle verify 10-git/*.bundle` | OK |
| Y4 | `du -sh $BASE` | ≤ 800MB |
| Y5 | كتابة `00-MANIFEST/INDEX.md` + `TIMELINE.tsv` | مدخل واحد على الأقل |

---

## المرحلة ك — تمرين استعادة (10 دقائق)

| # | الفحص | القبول |
| --- | --- | --- |
| K1 | `git clone <bundle> /tmp/verify-git` | 76 فرعاً محلياً |
| K2 | `git log --oneline -1 feature/wasit-complete-platform-profile-01` | `f5a6aac` |
| K3 | `git apply --check 10-modified.patch` في نسخة نظيفة | نجاح |
| K4 | `tar -xzf 11-untracked.tar.gz -C /tmp/u && cd /tmp/u && sha256sum -c …` | نجاح |
| K5 | `tar -xzf ALL-AUDIT … -C /tmp/r` ومقارنة عدد الملفات | 352 |
| K6 | حذف `/tmp/verify-*` | — |

**إن فشل أي فحص: لا تُعلن النجاح، ولا تحذف الحزمة، وسجّل الفشل في TIMELINE.**

---

## المرحلة ل — التحقق الختامي (5 دقائق)

| # | الفحص | يجب أن يبقى |
| --- | --- | --- |
| L1 | `git rev-parse HEAD` | `dbe4ac8…` |
| L2 | `git rev-parse --abbrev-ref HEAD` | `feat/obs-01-p2-5-monitoring-drills` |
| L3 | `git status --porcelain \| wc -l` | **49** |
| L4 | بصمة الحالة | `185fffd9…48a5` |
| L5 | `git for-each-ref \| wc -l` | 127 (+1 إن أُضيف `refs/preserved/wip-*`) |
| L6 | `git worktree list \| wc -l` | 15 |
| L7 | `ps -eo comm \| grep -c postgres` | **0** |
| L8 | ملفات المشروع | 15,160 |

**الفرق الوحيد المسموح:** `+1` مرجع (`refs/preserved/wip-*`) إن نُفِّذت D3.

---

## جدول القرار

| المرحلة | تُنفَّذ بموافقة | ملاحظة |
| --- | --- | --- |
| أ، ب، ج، د، هـ، و، ز، ط، ي، ك، ل | ✅ موافقة واحدة | لا تغيير لحالة المشروع |
| ح (قواعد البيانات) | ⚠️ **موافقة منفصلة** | تثبيت حزم + تشغيل عملية |
| دفع الفروع إلى GitHub | ⚠️ **موافقة منفصلة** | يغيّر الريموت |
