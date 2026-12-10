# 08 — جرد worktrees الخارجية (14)

**الأدلة:** `evidence/worktrees-table.txt` · `evidence/worktrees-detail.txt` · `evidence/worktrees-ahead.txt`
**قيد:** لم يُحذف أو يُنقل أو يُدمج أي worktree. كل الفحوص `--no-optional-locks`.

---

## 1. الجدول الكامل

| # | المسار | الفرع | HEAD | آخر commit | ahead | behind | حالة العمل |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `/workspace/wt/p1-iso` | `p1-test-isolation-01` | `6b21027` | 11-27 07:19 | 0 | 74 | نظيف + `node_modules` (متجاهل) |
| 2 | `/workspace/wt/p2-01-hono` | `wasit-p2-01-hono-security` | `e4cc3c8` | 11-27 11:33 | 0 | 72 | نظيف |
| 3 | `/workspace/wt/p2-02-pr4` | `wasit-p2-02-pr4-conflicts` | `c184890` | 11-27 15:56 | 0 | 40 | نظيف |
| 4 | `/workspace/wt/p2-05-audit` | **detached HEAD** | `a7fa4e7` | 11-27 18:10 | 0 | 39 | **3 ملفات غير متتبعة** |
| 5 | `/workspace/wt/voice-pack-01` | `fix/voice-pack-repair-01` | `b797be3` | 11-27 19:02 | 0 | 37 | نظيف |
| 6 | `/workspace/wt/wcdc-01` | `feat/wcdc-02-security-read-delegation` | `6693101` | 11-28 04:50 | 0 | 34 | نظيف |
| 7 | `/workspace/wt/wcdc-04` | `fix/wcdc-hardening-01` | `78fc83d` | 11-28 08:37 | 0 | 32 | نظيف |
| 8 | `/workspace/wt/wcdc-06` | `fix/wcdc-06-review-followups` | `fd722db` | 11-28 18:34 | 0 | 33 | نظيف |
| 9 | `/workspace/wt/wcdc-08` | `fix/wcdc-08-ci-branch-filters` | `7a70a2b` | 12-01 04:57 | 0 | 32 | نظيف |
| 10 | `/workspace/wt/wcdc-10` | `fix/wcdc-10-delegation-cap` | `4f696a0` | 11-28 21:04 | 0 | 33 | نظيف |
| 11 | `/workspace/wt/wcdc-11-integration` | `verify/wcdc-11-stack` | `6c4e94f` | 11-29 05:08 | **5** | 28 | نظيف |
| 12 | `/workspace/wt/wcdc-12-verify` | `verify/wcdc-12-on-master` | `f39ff49` | 11-30 06:58 | **1** | 26 | نظيف |
| 13 | `/workspace/wt/wcdc-13-verify` | `verify/wcdc-13-on-master` | `c4ef5e4` | 11-29 20:44 | **1** | 31 | نظيف |
| 14 | `/workspace/wt/wcdc-15-verify` | `verify/wcdc-15-on-master` | `66bf453` | 11-30 04:52 | **1** | 29 | نظيف |

**ملاحظة تصحيحية:** العدد `MOD=1` في المسح الأول كان سطراً فارغاً؛ كل الـworktrees **نظيفة** عدا #4.

---

## 2. العمل غير الموجود في master

### 2.1 `wcdc-11-integration` — 5 commits (+1,872/−58، 18 ملفاً)

```
6c4e94f integration: WCDC-08 (PR #14) CI filters
44bd3fb integration: WCDC-04 (PR #12) onto the delegation stack
afadca1 integration: WCDC-10 (PR #15) onto WCDC-06
fa3e5ba integration: WCDC-06 (PR #13) onto WCDC-02
178b704 integration: WCDC-02 (PR #11) onto master
```

### 2.2 `wcdc-12-verify` — 1 commit (+1,049/−29، 9 ملفات)

`f39ff49 verify: WCDC-04 (PR #12) on master 71e0369` — يضيف `security/service.ts` (+49) واختبارين (`media-quarantine`, `wcdc-hardening`).

### 2.3 `wcdc-13-verify` — 1 commit (+806/−23، 9 ملفات)

`c4ef5e4 verify: WCDC-06 (PR #13) on master 311ff09`.

### 2.4 `wcdc-15-verify` — 1 commit (+582/−9، 6 ملفات)

`66bf453 verify: WCDC-10 (PR #15) on master 5bc5c2c` — يضيف `wcdc-10-delegation-cap.test.ts` (533 سطراً).

### 2.5 `p2-05-audit` — 3 ملفات اختبار غير متتبعة

| الملف | الحجم | mtime | SHA-256 (16) |
| --- | --- | --- | --- |
| `_p205-a-admin-ai.test.ts` | 10,587 | 11-27 17:45 | `1dcc03b4e481e415` |
| `_p205-b-commerce-b2b.test.ts` | 16,195 | 11-27 17:49 | `85eaa7be975415c0` |
| `_p205-c-security-ops.test.ts` | 6,130 | 11-27 17:50 | `a8920e200c3bbc35` |

### 2.6 تحقق: هل قواعد WCDC موجودة في master؟

| commit | في master؟ |
| --- | --- |
| `71e0369` | ✅ |
| `311ff09` | ✅ |
| `5bc5c2c` | ✅ |

⇒ الـworktrees تحمل **طبقة تحقّق/integration** فوق commits موجودة في master، لا كوداً مجهول المصدر.

---

## 3. العلاقة بالمستودع الرئيسي

| البند | النتيجة |
| --- | --- |
| `.git` مشترك | ✅ (worktrees لنفس المستودع) |
| فروع محلية موجودة في المستودع الرئيسي | ✅ كل الفروع مسجّلة في `refs/heads` |
| خطر تعارض | لا — الـworktrees متأخرة 26–74 commit |
| حجم على القرص | 330–650 MB لكل worktree |

---

## 4. أدلة التنفيذ والتفويض

| البند | النتيجة |
| --- | --- |
| تواريخ آخر نشاط | 2026-11-27 → 2026-12-01 — **كلها قبل موجة 12-08** |
| تقارير مرتبطة | `docs/WCDC-01…15_*.md` + تقارير `WASIT-UNIQUE-WORK-REVIEW-01` و`WASIT-GIT-BRANCHES-35-REPORT-AR.md` |
| تفويض صريح لإنشاء worktree | **لا نص** |
| تفويض لدمجها | **لا نص** |

**الحكم:** عمل قديم (أسبوع 27 نوفمبر – 1 ديسمبر)، موثّق جزئياً، **بلا تفويض صريح مرصود** ⇒ **UNVERIFIED**.

---

## 5. المخاطر

| # | الخطر | الشدة |
| --- | --- | --- |
| W1 | 14 نسخة كاملة تستهلك ~5 GB | منخفض |
| W2 | worktrees متأخرة جداً — دمجها قد ينتج تعارضات | متوسط |
| W3 | `p2-05-audit` detached + ملفات غير متتبعة قد تُفقد | منخفض |
| W4 | لا نسخة احتياطية لهذه الأعمال خارجها | **متوسط** |
