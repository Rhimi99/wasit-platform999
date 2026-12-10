# WASIT — P0-3 CONTROLLED TEST DATABASE PROVISIONING & VALIDATION

**المعرّف:** WASIT-OBS-01-P0-3-CONTROLLED-VITEST
**التاريخ:** 2026-11-20
**الفرع:** `fix/obs-01-p0-3-scheduler-silence`
**تفويض:** مالك المنصة — تجهيز بيئة اختبار معزولة وتشغيل الاختبارات الـ47

---

# 0. الحكم

# ❌ **FAIL — 46/47**

| PASS | FAIL | SKIP | الإجمالي |
| --- | --- | --- | --- |
| **46** | **1** | **0** | **47** |

**الإخفاق الوحيد مؤكد، لكنه في `fixture` اختباري — لا في الكود الإنتاجي.**
لم يُعدَّل أي كود أو اختبار (بموجب §6/§7)، والسبب مُثبت بأربعة فحوص مستقلة (§7).

**الاختبار الفاشل:**
```
tests/observability.test.ts > Alert engine
  > does not refresh the heartbeat when the evaluation pass itself fails
AssertionError: expected [Function] to throw error including 'db write failed'
                but got 'open is not iterable'
```

---

# 1. بوابة السلامة (قبل أي تنفيذ)

| الفحص | النتيجة |
| --- | --- |
| عمليات PostgreSQL | **0** |
| تثبيت PostgreSQL / `/etc/postgresql` / `pg_lsclusters` | **غير موجود** |
| مستخدم `postgres` | **غير موجود** |
| المنفذ **5434** | **مغلق** (TCP probe) |
| المنفذ **5432** | **مغلق** |
| مستمعات TCP في الحاوية | `60000`/`60001` فقط (runtime الوكيل، ليست قاعدة بيانات) |
| Docker | **لا daemon** (`/var/run/docker.sock` غير موجود) |
| أدلة بيانات موجودة | 9 أدلة `/workspace/pgdata*` (مشاريع/جلسات سابقة) — **لم تُستخدم ولم تُلمس** |
| `TEST_DATABASE_URL` | غير مضبوط |

**النتيجة: اجتازت البوابة** — 5434 حرّ وغير مرتبط بأي قاعدة، ولا مساحة بيانات قائمة استُخدمت.

---

# 2. تدقيق الـharness قبل التشغيل (§4)

## `tests/test-db-guard.ts`

```
ALLOWED_TEST_DB_HOST = '127.0.0.1'
ALLOWED_TEST_DB_PORT = 5434
ALLOWED_TEST_DB_NAME = 'wasit_test'
```
يرفض أي URL لا يطابق الثلاثة **حرفياً**، وبلا أي fallback إلى `DATABASE_URL`/`localhost`/5432.

## `tests/setup.ts`

| السطر | العملية | الهدف |
| --- | --- | --- |
| 34 | `resolveTestDatabaseUrl()` | يفرض الهدف الوحيد |
| 37 | `dbName = url.pathname.slice(1)` | = `wasit_test` (مضمون بالحارس) |
| 38-39 | `adminUrl.pathname = '/postgres'` | **نفس** المضيف/المنفذ/المستخدم — لا خادم آخر |
| 43 | `DROP DATABASE IF EXISTS wasit_test` | wasit_test فقط |
| 44 | `CREATE DATABASE wasit_test` | wasit_test فقط |
| 48 | `DATABASE_URL="$TEST_DB_URL" drizzle-kit migrate` | wasit_test فقط |
| 53 | `DATABASE_URL="$TEST_DB_URL" tsx seed.ts` | wasit_test فقط |

✅ **الشروط المفروضة:** اسم القاعدة مقيّد · المضيف/المنفذ مقيّدان · المستخدم هو مستخدم الاختبار · لا fallback · لا تغيير تلقائي للهدف.

---

# 3. إنشاء البيئة

## 3.1 التثبيت (دون تشغيل أي خدمة)

```
printf '#!/bin/sh\nexit 101\n' | sudo tee /usr/sbin/policy-rc.d   # منع البدء التلقائي
sudo apt-get install -y postgresql-17 postgresql-client-17
sudo rm -f /usr/sbin/policy-rc.d
```

- النتيجة: **PostgreSQL 17.12 (Debian 17.12-0+deb13u1)**.
- `invoke-rc.d: policy-rc.d denied execution of start` ⇒ **لم يُشغَّل أي عنقود تلقائياً**.
- عنقود Debian الافتراضي (`/etc/postgresql/17/main` → `/var/lib/postgresql/17/main`) موجود لكنه **متوقف وغير مستخدم**؛ لم تُعدَّل إعداداته.

## 3.2 مساحة بيانات مستقلة

| البند | القيمة |
| --- | --- |
| المسار | **`/workspace/pgdata-p03test-20261208T085817Z`** |
| الحالة قبل `initdb` | **فارغ تماماً** (`ls -A` = 0 عنصر) |
| المالك/الوضع | `postgres:postgres` · `0700` |
| `initdb` | `--auth-local=peer --auth-host=scram-sha-256 --encoding=UTF8 --locale=C.UTF-8` |

## 3.3 التشغيل

```
pg_ctl -D /workspace/pgdata-p03test-… \
       -o "-p 5434 -c listen_addresses=127.0.0.1 -k /tmp/p03sock" start
→ "server started" · pg_isready: 127.0.0.1:5434 - accepting connections
```

## 3.4 المستخدم والقاعدة

| العنصر | القيمة |
| --- | --- |
| الدور | `wasit_test` — `LOGIN` · `CREATEDB` (لازم لـDROP/CREATE في الـharness) |
| خصائصه | `super=false` · `createrole=false` · `bypassrls=false` |
| القاعدة | `wasit_test` — المالك `wasit_test` |
| كلمة المرور | عشوائية 40 حرفاً hex، في `/tmp/p03test.pw` (0600) — **غير مطبوعة في أي مخرجات** |

## 3.5 إثبات العزل

| الدليل | القيمة |
| --- | --- |
| `pg_database` (غير template) | **`postgres` · `wasit_test` فقط** |
| `listen_addresses` | **`127.0.0.1`** (ليس `0.0.0.0`) |
| `port` | `5434` |
| `data_directory` | `/workspace/pgdata-p03test-20261208T085817Z` |
| مقبس الاستماع (`/proc/net/tcp`) | `0100007F:153A` ⇒ **127.0.0.1:5434 فقط** |
| `pg_hba.conf` | `host … 127.0.0.1/32 scram-sha-256` · `host … ::1/128 scram-sha-256` — **لا `0.0.0.0/0`** |
| المنفذ 5432 | **مغلق** طوال المهمة |
| جداول تطبيق في `postgres` | **0** (لم تُمس) |

---

# 4. العمليات المنفَّذة (تسلسل)

1. فحص بوابة السلامة (قراءة فقط).
2. تدقيق `setup.ts` + `test-db-guard.ts`.
3. تثبيت PostgreSQL 17 مع منع البدء التلقائي.
4. `mkdir` لمساحة بيانات جديدة + `chown` + `chmod 0700`.
5. `initdb` في المساحة الجديدة.
6. `pg_ctl start` على `127.0.0.1:5434`.
7. `CREATE ROLE wasit_test LOGIN CREATEDB PASSWORD …` (عبر stdin، لا argv).
8. `CREATE DATABASE wasit_test OWNER wasit_test`.
9. فحوص العزل (bind، hba، الأدوار، القواعد).
10. تشغيل `npx vitest run tests/observability.test.ts` مع `TEST_DATABASE_URL` + `RATE_LIMIT_STORE=memory`.
11. تحليل الإخفاق (فحص تشخيصي خارج المشروع، بلا DB).
12. توثيق.

**لم يُنفَّذ:** commit/push/merge/rebase · تعديل أي ملف مشروع · لمس أي قاعدة قائمة · migrations أو seeds خارج `wasit_test` · تغيير `.env.demo` · فتح منفذ خارجي.

---

# 5. نتائج الاختبارات الفعلية

```
RUN  v2.1.9 /workspace/project/wasit-platform999/packages/server
[✓] migrations applied successfully!
Seeding database...
Seed complete.

FAIL  tests/observability.test.ts > Alert engine > does not refresh the heartbeat
      when the evaluation pass itself fails
AssertionError: expected [Function] to throw error including 'db write failed'
                but got 'open is not iterable'
 ❯ tests/observability.test.ts:423:5

Test Files  1 failed (1)
     Tests  1 failed | 46 passed (47)
   Duration  7.67s
```

| البند | القيمة |
| --- | --- |
| الملف | `tests/observability.test.ts` (47 اختباراً في 8 مجموعات) |
| PASS | **46** |
| FAIL | **1** |
| SKIP | **0** |
| المخرجات الكاملة | `vitest-run.log` (محفوظة بجانب التقرير) |

**المجموعات الناجحة بالكامل:** Trace (7) · Metrics (3) · Logger (2) · **R-1 (8/8)** · **R-1b (5/5)** · Observability API (5) · Notifier (2) · Alert engine (14/15).

---

# 6. تحليل الإخفاق

## 6.1 السبب الجذري — `fixture` اختباري قديم

الاختبار يبني قاعدة بيانات وهمية:

```ts
const failingDb = {
  select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }),
  insert: () => { throw new Error('db write failed'); },
  update: () => ({ set: () => ({ where: async () => undefined }) }),
};
await expect(evaluateAlerts(failingDb, [rule])).rejects.toThrow('db write failed');
```

هذا الـfixture كُتب في P0-3 حيث كان `evaluateAlerts` يبدأ بالـrehydration (`.orderBy`) مباشرة. **أضاف R-1b استعلاماً قبل الحلقة**:

```ts
if (!schedulerMonitoringEnabled() && !rules.some((r) => r.name === SCHEDULER_STALE_RULE)) {
  await closeStaleAlertForDisabledMonitoring(db, now);   // select().from().where()
}
```

في الـfixture، `select().from().where()` يعيد **كائناً غير thenable** (`{ orderBy }`) ⇒ `await` يعيد الكائن نفسه ⇒ `open.length` = `undefined` ⇒ `for (const row of open)` يرمي `open is not iterable` **قبل** الوصول إلى `insert` الذي كان يُفترض أن يرمي.

## 6.2 هل هو خلل إنتاجي؟ — **لا**

| الفحص | النتيجة |
| --- | --- |
| Drizzle الحقيقي | `select().from().where()` يعيد `PgSelectBase` ثمable يُحلّ إلى **مصفوفة صفوف** |
| الـfixture بالشكل الواقعي (thenable → `[]`) | الاختبار يمر: `rejects('db write failed')` ✅ |
| العقد الذي يحميه الاختبار (لا نبضة عند فشل التمرير) | **سليم** — التمرير يرفض، والنبضة لا تتحدّث ✅ |
| مع المراقبة مفعّلة | نفس السلوك ✅ |

**تشخيص مستقل (4/4، خارج المشروع، بلا قاعدة بيانات):**

```
PASS  legacy fixture fails with "open is not iterable"
PASS  realistic fixture rejects with the DB write error
PASS  the heartbeat is NOT refreshed by the failed pass
PASS  monitoring on: still rejects with the DB write error
```

## 6.3 التصنيف

| الاحتمال | الحكم |
| --- | --- |
| سبب بيئي (قاعدة/إعداد) | ❌ مستبعد — 46 اختباراً استخدمت القاعدة الحقيقية ونجحت |
| خلل برمجي في P0-3/R-1/R-1b | ❌ مستبعد — العقد يتحقق بنجاح في الفحص المستقل |
| **خلل في `fixture` الاختباري** | ✅ **مؤكد** — الـfixture لا يمثّل thenable الحقيقي |

## 6.4 الإصلاح المقترح (لم يُنفَّذ — بانتظار إذن)

تعديل سطر واحد في الـfixture ليصبح `select().from().where()` thenable يعيد `[]`:

```ts
const emptyRows = { orderBy: async () => [], then: (r) => Promise.resolve([]).then(r) };
select: () => ({ from: () => ({ where: () => emptyRows }) }),
```

ثم إعادة تشغيل الاختبارات الـ47 (المتوقع 47/47). **لم أُعدّل شيئاً** وفق §6/§7.

---

# 7. حالة الخدمات والمنافذ

| البند | قبل | بعد |
| --- | --- | --- |
| PostgreSQL processes | 0 | **1** (عنقود الاختبار فقط) |
| المنفذ 5432 | مغلق | **مغلق** |
| المنفذ 5434 | مغلق | **مستمع على 127.0.0.1 فقط** |
| عنقود Debian الافتراضي | غير موجود | **موجود لكن متوقف** (لم يُشغَّل) |
| Demo | متوقف (قبل المهمة) | **لم يُلمس** |
| أدلة `pgdata*` السابقة (9) | كما هي | **كما هي** (mtime غير متغير) |

**بيئة الاختبار تُركت متاحة** كما طُلب:

| العنصر | القيمة |
| --- | --- |
| مساحة البيانات | `/workspace/pgdata-p03test-20261208T085817Z` |
| الاتصال | `postgresql://wasit_test@127.0.0.1:5434/wasit_test` |
| كلمة المرور | `/tmp/p03test.pw` (0600) |
| إعادة التشغيل | `sudo -u postgres /usr/lib/postgresql/17/bin/pg_ctl -D /workspace/pgdata-p03test-20261208T085817Z -o "-p 5434 -c listen_addresses=127.0.0.1 -k /tmp/p03sock" -l /tmp/p03test.log start` |
| محتوى `wasit_test` | 125 جدولاً بعد الـmigrations + seed (قابلة للتدمير) |

---

# 8. إثبات عدم المساس بقواعد التطبيق وDemo

| الدليل | النتيجة |
| --- | --- |
| قواعد العنقود | `postgres` + `wasit_test` فقط |
| جداول تطبيق في `postgres` | **0** |
| `wasit_demo` | **غير موجودة في هذا العنقود** — العنقود جديد ومستقل تماماً |
| أدلة `pgdata-demo` وغيرها | لم تُفتح ولم تُستخدم (mtime قبل المهمة) |
| `.env.demo` / `.env.demo.secrets` | **لم تُلمس** |
| إعدادات الإنتاج | **لم تُلمس** |

---

# 9. حالة Git والبصمات

| البند | قبل | بعد |
| --- | --- | --- |
| الفرع | `fix/obs-01-p0-3-scheduler-silence` | نفسه |
| `HEAD` / `master` / `origin/master` | `dbe4ac8` | `dbe4ac8` |
| staged | 0 | 0 |
| `diff sha` vs `dbe4ac8` | `6f92b551843d2d70` | `6f92b551843d2d70` |

| الملف | sha256 (بادئة) قبل = بعد |
| --- | --- |
| `src/lib/observability/heartbeat.ts` | `4910d8ed48337d9e` |
| `src/lib/observability/alerts.ts` | `70079bc7873532d8` |
| `src/lib/scheduler.ts` | `afe2c20cb0189dc7` |
| `src/modules/observability/routes.ts` | `1719c13cbed85fc5` |
| `tests/observability.test.ts` | `2f6be6652d40d28a` |
| `web/src/lib/types.ts` | `ffe44a4d4dd4e790` |

**لم يُعدَّل أي ملف، ولم يُنفَّذ commit/push/merge/rebase.**

---

# 10. الخلاصة والقرار المطلوب

- **البيئة أُنشئت بنجاح** وبعزل مُثبت (127.0.0.1 فقط، قاعدة واحدة، مستخدم محدود، مساحة بيانات جديدة).
- **الـharness أُدقّق** قبل التشغيل وأثبت أنه يستهدف `wasit_test` حصراً.
- **46/47 نجحت**، بما فيها **كل** اختبارات R-1 (8/8) و**R-1b (5/5)**.
- **إخفاق واحد** سببه `fixture` اختباري لا يمثّل thenable الحقيقي؛ عقد الإنتاج سليم ومُثبت بأربعة فحوص.
- **لم يُعدَّل أي كود أو اختبار**، ولم تُجرَّب قاعدة أخرى.

**المطلوب من المالك:** الإذن بتعديل سطر واحد في الـfixture (أعلاه) ثم إعادة تشغيل الاختبارات الـ47 (المتوقع 47/47) — أو قبول النتيجة مع توثيق الاستثناء.

**التسليم:** تقرير فقط. لا commit / push / merge، ولا بدء P0-2. بانتظار قرارك.
