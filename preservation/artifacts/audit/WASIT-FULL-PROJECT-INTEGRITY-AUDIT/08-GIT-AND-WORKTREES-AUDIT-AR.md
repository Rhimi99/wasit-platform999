# 08 — تدقيق Git والفروع وworktrees

---

## 1. حالة master

| البند | القيمة |
| --- | --- |
| HEAD | `dbe4ac8` |
| origin/master | `dbe4ac8` |
| **الفرع الحالي** | **`feat/obs-01-p2-5-monitoring-drills`** — محلي فقط، بلا upstream، **يساوي master** (0 تقدّم) |
| التقدم/التأخر | `0 0` — متطابق |
| تاريخ آخر commit | 2026-12-06 16:15Z |
| تغييرات غير ملتزمة | **49** |
| إعادة كتابة تاريخ | **لا** — لا force-push ولا rebase على master |
| دمج مباشر على master | **نعم** (بدون PR) — مخالفة إجرائية سابقة، لا أثر تقني |

---

## 2. الفروع

| البند | العدد |
| --- | --- |
| محلية | **76** |
| مدموجة في master | **41** |
| **غير مدموجة** | **35** |
| بعيدة | **46** |
| بعيدة غير مدموجة | **13** |
| `session-selftest-*` على origin | **5** |
| فروع أحدث من 90 يوماً | 0 (كلها حديثة) |

### 2.1 سلسلة العمل غير المدموجة (35 فرعاً) — **أهم نتيجة**

| البند | القيمة |
| --- | --- |
| أعلى فرع | `feature/wasit-complete-platform-profile-01` — 27 commit |
| آخر commit | 2026-12-05 21:48Z |
| متأخر عن master | **2 commits فقط** |
| ما تحمله | **116 ملف مصدر** + 18 ملف اختبار + **11 ملف قواعد ضريبية** + 58 وثيقة |
| المجلدات | `lib/tax-engine/registry/rules` · `lib/commercial-pilot` · `web/src/pages` · `scripts` |
| موجودة في master؟ | **لا** — `git ls-tree master | grep lib/tax-engine` = **0** |
| الموجود في master بدلاً منها | `modules/tax` (381 سطراً: تهيئة + حل) |

**الخلاصة:** محرك ضرائب كامل (قواعد، سجلات، اختبارات) + منطق طيار تجاري + وثائق مالك — **جاهز تقريباً للدمج (متأخر 2 commits)، ومهجور**.

### 2.2 الفروع البعيدة غير المدموجة

| الفرع | تقدم | تأخر | التصنيف |
| --- | --- | --- | --- |
| `ci/repair-sandbox-2u-g-20261020-190057` | **45** | **150** | DUPLICATE — خط موازٍ سبق master، استُبدل بـ`d89b970`/`d62fe9a`/`dbe4ac8` |
| `session-selftest-20261120-*` (×5) | 3 | — | ORPHANED — أثر أداة اختبار |
| `pr-10-notification-preferences` | 4 | 94 | UNVERIFIED — الجدول موجود في master بلا مستهلك |
| `pr-02-admin-desks` | 2 | 94 | ORPHANED — «categories desk» غير موجود في master |
| `obs-ops-01-wip` | 2 | 94 | ORPHANED |
| `demo/security-03` | 2 | 90 | ORPHANED |
| `demo/public-url` | 1 | 90 | ORPHANED |
| `preservation/persist-02` | 1 | 59 | ORPHANED (أداة) |
| `docs/wcdc-edge-01-assessment` | 1 | 6 | ORPHANED (وثيقة، تجاوزها EDGE-02) |

---

## 3. worktrees

| البند | القيمة |
| --- | --- |
| العدد | **15** (رئيسي + 14) |
| المسار | `/workspace/wt/*` |
| الحجم | **3.1GB** |
| عند master | 10 |
| commits غير مدموجة | **8**: `wcdc-11-integration` (5) + `wcdc-12/13/15-verify` (1 لكل) |
| حالة `wcdc-11` | دمج مكدّس لـPR #11–#15 — **كلها مدموجة أصلاً في master** ⇒ مكرر |
| حالة `verify/*` | لقطات تحقق (1 commit لكل) — مكررة |

**الحكم:** worktrees كلها قابلة للأرشفة. لا عمل فريد فيها (كل ما فيها دخل master عبر PRs).

---

## 4. ما هو خارج Git

| البند | الحجم | الخطر |
| --- | --- | --- |
| 49 تغييراً في الشجرة | — | RISK |
| `watchdog/` (38 ملفاً) | ~2,300 سطر | RISK |
| `web/src/features/monitoring/` + `AdminMonitoringPage.tsx` | ~1,400 سطر | RISK |
| `lib/product-image-source.ts` + تعديلات مصاحبة | — | RISK (تغيير سلوك) |
| `docs/COMPLETE-PLATFORM-PROFILE` | 190KB | RISK |
| `/workspace/audit/*` (41 مجلداً) | ~7MB | RISK |

---

## 5. جدول زمني للعمل غير المدموج

```
2026-12-03  merge PR #21 (WCDC edge)          ← merge-base لكل فروع tax
2026-12-05  35 فرعاً: tax-engine + pilot + dossier  (27 commit، 116 ملف)
2026-12-06  d62fe9a + dbe4ac8: AI Tool Gateway
2026-12-08  عمل الشجرة (monitoring, watchdog, product-image-source)
2026-12-09  هذا التدقيق
```

**النتيجة:** خطّان متوازيان بعد 12-03: master (AI Gateway) والفروع (الضرائب/الطيار). لم يُدمجا.

---

## 6. النتائج

| # | النتيجة | التصنيف | الأولوية |
| --- | --- | --- | --- |
| G-1 | 35 فرعاً تحمل محرك ضرائب + طيار تجاري، متأخرة 2 commits فقط | CONFLICT | **P1** |
| G-0 | الشجرة الحالية على فرع ميزة محلي بلا upstream (يساوي master) — أي commit للعمل الحالي يذهب إليه | RISK | P2 |
| G-2 | 49 تغييراً غير ملتزم (منها تغيير سلوك في مصدر صور المنتجات) | RISK | P2 |
| G-3 | 14 worktree (3.1GB) بلا عمل فريد | ORPHANED | P2 |
| G-4 | `ci/repair-sandbox` 45 commit متجاوزة | DUPLICATE | P2 |
| G-5 | 5 فروع `session-selftest-*` تُلوّث origin | ORPHANED | P2 |
| G-6 | 41 فرعاً مدموجاً لم يُحذف | ORPHANED | P3 |
| G-7 | `notification_preferences` جدول بلا مستهلك + فرع `pr-10` يحمل الميزة | UNVERIFIED | P3 |
| G-8 | 8 فروع بعيدة قديمة (59–94 متأخرة) | ORPHANED | P3 |

---

## 7. الحكم

| السؤال | الجواب |
| --- | --- |
| هل master سليم؟ | **نعم** — متطابق مع origin، لا إعادة كتابة |
| هل فُقد أي commit؟ | **لا** — لا شيء محذوف؛ لكن **عمل كبير غير مدموج** |
| هل الفروع مكررة؟ | **نعم**: 41 مدموجاً + 5 selftest + ci/repair-sandbox + 14 worktree |
| هل يوجد عمل فريد مهجور؟ | **نعم — 116 ملف مصدر** (الضرائب والطيار) |
| هل يوجد خطر فقد؟ | **نعم** — كل ما هو خارج Git + كل التقارير |
