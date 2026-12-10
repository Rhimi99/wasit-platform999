# 06 — جرد التغييرات الـ49 الكامل

**وقت الالتقاط:** 2026-12-09 08:24–08:35Z · **HEAD:** `dbe4ac8` · **بصمة status:** `e0164292a5e28d18e542c2ef96e942a1`

> كل صف فردي. لا تجميع يخفي ملفاً. `SHA-256` مختصر إلى 16 حرفاً؛ البصمات الكاملة في `11-EVIDENCE-MANIFEST-SHA256.txt`.

---

## 1. الملفات المعدّلة (26)

| # | المسار | النوع | الحجم (بايت) | آخر تعديل (UTC) | SHA-256 (16) | المهمة/التقرير | جديد/قديم | الخطورة |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `AGENTS.md` | modified | 308939 | 2026-12-08 18:09 | `a5f32e0918d96559` | تراكمي (كل المراحل) | معدّل — 12-08 | منخفضة |
| 2 | `docs/AI_MARKETING_VIDEO_AGENT.md` | modified | 9512 | 2026-12-08 17:49 | `05e5ecf68e20fefc` | Marketing Video P2 | معدّل — 12-08 | منخفضة |
| 3 | `docs/ARCHITECTURE_DECISIONS.md` | modified | 169355 | 2026-12-08 09:33 | `8f35a23ab39e976f` | OBS-01 P2-0 decisions | معدّل — 12-08 | منخفضة |
| 4 | `packages/server/.env.example` | modified | 13442 | 2026-12-08 09:48 | `03ed93df73bedae6` | OBS-01 P2-1 | معدّل — 12-08 | منخفضة (قالب) |
| 5 | `packages/server/src/index.ts` | modified | 3584 | 2026-12-08 09:44 | `cdfc90fca0225e4d` | OBS-01 P2-1 | معدّل — 12-08 | عالية (وقت تشغيل) |
| 6 | `packages/server/src/lib/env.ts` | modified | 46012 | 2026-12-08 09:44 | `3de6fb1f0aaf1a0f` | OBS-01 P2-1 | معدّل — 12-08 | عالية (وقت تشغيل) |
| 7 | `packages/server/src/lib/media/marketing-video.ts` | modified | 22798 | 2026-12-08 16:24 | `d3e2897f42330bae` | Marketing Video P2 | معدّل — 12-08 | متوسطة |
| 8 | `packages/server/src/lib/media/video-provider.ts` | modified | 12283 | 2026-12-08 16:23 | `d0772235c79555ee` | Marketing Video P2 | معدّل — 12-08 | متوسطة |
| 9 | `packages/server/src/lib/media/video-quality.ts` | modified | 28598 | 2026-12-08 16:37 | `4b9edb016f78f632` | Marketing Video P2 | معدّل — 12-08 | متوسطة |
| 10 | `packages/server/src/lib/media/video-types.ts` | modified | 2209 | 2026-12-08 16:14 | `ae90f9c4bfc2b8b8` | Marketing Video P2 | معدّل — 12-08 | منخفضة |
| 11 | `packages/server/src/lib/observability/alerts.ts` | modified | 15897 | 2026-12-08 08:29 | `70079bc7873532d8` | OBS-01 P0-3 R1-FIX | معدّل — 12-08 | عالية (وقت تشغيل) |
| 12 | `packages/server/src/lib/scheduler.ts` | modified | 16385 | 2026-12-06 20:14 | `afe2c20cb0189dc7` | OBS-01 P0-3 scheduler-silence | معدّل — 12-06 | عالية (وقت تشغيل) |
| 13 | `packages/server/src/modules/ai/agent-implementations.ts` | modified | 131754 | 2026-12-08 16:59 | `676a4d3650f30ef7` | Marketing Video P2 | معدّل — 12-08 | متوسطة |
| 14 | `packages/server/src/modules/ai/agent-scope.ts` | modified | 23356 | 2026-12-08 16:54 | `d25a4e5ad0b16531` | Marketing Video P2 (انحراف) | معدّل — 12-08 | عالية (أمني) |
| 15 | `packages/server/src/modules/health/routes.ts` | modified | 3502 | 2026-12-08 09:45 | `76a5937f9e0f1b16` | OBS-01 P2-1 | معدّل — 12-08 | متوسطة |
| 16 | `packages/server/src/modules/media/service.ts` | modified | 20447 | 2026-12-08 16:48 | `1e2ea4054d81238b` | Marketing Video P2 | معدّل — 12-08 | متوسطة |
| 17 | `packages/server/src/modules/observability/routes.ts` | modified | 4989 | 2026-12-08 08:29 | `1719c13cbed85fc5` | OBS-01 P0-3 R1-FIX | معدّل — 12-08 | متوسطة |
| 18 | `packages/server/tests/agent-video-download.test.ts` | modified | 11119 | 2026-12-08 17:40 | `fb6ab7b7ee7eb079` | Marketing Video P2 | معدّل — 12-08 | منخفضة |
| 19 | `packages/server/tests/ai-video-agent.test.ts` | modified | 16582 | 2026-12-08 16:52 | `c9b06b1a730a68b4` | Marketing Video P2 | معدّل — 12-08 | منخفضة |
| 20 | `packages/server/tests/marketing-video.test.ts` | modified | 20605 | 2026-12-08 17:08 | `3015201d86f79749` | Marketing Video P2 | معدّل — 12-08 | منخفضة |
| 21 | `packages/server/tests/observability.test.ts` | modified | 32731 | 2026-12-08 09:11 | `76fa35213bb3b7e4` | OBS-01 P0-3 + R1 + P2-1 | معدّل — 12-08 | عالية (تجاوز تفويض) |
| 22 | `packages/shared/src/errors/api-error.ts` | modified | 7278 | 2026-12-08 16:48 | `a51e36332b89396c` | Marketing Video P2 | معدّل — 12-08 | عالية (عقد مشترك) |
| 23 | `packages/web/src/App.tsx` | modified | 14667 | 2026-12-08 11:00 | `7adddff7af31eb05` | OBS-01 P2-4 | معدّل — 12-08 | متوسطة |
| 24 | `packages/web/src/components/layouts/AppSidebar.tsx` | modified | 14059 | 2026-12-08 11:00 | `4d671274a49627f6` | OBS-01 P2-4 | معدّل — 12-08 | متوسطة |
| 25 | `packages/web/src/lib/i18n.ts` | modified | 544557 | 2026-12-08 11:02 | `75222c3b6d1f8c8d` | OBS-01 P2-4 | معدّل — 12-08 | منخفضة |
| 26 | `packages/web/src/lib/types.ts` | modified | 65661 | 2026-12-08 08:29 | `ffe44a4d4dd4e790` | OBS-01 P0-3 R1-FIX / Web | معدّل — 12-08 | منخفضة |

**إجمالي الحجم:** 1,560,321 بايت

---

## 2. المدخلات غير المتتبعة (23 مدخلاً)

| # | المدخل | النوع | الحجم (بايت) | آخر تعديل (UTC) | ملاحظة/بصمة | المهمة/التقرير | الخطورة |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `docs/AD-P2-01-HYBRID-MONITORING.md` | untracked | 5273 | 2026-12-08 09:30 | `cac10206d013b477` | OBS-01 P2-0 decisions | منخفضة |
| 2 | `docs/AD-P2-02-INSTANCE-IDENTITY.md` | untracked | 5113 | 2026-12-08 09:30 | `40d400dcc5aa04d1` | OBS-01 P2-0 decisions | منخفضة |
| 3 | `docs/AD-P2-03-SECURE-HEARTBEAT.md` | untracked | 5488 | 2026-12-08 09:31 | `4244a7d4e34e952f` | OBS-01 P2-0 decisions | منخفضة |
| 4 | `docs/AD-P2-04-INDEPENDENT-WATCHDOG.md` | untracked | 4655 | 2026-12-08 09:31 | `bcf3cf20dbabd540` | OBS-01 P2-0 decisions | منخفضة |
| 5 | `docs/AD-P2-05-DATABASE-FAILURE-ALERTING.md` | untracked | 7247 | 2026-12-08 09:31 | `be3824b90baa1b70` | OBS-01 P2-0 decisions | منخفضة |
| 6 | `docs/AD-P2-06-ALERT-ESCALATION.md` | untracked | 5823 | 2026-12-08 09:31 | `8e4978140563a70f` | OBS-01 P2-0 decisions | منخفضة |
| 7 | `docs/AD-P2-07-MONITOR-OF-MONITOR.md` | untracked | 4359 | 2026-12-08 09:32 | `e29e939211ad45bf` | OBS-01 P2-0 decisions | منخفضة |
| 8 | `docs/AD-P2-08-MONITORING-DASHBOARD.md` | untracked | 4592 | 2026-12-08 09:32 | `3baf1461ca3a1b77` | OBS-01 P2-0 decisions | منخفضة |
| 9 | `docs/COMPLETE-PLATFORM-PROFILE/` | untracked-dir | 190107 | 2026-12-05 21:47 | 2 ملفاً داخلياً | حفظ/توثيق سابق | منخفضة |
| 10 | `docs/P2-0-ACCEPTANCE-CRITERIA.md` | untracked | 4955 | 2026-12-08 09:32 | `fdb6b885c3c1c4da` | OBS-01 P2-0 decisions | منخفضة |
| 11 | `docs/P2-0-THREAT-MODEL.md` | untracked | 8858 | 2026-12-08 09:32 | `4029e44e9d567654` | OBS-01 P2-0 decisions | منخفضة |
| 12 | `packages/server/src/lib/media/product-image-source.ts` | untracked | 7491 | 2026-12-08 16:14 | `9799d5090a9eec93` | Marketing Video P2 | متوسطة |
| 13 | `packages/server/src/lib/media/render-image.ts` | untracked | 3569 | 2026-12-08 16:14 | `6490eb1062a4ab2c` | Marketing Video P2 | متوسطة |
| 14 | `packages/server/src/lib/observability/external-heartbeat.ts` | untracked | 15401 | 2026-12-08 09:44 | `14b0a93239debf33` | OBS-01 P2-1 | متوسطة |
| 15 | `packages/server/src/lib/observability/heartbeat.ts` | untracked | 2751 | 2026-12-06 19:49 | `4910d8ed48337d9e` | OBS-01 P0-3 (heartbeat) | متوسطة |
| 16 | `packages/server/tests/p2-1-heartbeat-emitter.test.ts` | untracked | 17943 | 2026-12-08 09:46 | `730d80f2ebc6e9f6` | OBS-01 P2-1 / Marketing Video P2 | منخفضة |
| 17 | `packages/server/tests/p2-product-image-source.test.ts` | untracked | 9457 | 2026-12-08 17:01 | `b43feca300fba01c` | OBS-01 P2-1 / Marketing Video P2 | منخفضة |
| 18 | `packages/server/tests/p2-video-image-render.test.ts` | untracked | 9247 | 2026-12-08 16:37 | `1aeba32a02993090` | OBS-01 P2-1 / Marketing Video P2 | منخفضة |
| 19 | `packages/server/tests/unit/p2-product-image-geometry.test.ts` | untracked | 5045 | 2026-12-08 16:32 | `05e87ae5e9d02e7a` | غير محدد | منخفضة |
| 20 | `packages/web/src/features/` | untracked-dir | 35089 | 2026-12-08 11:02 | 4 ملفاً داخلياً | OBS-01 P2-4 | متوسطة |
| 21 | `packages/web/src/pages/AdminMonitoringPage.tsx` | untracked | 3388 | 2026-12-08 10:58 | `42a6738f665963be` | OBS-01 P2-4 | متوسطة |
| 22 | `packages/web/tests/monitoring-dashboard.test.ts` | untracked | 26632 | 2026-12-08 11:02 | `88413f20aeca0e4e` | OBS-01 P2-4 | منخفضة |
| 23 | `watchdog/` | untracked-dir | 205925 | 2026-12-08 11:15 | 38 ملفاً داخلياً | OBS-01 P2-5 | متوسطة (وحدة جديدة) |

---

## 3. ملحق: الملفات الداخلية للمدخلات المجلدية (44)

| # | المسار | الحجم | آخر تعديل | SHA-256 (16) |
| --- | --- | --- | --- | --- |
| 1 | `docs/COMPLETE-PLATFORM-PROFILE/print/brief.html` | 14067 | 2026-12-05 21:45 | `a3ec07052b130a3b` |
| 2 | `docs/COMPLETE-PLATFORM-PROFILE/print/main.html` | 176040 | 2026-12-05 21:47 | `0ae1389affee4089` |
| 3 | `packages/web/src/features/monitoring/MonitoringView.tsx` | 16865 | 2026-12-08 11:01 | `aa07b604ca5eb570` |
| 4 | `packages/web/src/features/monitoring/derive.ts` | 10401 | 2026-12-08 11:02 | `3d30b1ceaea38bca` |
| 5 | `packages/web/src/features/monitoring/source.ts` | 1739 | 2026-12-08 10:58 | `d1d905bc452535a3` |
| 6 | `packages/web/src/features/monitoring/types.ts` | 6084 | 2026-12-08 10:57 | `a9327fd97df07612` |
| 7 | `watchdog/DELIVERY.md` | 2788 | 2026-12-08 10:23 | `6de87bb6d934325e` |
| 8 | `watchdog/README.md` | 2723 | 2026-12-08 10:13 | `ca0e7d8caefb9307` |
| 9 | `watchdog/node_modules/.vite/vitest/results.json` | 1279 | 2026-12-08 11:15 | `37aac80dea0d910a` |
| 10 | `watchdog/package.json` | 297 | 2026-12-08 10:06 | `5ee2cfefb6c0ba42` |
| 11 | `watchdog/src/contract.ts` | 4559 | 2026-12-08 10:07 | `295ec9c8a56d05d4` |
| 12 | `watchdog/src/delivery/engine.ts` | 15008 | 2026-12-08 10:21 | `98153d001ff35fa0` |
| 13 | `watchdog/src/delivery/providers.ts` | 2962 | 2026-12-08 10:20 | `d86a922f531b1e73` |
| 14 | `watchdog/src/delivery/runtime.ts` | 1680 | 2026-12-08 10:23 | `734772eddc85fdd9` |
| 15 | `watchdog/src/delivery/store.ts` | 2510 | 2026-12-08 10:20 | `6a2be725bfae466c` |
| 16 | `watchdog/src/delivery/types.ts` | 3352 | 2026-12-08 10:20 | `97597eacd7055340` |
| 17 | `watchdog/src/fleet.ts` | 4075 | 2026-12-08 10:08 | `45ed62be99225e83` |
| 18 | `watchdog/src/incidents.ts` | 4014 | 2026-12-08 10:08 | `b8bbaf12ee1c324f` |
| 19 | `watchdog/src/server.ts` | 4222 | 2026-12-08 10:12 | `9b177833cf72e0c9` |
| 20 | `watchdog/src/store.ts` | 2828 | 2026-12-08 10:08 | `35322350733c30e1` |
| 21 | `watchdog/src/types.ts` | 3882 | 2026-12-08 10:08 | `a9dcb5178effce6d` |
| 22 | `watchdog/src/watchdog.ts` | 16090 | 2026-12-08 10:09 | `097fc4b151dee3c8` |
| 23 | `watchdog/tests/contract.test.ts` | 9195 | 2026-12-08 10:12 | `b2906abe623556a1` |
| 24 | `watchdog/tests/delivery-escalation.test.ts` | 5823 | 2026-12-08 10:22 | `46656551ea6548d5` |
| 25 | `watchdog/tests/delivery-helpers.ts` | 2606 | 2026-12-08 10:21 | `f042ad7ac4abda65` |
| 26 | `watchdog/tests/delivery-integration.test.ts` | 4620 | 2026-12-08 10:22 | `4aa21a543766beaa` |
| 27 | `watchdog/tests/delivery-monitor.test.ts` | 3176 | 2026-12-08 10:22 | `87c45b6ef3a14665` |
| 28 | `watchdog/tests/delivery-providers.test.ts` | 3568 | 2026-12-08 10:22 | `934c899f30b66b91` |
| 29 | `watchdog/tests/delivery-retry.test.ts` | 8189 | 2026-12-08 10:21 | `786b05872f944228` |
| 30 | `watchdog/tests/delivery-security.test.ts` | 3956 | 2026-12-08 10:22 | `9856fcff14bd4a20` |
| 31 | `watchdog/tests/delivery-storage.test.ts` | 5857 | 2026-12-08 10:22 | `110a20e89aaf0bcb` |
| 32 | `watchdog/tests/drills/harness.ts` | 6965 | 2026-12-08 11:12 | `953d7b066d7ed896` |
| 33 | `watchdog/tests/drills/scenarios.ts` | 41087 | 2026-12-08 11:14 | `60b08464e8813809` |
| 34 | `watchdog/tests/fleet.test.ts` | 4114 | 2026-12-08 10:10 | `ea46a88a6fc18215` |
| 35 | `watchdog/tests/helpers.ts` | 2775 | 2026-12-08 10:12 | `bbbc540c45fcdeed` |
| 36 | `watchdog/tests/incidents.test.ts` | 4657 | 2026-12-08 10:11 | `65b337d991859cd9` |
| 37 | `watchdog/tests/p2-5-drills.test.ts` | 3998 | 2026-12-08 11:12 | `10de78cadff77f92` |
| 38 | `watchdog/tests/scheduler.test.ts` | 4151 | 2026-12-08 10:12 | `b98318e6e16f0951` |
| 39 | `watchdog/tests/security.test.ts` | 4362 | 2026-12-08 10:12 | `e67008b4bdeec6ba` |
| 40 | `watchdog/tests/server.test.ts` | 3450 | 2026-12-08 10:13 | `e307ea7ebec6657e` |
| 41 | `watchdog/tests/storage.test.ts` | 5043 | 2026-12-08 10:11 | `101535a013c5b2ac` |
| 42 | `watchdog/tests/watchdog.test.ts` | 5486 | 2026-12-08 10:11 | `cc3fab85454921d8` |
| 43 | `watchdog/tsconfig.json` | 365 | 2026-12-08 10:07 | `55850172f05dea8f` |
| 44 | `watchdog/vitest.config.ts` | 213 | 2026-12-08 10:07 | `e4dc7eed078eb2d2` |

---

## 4. تحليل زمني

| البند | القيمة |
| --- | --- |
| أقدم تغيير | `docs/COMPLETE-PLATFORM-PROFILE/` — **2026-12-05 21:47** |
| أحدث تغيير | `AGENTS.md` — **2026-12-08 18:09** |
| المدى | ~3 أيام |
| تغييرات بعد آخر commit (`dbe4ac8` = 12-06 16:15) | **كل الـ49** |
| تغييرات أثناء نافذة التدقيق السابقة (12-08 22:17 → 12-09 07:55) | **صفر** |
| تغييرات أثناء هذا التدقيق (12-09 08:24 → الآن) | **صفر** |

### 4.1 هل العمل قديم أم جديد؟

| الفئة | الدليل | الحكم |
| --- | --- | --- |
| `docs/COMPLETE-PLATFORM-PROFILE` (12-05) | يطابق تقرير الحفظ في `WASIT-GIT-PRESERVATION-01` | **قديم** — قبل الموجة الحالية |
| `heartbeat.ts` (12-06 19:49) | يتبع commit `dbe4ac8` بساعات | **جديد نسبياً** |
| `scheduler.ts` (12-06 20:14) | بعد commit | **جديد** |
| كل ما بعد 12-08 08:00 | بعد commit بيومين | **جديد** |

### 4.2 هل يمكن تحديد المصدر؟

| الفئة | المصدر |
| --- | --- |
| 22 ملفاً | تقارير `/workspace/audit` تطابق أسماءها ومحتواها |
| `agent-scope.ts` | تقرير المراجعة المستقلة P2 (F2) |
| `observability.test.ts` | تقارير P0-3 + R1 + P2-1 |
| `AGENTS.md` | تراكمي — لا تقرير واحد |
| `docs/COMPLETE-PLATFORM-PROFILE` | تقرير الحفظ |

**لا ملف واحد بلا مصدر مرجَّح.**

---

## 5. توزيع الخطورة

| الخطورة | العدد | الملفات |
| --- | --- | --- |
| عالية | **7** | `agent-scope.ts` · `observability.test.ts` · `index.ts` · `env.ts` · `scheduler.ts` · `alerts.ts` · `api-error.ts` |
| متوسطة | **~40** | `media/*` (4) · `agent-implementations.ts` · `media/service.ts` · `health/routes.ts` · `observability/routes.ts` · `watchdog/**` (38) · `web/features` (4) · `App.tsx` · `AppSidebar.tsx` · `AdminMonitoringPage.tsx` |
| منخفضة | **~16** | `docs/*` · `i18n.ts` · `types.ts` · الاختبارات · `.env.example` |

---

## 6. ملاحظات جوهرية

| # | الملاحظة |
| --- | --- |
| N1 | **لا ملف واحد** يغيّر `rbac.ts` / `permissions.ts` / auth / migrations / docker / nginx / CI / lockfiles |
| N2 | `watchdog/` وحدة كاملة (38 ملفاً، 206 KB) **غير متعقّبة** — أكبر كتلة بلا أي commit |
| N3 | `.env.example` قالب فقط — فُحص ولا يحتوي مفاتيح حقيقية |
| N4 | `packages/web/src/lib/i18n.ts` +528 سطراً — أكبر إضافة نصية |
| N5 | `docs/COMPLETE-PLATFORM-PROFILE` (190 KB) غير متعقّب منذ 12-05 |
