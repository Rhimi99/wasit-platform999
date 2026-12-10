# 05 — تقرير جاهزية الـcommit

**الحالة: جاهز — ولم يُنفَّذ أي `git commit`.** بانتظار موافقتك الصريحة.

---

## 1. الملفات الخمسة (بالضبط)

| # | الملف | الأسطر | طبيعة التغيير |
| --- | --- | --- | --- |
| 1 | `packages/server/tests/setup.ts` | +12 / −4 | تثبيت `MIGRATION_DATABASE_URL` في `childEnv` |
| 2 | `packages/server/src/db/client.ts` | +13 / −3 | رفض fallback التطوير في وقت الاختبار |
| 3 | `packages/server/tests/ai0232-concurrency.test.ts` | +6 / −2 | إلزام `DATABASE_URL` |
| 4 | `packages/server/tests/ai029-agent-registry-seeding.test.ts` | +6 / −2 | إلزام `DATABASE_URL` |
| 5 | `packages/server/tests/ai029-migration-key-unique.test.ts` | +6 / −2 | إلزام `DATABASE_URL` |
| | **المجموع** | **30 + / 13 −** | |

لا ملفات أخرى: `git status --porcelain` يُظهر هذه الخمسة فقط.

## 2. رسالة الـcommit المقترحة

```
test(db): pin the test database target and drop development fallbacks

- tests/setup.ts: pin MIGRATION_DATABASE_URL next to DATABASE_URL for the
  drizzle-kit migrate and seed child processes. drizzle.config.ts prefers
  MIGRATION_DATABASE_URL, so an inherited deployment value could send the
  migrations to a different database.
- src/db/client.ts: under test (NODE_ENV=test / VITEST) refuse to fall back to
  the hard-coded development connection and fail loudly instead. Development
  and production behaviour is unchanged.
- three DB-backed specs: require DATABASE_URL instead of silently defaulting
  to localhost:5432.

Verified without a database: 34/34 unit tests (test-db-guard, tax-bridge),
tsc --noEmit clean, plus direct probes of every guard path.

Co-authored-by: openhands <openhands@all-hands.dev>
```

بديل أقصر إن فضّلت سطراً واحداً:
`test(db): refuse development-database fallbacks in the test harness`

## 3. الأوامر الجاهزة (لا تُنفَّذ قبل موافقتك)

```bash
cd /workspace/integration
git add packages/server/src/db/client.ts \
        packages/server/tests/setup.ts \
        packages/server/tests/ai0232-concurrency.test.ts \
        packages/server/tests/ai029-agent-registry-seeding.test.ts \
        packages/server/tests/ai029-migration-key-unique.test.ts
git diff --cached --stat          # تأكيد: 5 ملفات، 30+/13−
git commit -F <(cat <<'MSG'
... الرسالة أعلاه ...
MSG
)
```

**لا `push`، لا `merge`، لا PR** — كما طلبت.

## 4. الأدلة المرفقة

| الدليل | الملف |
| --- | --- |
| مراجعة سطر بسطر | `01-L1L2L3-REVIEW-AR.md` |
| 34/34 اختبار وحدة | `logs/pure-tests.log` |
| `tsc --noEmit` = 0 | `logs/tsc-server.log` |
| فحوص سلوكية A/B/C | `logs/behavior-probes.log` |
| تصنيف الـ51 | `03-UNCOVERED-51-CLASSIFICATION-AR.md` |

## 5. قائمة تحقق قبل التنفيذ

| # | البند | الحالة |
| --- | --- | --- |
| 1 | لا أسرار في الـdiff | ✅ (لا مفاتيح، لا كلمات مرور جديدة — القيمة الاحتياطية موجودة سابقاً) |
| 2 | لا تنسيق/إعادة صياغة عشوائية | ✅ (3 hunks فقط) |
| 3 | لا تغيير سلوك إنتاجي | ✅ (فحص B) |
| 4 | اختبارات الحماية لم تُضعف | ✅ (`test-db-guard` غير معدّل، 10/10) |
| 5 | الترجمة نظيفة | ✅ |
| 6 | نطاق مستقل عن التغييرات الأخرى | ✅ (الشجرة تحوي هذه الخمسة فقط) |
| 7 | لا اعتماد على قاعدة/أدوات | ✅ |

## 6. المخاطر والتراجع

| الخطر | التقييم | التراجع |
| --- | --- | --- |
| تشغيل اختبار بلا `DATABASE_URL` يفشل برسالة بدل الاتصال الضمني | **مقصود** — الفشل الصريح أفضل من اتصال بقاعدة خاطئة | `git revert <sha>` |
| CI: يستخدم `127.0.0.1:5434` ويمرّر `DATABASE_URL` | **لا أثر** — العقد نفسه | — |
| `client.ts`: أي مسار اختبار يعتمد على fallback قديم | لا يوجد (الفحص الشامل لـPHASE 3 مرّ بـ3548 حالة بعد التغيير) | — |

## 7. توصيات لاحقة (خارج هذا الـcommit)

1. **إزالة fallback التطوير من `client.ts` كلياً** في تغيير منفصل (يفضّل إلزام `DATABASE_URL` في كل البيئات).
2. إضافة اختبار وحدة دائم لسلوك `client.ts` في وقت الاختبار (الآن مُتحقَّق بفحص يدوي فقط).
3. جولة قاعدة بيانات لتشغيل الـ24 حالة القابلة للاستكمال (17 + 7).

## 8. الحكم

**الـcommit جاهز ومحدود النطاق ومُتحقَّق منه محلياً. لن أنفّذه حتى تقول «نفّذ».**
