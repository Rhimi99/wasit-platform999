# 05 — قائمة الملفات للـcommit (مقترح، غير منفَّذ)

> **لم يُنفَّذ أي أمر git هنا.** هذه القائمة للمالك أو للجلسة التالية بعد التصحيح.

## 1. المسموح (18 ملفاً)

```bash
git add \
  packages/server/src/lib/media/render-image.ts \
  packages/server/src/lib/media/product-image-source.ts \
  packages/server/src/lib/media/video-types.ts \
  packages/server/src/lib/media/marketing-video.ts \
  packages/server/src/lib/media/video-provider.ts \
  packages/server/src/lib/media/video-quality.ts \
  packages/server/src/modules/media/service.ts \
  packages/server/src/modules/ai/agent-implementations.ts \
  packages/server/src/modules/ai/agent-scope.ts \
  packages/shared/src/errors/api-error.ts \
  packages/server/tests/unit/p2-product-image-geometry.test.ts \
  packages/server/tests/p2-video-image-render.test.ts \
  packages/server/tests/p2-product-image-source.test.ts \
  packages/server/tests/ai-video-agent.test.ts \
  packages/server/tests/marketing-video.test.ts \
  packages/server/tests/agent-video-download.test.ts \
  docs/AI_MARKETING_VIDEO_AGENT.md \
  AGENTS.md
```

## 2. الممنوع في هذا الـcommit (31 عنصراً — OBS-01)

```
docs/ARCHITECTURE_DECISIONS.md
docs/AD-P2-01-HYBRID-MONITORING.md
docs/AD-P2-02-INSTANCE-IDENTITY.md
docs/AD-P2-03-SECURE-HEARTBEAT.md
docs/AD-P2-04-INDEPENDENT-WATCHDOG.md
docs/AD-P2-05-DATABASE-FAILURE-ALERTING.md
docs/AD-P2-06-ALERT-ESCALATION.md
docs/AD-P2-07-MONITOR-OF-MONITOR.md
docs/AD-P2-08-MONITORING-DASHBOARD.md
docs/COMPLETE-PLATFORM-PROFILE/
docs/P2-0-ACCEPTANCE-CRITERIA.md
docs/P2-0-THREAT-MODEL.md
packages/server/.env.example
packages/server/src/index.ts
packages/server/src/lib/env.ts
packages/server/src/lib/observability/alerts.ts
packages/server/src/lib/observability/external-heartbeat.ts
packages/server/src/lib/observability/heartbeat.ts
packages/server/src/lib/scheduler.ts
packages/server/src/modules/health/routes.ts
packages/server/src/modules/observability/routes.ts
packages/server/tests/observability.test.ts
packages/server/tests/p2-1-heartbeat-emitter.test.ts
packages/web/src/App.tsx
packages/web/src/components/layouts/AppSidebar.tsx
packages/web/src/features/
packages/web/src/lib/i18n.ts
packages/web/src/lib/types.ts
packages/web/src/pages/AdminMonitoringPage.tsx
packages/web/tests/monitoring-dashboard.test.ts
watchdog/
```

## 3. تحقق قبل الالتزام

```bash
# 1) العدد يجب أن يكون 18 بالضبط
git diff --cached --name-only | wc -l

# 2) لا شيء من OBS-01
git diff --cached --name-only | grep -E 'observability|heartbeat|watchdog|AD-P2-0|COMPLETE-PLATFORM|packages/web|\.env\.example|src/index\.ts|lib/env\.ts|scheduler|health/routes' && echo "STOP: OBS-01 staged"

# 3) لا migration ولا lockfile
git diff --cached --name-only | grep -E 'drizzle/|package-lock|package\.json' && echo "STOP: unrelated file"

# 4) الحجم المتوقع
git diff --cached --stat   # 13 ملفاً معدّلاً ≈ 660+/46−  + 5 ملفات جديدة (928 سطراً)
```

## 4. ملاحظة على `AGENTS.md`

القسم المضاف هو **18 سطراً** تخص P2 حصراً (`## P2 — صورة المنتج الحقيقية داخل فيديو التسويق`).
لا يحتوي الملف أي تغيير من OBS-01. ومع ذلك، إن رغب المالك في فصل التوثيق عن الكود، يمكن
إخراجه من commit الكود وإضافته في commit توثيقي مستقل — القرار له.

## 5. شرط الالتزام

لا يُنفَّذ هذا الالتزام قبل:
1. تصحيح **F1** (`verify-marketing-videos.ts`).
2. قرار المالك الصريح على **F2** (توسيع `product_images`).
3. تصحيح صياغة **F3** في تقارير P2 إن ستُستخدم كأدلة تسليم.
