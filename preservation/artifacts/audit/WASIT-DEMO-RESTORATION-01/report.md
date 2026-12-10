# WASIT — DEMO RESTORATION & REBUILD (D-1 + D-2)

**المعرّف:** WASIT-DEMO-RESTORATION-01
**التاريخ:** 2026-11-20
**المرجع المعتمد:** `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9`
**الحالة:** ✅ **الرابط يعمل ومُختبَر من خارج الخدمة المحلية**

---

# 1. رابط Demo المباشر

## 🔗 https://work-1-jbrbmtqnypyjfriv.prod-runtime.all-hands.dev

افتحه من متصفح الهاتف مباشرة — لا تسجيل مطلوب للتصفح، والدخول بحساب من `.env.demo`.

| الاختبار | النتيجة |
| --- | --- |
| `GET /` عبر HTTPS العام | **200** (1,564 بايت = `index.html` الحالي) |
| `GET /api/health/live` عبر HTTPS العام | **200** `{"status":"ok"}` |
| `GET /api/health/ready` عبر HTTPS العام | **200** `db: connected` · `rateLimit.store=postgres, durable=true` |
| فتحه في متصفح حقيقي (خارج الحاوية) | ✅ الصفحة الرئيسية + السوق معروضان (صور الشاشة مرفقة في الجلسة) |
| بانر DEMO في الحزمة | ✅ موجود (`no real payments`) |
| مصفوفة المسارات العامة | `/` `/marketplace` `/login` `/register` `/companies` `/suppliers` `/merchants` `/categories` → **كلها 200** |

---

# 2. مصدر البناء (commit)

| المكوّن | المصدر | الإثبات |
| --- | --- | --- |
| الخادم (API) | **`dbe4ac8`** — يُشغَّل من الشجرة عبر `tsx src/index.ts` | `git rev-parse HEAD` = `dbe4ac8…` · شجرة نظيفة |
| الواجهة (web) | **`dbe4ac8`** — بناء جديد من الصفر بعد حذف `dist` القديم | `rm -rf dist` ثم `VITE_DEMO_MODE=true npm run build -w @wasit/web` |
| بصمة الحزمة | `assets/index-u59JN2im.js` | `sha256 = c76960b5ff4cfc93ee8d5d6c34113cf6ce055bb68b2e6e41a9c734dcfb75ae56` |
| بصمة `index.html` | — | `sha256 = df0b38068d9152e1008fec57b7391ea847fe1ea0d5e962c3bed8cd7917eec0e7` |

> الحزمة القديمة (5 ديسمبر، `index-BbNDPA1Z.js`) **حُذفت** ولم تُستخدم. البناء الجديد أنتج نفس بصمة بناء 3 ديسمبر (`u59JN2im`) لأن شجرة `dbe4ac8` للواجهة مطابقة لتلك الشجرة — أي أن الحزمة الحالية مشتقة من المرجع المعتمد فعلاً.

---

# 3. حالة PostgreSQL وقاعدة `wasit_demo`

| البند | القيمة |
| --- | --- |
| الإصدار | **PostgreSQL 17.12** (Debian 17.12-0+deb13u1) |
| العنقود | مستقل تماماً: `/workspace/pgdata-demo` (حجم دائم على `/workspace`) |
| المنفذ | **5434** · `listen_addresses = '127.0.0.1'` (غير منشور خارجياً) |
| قاعدة البيانات | `wasit_demo` فقط |
| الدور | `wasit` — `NOSUPERUSER` · `NOCREATEDB` · `NOCREATEROLE` |
| قواعد أخرى في العنقود | `postgres` (نظام) فقط — **لا** `wasit_dev` · **لا** `wasit_test` · **لا** إنتاج/staging |
| عناقيد أخرى تعمل | **لا شيء** (عنقود واحد فقط: `-D /workspace/pgdata-demo`) |
| البيانات | `users=8` · `products=13` · `orders=10` · `ledger=40` · **`SETTLED=0`** (لا تسوية حقيقية) |

**العزل مثبت:** `.env.demo` يشير إلى `127.0.0.1:5434/wasit_demo`، ولا يوجد أي اتصال بقاعدة أخرى (تم التحقق بـ`pg_database` وبعملية postgres وحيدة).

---

# 4. نتيجة migrations و seeds

| الخطوة | الأمر | النتيجة |
| --- | --- | --- |
| Migrations | `npx drizzle-kit migrate` (بـ`DATABASE_URL` من `.env.demo`) | ✅ **53 migration** مطبقة — `drizzle.__drizzle_migrations` = 53 · **125 جدولاً** |
| Seed الأساسي | `npx tsx src/scripts/seed.ts` | ✅ `Seed complete` (سياسات، فئات، أدوار، خطط…) |
| Seed العرض | `npx tsx src/scripts/seed-demo.ts` | ✅ 5 حسابات + 3 كيانات (مورد/تاجر/شركة) + 13 منتجاً + طلب عرض + محادثة + علاقات دليل |

**ملاحظة دقيقة:** السكربت طبع تحذيراً `DEMO_STAFF_PASSWORD not set` — وهذا متوقع ومقصود: كلمتا حسابي الموظفين تُقرأان من المفاتيح الخاصة `DEMO_STAFF_PASSWORD_ADMIN` / `DEMO_STAFF_PASSWORD_ADMIN2` الموجودة في `.env.demo`، وقد **تم التحقق عملياً** بأن دخول `admin@wasit.tn` ناجح بكلمة `DEMO_STAFF_PASSWORD_ADMIN` (انظر §5). لم تُطبع أي كلمة مرور.

**لم يُستخدم** أي dump من قاعدة الاختبار القديمة.

---

# 5. نتائج الاختبارات

## 5.1 بوابة الصحة — `scripts/demo-health.sh` → **8/8 OK**
```
OK postgres 127.0.0.1:5434 · local live · local ready · local channels
OK local web :12000 · local proxy · public https://work-1-… · public /api/health/ready
```

## 5.2 أمن العرض — `scripts/demo-security-smoke.sh` → **74 ناجح / 0 فاشل**
يشمل: دخول كل حساب بكلمته وحدها · رفض حسابات العرض لكلمات الإدارة والعكس · رفض `/api/admin/*` للأدوار الأربعة (403) وللزائر (401) · إغلاق `demo-session`/`demo-audit-session` (404) · لا CORS لأصل أجنبي · طلب + نية دفع بمزوّد `None` · حزمة عامة بلا أسرار · **الكتابة في `wasit_demo` فقط** · **لا صفوف SETTLED**.

## 5.3 الهاتف — `scripts/ui-mobile-smoke.mjs` (390×844، touch) → **16/16**
السوق (12 منتجاً) · صفحة منتج · **تسجيل دخول من نموذج الهاتف** · الطلبات · الإشعارات · البحث · القائمة · **صفر تجاوز أفقي (`overflow=0px`)** · **صفر 5xx**.

## 5.4 تدقيق الواجهة الكامل — `scripts/ui-demo-audit.mjs` → **69 ناجح / 0 فاشل**
الرئيسية · السوق · منتج · تسجيل · دخول 5 أدوار · صفحات الإدارة · رفض `/admin/users` للأدوار التجريبية · 4 لغات (`ar` RTL، `fr`/`en`/`zh`) · شاشة هاتف · صدق مزوّد AI (`local-heuristic`) · مكتبة الفيديو غير عامة (401) · **صفر أخطاء Console** · **صفر أخطاء API غير متوقعة**.

## 5.5 فحص واجهات إضافية (خارج السكربتات، بجلسات حقيقية)
| الفحص | النتيجة |
| --- | --- |
| دخول `companya@` + `GET /api/rfqs` | **200** (0 طلب RFQ — القائمة فارغة لكنها تعمل) |
| دخول `merchanta@` + `GET /api/rfqs` | **200** |
| `GET /api/companies/mine` (شركة) | **200** |
| `GET /api/merchants` (تاجر) | **200** |
| تاجر يحاول `/api/admin/stats` | **403** ✅ |
| دخول `admin@` + `/api/admin/stats` | **200** (`users, products, orders, gmv`) |
| `/api/admin/users` · `/orders` | **200** |
| `/api/admin/ai/agents` | **200** (`items, counts, copilot`) |
| `/api/admin/ai/copilot/requests` | **200** |
| `/api/admin/ai/company-metrics` | **200** |
| `/api/admin/security/overview` · `/rules` (WCDC) | **200** |
| `/api/admin/verification/requests` · `/trust` · `/disputes` | **200** |
| `/api/subscriptions/plans` | **200** |
| **5xx في 478 طلباً منذ الإقلاع** | **0** (200×366 · 401×51 · 403×51 · 404×6 · 201×3) |

---

# 6. وضع المدفوعات التجريبي

| البند | القيمة |
| --- | --- |
| `PAYMENT_PROVIDER` | `manual` (مكتب offline) |
| `DEMO_PAYMENT_MODE` | `true` |
| نية الدفع (من الأمن) | `201` بمزوّد `None` — **لا نداء لأي مزوّد** |
| `PAYOUT_PROVIDER` | غير مفعّل لحركة أموال |
| المحفظة | غير موجودة في المنتج |
| `transaction_ledger` | 40 صفاً · **SETTLED = 0** |
| التسويات | لا شيء |

---

# 7. الوحدات التي أمكن اختبارها فعلياً

| المجموعة | الحالة |
| --- | --- |
| الصفحة العامة + السوق + الفئات + البحث + صفحة منتج | ✅ |
| حساب المشتري: تسجيل الدخول، الطلبات، الإشعارات، السلة | ✅ |
| حساب البائع/التاجر: لوحة، منتجات، مخزون، إعلانات، تحليلات، اشتراكات | ✅ |
| B2B: الشركات، الموردون، التجار، **RFQ (واجهة + API)** | ✅ (RFQ فارغ لكنه يعمل) |
| الإدارة: KPIs، مستخدمون، طلبات، تدقيق، تحقق، ثقة، نزاعات، اشتراكات، خصوصية | ✅ |
| **WASIT AI**: الحالة، الصفحة، `agents`، `copilot/requests`، `company-metrics` | ✅ |
| **WCDC**: `security/overview` + `security/rules` (بصلاحية SUPER_ADMIN) | ✅ |
| اللغات: ar (RTL) / fr / en / zh | ✅ |
| الهاتف 390×844 | ✅ |
| المدفوعات (manual/offline) | ✅ بلا مزوّد حقيقي |

---

# 8. أعطال أو نواقص متبقية

| # | الملاحظة | الأثر |
| --- | --- | --- |
| N-1 | `scripts/demo-up.sh` لا يكتب `api.pid`/`web.pid` (خطأ `../../.demo-run/api.pid: No such file or directory`) | **غير معطّل** — السجلات تُكتب، لكن `demo-down.sh` قد لا يجد PIDs. سبب: `cd` داخل أمر خلفي في subshell. عيب قديم في السكربت، لم أعدّله (خارج نطاق التفويض). |
| N-2 | `/api/geo/markets` = 404 | **ليس عطلاً**: المسار غير موجود في `dbe4ac8` ولا تستدعيه الواجهة (بقايا نسخة 3 ديسمبر في السجل القديم). |
| N-3 | `orders=10` بينما بيانات العرض الأصلية طلب واحد | الطلبات الإضافية أنشأتها اختبارات الأمن/الواجهة (بيانات عرض فقط، بلا تسوية). |
| N-4 | قاعدة `wasit_demo` جديدة تماماً (لم تُستعد من نسخة) | لا تاريخ سابق للبيانات؛ هذا مقصود وفق تعليماتك (لا dump للاختبار). |
| N-5 | الرابط مؤقت بطبيعته (نفق بيئة تشغيل) | يتوقف بإيقاف العمليات أو إعادة إنشاء الحاوية؛ PostgreSQL يحتاج تشغيلاً يدوياً بعد إعادة الإنشاء. |
| N-6 | `alertsEnabled: false` في سجل الإقلاع | `OBS_ALERTS_ENABLED` غير مضبوط في `.env.demo` — **لم ألمسه**، وOBS-01 خارج النطاق. |
| N-7 | الوحدات غير المُجرَّبة سابقاً (Payouts/Settlements UI، Tax) | لم تُختبر بعد؛ تحتاج جولة D-3 (غير مأذونة هنا). |

---

# 9. تأكيد عدم المساس بالإنتاج أو Git أو الفروع

| القيد | الحالة |
| --- | --- |
| `git` — commit/push/merge/branch | ❌ **لا شيء**. `HEAD = dbe4ac8` = `origin/master` · `git status` = فقط `?? docs/COMPLETE-PLATFORM-PROFILE/` (كما كان) |
| الملفان untracked | ✅ **بلا تغيير** (`sha256sum -c` = OK لكليهما) |
| قاعدة إنتاج / staging | ❌ لا وجود لهما في هذا العنقود، ولم يُتصل بأي منهما |
| `wasit_dev` / `wasit_test` | ❌ لم تُلمسا (غير موجودتين في العنقود أصلاً) |
| قاعدة بيانات أخرى | ❌ لا شيء — عنقود واحد، قاعدة واحدة |
| dump قاعدة الاختبار | ❌ لم يُستخدم |
| مدفوعات حقيقية / مزوّد دفع | ❌ لا نداء، `SETTLED=0` |
| DNS / استضافة دائمة | ❌ لا تغيير |
| كشف أسرار | ❌ لم تُطبع أي كلمة مرور/مفتاح؛ ملفات الأسرار المؤقتة حُذفت بـ`shred` |
| OBS-01 / D-3 | ❌ لم يبدأ أي منهما |
| ملفات المشروع | ❌ لم يُعدَّل أي ملف متعقَّب. التغيير الوحيد: `packages/web/dist/` (ناتج بناء، غير متعقَّب) و`.demo-run/` (سجلات) |

---

# 10. التشغيل والصيانة (لمن يستلم بعدي)

```bash
# الحالة
bash scripts/demo-health.sh

# إيقاف الواجهة/الـAPI (PostgreSQL يبقى)
bash scripts/demo-down.sh

# إعادة التشغيل
sudo -u postgres /usr/lib/postgresql/17/bin/pg_ctl -D /workspace/pgdata-demo -l /tmp/pg-demo.log start
bash scripts/demo-up.sh
```

- PIDs الحالية: API `8388/8411` · web `8449/8465` (مفصولة عن الطرفية بـ`setsid`).
- البيانات دائمة في `/workspace/pgdata-demo`؛ بعد إعادة إنشاء الحاوية: أعد تثبيت `postgresql-17` ثم شغّل العنقود.
- الحسابات: كلمات المرور في `.env.demo` فقط (`DEMO_ACCOUNT_PASSWORD_*` للحسابات التجارية، `DEMO_STAFF_PASSWORD_ADMIN*` للموظفين). لا تُطبع ولا تُرسل.

---

**الخلاصة:** الرابط **يعمل الآن** ومُختبَر من الخارج (200 على الواجهة وAPI)، والحزمة مبنية من `dbe4ac8`، وقاعدة `wasit_demo` معزولة تماماً، والمدفوعات offline، والاختبارات: **8/8 صحة · 74/74 أمن · 16/16 هاتف · 69/69 واجهة · 0 أخطاء 5xx**.
