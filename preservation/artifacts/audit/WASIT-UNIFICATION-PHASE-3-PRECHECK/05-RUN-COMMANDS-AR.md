# 05 — أوامر التشغيل المقترحة

**لا يُنفَّذ شيء من هذا الملف قبل تفويض صريح.** كل الأوامر مصمّمة بحيث لا يوجد مسار واحد يلامس
`5432` أو قاعدة اسمها غير `wasit_test`.

---

## 0. فحص قبلي إلزامي (يُوقف كل شيء إن فشل)

```bash
cd /workspace/integration

# 0.1 الفرع والنقطة
test "$(git rev-parse --abbrev-ref HEAD)" = "integration/unification-01" || { echo "WRONG BRANCH"; exit 1; }
test "$(git rev-parse --short HEAD)" = "e6782e9" || { echo "WRONG HEAD"; exit 1; }
test -z "$(git status --porcelain)" || { echo "DIRTY TREE"; exit 1; }

# 0.2 لا مستمع على 5432/5433 (وإلا فشل الحارس L2/L3)
ss -ltn | grep -E ':(5432|5433)\b' && { echo "DEV/OTHER PG IS LISTENING — STOP"; exit 1; }

# 0.3 لا هدف آخر في البيئة
env | grep -E '^(DATABASE_URL|MIGRATION_DATABASE_URL|TEST_DATABASE_URL|PGHOST|PGPORT)=' \
  && { echo "INHERITED DB TARGETS — unset them first"; exit 1; }

# 0.4 5434 حرّ
ss -ltn | grep -E ':5434\b' && { echo "5434 ALREADY IN USE — STOP"; exit 1; }
echo "PREFLIGHT OK"
```

> إن أظهر 0.3 متغيّرات موروثة: `unset DATABASE_URL MIGRATION_DATABASE_URL TEST_DATABASE_URL PGHOST PGPORT`.

## 1. الخيار A — عنقود مؤقت (مطابق لـCI، موصى به)

```bash
# A1: تشغيل محرّك الحاويات (خدمة — يحتاج موافقة)
sudo dockerd > /tmp/dockerd.log 2>&1 &
sleep 5; docker info --format '{{.ServerVersion}}'

# A2: Postgres 16 على 127.0.0.1:5434 حصراً، بلا كلمة مرور (trust) وبلا منافذ أخرى
docker run -d --name wasit-test-pg-03 \
  -e POSTGRES_USER=wasit -e POSTGRES_DB=wasit_dev -e POSTGRES_HOST_AUTH_METHOD=trust \
  -p 127.0.0.1:5434:5432 postgres:16

# A3: انتظار الجهوزية
until docker exec wasit-test-pg-03 pg_isready -U wasit -d wasit_dev >/dev/null 2>&1; do sleep 1; done
```

**التنظيف:** `docker rm -f wasit-test-pg-03` (كل البيانات تزول مع الحاوية).

## 2. الخيار B — عنقود محلي معزول على القرص

```bash
export PATH="/usr/lib/postgresql/17/bin:$PATH"
sudo apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql-17 postgresql-client-17

initdb -D /workspace/pgdata-test-03 --auth=trust --username="$(id -un)"
pg_ctl -D /workspace/pgdata-test-03 \
  -o "-p 5434 -k /tmp -c listen_addresses=127.0.0.1" -l /tmp/pg-test-03.log start
createdb -h 127.0.0.1 -p 5434 -U "$(id -un)" wasit_test
```

**التنظيف:** `pg_ctl -D /workspace/pgdata-test-03 stop && rm -rf /workspace/pgdata-test-03`.

## 3. التشغيل (في الخيارين)

```bash
cd /workspace/integration/packages/server

# أدوات الوسائط — لازمة كي لا يفشل marketing-video.test.ts
npm run media:setup                    # ffmpeg-static
# اختياري: ./scripts/install-tts.sh    # piper + 4 أصوات (يجعل 7 حالات صوت تعمل بدل التخطّي)

# المتغيّرات: صريحة بالكامل — لا اعتماد على أي وراثة
export DATABASE_URL='postgresql://wasit@127.0.0.1:5434/wasit_test'
export TEST_DATABASE_URL='postgresql://wasit@127.0.0.1:5434/wasit_test'
unset  MIGRATION_DATABASE_URL            # يمنع L1 (drizzle يفضّلها على DATABASE_URL)
export NODE_ENV=test

# الحزمة الكاملة (الـconfig يفرض fileParallelism:false)
npx vitest run --reporter=verbose > /tmp/vitest-full-03.log 2>&1; echo "EXIT=$?"
tail -40 /tmp/vitest-full-03.log
```

> **بديل عنقود محلي بدور غير `wasit`:** استخدم `postgresql://$(id -un)@127.0.0.1:5434/wasit_test`
> في المتغيّرين — الحارس لا يتحقق من المستخدم، فقط من المضيف/المنفذ/اسم القاعدة.

## 4. تشغيل انتقائي (إن أُريد بوابة أسرع أولاً)

```bash
# جسر الضرائب + محرّك الضرائب
npx vitest run tests/tax-engine.test.ts tests/global-tax-engine.test.ts tests/intermediary-commission-tax.test.ts

# Tool Gateway
npx vitest run tests/r2-tool-gateway.test.ts tests/ai-gateway-enforcement-01.test.ts tests/ai-killswitch-fleet-01.test.ts

# RBAC والعزل
npx vitest run tests/perm01a-staff-desk-access.test.ts tests/perm01c-rbac-cleanup.test.ts \
               tests/rbac02-staff-management.test.ts tests/sec04b-entity-read-access.test.ts \
               tests/unit/agent-scope-enforcement.test.ts

# WCDC
npx vitest run tests/wcdc-*.test.ts
```

## 5. التحقق بعد التشغيل (قراءة فقط)

```bash
psql -h 127.0.0.1 -p 5434 -U wasit -d wasit_test -c "select current_database(), count(*) from information_schema.tables where table_schema='public';"
psql -h 127.0.0.1 -p 5434 -U wasit -d wasit_test -c "select status, count(*) from tax_jurisdictions group by 1;"
```

## 6. الإيقاف

```bash
# الخيار A
docker rm -f wasit-test-pg-03
# الخيار B
pg_ctl -D /workspace/pgdata-test-03 stop
```

## 7. أوامر ممنوعة في هذه البوابة

| ممنوع | السبب |
| --- | --- |
| `npm run db:push` / `db:reset` / `drop schema` | غير لازمة — `setup.ts` يُعيد البناء |
| `TEST_DATABASE_URL=…:5432/…` | الحارس يرفضها أصلاً |
| تعطيل `test-db-guard.ts` | يُلغي الضمانة الوحيدة |
| `docker run -p 5432:5432` | يفتح مسار L2/L3 |
| تشغيل `seed-demo.ts` | يزرع بيانات عرض في قاعدة الاختبار |
| `git commit` / `push` / `merge` | خارج نطاق هذه الجولة |
