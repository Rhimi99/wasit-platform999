# 03 — أحجام الأرشيفات

**المجلد:** `/workspace/wasit-preservation/20261209T092811Z/50-database/`
**الصيغة:** `tar.gz` بـ GNU tar 1.35 · `--numeric-owner --acls --xattrs --xattrs-include='*'`

---

## 1. الجدول

| العنقود | الملف | البايت | الحجم | نسبة الضغط |
| --- | --- | --- | --- | --- |
| `pgdata` | `pgdata-20261209T092811Z.tar.gz` | 33,403,196 | 31.9 MB | 23.2% |
| `pgdata-afc10` | `pgdata-afc10-20261209T092811Z.tar.gz` | 22,492,682 | 21.5 MB | 20.5% |
| `pgdata-demo` | `pgdata-demo-20261209T092811Z.tar.gz` | 25,738,859 | 24.5 MB | 23.9% |
| `pgdata-edge02` | `pgdata-edge02-20261209T092811Z.tar.gz` | 26,642,440 | 25.4 MB | 21.3% |
| `pgdata-obs01` | `pgdata-obs01-20261209T092811Z.tar.gz` | 23,999,480 | 22.9 MB | 20.3% |
| `pgdata-order01` | `pgdata-order01-20261209T092811Z.tar.gz` | 24,481,962 | 23.3 MB | 20.1% |
| `pgdata-p03test-20261208T085817Z` | `pgdata-p03test-20261208T085817Z-20261209T092811Z.tar.gz` | 12,340,133 | 11.8 MB | 16.8% |
| `pgdata-p205` | `pgdata-p205-20261209T092811Z.tar.gz` | 31,458,280 | 30.0 MB | 21.7% |
| `pgdata-pr10` | `pgdata-pr10-20261209T092811Z.tar.gz` | 20,980,429 | 20.0 MB | 16.9% |
| `pgdata-rl01` | `pgdata-rl01-20261209T092811Z.tar.gz` | 17,458,916 | 16.7 MB | 19.4% |
| **الإجمالي** | **10 أرشيفات** | **238,996,377** | **227.9 MB** | **20.6%** |

---

## 2. مقارنة مع المصدر

| البند | القيمة |
| --- | --- |
| إجمالي العناقيد الأصلية | 1,158,573,747 بايت (1.16 GB) |
| إجمالي الأرشيفات | 238,996,377 بايت (228 MB) |
| نسبة الضغط | **20.6%** |
| عدد الملفات المؤرشفة | **27,090** |

---

## 3. محتوى كل أرشيف

كل أرشيف يحوي **العنقود كاملاً** في مجلد باسمه:

```
pgdata/
├── PG_VERSION  postgresql.conf  pg_hba.conf  pg_ident.conf
├── postgresql.auto.conf  postmaster.pid  postmaster.opts
├── base/       (قواعد البيانات، OIDs)
├── global/     (pg_control، كتالوج النظام)
├── pg_wal/     (مقاطع WAL — ضرورية لاستعادة الإغلاق غير النظيف)
├── pg_xact/  pg_multixact/  pg_subtrans/  pg_commit_ts/  pg_logical/
└── pg_stat/  pg_stat_tmp/  pg_serial/  pg_snapshots/  pg_notify/  …
```

**لم يُستثنَ أي ملف.** `postmaster.pid` محفوظ كما هو (بأمر المالك).

---

## 4. أرشيف غير معتمد (محفوظ للشفافية)

| الملف | الحجم | الحالة |
| --- | --- | --- |
| `_discarded/pgdata-20261209T092811Z.tar.gz.unverified-run1` | 33,403,196 | **محاولة أولى غير متحقَّق منها** — لا تُستخدم للاستعادة |

سبب الإبقاء: مبدأ «لا حذف». السبب التقني: توقف التحقق بسبب مقارنة حجم مجلد (سلوك نظام الملفات) قبل إكمال الفحوص.
