# 09 — سجل التكرار والتعارض والانحراف

**الرموز:** `CONFLICT` تعارض · `DUPLICATE` تكرار · `ORPHANED` مهجور · `RISK` خطر · `INCOMPLETE` ناقص · `UNVERIFIED` غير محسوم.

---

## 1. السجل الكامل

| # | النتيجة | التصنيف | الأولوية | الدليل |
| --- | --- | --- | --- | --- |
| F-101 | محرك ضرائب كامل (116 ملف مصدر) في 35 فرعاً غير مدموج، مقابل `modules/tax` مبسّط في master | CONFLICT | **P1** | `evidence/20`, `21` |
| F-102 | كل تقارير التدقيق والقرارات (41 مجلداً، ~7MB) خارج Git | RISK | **P1** | `evidence/27` |
| F-103 | AI HUB معتمد بلا كود ولا رايات ولا وثيقة داخل المستودع | INCOMPLETE | **P1** | `evidence/11` |
| F-104 | آخر bundle حفظ = 2026-11-22؛ **83 commit** غير محفوظ | RISK | **P1** | `evidence/49` |
| F-201 | `resolveOwnedSellerId` مكرر بين `inventory/service` و`lib/seller-ownership` | DUPLICATE | P2 | `evidence/34` |
| F-202 | 5 فروع `session-selftest-*` على origin | ORPHANED | P2 | `evidence/48` |
| F-203 | `watchdog/` (38 ملفاً) خارج workspaces ⇒ لا بناء ولا اختبار | INCOMPLETE | P2 | `evidence/32` |
| F-204 | `AGENTS.md`: 4 «حالات حالية» متعارضة + أرقام قديمة | CONFLICT | P2 | `evidence/29` |
| F-205 | `agent-scope.ts` و`observability.test.ts` بلا تفويض | RISK | P2 | تقرير المرحلة 2 |
| F-206 | 49 تغييراً غير ملتزم (منها تغيير سلوك صور المنتجات) | RISK | P2 | `evidence/46` |
| F-207 | 14 worktree (3.1GB) بلا عمل فريد | ORPHANED | P2 | `evidence/47` |
| F-208 | `ci/repair-sandbox` — 45 commit متجاوزة (150 متأخرة) | DUPLICATE | P2 | `evidence/46` |
| F-209 | `development-agent` تشخيص فقط ≠ «تطوير المنصة» | INCOMPLETE | P2 | `evidence/35` |
| F-210 | لوحة المراقبة بلا مصدر بيانات (`no_source`) — صريح لا كاذب | INCOMPLETE | P2 | `evidence/30` |
| F-211 | `notification_preferences` جدول بلا مستهلك + ميزته في `pr-10` | UNVERIFIED | P3 | `evidence/48` |
| F-212 | 20 سكربت `ui-*.mjs` في جذر `scripts/` | ORPHANED | P3 | `evidence/43` |
| F-213 | حلقة اعتماد `tts ⟷ voice-pack` | ORPHANED | P3 | `evidence/39`, `40` |
| F-214 | تعليق `catalogue.ts:169-173` يخالف الكود (كل الوكلاء قابلون للتنفيذ) | CONFLICT | P3 | `evidence/41` |
| F-215 | كتالوج يعلن أدوات غير مرتبطة (`finance.payout` …) | RISK (طَفيف) | P3 | `evidence/14`, `15` |
| F-216 | `comparison` عام بلا مصادقة (كشف أسعار للزوار) | UNVERIFIED | P3 | `evidence/26` |
| F-217 | 3 snapshots مفقودة (50 مقابل 53 migration) | ORPHANED | P3 | `evidence/22` |
| F-218 | `docs/COMPLETE-PLATFORM-PROFILE` غير متتبعة (190KB) | ORPHANED | P3 | `evidence/29` |
| F-219 | `packages/server/dist/` قديمة على القرص | ORPHANED | P3 | `evidence/43` |
| F-220 | TTS يعتمد `vendor/piper` غير المتتبَّع | UNVERIFIED | P3 | `evidence/43` |
| F-221 | ملفان كبيران: `agent-implementations.ts` 3,033 · `payments/service.ts` 2,309 | RISK (صيانة) | P3 | `evidence/43` |
| F-222 | 41 فرعاً مدموجاً لم يُحذف + 8 فروع بعيدة قديمة | ORPHANED | P3 | `evidence/19` |
| F-223 | `pr-02-admin-desks` يحمل «categories desk» غير موجود في master | ORPHANED | P3 | `evidence/48` |
| F-224 | 8 مجلدات تقارير لـOBS-01/P0-3 تُصعّب معرفة الحالة النهائية | ORPHANED | P3 | `evidence/27` |
| F-225 | تسميات متشابهة: `metrics`/`agent-metrics`, `entities`/`directory`, `kill-switch`/`execution-switch` | ORPHANED | P3 | `evidence/33` |
| F-226 | الشجرة على `feat/obs-01-p2-5-monitoring-drills` (بلا upstream) لا على `master` | RISK | P2 | `evidence/46` |

**الإجمالي:** 4 × P1 · 11 × P2 · 15 × P3 · **0 × P0**

---

## 2. تفصيل التعارضات الجوهرية

### F-101 — تنفيذان للضرائب

| البند | master | الفروع |
| --- | --- | --- |
| الموقع | `modules/tax` (381 سطراً) | `lib/tax-engine` + `registry/rules` (11 ملفاً) |
| الوظيفة | تهيئة ولاية + حل ضريبة | محرك قواعد كامل + سجلات + اختبارات |
| الاختبارات | قليلة | 18 ملف اختبار |
| الحالة | مدموج | **غير مدموج، متأخر 2 commits** |

**الخطر:** أي دمج ساذج ينتج مصدرين للحقيقة الضريبية. يجب قرار مالك: **إحلال** (يحل المحرك محل الوحدة) أو **إسقاط** الفروع.

### F-104 — الحفظ

| البند | القيمة |
| --- | --- |
| آخر bundle | `wasit-afc-06-ebcd687-20261122T163505Z.bundle` (2026-11-22) |
| غير محفوظ | **83 commit** (بما فيها AI Tool Gateway كاملاً) |
| bundles الحالية | 12 — لا أحدها يحتوي `dbe4ac8` |

**الخطر:** أي فقد للقرص يفقد 17 يوماً من العمل + كل التقارير.

---

## 3. ما ليس تعارضاً (تم فحصه ونفيه)

| البند | لماذا ليس تعارضاً |
| --- | --- |
| `payouts`/`settlements`/`reconciliation` | طبقات متتالية لا بدائل |
| `kill-switch` ⟷ `execution-switch` | واجهة توافق موثّقة فوق مخزن واحد |
| `lib/notifications-service` ⟷ `modules/notifications` | غلاف إنشاء مقابل واجهة قراءة |
| 3% في الوثائق | تاريخ مُعالَج بـmigration `0021` |
| «محفظة/escrow» في الوثائق | كلها نفي صريح (AD-007) |
| `sandbox-payment` | محمي براية `DEMO_PAYMENT_MODE` |
| `adminAiRoutes` + `ai-provider/spend` على نفس البادئة | ترتيب تركيب موثّق، لا تصادم مسارات |
| وحدات `seo`/`geo`/`health` بلا حارس | بيانات عامة بالتصميم |

---

## 4. خريطة الاعتماد بين النتائج

```
F-101 (ضرائب) ──┐
F-104 (حفظ)  ───┼──> F-102 (تقارير خارج Git) ──> خطر فقد العمل المعتمد
F-206 (شجرة) ───┘

F-103 (AI HUB) ──> خطر سطح AI ثانٍ موازٍ لـDashboardAIPage

F-201 (ملكية) ──> خطر انحراف عزل المستأجرين عند إضافة نوع بائع رابع

F-204 (AGENTS.md) ──> خطر قرارات وكيل لاحقة مبنية على حالة قديمة
```

---

## 5. الحكم

| السؤال | الجواب |
| --- | --- |
| هل يوجد تعارض يهدد نموذج الأعمال؟ | **لا** |
| هل يوجد تعارض معماري؟ | **نعم، واحد**: تنفيذان للضرائب (F-101) |
| هل يوجد تكرار وظيفي؟ | **نعم، اثنان**: الملكية (F-201)، خط gateway متجاوز (F-208) |
| هل يوجد عمل معتمد مهجور؟ | **نعم**: محرك الضرائب، الطيار التجاري، AI HUB، P2-4/P2-5 |
| هل يوجد خطر فقد؟ | **نعم — الأعلى**: 83 commit + 7MB تقارير بلا نسخة |
