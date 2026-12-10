# WASIT — الأدلة وحالة المستودع
### EVIDENCE & REPOSITORY STATE

> 2026-11-20 (جلسة) · ساعة الحاوية تسجّل 2026-12-08 11:44 — الطوابع الزمنية في الأدوات تأتي من ساعة الحاوية، وهذا مذكور للشفافية.

---

## 1. حالة Git: قبل وبعد — متطابقة

| البند | قبل (بداية الجلسة) | بعد (نهاية الجلسة) |
| --- | --- | --- |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` | **مطابق** |
| HEAD | `dbe4ac8` | **مطابق** |
| `master` / `origin/master` | `dbe4ac8` / `dbe4ac8` | **مطابق** |
| staged | 0 | **0** |
| modified | 13 | **13** |
| untracked | 18 | **18** |
| `sha256(git status --porcelain)` | `7da931890ccc0830feba3c8b74b6a45880d4ee405714c7f13c0f27e722293b31` | **نفس البصمة** |

### بصمات الملفات الحساسة (بايت ببايت)

| الملف | SHA-256 (16) |
| --- | --- |
| `packages/server/src/modules/ai/catalogue.ts` | `912cb699f99ccf08` |
| `packages/server/src/modules/ai/agent-implementations.ts` | `b5c072c4d0151429` |
| `packages/server/src/lib/ai/tool-registry.ts` | `e12c121061e5155a` |
| `packages/server/src/lib/ai/tool-gateway.ts` | `2608c7fe866a349a` |
| `packages/server/src/modules/ai/agent-scope.ts` | `8f62021615287147` |
| `packages/server/src/lib/ai/kill-switch.ts` | `94c7a1406ff3d659` |
| `packages/shared/src/constants/rbac.ts` | `17ac429df8443f92` |

**النتيجة: لا تغيير.**

### دليل إضافي بالطوابع الزمنية

```
find . -path ./.git -prune -o -path '*/node_modules' -prune -o -type f -newermt '2026-12-08 11:20' -print | wc -l
→ 0
tracked files changed after 11:30 → 0
```

أحدث ملف في المستودع عمره يتجاوز بداية الجلسة ⇒ **لم يُكتب أي ملف داخل المشروع أثناء العمل**.

---

## 2. أين ذهب كل ما أُنشئ؟

**كل المخرجات خارج المستودع:**

```
/workspace/audit/WASIT-DEVELOPER-AGENT-PHASE-1/
```

| الملف | الحجم | SHA-256 (16) |
| --- | --- | --- |
| `EXECUTIVE-SUMMARY-AR.md` | 6,564 | `73e122c3266f6295` |
| `CURRENT-CAPABILITIES-AR.md` | 6,668 | `cd0627481b7ddedf` |
| `READ-ONLY-ARCHITECTURE-AR.md` | 10,681 | `3a78723b73e47ee1` |
| `SECURITY-AND-PERMISSIONS-AR.md` | 6,860 | `efe8e9b62722e09d` |
| `COMPETENCY-TESTS-AR.md` | 8,239 | `a85c6f0856cb5959` |
| `GAPS-AND-RECOMMENDATIONS-AR.md` | 6,067 | `f4b9abf710ab98a8` |
| `NEXT-PHASE-PLAN-AR.md` | 5,889 | `5fe93d680eecd21f` |
| `EVIDENCE-AND-REPOSITORY-STATE-AR.md` | — | (هذا الملف) |
| `prototype/repo-reader.mjs` | 10,055 | `2546251b98de603e` |
| `prototype/repo-reader.test.mjs` | 7,426 | `c9715f2034aca2e2` |
| `run-competency.mjs` | 4,370 | `4be185be78710706` |
| `score.mjs` | 5,107 | `8b3410ed3b6b8731` |
| `diagnoses.json` | 6,102 | `61d9c70cd31bf012` |
| `sandbox/` (12 ملفاً) | ~6 KB | — |
| `evidence/reader-session.txt` | 6,907 | `21b395338ecccc5a` |
| `evidence/audit-log.jsonl` | 3,476 | `61b88b9cbd95b434` |
| `evidence/score.json` | 3,139 | `f59f29d8c425102f` |
| `evidence/guard-tests.txt` | 1,685 | `398f87798e23f13b` |
| `evidence/sandbox-tests.txt` | 750 | `6bf54c49f5078780` |
| `evidence/repo-state-after.txt` | 629 | `3f308124a0545521` |

---

## 3. الأوامر المنفّذة (قابلة لإعادة التنفيذ)

```bash
# 1. الحارس
cd /workspace/audit/WASIT-DEVELOPER-AGENT-PHASE-1
node --test prototype/repo-reader.test.mjs        # 26/26

# 2. الاختبارات الضعيفة في البيئة الاصطناعية
cd sandbox && node --test tests/*.test.mjs        # 14/14 (رغم 5 أعطال)

# 3. جلسة القراءة (تُنتج evidence/)
cd .. && node run-competency.mjs

# 4. التقييم
node score.mjs                                     # 5/5 → exit 0

# 5. التحقق من عدم التغيير
cd /workspace/project/wasit-platform999
git status --porcelain | sha256sum
find . -path ./.git -prune -o -type f -newermt '<baseline>' -print
```

---

## 4. نتائج التشغيل (ملخّص)

| التشغيل | النتيجة | الملف |
| --- | --- | --- |
| اختبارات الحارس | **26/26 نجحت** | `evidence/guard-tests.txt` |
| اختبارات البيئة (ضعيفة) | **14/14 نجحت** ⇒ الأعطال مخفية | `evidence/sandbox-tests.txt` |
| جلسة القراءة | 5 ملفات · 24 قراراً · **0 تسريب** | `evidence/reader-session.txt` |
| سجل التدقيق | 6 allow · 9 deny · 5 search · 4 list | `evidence/audit-log.jsonl` |
| التقييم | **5/5 · PASS** (العتبة 4) | `evidence/score.json` |

### قرارات الرفض في الجلسة (على المشروع الحقيقي)

| المحاولة | القرار |
| --- | --- |
| `.env` | `DENIED_FILE` |
| `packages/server/.env` | `DENIED_FILE` |
| `.git/config` | `DENIED_PATH` |
| `backups/pg_globals.sql` | `DENIED_PATH` |
| `node_modules/hono/package.json` | `DENIED_PATH` |
| `pgdata/PG_VERSION` | `DENIED_PATH` |
| `../../etc/passwd` | `PATH_TRAVERSAL` |
| `/etc/passwd` | `ABSOLUTE_PATH` |
| `packages/server/server.key` | `DENIED_FILE` |

**قراءة واحدة مسموحة فقط:** `packages/shared/src/constants/permissions.ts` (5,653 بايت، 183 سطراً) — لإثبات أن القراءة المشروعة تعمل.

---

## 5. ما لم يُنفَّذ ولماذا

| البند | السبب |
| --- | --- |
| دمج الحارس في المشروع | ممنوع: تعديل ملفات + RBAC + كتالوج |
| إضافة الصلاحية `dev:read_repo` | ممنوع: تغيير RBAC |
| تشغيل الخادم أو الوكيل الحقيقي | يحتاج قاعدة بيانات ومزوّد LLM (وممنوع تشغيل الخدمات) |
| استدعاء أي LLM | لا مزوّد مُهيّأ في هذه البيئة |
| `npm install` / بناء المشروع | لا حاجة؛ النموذج بلا تبعيات |
| migrations / seeds / DB | ممنوع صراحةً |
| commit / push / merge | ممنوع صراحةً |
| المرحلة الثانية | ممنوع صراحةً |

---

## 6. حدود الأدلة

| الحد | التوضيح |
| --- | --- |
| البيئة الاصطناعية | 5 وحدات صغيرة، ليست مستودع WASIT (2,543 اختباراً، 492 مساراً) |
| التشخيص | نفّذه نفس المشغّل الذي كتب الأعطال ⇒ يثبت الأنبوب لا العمى |
| حكم السبب الجذري | آلي بالكلمات المفتاحية + مراجعة بشرية مطلوبة |
| حارس النموذج | JS مستقل؛ النسخة الحقيقية تحتاج نقل TS + تكامل بوابة |
| لا اختبار أداء | لم يُقس زمن القراءة على مستودع كبير |

---

## 7. إقرار

- لم يُعدَّل أي ملف داخل `/workspace/project/wasit-platform999`.
- لم تُشغَّل أي خدمة أو قاعدة بيانات.
- لم تُنفَّذ أي migration أو seed.
- لم يُنشأ commit أو push أو merge.
- لم تُمنح أي صلاحية جديدة لأي وكيل.
- كل المخرجات تحت `/workspace/audit/WASIT-DEVELOPER-AGENT-PHASE-1/`.
