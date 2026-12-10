# 06 — استراتيجية النسخ والاستعادة

**الهدف:** مخزن واحد منظّم خارج المستودع، قابل للتحقق، لا يكتب فوق نفسه، ويغطي كل الأصول ذات النسخة الواحدة.

---

## 1. الهيكل المقترح

```
/workspace/wasit-preservation/
├── 00-MANIFEST/
│   ├── INDEX.md                  ← ماذا يوجد وأين
│   ├── TIMELINE.tsv              ← سجل زمني لكل عملية
│   ├── DATABASES.md              ← خريطة العناقيد والقواعد
│   └── SHA256-MASTER.txt         ← بصمات كل ملف في الحزمة
├── 10-git/
│   ├── wasit-all-refs-<stamp>.bundle
│   ├── wasit-tax-chain-<stamp>.bundle
│   └── *.sha256
├── 20-worktree/
│   ├── 10-modified.patch
│   ├── 11-untracked.tar.gz
│   ├── 12-worktree-sha256.txt
│   └── 13-wip-stash-commit.txt
├── 30-reports/
│   ├── ALL-AUDIT-<stamp>.tar.gz
│   ├── by-dir/<dir>.tar.gz
│   └── INDEX.tsv
├── 40-worktrees/
│   ├── list.txt
│   ├── p205-tests.tar.gz
│   └── patches/<wt>.patch
├── 50-database/
│   ├── pgdata-<stamp>.tar.gz          (×10)
│   ├── dumps/<db>-<stamp>.dump
│   ├── globals-<stamp>.sql
│   └── DATABASES.md
├── 60-assets/
│   ├── vendor-piper-<stamp>.tar.gz
│   └── wasit-media-<stamp>.tar.gz
├── 70-secrets/
│   └── env-<stamp>.tar.gz.gpg         (اختياري)
└── 90-verify/
    ├── VERIFY-<stamp>.log
    └── restore-drill-<stamp>/
```

**قاعدة التسمية:** `<asset>-<YYYYMMDDTHHMMSSZ>.<ext>` — الطابع الزمني يمنع الكتابة فوق أي نسخة سابقة.

---

## 2. ماذا يوضع أين

| الأصل | الحزمة | الحجم المتوقع | لماذا |
| --- | --- | --- | --- |
| كل المراجع (76 فرعاً + 3 refs خاصة + tag) | `10-git/wasit-all-refs-*.bundle` | 25–30MB | نسخة واحدة تحوي كل التاريخ |
| سلسلة الضرائب/الطيار | `10-git/wasit-tax-chain-*.bundle` | 24MB | استعادة سريعة بلا فروع أخرى |
| 26 ملفاً معدّلاً | `20-worktree/10-modified.patch` | ~1MB | الحالة الدقيقة |
| 63 ملفاً غير متتبع | `20-worktree/11-untracked.tar.gz` | ~150KB | لا وجود لها في Git |
| 42 مجلد تقارير | `30-reports/ALL-AUDIT-*.tar.gz` | ~2MB | القرارات والتصميمات |
| 14 worktree + 3 ملفات p2-05 | `40-worktrees/` | ~40KB (بلا node_modules) | الأعمال غير الملتزمة |
| 10 عناقيد | `50-database/pgdata-*.tar.gz` | ~250–350MB | الطبق الأصل |
| 3 قواعد (dump منطقي) | `50-database/dumps/` | 10–60MB | استعادة انتقائية |
| `vendor/piper` + media | `60-assets/` | ~200MB | غير قابل للتوليد |
| الأسرار | `70-secrets/` (مشفّر) | < 5KB | لا يُترك نصاً صريحاً |

**الإجمالي المتوقع:** **~600MB – 700MB** (مقابل 16GB متاحة).

**المستثنى صراحةً:** `node_modules` (289MB) · `dist/` · `dist-bundle/` · `.git` (يُستبدل بالـbundle) · `logs/`.

---

## 3. مبادئ الحزمة

| المبدأ | التطبيق |
| --- | --- |
| **لا كتابة فوق** | كل تشغيل ينشئ `<stamp>` جديداً؛ لا `--force`، لا `rm -rf` |
| **نسخة أصلية + نسخة تحقق** | `90-verify/` تحتوي نسخة ثانية من البصمات ومجلد استعادة تجريبي |
| **سجل زمني** | `TIMELINE.tsv`: التاريخ · العملية · المنفذ · الناتج · البصمة · النتيجة |
| **قائمة محتويات** | `INDEX.md` + `SHA256-MASTER.txt` لكل حزمة |
| **التحقق الذاتي** | `sha256sum -c` + `git bundle verify` + فك تجريبي |
| **قاعدة 3-2-1** | 3 نسخ · وسيطان · نسخة خارج الجهاز (GitHub للـcommits، وتخزين خارجي للحزم) |
| **الحد الأدنى من الأسرار** | لا أسرار في أي حزمة غير مشفّرة |

---

## 4. التحقق

```bash
# 1) بصمات
cd /workspace/wasit-preservation && sha256sum -c 00-MANIFEST/SHA256-MASTER.txt

# 2) bundle سليم
git bundle verify 10-git/wasit-all-refs-<stamp>.bundle

# 3) كل المراجع موجودة
git bundle list-heads 10-git/wasit-all-refs-<stamp>.bundle | wc -l    # ≥ 80

# 4) أرشيف التقارير
tar -tzf 30-reports/ALL-AUDIT-<stamp>.tar.gz | wc -l                  # = 340+

# 5) قاعدة بيانات
tar -tzf 50-database/pgdata-<stamp>.tar.gz | grep -c 'base/[0-9]'      # ≥ 5
```

**معيار النجاح:** كل الأوامر أعلاه تنجح، و`SHA256-MASTER.txt` يغطي **100%** من ملفات الحزمة.

---

## 5. سجل زمني (مثال)

| # | التاريخ | العملية | الناتج | البصمة | الحالة |
| --- | --- | --- | --- | --- | --- |
| 1 | … | bundle --all | `wasit-all-refs-….bundle` | `abc…` | ✅ |
| 2 | … | patch + untracked | `10-modified.patch`, `11-untracked.tar.gz` | `def…` | ✅ |
| 3 | … | تقارير | `ALL-AUDIT-….tar.gz` | `ghi…` | ✅ |
| 4 | … | قواعد | `pgdata-….tar.gz` ×10 | `jkl…` | ✅ |
| 5 | … | تحقق | `VERIFY-….log` | — | ✅ |

---

## 6. الاستعادة (runbooks)

### 6.1 استعادة Git كاملاً

**⚠️ نتيجة تمرين الاستعادة (2026-12-09):** `git clone` من bundle يستعيد `refs/heads/*` كـ`origin/*` و`refs/tags/*` فقط. **المراجع الخاصة (`refs/backup/*`, `refs/recovery/*`) لا تُستعاد تلقائياً** — يجب جلبها صراحةً.

```bash
git clone /workspace/wasit-preservation/10-git/wasit-all-refs-<stamp>.bundle wasit
cd wasit
git branch -a | wc -l            # 76 على origin + master

# إعادة إنشاء الفروع المحلية
git for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin \
  | grep -v '^HEAD$' \
  | xargs -I{} git branch --track {} origin/{} 2>/dev/null

# إعادة المراجع الخاصة (إلزامي — 3 commits فريدة)
git fetch /workspace/wasit-preservation/10-git/wasit-all-refs-<stamp>.bundle \
  'refs/backup/*:refs/backup/*' 'refs/recovery/*:refs/recovery/*'
git for-each-ref refs/backup refs/recovery | wc -l   # يجب = 3
```

### 6.2 استعادة العمل غير الملتزم
```bash
cd wasit
git apply /workspace/wasit-preservation/20-worktree/10-modified.patch
tar -xzf /workspace/wasit-preservation/20-worktree/11-untracked.tar.gz
sha256sum -c /workspace/wasit-preservation/20-worktree/12-worktree-sha256.txt
```

### 6.3 استعادة التقارير
```bash
tar -xzf /workspace/wasit-preservation/30-reports/ALL-AUDIT-<stamp>.tar.gz -C /workspace/audit/
```

### 6.4 استعادة قاعدة بيانات
```bash
sudo apt-get install -y postgresql-17
sudo mkdir -p /tmp/r && sudo tar -xzf 50-database/pgdata-<stamp>.tar.gz -C /tmp/r
sudo chown -R 100:102 /tmp/r/pgdata && sudo rm -f /tmp/r/pgdata/postmaster.pid
sudo -u \#100 /usr/lib/postgresql/17/bin/pg_ctl -D /tmp/r/pgdata -o "-p 5439" start
psql -p 5439 -c "select datname from pg_database"
```

### 6.5 فقد الجهاز بالكامل
1. استنساخ من GitHub (`Rhimi99/wasit-platform999`).
2. تطبيق `10-modified.patch` + فك `11-untracked.tar.gz`.
3. `npm ci` في الجذر.
4. تثبيت PG17 واستعادة أحدث `pgdata-*.tar.gz`.
5. فك `60-assets` إلى `packages/server/`.
6. فك `30-reports` إلى `/workspace/audit/`.

---

## 7. سياسة الاحتفاظ

| الحزمة | الاحتفاظ | الحذف |
| --- | --- | --- |
| `10-git` | كل الحزم (صغيرة) | لا حذف |
| `20-worktree` | آخر 5 | بعد تأكيد الالتزام |
| `30-reports` | كل الحزم | لا حذف |
| `50-database` | آخر 3 لكل عنقود | بحسب الحجم |
| `60-assets` | آخر نسختين | — |

**ممنوع:** حذف أي حزمة قبل نجاح `sha256sum -c` لخليفتها.

---

## 8. ما لا تفعله هذه الاستراتيجية

| ❌ | السبب |
| --- | --- |
| نسخ `.git` كاملاً | أضخم 6× من bundle بلا فائدة |
| نسخ `node_modules` | قابل للتوليد |
| تخزين `.env` نصاً صريحاً | خطر أمني |
| نسخ العناقيد **بعد** تشغيلها دون إيقاف نظيف | WAL غير مكتمل |
| الاعتماد على نسخة واحدة على نفس القرص | لا يحمي من فقد القرص |
