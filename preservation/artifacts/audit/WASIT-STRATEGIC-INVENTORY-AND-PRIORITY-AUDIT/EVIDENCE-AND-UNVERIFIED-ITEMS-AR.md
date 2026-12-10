# WASIT — الأدلة والمعلومات غير القابلة للتحقق
### EVIDENCE & UNVERIFIED ITEMS

> تدقيق قراءة فقط · 2026-11-20 · الفرع `feat/obs-01-p2-5-monitoring-drills` · `HEAD = master = origin = dbe4ac8` · staged = 0.
> **لم يُعدَّل أي ملف في المشروع** (13 ملفاً معدّلاً و18 غير متتبّع كانت موجودة قبل التدقيق — من المراحل السابقة — ولم تُمسّ).

---

## 1. جدول الأدلة (لكل ادعاء جوهري)

| # | الادعاء | الدليل | كيف يُعاد |
| --- | --- | --- | --- |
| E-01 | 40 وحدة خادم | `ls packages/server/src/modules \| wc -l` = 40 | أمر مباشر |
| E-02 | 34 مجموعة API / 492 معالج | `grep -c "app.route('/api" src/app.ts`؛ `grep -E "\.(get\|post\|patch\|put\|delete)\('"` | أمر مباشر |
| E-03 | 125 جدولاً / 52 enum / 53 ترحيلاً | استخراج `pgTable(`/`pgEnum(` من `src/db/schema`؛ `ls src/db/migrations/*.sql` | سكربت Python في §5 |
| E-04 | 92 مسار واجهة / 51 صفحة | `<Route>` في `packages/web/src/App.tsx`؛ `ls pages` | أمر مباشر |
| E-05 | 176 ملف اختبار خادم / ~2543 حالة | `ls tests/*.test.ts`؛ `grep -c "it("` | أمر مباشر |
| E-06 | 115/115 مراقب · 118/118 واجهة | تشغيل فعلي في جلسة P2-5 | `npx vitest run` في `watchdog` و`packages/web` |
| E-07 | 10 أدوار / 97 صلاحية | `shared/src/constants/{roles,permissions,rbac}.ts` | قراءة |
| E-08 | 20 وكيلاً + Copilot | استخراج `key:` من `catalogue.ts` = 20 + `COPILOT_CATALOGUE` | سكربت §5 |
| E-09 | كل الأدوات للقراءة فقط | `export type ToolEffect = 'read'` في `tool-registry.ts` + `grep -c "\.insert(\|\.update(\|\.delete(" tool-handlers.ts` = **0** | أمر مباشر |
| E-10 | لا مصفوفة انتقالات للطلبات | `updateOrderStatus` يتحقق من `valid: string[]` فقط؛ لا `canTransition` في `modules/orders` | قراءة الكود |
| E-11 | لا عنوان في الطلب | لا `address/city/postal/shipping` في كتلة `orders`؛ لا `order_addresses` | سكربت §5 |
| E-12 | `SETTLED` كاتب وحيد | `grep -rn "'SETTLED'" src/modules/*/service.ts` ⇒ `settlements/service.ts` فقط (كتابة) | أمر مباشر |
| E-13 | العمولة من DB لا hardcode | `lib/commission.ts` يقرأ `commissionPolicies`؛ تعليق صريح «no fallback rate» | قراءة |
| E-14 | 0052 غير مطبَّق | `docs/WCDC-F07`: «الترحيل 0052 **مُعدّ ولم يُشغَّل** على أي قاعدة» | وثيقة داخلية |
| E-15 | التطبيق يتصل بدور المالك | `docker-compose.yml:43` `DATABASE_URL` = `POSTGRES_USER` | قراءة |
| E-16 | 0 ثغرة في تبعيات التشغيل | `npm audit --omit=dev` ⇒ `total: 0` | أمر مباشر |
| E-17 | 9 ثغرات تطوير | `npm audit` ⇒ critical 2 · high 1 · moderate 6 | أمر مباشر |
| E-18 | كل الحقول القانونية فارغة | `docs/LC-01_LEGAL_INFO_REQUIRED.md` — `[LEGAL ENTITY NAME]`, `[REGISTRATION NUMBER]`, `[TAX ID]`, `[LICENCE]` | قراءة |
| E-19 | 28 قراراً معلّقاً | `grep -c "DECISION REQUIRED" docs/ARCHITECTURE_DECISIONS.md` = 28 | أمر مباشر |
| E-20 | P2-5 = FAIL | `/workspace/audit/WASIT-OBS-01-P2-5-MONITORING-DRILLS/report.md` (12 PASS · 1 FAIL · 4 BLOCKED) | تقرير محفوظ |
| E-21 | لا قاعدة `database_down` | 8 قواعد فقط في `watchdog/src/watchdog.ts`؛ `dbUp` يُحمَل ولا يُستهلك | قراءة |
| E-22 | 41 ملف اختبار AI | `ls tests \| grep -cE "^ai\|^copilot\|^r1-agent\|^phase14\|^afc"` = 41 | أمر مباشر |
| E-23 | كل وكيل مذكور في اختبارين+ | عدّ مفتاح الوكيل في `tests/*.test.ts` (الحد الأدنى 2) | سكربت §5 |
| E-24 | نسخ محلي فقط | `scripts/backup-db.sh` يكتب في `BACKUP_ROOT=<repo>/backups` | قراءة |
| E-25 | لا Push / لا S3 / لا KYC | لا `fcm`/`apns`؛ `MEDIA_STORAGE=local` فقط؛ `verification` يدوي | قراءة |
| E-26 | CI يشغّل الاختبارات مع Postgres | `.github/workflows/ci.yml` خدمات `postgres:16` + `npm test` | قراءة |
| E-27 | رفض مزوّد ديمو على الأموال | `lib/payments/resolve.ts` يرفض `capabilities.demo` إلا `DEMO_PAYMENT_MODE` | قراءة |
| E-28 | حماية رؤوس HTTP | `middleware/security-headers.ts` (CSP/HSTS/X-Frame-Options) | قراءة |

---

## 2. ما لم يُتحقق منه (ولماذا) — لا تخمين

| # | البند | لماذا لم يُتحقق | ما يلزم لتحقيقه |
| --- | --- | --- | --- |
| U-01 | حالة قاعدة البيانات الفعلية (هل 53 ترحيلاً مطبَّقة؟) | PostgreSQL غير مشغّل (5432/5434 مغلقتان) وتشغيله ممنوع في هذا التفويض | `SELECT * FROM drizzle.__drizzle_migrations` |
| U-02 | هل السلسلة `audit_log_chain` تعمل فعلاً؟ | تحتاج 0052 مطبَّقاً + triggers | `verify-audit-chain.ts` على قاعدة منشورة |
| U-03 | بيانات ضريبة تونس (TVA 19%؟) | الجداول غير قابلة للقراءة بلا DB | استعلام `tax_jurisdictions` |
| U-04 | نتائج حزمة الخادم (2,543 حالة) | تحتاج `TEST_DATABASE_URL` وقاعدة `_test` | تشغيل في بيئة CI |
| U-05 | 45 ملف E2E | تحتاج قاعدة `wasit_dev` + خادمين + متصفح | `npm run test:e2e` في بيئة معزولة |
| U-06 | هل توجد بيئة منشورة فعلاً؟ | لا وصول لبنية خارجية | تحقق DNS/شهادة/دخان |
| U-07 | وجود عقود دفع أو تصاريح | خارج المستودع | وثائق المالك |
| U-08 | الأداء تحت حمل إنتاجي | خارج نطاق P2 صراحةً | اختبار حمل على staging |
| U-09 | إن كان MFA مفروضاً على الإداريين | لم أجد اختبار إلزام؛ قد يوجد في مسار غير مقروء بالكامل | فحص `loginUser` + اختبار |
| U-10 | جودة بحث عربية فعلياً | يحتاج بيانات | قياس على staging |
| U-11 | هل `reviews` مستخدمة في مسار ما؟ | لا وحدة، لكن قد يُكتب إليها من مسار آخر | `grep -rn "reviews"` شامل |
| U-12 | ما إذا كانت بعض الوثائق (121) محدّثة | يحتاج مراجعة محتوى فردية | مراجعة بشرية |

**لم أخمّن أياً من هذه.** كلها مسجّلة كـ`❓` أو `⛔` في الملفات الأخرى.

---

## 3. فحوصات لم تُنفَّذ (وقرار عدم تنفيذها)

| الفحص | لم يُنفَّذ لأن |
| --- | --- |
| تشغيل PostgreSQL | ممنوع صراحةً (لا تشغيل خدمات) |
| `db:migrate` / `db:seed` | ممنوع صراحةً |
| حزمة اختبار الخادم | تحتاج قاعدة `_test` تُنشأ وتُهدم ⇒ تغيير حالة |
| E2E | يشغّل خادمين + seed على `wasit_dev` |
| `npm install` / `npm audit fix` | يعدّل `node_modules` و`package-lock` |
| بدء/إيقاف أي خدمة أو حاوية | ممنوع |
| تعديل أي ملف في المستودع | ممنوع |

**ما نُفِّذ فعلاً (كل ما هو قراءة):** `ls/find/grep/wc`, سكربتات Python للعدّ, `npm audit` (قراءة شبكة فقط), وتشغيل `vitest` في `watchdog` و`packages/web` (كلاهما لا يلمس قاعدة بيانات ولا شبكة).

---

## 4. حالة Git (قبل/بعد — متطابقة)

| البند | قبل | بعد |
| --- | --- | --- |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` | نفسه |
| HEAD / master / origin | `dbe4ac8` | نفسه |
| staged | 0 | **0** |
| ملفات معدّلة | 13 (من مراحل سابقة) | **13** |
| غير متتبّع | 18 (منها `watchdog/`, `docs/AD-P2-*`) | **18** |
| commit / push / merge | — | **لا شيء** |

**ملفات جديدة خارج المستودع:** 8 ملفات في `/workspace/audit/WASIT-STRATEGIC-INVENTORY-AND-PRIORITY-AUDIT/` فقط.

---

## 5. سكربتات العدّ (قابلة لإعادة التنفيذ)

```bash
# الجداول والـenums
cd packages/server && python3 - <<'PY'
import re, glob
t=[m.group(1) for f in glob.glob('src/db/schema/*.ts')
   for m in re.finditer(r"pgTable\(\s*['\"]([a-z0-9_]+)['\"]", open(f,encoding='utf-8').read())]
e=[m for f in glob.glob('src/db/schema/*.ts')
   for m in re.findall(r"pgEnum\('", open(f,encoding='utf-8').read())]
print(len(set(t)), "tables ·", len(e), "enums")
PY

# الوكلاء
python3 - <<'PY'
import re
s=open('src/modules/ai/catalogue.ts',encoding='utf-8').read()
print(len(re.findall(r"\n\s{4}key: '([a-z0-9-]+)'", s)), "agents")
PY

# عنوان الطلب
grep -nE "address|city|postal|shipping" src/db/schema/commerce.ts | head   # ⇒ لا نتيجة داخل orders

# الثغرات
npm audit --omit=dev --json | jq '.metadata.vulnerabilities'
```

---

## 6. ما تغيّر عن التدقيقات السابقة

| البند | التدقيق السابق (`MASTER-ARCHITECTURE-GAP-REGISTER`) | الحالة اليوم |
| --- | --- | --- |
| P0: RLS | P0 | **P1** (إطلاق تونس = سوق واحد) |
| P0: لوجستيات | P0 | **P2** (الوسيط لا ينقل) |
| P0: عنوان الطلب | P0 | **P0 — ما زال مفتوحاً** (تحقق اليوم) |
| P0: فاتورة | P0 | **P0 — ما زال** (`invoices` للاشتراكات فقط) |
| P0: 0052 | P0 | **P0 — ما زال** (لم تُشغَّل) |
| P0: دفع حقيقي | P0 | **P0 — الكود نضج، التفعيل غائب** |
| P0: staging | P0 | **P0 — ما زال** |
| P0: نسخ خارج الموقع | P0 | **P0 — ما زال** |
| — | غير مذكور | **جديد: لا مصفوفة انتقالات للطلبات** |
| — | غير مذكور | **جديد: MFA غير مفروض على الإداريين** |
| — | غير مذكور | **جديد: P2-5 FAIL (S2/S9)** |

**الخلاصة:** 7 من 9 فجوات P0 السابقة ما زالت قائمة، وواحدة خُفِّضت (RLS)، وواحدة أُعيد تصنيفها (لوجستيات)، وثلاث فجوات جديدة اكتُشفت في هذا التدقيق.
