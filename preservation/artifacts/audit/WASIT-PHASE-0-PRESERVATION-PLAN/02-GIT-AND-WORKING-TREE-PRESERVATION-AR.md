# 02 — حفظ Git والشجرة العاملة

**الغرض:** حفظ الحالة الكاملة للتغييرات المحلية — لا الـcommits فقط.
**الوضع:** خطة فقط. لم يُنفَّذ أي أمر تعديلي.

---

## 1. الحالة العامة

| البند | القيمة |
| --- | --- |
| HEAD | `dbe4ac8` |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` (بلا upstream، = master) |
| **staged** | **0 ملف** — الفهرس مطابق لـHEAD |
| **unstaged** | **26 ملفاً** · +1,764 سطراً · −66 سطراً |
| **غير متتبع** | **23 مساراً** = **63 ملفاً** · 573.4 KB |
| محذوف | **0** |
| منقول/مُعاد تسميته | **0** |
| stash | **0** |

**ملاحظة مهمة:** «23 غير متتبع» هي مسارات كما يعرضها Git؛ منها 3 مجلدات تُخفي 44 ملفاً داخلها (`watchdog/` 38 · `features/` 4 · `COMPLETE-PLATFORM-PROFILE/` 2). الحصر الحقيقي **63 ملفاً**.

---

## 2. الملفات المعدّلة (26) — فردياً

| المسار | الحجم | SHA-256 الحالي | SHA-256 في HEAD |
| --- | --- | --- | --- |
| `AGENTS.md` | 301.7 KB | `a5f32e0918d96559…` | `293e889fd50c8353…` |
| `docs/AI_MARKETING_VIDEO_AGENT.md` | 9.3 KB | `05e5ecf68e20fefc…` | `8b1bb233c506a7dd…` |
| `docs/ARCHITECTURE_DECISIONS.md` | 165.4 KB | `8f35a23ab39e976f…` | `ad8097eb1b15256f…` |
| `packages/server/.env.example` | 13.1 KB | `03ed93df73bedae6…` | `9e25783695ebd52c…` |
| `packages/server/src/index.ts` | 3.5 KB | `cdfc90fca0225e4d…` | `be23aa4112868ac9…` |
| `packages/server/src/lib/env.ts` | 44.9 KB | `3de6fb1f0aaf1a0f…` | `39c6b61c02ad903a…` |
| `packages/server/src/lib/media/marketing-video.ts` | 22.3 KB | `d3e2897f42330bae…` | `fd90da28945cc048…` |
| `packages/server/src/lib/media/video-provider.ts` | 12.0 KB | `d0772235c79555ee…` | `5ae859b3edaaf849…` |
| `packages/server/src/lib/media/video-quality.ts` | 27.9 KB | `4b9edb016f78f632…` | `6a66f7792a9dbadb…` |
| `packages/server/src/lib/media/video-types.ts` | 2.2 KB | `ae90f9c4bfc2b8b8…` | `4e62e19f4566e08b…` |
| `packages/server/src/lib/observability/alerts.ts` | 15.5 KB | `70079bc7873532d8…` | `edb2fd4d14a74fcb…` |
| `packages/server/src/lib/scheduler.ts` | 16.0 KB | `afe2c20cb0189dc7…` | `e09f7b012371dbef…` |
| `packages/server/src/modules/ai/agent-implementations.ts` | 128.7 KB | `676a4d3650f30ef7…` | `b5c072c4d0151429…` |
| `packages/server/src/modules/ai/agent-scope.ts` | 22.8 KB | `d25a4e5ad0b16531…` | `8f62021615287147…` |
| `packages/server/src/modules/health/routes.ts` | 3.4 KB | `76a5937f9e0f1b16…` | `a5060fcf4f7d2dd0…` |
| `packages/server/src/modules/media/service.ts` | 20.0 KB | `1e2ea4054d81238b…` | `1be771b450c09486…` |
| `packages/server/src/modules/observability/routes.ts` | 4.9 KB | `1719c13cbed85fc5…` | `39107d501fce4546…` |
| `packages/server/tests/agent-video-download.test.ts` | 10.9 KB | `fb6ab7b7ee7eb079…` | `ec0a85b69f4c0860…` |
| `packages/server/tests/ai-video-agent.test.ts` | 16.2 KB | `c9b06b1a730a68b4…` | `9e86ec24a2805151…` |
| `packages/server/tests/marketing-video.test.ts` | 20.1 KB | `3015201d86f79749…` | `06ec312ed99225fd…` |
| `packages/server/tests/observability.test.ts` | 32.0 KB | `76fa35213bb3b7e4…` | `786efe739f84fcd1…` |
| `packages/shared/src/errors/api-error.ts` | 7.1 KB | `a51e36332b89396c…` | `d534d051b79fb7d3…` |
| `packages/web/src/App.tsx` | 14.3 KB | `7adddff7af31eb05…` | `adbb7bc8f41952b7…` |
| `packages/web/src/components/layouts/AppSidebar.tsx` | 13.7 KB | `4d671274a49627f6…` | `7a05e3f3ed6fa65e…` |
| `packages/web/src/lib/i18n.ts` | 531.8 KB | `75222c3b6d1f8c8d…` | `e5783133aba740da…` |
| `packages/web/src/lib/types.ts` | 64.1 KB | `ffe44a4d4dd4e790…` | `472fa048cb611fed…` |

**مجموع الأحجام:** 1523.8 KB

---

## 3. المسارات غير المتتبعة (23)

| النوع | المسار | الحجم | البصمة / المحتوى |
| --- | --- | --- | --- |
| ملف | `docs/AD-P2-01-HYBRID-MONITORING.md` | 5.1 KB | `cac10206d013b477…` |
| ملف | `docs/AD-P2-02-INSTANCE-IDENTITY.md` | 5.0 KB | `40d400dcc5aa04d1…` |
| ملف | `docs/AD-P2-03-SECURE-HEARTBEAT.md` | 5.4 KB | `4244a7d4e34e952f…` |
| ملف | `docs/AD-P2-04-INDEPENDENT-WATCHDOG.md` | 4.5 KB | `bcf3cf20dbabd540…` |
| ملف | `docs/AD-P2-05-DATABASE-FAILURE-ALERTING.md` | 7.1 KB | `be3824b90baa1b70…` |
| ملف | `docs/AD-P2-06-ALERT-ESCALATION.md` | 5.7 KB | `8e4978140563a70f…` |
| ملف | `docs/AD-P2-07-MONITOR-OF-MONITOR.md` | 4.3 KB | `e29e939211ad45bf…` |
| ملف | `docs/AD-P2-08-MONITORING-DASHBOARD.md` | 4.5 KB | `3baf1461ca3a1b77…` |
| **مجلد** | `docs/COMPLETE-PLATFORM-PROFILE/` | 185.7 KB | 2 ملفاً |
| ملف | `docs/P2-0-ACCEPTANCE-CRITERIA.md` | 4.8 KB | `fdb6b885c3c1c4da…` |
| ملف | `docs/P2-0-THREAT-MODEL.md` | 8.7 KB | `4029e44e9d567654…` |
| ملف | `packages/server/src/lib/media/product-image-source.ts` | 7.3 KB | `9799d5090a9eec93…` |
| ملف | `packages/server/src/lib/media/render-image.ts` | 3.5 KB | `6490eb1062a4ab2c…` |
| ملف | `packages/server/src/lib/observability/external-heartbeat.ts` | 15.0 KB | `14b0a93239debf33…` |
| ملف | `packages/server/src/lib/observability/heartbeat.ts` | 2.7 KB | `4910d8ed48337d9e…` |
| ملف | `packages/server/tests/p2-1-heartbeat-emitter.test.ts` | 17.5 KB | `730d80f2ebc6e9f6…` |
| ملف | `packages/server/tests/p2-product-image-source.test.ts` | 9.2 KB | `b43feca300fba01c…` |
| ملف | `packages/server/tests/p2-video-image-render.test.ts` | 9.0 KB | `1aeba32a02993090…` |
| ملف | `packages/server/tests/unit/p2-product-image-geometry.test.ts` | 4.9 KB | `05e87ae5e9d02e7a…` |
| **مجلد** | `packages/web/src/features/` | 34.3 KB | 4 ملفاً |
| ملف | `packages/web/src/pages/AdminMonitoringPage.tsx` | 3.3 KB | `42a6738f665963be…` |
| ملف | `packages/web/tests/monitoring-dashboard.test.ts` | 26.0 KB | `88413f20aeca0e4e…` |
| **مجلد** | `watchdog/` | 201.1 KB | 38 ملفاً |

---

## 4. الملفات غير المتتبعة (63) — فردياً

| المسار | الحجم | SHA-256 |
| --- | --- | --- |
| `docs/AD-P2-01-HYBRID-MONITORING.md` | 5.1 KB | `cac10206d013b477…` |
| `docs/AD-P2-02-INSTANCE-IDENTITY.md` | 5.0 KB | `40d400dcc5aa04d1…` |
| `docs/AD-P2-03-SECURE-HEARTBEAT.md` | 5.4 KB | `4244a7d4e34e952f…` |
| `docs/AD-P2-04-INDEPENDENT-WATCHDOG.md` | 4.5 KB | `bcf3cf20dbabd540…` |
| `docs/AD-P2-05-DATABASE-FAILURE-ALERTING.md` | 7.1 KB | `be3824b90baa1b70…` |
| `docs/AD-P2-06-ALERT-ESCALATION.md` | 5.7 KB | `8e4978140563a70f…` |
| `docs/AD-P2-07-MONITOR-OF-MONITOR.md` | 4.3 KB | `e29e939211ad45bf…` |
| `docs/AD-P2-08-MONITORING-DASHBOARD.md` | 4.5 KB | `3baf1461ca3a1b77…` |
| `docs/COMPLETE-PLATFORM-PROFILE/print/brief.html` | 13.7 KB | `a3ec07052b130a3b…` |
| `docs/COMPLETE-PLATFORM-PROFILE/print/main.html` | 171.9 KB | `0ae1389affee4089…` |
| `docs/P2-0-ACCEPTANCE-CRITERIA.md` | 4.8 KB | `fdb6b885c3c1c4da…` |
| `docs/P2-0-THREAT-MODEL.md` | 8.7 KB | `4029e44e9d567654…` |
| `packages/server/src/lib/media/product-image-source.ts` | 7.3 KB | `9799d5090a9eec93…` |
| `packages/server/src/lib/media/render-image.ts` | 3.5 KB | `6490eb1062a4ab2c…` |
| `packages/server/src/lib/observability/external-heartbeat.ts` | 15.0 KB | `14b0a93239debf33…` |
| `packages/server/src/lib/observability/heartbeat.ts` | 2.7 KB | `4910d8ed48337d9e…` |
| `packages/server/tests/p2-1-heartbeat-emitter.test.ts` | 17.5 KB | `730d80f2ebc6e9f6…` |
| `packages/server/tests/p2-product-image-source.test.ts` | 9.2 KB | `b43feca300fba01c…` |
| `packages/server/tests/p2-video-image-render.test.ts` | 9.0 KB | `1aeba32a02993090…` |
| `packages/server/tests/unit/p2-product-image-geometry.test.ts` | 4.9 KB | `05e87ae5e9d02e7a…` |
| `packages/web/src/features/monitoring/MonitoringView.tsx` | 16.5 KB | `aa07b604ca5eb570…` |
| `packages/web/src/features/monitoring/derive.ts` | 10.2 KB | `3d30b1ceaea38bca…` |
| `packages/web/src/features/monitoring/source.ts` | 1.7 KB | `d1d905bc452535a3…` |
| `packages/web/src/features/monitoring/types.ts` | 5.9 KB | `a9327fd97df07612…` |
| `packages/web/src/pages/AdminMonitoringPage.tsx` | 3.3 KB | `42a6738f665963be…` |
| `packages/web/tests/monitoring-dashboard.test.ts` | 26.0 KB | `88413f20aeca0e4e…` |
| `watchdog/DELIVERY.md` | 2.7 KB | `6de87bb6d934325e…` |
| `watchdog/README.md` | 2.7 KB | `ca0e7d8caefb9307…` |
| `watchdog/package.json` | 297 B | `5ee2cfefb6c0ba42…` |
| `watchdog/src/contract.ts` | 4.5 KB | `295ec9c8a56d05d4…` |
| `watchdog/src/delivery/engine.ts` | 14.7 KB | `98153d001ff35fa0…` |
| `watchdog/src/delivery/providers.ts` | 2.9 KB | `d86a922f531b1e73…` |
| `watchdog/src/delivery/runtime.ts` | 1.6 KB | `734772eddc85fdd9…` |
| `watchdog/src/delivery/store.ts` | 2.5 KB | `6a2be725bfae466c…` |
| `watchdog/src/delivery/types.ts` | 3.3 KB | `97597eacd7055340…` |
| `watchdog/src/fleet.ts` | 4.0 KB | `45ed62be99225e83…` |
| `watchdog/src/incidents.ts` | 3.9 KB | `b8bbaf12ee1c324f…` |
| `watchdog/src/server.ts` | 4.1 KB | `9b177833cf72e0c9…` |
| `watchdog/src/store.ts` | 2.8 KB | `35322350733c30e1…` |
| `watchdog/src/types.ts` | 3.8 KB | `a9dcb5178effce6d…` |
| `watchdog/src/watchdog.ts` | 15.7 KB | `097fc4b151dee3c8…` |
| `watchdog/tests/contract.test.ts` | 9.0 KB | `b2906abe623556a1…` |
| `watchdog/tests/delivery-escalation.test.ts` | 5.7 KB | `46656551ea6548d5…` |
| `watchdog/tests/delivery-helpers.ts` | 2.5 KB | `f042ad7ac4abda65…` |
| `watchdog/tests/delivery-integration.test.ts` | 4.5 KB | `4aa21a543766beaa…` |
| `watchdog/tests/delivery-monitor.test.ts` | 3.1 KB | `87c45b6ef3a14665…` |
| `watchdog/tests/delivery-providers.test.ts` | 3.5 KB | `934c899f30b66b91…` |
| `watchdog/tests/delivery-retry.test.ts` | 8.0 KB | `786b05872f944228…` |
| `watchdog/tests/delivery-security.test.ts` | 3.9 KB | `9856fcff14bd4a20…` |
| `watchdog/tests/delivery-storage.test.ts` | 5.7 KB | `110a20e89aaf0bcb…` |
| `watchdog/tests/drills/harness.ts` | 6.8 KB | `953d7b066d7ed896…` |
| `watchdog/tests/drills/scenarios.ts` | 40.1 KB | `60b08464e8813809…` |
| `watchdog/tests/fleet.test.ts` | 4.0 KB | `ea46a88a6fc18215…` |
| `watchdog/tests/helpers.ts` | 2.7 KB | `bbbc540c45fcdeed…` |
| `watchdog/tests/incidents.test.ts` | 4.5 KB | `65b337d991859cd9…` |
| `watchdog/tests/p2-5-drills.test.ts` | 3.9 KB | `10de78cadff77f92…` |
| `watchdog/tests/scheduler.test.ts` | 4.1 KB | `b98318e6e16f0951…` |
| `watchdog/tests/security.test.ts` | 4.3 KB | `e67008b4bdeec6ba…` |
| `watchdog/tests/server.test.ts` | 3.4 KB | `e307ea7ebec6657e…` |
| `watchdog/tests/storage.test.ts` | 4.9 KB | `101535a013c5b2ac…` |
| `watchdog/tests/watchdog.test.ts` | 5.4 KB | `cc3fab85454921d8…` |
| `watchdog/tsconfig.json` | 365 B | `55850172f05dea8f…` |
| `watchdog/vitest.config.ts` | 213 B | `e4dc7eed078eb2d2…` |

---

## 5. المحذوف والمنقول

**لا شيء.** لا ملف محذوف، ولا إعادة تسمية، ولا حذف جزئي. الفهرس (`index`) مطابق لـHEAD تماماً.

---

## 6. الملفات الكبيرة والأصول الإعلامية

هذه **ليست** ضمن الـ49 (لأنها git-ignored) لكنها جزء من حالة المشروع:

| الأصل | الحجم | الملفات | قابل لإعادة التوليد؟ | الحفظ |
| --- | --- | --- | --- | --- |
| `packages/server/vendor/` (piper TTS) | **306MB** | 370 | **لا** (ثنائيات + موديلات) | أرشيف مضغوط مستقل |
| `packages/server/artifacts/` | 104MB | 68 | جزئياً | أرشيف |
| `packages/server/.wasit-media/` | 24MB | 46 | **لا** (فيديو مولّد) | أرشيف |
| `packages/server/dist/` | 9.3MB | 1,044 | نعم (بناء) | **مستثنى** |
| `packages/server/dist-bundle/` | 9.8MB | 5 | نعم | **مستثنى** |
| `node_modules/` | 289MB | — | نعم (`npm ci`) | **مستثنى** |
| `backups/` (داخل المستودع) | 822MB | 87 | لا | يُنقل لمخزن الحفظ |
| `.wasit-media`, `artifacts` معاً | 128MB | — | — | أرشيف واحد |

---

## 7. الإعدادات والأسرار

| الملف | الحجم | متتبع؟ | المحتوى |
| --- | --- | --- | --- |
| `.env.demo` | 1,636B | ❌ (gitignored) | **أسرار** |
| `.env.demo.secrets` | 646B | ❌ | **أسرار** |
| `.env.staging.example` | 5,794B | ✅ | قالب بلا أسرار |
| `packages/server/.env.example` | 13,442B | ✅ (معدّل) | قالب |
| `packages/server/.env` | غير موجود حالياً | ❌ | — |

**سياسة الحفظ:** ملفات الأسرار **لا** تُدخل في أي bundle أو أرشيف عادي. تُحفظ في أرشيف مشفّر منفصل (`secrets-<stamp>.tar.gz.gpg`) أو يُكتفى بتسجيل بصماتها وأسمائها، مع إعادة توليدها من مصدر الأسرار الرسمي.

---

## 8. خطة حفظ الحالة الكاملة

| # | الخطوة | الأمر (تنفيذ لاحق) | الناتج |
| --- | --- | --- | --- |
| 2.1 | حفظ الفهرسة الحالية | `git write-tree > index-tree.txt` | بصمة شجرة الفهرس |
| 2.2 | لقطة الـcommits بلا مساس بالشجرة | `git stash create` → `git update-ref refs/preserved/wip-<stamp> <sha>` | commit لقطة |
| 2.3 | فروق الملفات المعدّلة (ثنائية آمنة) | `git diff HEAD --binary > 10-worktree-modified.patch` | 26 ملفاً |
| 2.4 | أرشيف الملفات غير المتتبعة | `tar -czf 11-untracked.tar.gz -T <list>` | 63 ملفاً |
| 2.5 | بصمات كل ما سبق | `sha256sum` للملفات الـ63 + الـ26 | `12-worktree-sha256.txt` |
| 2.6 | أرشيف الأصول الثقيلة | `tar -czf 13-media-assets.tar.gz vendor artifacts .wasit-media` | ~200MB مضغوط |
| 2.7 | أرشيف الأسرار (اختياري، مشفّر) | `tar -czf - .env.demo .env.demo.secrets \| gpg -c` | ملف مشفّر |

**لماذا `git stash create` وليس `git stash push`؟** الأول **لا يعدّل** الشجرة ولا الفهرس — ينشئ commit لقطة فقط. الثاني يفرّغ الشجرة ويغيّر الحالة (ممنوع).

---

## 9. التحقق من الحفظ

```bash
# 1) اللقطة تعيد نفس الشجرة
git diff --stat <wip-sha> HEAD        # يجب أن يساوي 26 ملفاً / +1764 / -66
# 2) الفروق تُطبَّق على استنساخ نظيف
git clone . /tmp/verify && cd /tmp/verify && git apply --check 10-worktree-modified.patch
# 3) الأرشيف يعيد نفس البصمات
tar -xzf 11-untracked.tar.gz -C /tmp/u && cd /tmp/u && sha256sum -c 12-worktree-sha256.txt
```

**معيار القبول:** نجاح الخطوات الثلاث = الحالة محفوظة بالكامل.

---

## 10. الاستعادة

| السيناريو | الخطوات |
| --- | --- |
| فقد الشجرة فقط | `git clone <bundle>` ثم `git apply 10-worktree-modified.patch` ثم فك `11-untracked.tar.gz` |
| فقد الجهاز | clone من GitHub → تطبيق patch → فك الأرشيف → `npm ci` → استعادة DB |
| لقطة كاملة | `git fetch <bundle> refs/preserved/wip-<stamp>` ثم `git checkout -b wip <sha>` |
