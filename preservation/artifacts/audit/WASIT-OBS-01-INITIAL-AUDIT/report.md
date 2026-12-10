# WASIT — OBS-01 INITIAL AUDIT & SCOPE DEFINITION

**المعرّف:** WASIT-OBS-01-INITIAL-AUDIT
**التاريخ:** 2026-11-20
**المشروع:** `/workspace/project/wasit-platform999`
**المرجع:** `master = origin/master = dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9`
**نوع العمل:** تدقيق قراءة فقط — **لم يُعدَّل أي ملف**، ولم يُنشأ commit/فرع، ولم يُشغَّل أي خدمة أو قاعدة بيانات.

---

## 0. المنهجية وحدود الدقة

- كل نتيجة في هذا التقرير مرتبطة بمسار ملف أو اختبار محدد يمكن التحقق منه.
- **وجود ملف لا يعني أن الوظيفة تعمل**: كل وظيفة صُنّفت «مكتملة» فقط إذا وُجد (أ) كود مُسجَّل فعلياً في مسار التشغيل (`app.ts` / `index.ts` / `scheduler.ts` / `docker-compose.yml`)، و(ب) اختبار أو آلية إثبات.
- **نجاح الاختبارات لا يعني وجود مراقبة إنتاجية**: لم يُنشأ ولا يوجد في المستودع أي نشر إنتاجي أو staging مستضاف، لذا كل ما يتعلق بالتنبيه الفعلي إلى إنسان أو لوحات مراقبة هو **مفقود**، لا «مُثبت بالاختبارات».
- لم أُعِد تدقيق WCDC؛ فحصت فقط نقاط التكامل مع المراقبة (مقاييس `wasit_wcdc_*`، و`sweepWcdcData` في المجدول).
- لم أُشغّل أي اختبار يتطلب قاعدة بيانات في هذه الجلسة؛ الاستشهاد بالاختبارات هو استشهاد بوجود الملف ومحتواه، لا بنتيجة تشغيل جديدة.

### أوامر التحقق المستخدمة (كلها قراءة فقط)
```
git rev-parse HEAD / git status -sb
ls / find / grep -rn --include=*.ts --include=*.md --include=*.yml
grep -c 'it(' packages/server/tests/<file>.test.ts
```
لا `npm install`، لا `npm test`، لا `docker`، لا `psql`.

---

## 1. Executive Summary

**الخلاصة في سطر:** طبقة القياس داخل التطبيق (logs/metrics/trace/health/alert-rules) **مبنية ومُختبَرة بشكل جيد**، لكن **سلسلة التشغيل** (من يصطاد المقاييس، ومن يستقبل التنبيه، ومن يستجيب، وما هي RPO/RTO) **غير موجودة**، و**المراقبة التجارية** (الطلبات/المدفوعات/العمولات) **غير موجودة إطلاقاً** كقياس أو تنبيه.

**أهم اكتشافين تقنيين في هذه الجولة (كلاهما قابل للإصلاح بكود محدود):**

1. **كشف صمت المراقبة معطّل فعلياً**: `schedulerStaleRule` معرَّفة ومختبَرة وحدَةً لكنها **غير مسجّلة** في `defaultRules()`، وفوق ذلك `evaluateAlerts` يضبط `lastEvaluationAt = now` **قبل** التقييم (`alerts.ts:246`) فيقرأ أي تنفيذ زمن «صفر تقادم» ⇒ القاعدة لا يمكن أن تُطلق حتى لو وُصلت. النتيجة: إذا مات المجدول تختفي كل التنبيهات ويبدو النظام هادئاً، بينما Runbook يصف القاعدة كفعّالة.
2. **7 مقاييس WCDC تُصدَر وتُهمَل بصمت**: `incCounter` يعود صامتاً إذا لم يكن المقياس مسجّلاً (`metrics.ts:105-109`)، وأسماء `wasit_wcdc_*` السبعة لا تُسجَّل في أي موضع (13 موضع إصدار، 0 تسجيل) ⇒ كشف/حجب WCDC غير مرئي في `/metrics` إطلاقاً.

### الحصيلة بالأرقام (وقائع، لا نسب تقديرية)

| البند | العدد | الدليل |
| --- | --- | --- |
| مقاييس Prometheus **مسجَّلة وفعّالة** | 20 اسماً | `lib/observability/metrics.ts:304-337` |
| أسماء مقاييس **تُصدَر بلا تسجيل ⇒ تُهمَل بصمت** | **7** (`wasit_wcdc_*`) | `incCounter` يعود صامتاً عند عدم التسجيل (`metrics.ts:105-109`)؛ أسماء WCDC لا تُسجَّل في أي موضع (`grep` يظهر 13 موضع إصدار فقط) |
| منها مقاييس أعمال (orders/payments/ledger/commission) | **0** | `grep` على كل مواضع الإصدار |
| قواعد تنبيه مُسجَّلة فعلياً | **5** | `alerts.ts:181-189` (`defaultRules`) |
| قواعد تنبيه معرَّفة لكن **غير موصولة** | **1** (`alert_scheduler_stale`) | `alerts.ts:128` بلا مستدعٍ إنتاجي |
| مهام مجدولة في العملية | **12** | `lib/scheduler.ts:101-294` |
| مهام مجدولة تخصّ السلامة المالية | **0** | نفس المرجع |
| خدمات في `docker-compose.yml` | 4 (db, api, web, backup) | `docker-compose.yml` |
| Healthchecks على مستوى الحاوية | 3/3 خدمات قابلة للفحص | `Dockerfile` + compose |
| أنظمة اصطياد مقاييس / لوحات / APM في المستودع | **0** | `find` لـ prometheus/grafana/loki/sentry/otel → لا نتائج |
| تعريف RPO/RTO في المستودع | **0** | `grep -rn "RPO\|RTO"` → لا نتائج |
| تصنيف شدة الحوادث / on-call / سجل حوادث | **0** | `grep -rn "SEV[0-9]\|on-call\|postmortem"` → لا نتائج |
| وكلاء AI في الكتالوج | 20 | `modules/ai/catalogue.ts` |
| أدوات بوابة AI بصلاحية كتابة/مالية | **0** (كلها `effect: 'read'`، وأدوات finance/payments **unbound**) | `lib/ai/tool-registry.ts` |
| اختبارات مراقبة/عمليات قائمة | 27 + 17 + 17 + 17 + 13 + 21 + 19 + 19 + 4 | `tests/*.test.ts` (انظر §3) |

### الحكم المجالي (بدون نسب اختراع)

| المجال | الحالة | الجوهر |
| --- | --- | --- |
| 1. Application Observability | **مكتمل في الكود / غير مكتمل في التشغيل** | القياس موجود؛ لا اصطياد ولا لوحة ولا مستقبل تنبيه؛ عيبان: قاعدة الصمت غير موصولة + 7 مقاييس WCDC مهدرة |
| 2. Infrastructure Monitoring | **جزئي** | Postgres: `db_up` فقط؛ لا CPU/RAM/disk/اتصالات/أقفال؛ لا TLS داخل الحزمة |
| 3. Incident Management | **جزئي (ضعيف)** | Runbook جيد للتشخيص؛ لا شدة، لا on-call، لا سجل حوادث، وقاعدة «صمت المجدول» غير موصولة |
| 4. Business Operations Monitoring | **مفقود** | لا قياس ولا تنبيه لأي مسار تجاري؛ الفحص المالي سكربت يدوي |
| 5. AI Fleet Monitoring | **مكتمل في الكود / جزئي في القياس** | تقارير DB غنية + kill switch + spend guard؛ لا مقاييس Prometheus للوكلاء ولا قواعد تنبيه لهم |
| 6. Backup & Recovery | **جزئي-قوي** | نسخ + manifest + تمرين استعادة في CI + تنبيه تقادم؛ لكن الوجهة محلية وRPO/RTO غير معرّفين |
| 7. Deployment & Release Monitoring | **جزئي** | CI جيد (4 وظائف)؛ لا CD، لا تحقق بعد النشر، لا تتبع أخطاء إصدار |

---

## 2. الجرد الفعلي للأنظمة والأدوات

### 2.1 Application Observability — الموجود

| القدرة | الملف / الموضع | ما هو موجود فعلاً |
| --- | --- | --- |
| Correlation / Trace | `packages/server/src/lib/observability/trace.ts` | تبنّي `traceparent` (W3C) أو `x-trace-id` مجرّد، وإلا توليد 32-hex؛ `spanId` جديد لكل قفزة؛ رفض الإصدار `ff` والمعرّفات الصفرية؛ `outboundTraceparent()` |
| إعادة Trace في الاستجابة | `middleware/core.ts` + `middleware/errors.ts` | ترويسة `X-Trace-Id`، و`error.traceId` |
| Structured logging | `lib/observability/logger.ts` | سطر JSON واحد على stdout، `OBS_LOG_LEVEL`، `OBS_LOG_FORMAT=json\|pretty`، تنقيح مفاتيح الأسرار (`REDACT_KEYS`)، حلقة 200 سجل للقراءة الإدارية |
| طلب → لوج + مقياس | `middleware/observability.ts` | سطر واحد لكل طلب + `wasit_http_requests_total` + `wasit_http_request_duration_seconds` + `wasit_http_errors_total`، مع **تطبيع المسار** (`:id`/`:n`) لمنع كاردينالية عالية |
| Metrics registry | `lib/observability/metrics.ts` | سجل Prometheus داخلي (counter/gauge/histogram + quantiles)، `renderPrometheus()` |
| Exposition | `modules/observability/routes.ts:28` | `GET /metrics` على الجذر (خارج `/api`، سطر 28)، يحترم `METRICS_ENABLED` و`METRICS_TOKEN` |
| Admin observability API | `modules/observability/routes.ts:63-…` | `/api/admin/observability/{metrics,client-ip,logs,alerts,alerts/evaluate}` بـ`admin:system` + Audit |
| Alert engine | `lib/observability/alerts.ts` | انتقالات FIRING/RESOLVED فقط، حفظ في `alert_events` (migration 0017)، إعادة تحميل الحالة عند الإقلاع، منفذ إشعار `log\|webhook` |
| Scheduler | `lib/scheduler.ts` | 12 مهمة (rollover, expiry, retention, WCDC sweep, rate-limit purge, alerts, agent schedules, dispute escalation, RFQ expiry, run recovery, supervisor, escalations) |
| Health | `modules/health/routes.ts` | `/live`، `/ready` (503 عند تعذّر DB **أو** عند مخزن rate-limit غير مشترك)، `/channels` (mail, sms, rateLimit, clientIp, cache, observability.alerts, media, **backup**) |
| AI health | `app.ts:211` | `/api/health/ai` عام بلا بيانات اعتماد |
| UI إداري | `packages/web/src/pages/AdminObservabilityPage.tsx` + `App.tsx:165` | صفحة `/admin/observability` |
| Logs إلى المشغّل | Docker stdout | `logger` يكتب على stdout → تلتقطه منصة الحاويات |

### 2.2 Infrastructure Monitoring — الموجود

| القدرة | الملف | الحالة |
| --- | --- | --- |
| Postgres reachability | `lib/observability/metrics.ts:335` (`wasit_db_up`) + `/ready` | موجود (نبض فقط) |
| Healthcheck للـAPI | `Dockerfile` (`HEALTHCHECK` → `/api/health/ready`) | موجود |
| Healthcheck للـDB | `docker-compose.yml` (`pg_isready`) | موجود |
| Healthcheck للـweb | `docker-compose.yml` (wget عبر nginx) | موجود |
| Restart policy | compose: `unless-stopped` على الخدمات الثلاث + backup | موجود |
| Edge proxy | `deploy/nginx.conf` | موجود — **listen 80 فقط** |
| Trusted proxy | `deploy/nginx/wasit-real-ip.conf` + `TRUSTED_PROXY_HOPS/CIDRS` | موجود (fail-closed افتراضياً) |
| Non-root runtime | `Dockerfile` (`USER node`) | موجود |
| Redis | — | **غير مستخدم** (مخزن rate-limit = Postgres، AD-038) |
| CPU/RAM/Disk/Network | — | **مفقود** |
| Postgres connections/locks/slow queries/replication | — | **مفقود** |
| TLS | — | **غير موجود داخل الحزمة** (ينتظر CDN/LB خارجي) |

### 2.3 Incident Management — الموجود

| القدرة | الموضع | الحالة |
| --- | --- | --- |
| Runbook تشغيلي | `docs/commercial-release/08-OPERATIONS-RUNBOOK.md` (243 سطراً) | موجود: health، جدول التنبيهات واستجابتها الأولى، المهام الخلفية، النسخ/الاستعادة، «المنتج يبدو معطلاً ولا تنبيه»، rollback، بيانات التصعيد |
| كتالوج التنبيهات | نفس الملف §2 + `docs/DEPLOYMENT.md:101` | موجود — لكنه **يذكر `alert_scheduler_stale` كقاعدة فعّالة وهي غير موصولة** (§5-فجوة F-03) |
| بيانات التصعيد | نفس الملف §7 | موجودة (traceId + logs + audit + channels) |
| تصنيف شدة (SEV/P1..P4) | — | **مفقود** |
| On-call / ملكية الاستجابة | — | **مفقود** |
| سجل حوادث / postmortem | — | **مفقود** |
| تنبيه يصل إلى إنسان | `OBS_ALERT_NOTIFY=log` افتراضياً | **غير مكتمل** (سطر لوج داخل الحاوية فقط) |

### 2.4 Business Operations Monitoring — الموجود

| القدرة | الموضع | النوع |
| --- | --- | --- |
| إحصاءات عامة (users/products/orders/GMV بعملة واحدة) | `modules/admin/routes.ts:55` | قراءة يدوية |
| قوائم الطلبات/المعاملات/الدفتر | `modules/admin/routes.ts:269,299,318` | قراءة يدوية |
| تقرير الربحية | `modules/revenue/service.ts:88` (`getRevenueProfitability`) | تقرير عند الطلب |
| استيراد مطابقة (reconciliation) | `modules/finance/routes.ts:257` → `modules/reconciliation/service.ts:152` | إجراء يدوي عبر API |
| Dead-letter webhooks + replay | `modules/payments/routes.ts:149,163,174` + `payment_webhook_events` | موجود ومُختبَر (`tests/obs01-webhook-recovery.test.ts` — 17) |
| فحص ثوابت المسار المالي | `src/scripts/verify-money-path.ts` | **سكربت يدوي** (exit code ≠ 0 عند المخالفة) |
| مراقبة دورة الطلب/الدفع/العمولة كقياس | — | **مفقود** |
| كشف الطلبات/المدفوعات المعلّقة تلقائياً | — | **مفقود** (لا مهمة مجدولة) |

### 2.5 AI Fleet Monitoring — الموجود

| القدرة | الموضع | الحالة |
| --- | --- | --- |
| 20 وكيلاً + كتالوج + قدرات | `modules/ai/catalogue.ts` | موجود |
| مقاييس أداء الوكلاء (نجاح/فشل/زمن/محاولات) | `modules/ai/agent-metrics.ts` + `modules/ai/metrics.ts` + جدول `agent_metrics` (migration 0033) | موجود (تجميع من DB) |
| تقرير الشركة | `GET /api/admin/ai/company-metrics` | موجود |
| Copilot | `modules/ai/copilot/routes.ts` موصول في `admin/ai-routes.ts:369` → `/api/admin/ai/copilot` | موجود |
| Supervisor | `modules/ai/supervisor.ts` + `GET /api/admin/ai/supervisor/overview` | موجود |
| Kill switch | `GET/POST /api/admin/ai/kill-switch` (`admin/ai-routes.ts:662,666`) | موجود |
| Spend guard / حدود | `lib/ai/spend-guard.ts`, `lib/ai/spend-limits.ts`, `/api/admin/ai/spend/*` | موجود |
| Tool Gateway | `lib/ai/tool-gateway.ts`, `tool-registry.ts`, `agent-tool-ids.ts`, `gateway-scope.ts` | موجود؛ كل الأدوات `effect: 'read'`، وأدوات `finance.read_ledger`/`payments.read_settlements` **unbound** (مرفوضة) |
| قياس Prometheus للوكلاء | — | **مفقود** (فقط `wasit_ai_spend_*` و`wasit_ai_llm_*`) |
| قواعد تنبيه للأسطول | — | **مفقود** |

### 2.6 Backup & Recovery — الموجود

| القدرة | الموضع | ملاحظة |
| --- | --- | --- |
| نسخ احتياطي | `scripts/backup-db.sh` | `pg_dump` + `pg_dumpall` + `manifest.json` + `sha256` + `flock` + retention + تشفير `age` اختياري + **heartbeat** (`:302-303`) |
| استعادة | `scripts/restore-db.sh` | تحقق سلامة + حرس live/existing + تحقق أعداد صفوف |
| تمرين استعادة | `scripts/backup-restore.test.sh` (960 سطراً) | 6 خصائص + أقسام حماية G1-G8 + تشفير E1-E3؛ **يعمل في CI** |
| خدمة نسخ مجدولة | `docker-compose.yml` (service `backup`) | نسخة فور الإقلاع ثم كل `BACKUP_INTERVAL_SECONDS` |
| وحدات نظام | `scripts/deploy/backup.cron`, `wasit-backup.{service,timer}` | موجودة |
| تنبيه تقادم النسخ | `alerts.ts:153` (`backup_stale`) — **مُسجَّلة في `defaultRules`** | يعمل |
| عرض عمر النسخة | `/api/health/channels` → `backup` | موجود |
| RPO/RTO | — | **غير معرّفين** |
| وجهة خارجية | — | **مفقود**: `backup-data` حجم محلي على نفس المضيف |

### 2.7 Deployment & Release — الموجود

| القدرة | الموضع | ملاحظة |
| --- | --- | --- |
| CI | `.github/workflows/ci.yml` (281 سطراً) | 4 وظائف: `static` (typecheck + build) · `test` (Postgres حقيقي) · `backup-drill` (تمرين استعادة) · `e2e` (Playwright) |
| Triggers | نفس الملف | push/PR على main/master/develop/feat/**/fix/** + `workflow_dispatch` |
| Staging محلي | `scripts/staging-smoke.sh` | يبني ويقلع db+api+web+backup بـ`NODE_ENV=staging` ويتحقق عبر nginx |
| صورة إنتاج | `Dockerfile` (multi-stage, non-root, HEALTHCHECK) | موجودة |
| إصدار/بيئة في المقاييس | `wasit_build_info{version,env}` | موجود |
| Rollback | Runbook §6 | إعادة نشر commit سابق (يدوي) |
| CD (نشر تلقائي) | — | **مفقود** |
| تحقق بعد النشر | — | **مفقود** |
| تتبع أخطاء الإصدار | — | **مفقود** |
| Error boundary للواجهة | — | **مفقود** (لا `ErrorBoundary`/`componentDidCatch` في `packages/web/src`) |

---

## 3. مكتمل ومُثبَت (بأدلة)

| # | القدرة | الدليل |
| --- | --- | --- |
| C-01 | Trace propagation (W3C + x-trace-id) و`X-Trace-Id` في كل استجابة | `lib/observability/trace.ts`, `middleware/core.ts` |
| C-02 | Structured JSON logging + تنقيح أسرار + مستوى قابل للضبط | `lib/observability/logger.ts:32-64` |
| C-03 | مقياس HTTP لكل طلب بوسم مسار مطبَّع (كاردينالية منخفضة) | `middleware/observability.ts` |
| C-04 | 20 مقياساً مسجّلاً وفعّالاً (HTTP, rate-limit, cache, audit, alerts, AI spend/LLM, db_up, uptime, build_info) | `lib/observability/metrics.ts:304-337` |
| C-04b | **عيب مكتشف:** 7 أسماء `wasit_wcdc_*` تُصدَر بـ`incCounter` بلا تسجيل ⇒ `incCounter` يعود صامتاً (`metrics.ts:105-109`) فلا تظهر في `/metrics` | `modules/security/emergency-limit.ts`, `lib/wcdc/{detector,middleware}.ts` |
| C-05 | `/metrics` Prometheus مع تحكم `METRICS_ENABLED`/`METRICS_TOKEN` | `modules/observability/routes.ts:28-48` |
| C-06 | Alert engine بانتقالات فقط + حفظ في DB + إعادة تحميل عند الإقلاع | `lib/observability/alerts.ts` (evaluateAlerts, rehydrateStates) |
| C-07 | 5 قواعد فعّالة: db_down, error_ratio 25%, p95 2.5s, rate-limit 200, backup_stale | `alerts.ts:181-189` |
| C-08 | `/ready` يرفض حركة المرور عند تعذّر DB أو عند مخزن rate-limit غير مشترك (503) | `modules/health/routes.ts:19-37` |
| C-09 | `/channels` يكشف انحراف القنوات (mail/sms/media/rateLimit/cache/backup) | `modules/health/routes.ts:68-80` |
| C-10 | Healthchecks + restart policy + non-root للصور | `Dockerfile`, `docker-compose.yml` |
| C-11 | نسخ احتياطي ببيانات وصفية وبصمات + heartbeat | `scripts/backup-db.sh` |
| C-12 | تمرين استعادة حقيقي في CI (6 خصائص + حُرّاس) | `scripts/backup-restore.test.sh` + `ci.yml` job `backup-drill` |
| C-13 | تنبيه `backup_stale` موصول + عرض عمر النسخة في `/channels` | `alerts.ts:153`, `health/routes.ts:43-62` |
| C-14 | Dead-letter + replay للـwebhooks المدفوعات | `payments/routes.ts:149-190`, `tests/obs01-webhook-recovery.test.ts` (17) |
| C-15 | Tool Gateway: كل الأدوات read-only، وأدوات المال/المدفوعات unbound | `lib/ai/tool-registry.ts` (AGENT_TOOL_LIST + UNBOUND_DECLARED_TOOLS) |
| C-16 | Kill switch + spend guard + budgets + تقارير أسطول | `admin/ai-routes.ts:662`, `lib/ai/spend-*`, `agent-metrics.ts` |
| C-17 | اختبارات المراقبة القائمة | `observability.test.ts` 27 · `obs01-webhook-recovery` 17 · `money-path-invariants` 17 · `reconciliation-engine` 17 · `settlement-ledger` 13 · `ai-met01-agent-metrics` 21 · `ai-killswitch-fleet-01` 19 · `ai-spend-guard` 19 · `a3-agent-metrics` 4 |
| C-18 | Runbook تشغيلي مكتوب (تشخيص/استعادة/rollback/تصعيد) | `docs/commercial-release/08-OPERATIONS-RUNBOOK.md` |
| C-19 | CI بأربع وظائف بينها تمرين استعادة | `.github/workflows/ci.yml` |

---

## 4. موجود جزئياً

| # | البند | ما هو موجود | ما ينقصه بالضبط |
| --- | --- | --- | --- |
| P-01 | Metrics end-to-end | `/metrics` يُصدر نص Prometheus | **لا شيء يصطادها**: لا Prometheus/Grafana/Loki في المستودع، وnginx **لا يمرّر `/metrics`** (فقط `/api/`, `/sitemap.xml`, `/robots.txt` — `deploy/nginx.conf`)، والمنفذ 3000 غير منشور في compose |
| P-02 | Alert delivery | منفذ `log\|webhook` + token | الافتراضي `log` داخل الحاوية؛ لا مستقبل webhook مضبوط، لا قناة بشرية، لا dedupe/escalation، لا «تنبيه اختباري» مُثبت |
| P-03 | Silence detection | `schedulerStaleRule` مكتوبة ومختبَرة وحدةً (`observability.test.ts:320`) | **غير مسجّلة في `defaultRules()`** ولا مستدعٍ إنتاجي؛ وفوق ذلك `evaluateAlerts` يضبط `lastEvaluationAt = now` (`alerts.ts:246`) **قبل** التقييم فيقرأ القاعدة زمناً صفرياً ⇒ لا يمكن أن تُطلق حتى لو وُصلت |
| P-04 | Business monitoring | تقارير DB عند الطلب (admin stats/revenue/finance) | لا قياسات Prometheus، لا مهام كشف دورية (طلبات/مدفوعات معلّقة، اختلال دفتر، شذوذ عمولة)، لا تنبيهات |
| P-05 | Money-path verification | `verify-money-path.ts` يفحص 3 ثوابت | **يدوي**، غير مجدول، غير مربوط بتنبيه |
| P-06 | AI fleet monitoring | تقارير DB غنية + kill switch + spend guard | لا تصدير مقاييس للوكلاء (نجاح/فشل/زمن/طابور)، ولا قاعدة تنبيه واحدة للأسطول أو لتفعيل kill switch |
| P-07 | Incident management | Runbook + جدول تنبيهات + بيانات تصعيد | لا تصنيف شدة، لا on-call/ملكية، لا سجل حوادث/postmortem، ولا SLO |
| P-08 | Backup | نسخ + manifest + تمرين CI + تنبيه تقادم | وجهة **محلية** (`backup-data` على نفس المضيف)، تشفير `age` **off افتراضياً**، لا RPO/RTO، لا تمرين استعادة على بيانات شبيهة بالإنتاج |
| P-09 | Deployment | CI + staging-smoke محلي + rollback موثّق | لا CD، لا تحقق بعد النشر، لا rollback drill، لا ربط الإصدار بلوحة أخطاء |
| P-10 | Infrastructure metrics | `wasit_db_up` + uptime + build_info | لا CPU/RAM/disk/FS، لا اتصالات/أقفال/استعلامات بطيئة، لا TLS داخل الحزمة |
| P-11 | Logging | stdout JSON + حلقة 200 للقراءة الإدارية | لا تجميع مركزي، لا احتفاظ/تدوير، لا تنبيه مبني على نمط لوج |
| P-12 | Frontend | SPA تُخدم عبر nginx | لا ErrorBoundary، لا التقاط أخطاء عميل، لا web-vitals |
| P-13 | مقاييس WCDC | 13 موضع إصدار لـ7 أسماء `wasit_wcdc_*` | **لا تسجيل لها**؛ `incCounter` يعود صامتاً عند غياب المقياس (`metrics.ts:105-109`) ⇒ العدّادات لا تظهر في `/metrics` إطلاقاً (كشف/حجب WCDC غير مرئي تشغيلياً) |

---

## 5. مفقود (بالكامل)

| # | المفقود | الأثر التشغيلي |
| --- | --- | --- |
| F-01 | أي نظام اصطياد/تخزين/عرض للمقاييس (Prometheus/Grafana/سحابة) | المقاييس تُولَّد وتُنسى عند إعادة تشغيل العملية (السجل في الذاكرة) |
| F-02 | قناة تنبيه بشرية + تصعيد + on-call | تنبيه CRITICAL اليوم = سطر لوج لا يقرأه أحد |
| F-03 | كشف «صمت المراقبة» (`alert_scheduler_stale`) فعلياً | إذا مات المجدول، تختفي كل التنبيهات ويبدو النظام هادئاً |
| F-04 | مراقبة العمليات التجارية (طلبات/مدفوعات/دفتر/عمولات) | فشل مالي صامت لا يُكتشف إلا بشكوى أو تدقيق يدوي |
| F-05 | مراقبة موارد المضيف/قاعدة البيانات (disk/RAM/CPU/اتصالات/أقفال) | «القرص امتلأ» يظهر كعطل كامل بلا إنذار مسبق |
| F-06 | RPO/RTO معرّفان ومُختبران | لا يمكن الالتزام بتعافي معلن؛ الاستعادة غير مُقاسة زمنياً |
| F-07 | تصنيف شدة الحوادث + سجل حوادث + postmortem | لا تعلّم مؤسسي، ولا أولويات استجابة متفق عليها |
| F-08 | تجميع واحتفاظ اللوجات | لا تحقيق بعد الحادث (forensics) بعد اختفاء الحاوية |
| F-09 | مراقبة أخطاء الواجهة (ErrorBoundary + إبلاغ) | شاشة بيضاء للمستخدم بلا أي إشارة تشغيلية |
| F-10 | تحقق بعد النشر + تتبع أخطاء الإصدار | لا معرفة فورية إن كان الإصدار الجديد أسوأ |
| F-11 | TLS termination داخل الحزمة أو شرط موثّق إلزامي | الاعتماد الضمني على CDN/LB قد يُنسى في نشر مباشر |
| F-12 | SLOs ومؤشرات رضا (latency/error/availability بأهداف) | لا أساس لتعريف «سليم» ولا لصفحات/ميزانيات خطأ |

---

## 6. المخاطر والأولويات

| # | الخطر | الاحتمال | الأثر | الأولوية |
| --- | --- | --- | --- | --- |
| R-01 | عطل إنتاجي لا يصل لأي إنسان (تنبيه = لوج) | مرتفع | توقف طويل، اكتشاف من العملاء | **P0** |
| R-02 | فشل مالي صامت (دفعة عالقة، اختلال دفتر، عمولة خاطئة) | متوسط | خسارة مالية وثقة | **P0** |
| R-03 | موت المجدول ⇒ صمت كامل (لا تنبيهات ولا مهام) | متوسط | أعطال غير مكتشفة + مهام معلّقة | **P0** |
| R-04 | فقدان النسخ مع المضيف (وجهة محلية) | منخفض-متوسط | فقدان بيانات لا يُستعاد | **P0** |
| R-05 | امتلاء القرص / استنزاف اتصالات DB | متوسط | توقف كامل مفاجئ | **P1** |
| R-06 | فشل وكيل AI متكرر أو انفجار تكلفة بلا إنذار | متوسط | تكلفة/جودة | **P1** |
| R-07 | حادثة بلا تصنيف/مالك ⇒ استجابة فوضوية | مرتفع عند أول حادثة | إطالة زمن التعافي | **P1** |
| R-08 | لا تحقق بعد النشر ⇒ إصدار سيئ يبقى | متوسط | تراجع جودة | **P1** |
| R-09 | خطأ واجهة غير مرئي | متوسط | تجربة مستخدم | **P2** |
| R-10 | غياب SLO ⇒ لا أولويات ولا ميزانيات خطأ | مرتفع | قرارات بلا أساس | **P2** |

---

## 7. قائمة المهام P0 / P1 / P2

> كل معيار قبول مكتوب ليُختبر بأمر أو مشاهدة محددة. «مقبول» ≠ «الملف موجود».

### P0 — لا تشغيل إنتاجي/عام بدونها

#### OBS-01-P0-1 — سلسلة المقاييس من التطبيق إلى لوحة
- **النطاق:** اختيار وتثبيت مصدر اصطياد (Prometheus أو خدمة مُدارة)، مسار شبكي للوصول إلى `/metrics` (شبكة compose أو sidecar)، احتفاظ، ولوحة واحدة على الأقل.
- **معايير القبول:**
  1. `curl -s $SCRAPE_URL/metrics | grep -c '^wasit_'` ≥ 20 من خارج حاوية API.
  2. لوحة تعرض: معدل الطلبات، نسبة 5xx، p95، `wasit_db_up`، `wasit_uptime_seconds`، `wasit_build_info`.
  3. بعد إعادة تشغيل حاوية API، تبقى السلاسل الزمنية قبل الإعادة مرئية (احتفاظ > 24h).
  4. `METRICS_TOKEN` مضبوط أو الوصول مقيّد بشبكة — لا `/metrics` عام.
- **الاعتماديات:** قرار مسار الشبكة (P0-1a)؛ لا يعتمد على غيره.

#### OBS-01-P0-2 — تسليم التنبيه إلى قناة بشرية + تصعيد
- **النطاق:** `OBS_ALERT_NOTIFY=webhook` إلى مستقبل حقيقي (Slack/PagerDuty/بريد)، مع تصعيد عند عدم الإقرار، وتنبيه اختباري.
- **معايير القبول:**
  1. `POST /api/admin/observability/alerts/evaluate` بعد كسر DB صناعياً ⇒ تصل رسالة إلى القناة خلال ≤ 2×`OBS_ALERT_INTERVAL_MINUTES`، وصف `alert_events` يحمل `FIRING`.
  2. بعد الإصلاح ⇒ `RESOLVED` يصل للقناة، ولا تكرار FIRING لنفس القاعدة (قاعدة الانتقالات).
  3. فشل التسليم نفسه يُسجَّل (`wasit_alert_notifications_total{result="failed"}`) ويُنبَّه عليه.
  4. تنبيه اختباري موثّق (وقت، قناة، مستقبِل) في سجل الحوادث.
- **الاعتماديات:** اختيار المستقبل/المزود.

#### OBS-01-P0-3 — كشف صمت المراقبة (إصلاح `alert_scheduler_stale`)
- **النطاق:** (أ) إصلاح ترتيب `lastEvaluationAt` بحيث تقرأ القاعدة **آخر تقييم ناجح سابق** لا الحالي؛ (ب) تسجيل القاعدة في `defaultRules()`؛ (ج) اختبار انحدار.
- **معايير القبول:**
  1. اختبار تكاملي: تعطيل نداء المجدول > العتبة ⇒ `alert_events` يحوي `alert_scheduler_stale` بحالة `FIRING` خلال ≤ 3× الفترة.
  2. إعادة التقييم بعد عودة المجدول ⇒ `RESOLVED`.
  3. `alerts.ts` لا يحتوي `schedulerStaleRule` غير مستخدمة (`grep` يظهر استدعاءً إنتاجياً واحداً على الأقل).
  4. لا يطلق في التشغيل الطبيعي (اختبار «لا إنذار كاذب» بعد 3 تقييمات متتالية).
- **الاعتماديات:** لا شيء (يمكن تنفيذها فوراً).

#### OBS-01-P0-4 — RPO/RTO + نسخ خارج المضيف + تمرين استعادة موثّق
- **النطاق:** تعريف RPO/RTO رقمياً، وجهة نسخ خارجية (S3/off-host)، تفعيل التشفير `age`، وتمرين استعادة مُقاس على حجم شبيه بالإنتاج.
- **معايير القبول:**
  1. وثيقة تحدد RPO/RTO وتربطهما بـ`BACKUP_INTERVAL_SECONDS`/`BACKUP_RETENTION_COUNT` بلا تناقض.
  2. نسخة موجودة على وجهة **مختلفة عن مضيف التطبيق**، مع `manifest.json` وبصمات متحقق منها (`sha256sum -c` = OK).
  3. تمرين استعادة مُسجَّل: زمن الاستعادة المقاس ≤ RTO المعلن، وعدد الصفوف مطابق للمانيفست.
  4. `backup_stale` يطلق فعلياً عند إيقاف خدمة النسخ، ويُسجَّل `FIRING` ثم `RESOLVED`.
- **الاعتماديات:** بنية خارجية (وجهة تخزين) — خارج المستودع.

#### OBS-01-P0-5 — مراقبة العمليات التجارية + فحص الثوابت المالية المجدول
- **النطاق:** قياسات ومهام كشف دورية + قواعد تنبيه لـ: طلبات معلّقة > عتبة، مدفوعات/أحداث webhook في dead-letter، اختلال دفتر (SETTLED بلا دليل)، شذوذ عمولة، فشل تسوية.
- **معايير القبول:**
  1. مقاييس جديدة مُصدَّرة: `wasit_orders_pending_age_seconds` (أو ما يعادلها)، `wasit_payments_webhook_deadletter_total`، `wasit_ledger_invariant_violations_total` — تظهر في `/metrics`.
  2. مهمة مجدولة تستدعي فحص الثوابت (نفس منطق `verify-money-path.ts`) كل N دقيقة، وتُسجّل نتيجة في DB/Audit.
  3. حقن حالة مخالفة في بيئة اختبار ⇒ تنبيه `CRITICAL` يصل للقناة، و`RESOLVED` بعد التصحيح.
  4. لا Wallet/لا حيازة أموال: القياسات تقرأ فقط (`SELECT`)، ولا تكتب حالة مالية.
- **الاعتماديات:** P0-1 (للتصدير)، P0-2 (للوصول البشري). منطق الكشف نفسه يمكن بناؤه دونها.

### P1 — قبل التوسّع في الإنتاج

#### OBS-01-P1-1 — مراقبة موارد المضيف وPostgreSQL
- **معايير القبول:** تنبيه `WARNING` عند disk > 80% و`CRITICAL` > 90%؛ `db_connections_used/max` مرئي؛ `db_locks_waiting` مرئي؛ `db_slow_queries_total` (log_min_duration) مرئي؛ كلها في اللوحة ومعها تنبيه.

#### OBS-01-P1-2 — قياس وتنبيه أسطول AI
- **معايير القبول:** مقاييس `wasit_agent_tasks_total{agent,outcome}` و`wasit_agent_task_duration_seconds` و`wasit_agent_queue_depth`؛ قاعدتان: نسبة فشل وكيل > عتبة، وميزانية/تكلفة تتجاوز حداً؛ تنبيه `CRITICAL` عند تفعيل kill switch (مصدر مركزي)؛ اختبار يحقن فشلاً متكرراً فيُطلق التنبيه.

#### OBS-01-P1-3 — إدارة الحوادث: شدة + on-call + سجل
- **معايير القبول:** وثيقة `SEV1..SEV4` بأزمنة استجابة/تصعيد؛ مالك لكل نطاق؛ قالب incident log يُملأ لحادثة تجريبية واحدة على الأقل؛ ربط كل قاعدة تنبيه بمستوى شدة وrunbook.

#### OBS-01-P1-4 — تجميع واحتفاظ اللوجات
- **معايير القبول:** لوجات API وnginx تُجمع في مخزن مركزي باحتفاظ ≥ 30 يوماً؛ استعلام traceId واحد يعيد سطر الطلب من المخزن؛ لا أسرار في اللوجات (اختبار تنقيح قائم + فحص عيّنة).

#### OBS-01-P1-5 — مراقبة أخطاء الواجهة
- **معايير القبول:** `ErrorBoundary` يمنع الشاشة البيضاء ويعرض حالة بديلة؛ أخطاء العميل تُرسَل إلى نقطة تجميع مع `traceId`/build؛ عداد أخطاء مرئي؛ اختبار Playwright يُحدث خطأ عرض ويؤكد الالتقاط.

#### OBS-01-P1-6 — تحقق بعد النشر + تتبع أخطاء الإصدار
- **معايير القبول:** خطوة نشر تشغّل فحوصاً آلية (`/api/health/ready`, تسجيل دخول, قراءة سوق) وتفشل النشر عند فشلها؛ `wasit_build_info` مرئي في اللوحة مع مقارنة قبل/بعد؛ إجراء rollback مُجرَّب مرة واحدة موثّقة.

#### OBS-01-P1-7 — TLS صريح
- **معايير القبول:** إمّا TLS داخل الحزمة، أو وثيقة نشر تفرض CDN/LB كشرط إلزامي مع فحص آلي يرفض التشغيل العام بلا TLS.

#### OBS-01-P1-8 — تسجيل مقاييس WCDC المهدرة (إصلاح رخيص، عالي القيمة)
- **النطاق:** تسجيل الأسماء السبعة في `metrics.ts` (`wasit_wcdc_events_total`, `wasit_wcdc_incidents_opened_total`, `wasit_wcdc_blocked_requests_total`, `wasit_wcdc_emergency_recovery_total`, `wasit_wcdc_emergency_recovery_requests_total`, `wasit_wcdc_emergency_limit_exceeded_total`, `wasit_wcdc_emergency_alerts_total`)؛ وإضافة حرس يمنع الإصدار إلى مقياس غير مسجَّل (مثلاً `incCounter` يرمي في الاختبار أو عدّاد `wasit_metrics_unknown_total`).
- **معايير القبول:**
  1. `curl -s /metrics | grep wasit_wcdc_` يعيد 7 عائلات بعد إحداث حدث واحد لكل منها.
  2. اختبار وحدة يثبت أن كل اسم مقياس مُصدَّر في `src/` مسجَّل مسبقاً (يفشل قبل الإصلاح، ينجح بعده).
  3. لا تغيير في سلوك WCDC نفسه (مجرد تصدير).
- **الاعتماديات:** لا شيء.

### P2 — تحسين مستمر

#### OBS-01-P2-1 — SLOs وميزانيات الخطأ
- **معايير القبول:** 3 SLOs على الأقل (توفر API، p95، معدل نجاح الدفع) مع هدف وميزانية خطأ ولوحة، وقاعدة تنبيه عند استهلاك > 75% من الميزانية.

#### OBS-01-P2-2 — فحوصات Blackbox خارجية
- **معايير القبول:** فحص خارجي كل دقيقة لـ`/`, `/api/health/ready`, تسجيل دخول تجريبي؛ تنبيه عند فشلين متتاليين؛ لا يعتمد على نفس المضيف.

#### OBS-01-P2-3 — ربط التنبيهات بالـrunbooks
- **معايير القبول:** كل قاعدة تنبيه تحمل رابط runbook؛ صفحة التنبيهات الإدارية تعرض الرابط؛ اختبار يتحقق من وجود الرابط لكل قاعدة.

#### OBS-01-P2-4 — مراجعة كاردينالية/احتفاظ المقاييس
- **معايير القبول:** تقرير يثبت أن عدد السلاسل الزمنية لكل مقياس ضمن حد معلن، وأن المسارات تُطبَّع (اختبار قائم)؛ سياسة احتفاظ مكتوبة.

#### OBS-01-P2-5 — تمارين فوضى دورية
- **معايير القبول:** سيناريوهات: إسقاط DB، إيقاف المجدول، تفعيل kill switch، استعادة نسخة — كل سيناريو له نتيجة متوقعة موثّقة وتاريخ تنفيذ.

---

## 8. الاعتماديات بين المهام

```
P0-3 (ساعة الصمت)  ──────────────┐  مستقلّة، تُنفَّذ أولاً (أرخص وأعلى مردود)
                                  │
P0-1 (اصطياد+لوحة) ──┬──> P1-1 (موارد DB/مضيف)
                     ├──> P1-2 (مقاييس AI)
                     └──> P0-5 (تصدير المقاييس التجارية)
P0-2 (قناة تنبيه)  ──┬──> P0-5 (وصول التنبيه)
                     ├──> P1-3 (شدة/on-call يعتمد على قناة قائمة)
                     └──> P1-6 (تنبيهات الإصدار)
P0-4 (نسخ/استعادة) ── مستقلّ عن المراقبة (بنية خارجية)
P1-4 (لوجات)       ── مستقلّ
P1-5 (واجهة)       ── مستقلّ (يستفيد من P1-4)
P1-8 (تسجيل مقاييس WCDC) ── مستقلّ تماماً (إصلاح كود صغير)
P2-1 (SLO)         ── يعتمد على P0-1 + P1-1
```

**المسار الحرج:** P0-3 → P0-2 → P0-1 → P0-5. المسار المتوازي: P0-4. الإصلاح السريع المستقل: P1-8.

---

## 9. فصل جاهزية التطبيق عن جاهزية البنية التحتية

### 9.1 جاهزية التطبيق (داخل المستودع — يمكن إنجازها بالكود)

| العنصر | الحالة | الفجوة القابلة للإغلاق بالكود |
| --- | --- | --- |
| Trace/Correlation | ✅ مكتمل | — |
| Structured logs | ✅ مكتمل | تنبيه مبني على نمط لوج (اختياري) |
| HTTP metrics | ✅ مكتمل | — |
| Metrics exposition | ✅ مكتمل | توثيق/تأمين المسار عند تغيير الشبكة |
| Alert engine | 🟡 جزئي | **P0-3** (قاعدة الصمت)، **P0-5** (قواعد تجارية)، **P1-2** (قواعد AI) |
| Health/readiness | ✅ مكتمل | — |
| Business metrics | ❌ مفقود | **P0-5** |
| AI fleet metrics | ❌ مفقود | **P1-2** |
| Frontend error capture | ❌ مفقود | **P1-5** |
| Scheduled invariant checks | ❌ مفقود | **P0-5** |
| Post-deploy verification hooks | ❌ مفقود | **P1-6** |

### 9.2 جاهزية البنية التحتية (خارج المستودع — تحتاج قراراً وموارد)

| العنصر | الحالة | ما يلزم |
| --- | --- | --- |
| Scraper + storage + dashboards | ❌ | **P0-1** (خِدمة/VM/سحابة) |
| Alert receiver + escalation | ❌ | **P0-2** (Slack/PagerDuty/بريد + سياسة) |
| Off-host backup destination | ❌ | **P0-4** (S3/off-site + مفاتيح age) |
| Host/DB resource telemetry | ❌ | **P1-1** (node_exporter/postgres_exporter أو مُدار) |
| Log aggregation | ❌ | **P1-4** (Loki/ELK/مُدار) |
| TLS | ❌ | **P1-7** (شهادة أو CDN إلزامي) |
| Staging/Prod مستضاف | ❌ | خارج النطاق (مُوثّق في `docs/PRODUCTION_GAP_LIST.md` E1) |
| On-call rota | ❌ | **P1-3** (تنظيمي) |

**الخلاصة:** الجاهزية التطبيقية عالية (القياس موجود ومُختبَر)، والجاهزية التحتية منخفضة (لا شيء يقرأ القياس ولا يستقبل التنبيه). **أي عمل على OBS-01 يجب أن يبدأ بالبنود التي تجعل ما هو موجود مرئياً** (P0-3, P0-2, P0-1)، لا بإضافة قياسات جديدة.

---

## 10. ملاحظات دقة وحدود

1. **لم يُثبت أي تشغيل إنتاجي**: لا يوجد في المستودع أي نشر staging/prod مستضاف؛ كل «مُثبت» هنا يعني كود + اختبار، لا خدمة تعمل.
2. **لم أشغّل الاختبارات**: الاستشهاد بأعداد `it(` هو استشهاد بوجود الحالات، لا بنتيجة تشغيل. آخر تشغيل مسجَّل في جلسة سابقة: 2998/3003 (4 فشل بيئي بسبب غياب ffmpeg).
3. **`/metrics` غير مُعرَّض عبر nginx** بحسب `deploy/nginx.conf` (يمرّر `/api/`, `/sitemap.xml`, `/robots.txt` فقط). هذا يمنع تسريباً عاماً، لكنه يعني أيضاً أن أي scraper خارج شبكة compose لا يستطيع الوصول بلا تعديل شبكي — وهذا قرار مقصود يجب حسمه في P0-1.
4. **`alert_scheduler_stale`**: الفجوة موثّقة بدقة في §4 P-03؛ أوصي بمراجعتها كأول بند لأنه يمسّ مصداقية كل تنبيه آخر.
5. **WCDC**: لم يُدقَّق. نقاط التكامل المرصودة فقط: مقاييس `wasit_wcdc_*` (7 أسماء) و`runWcdcSweep` في المجدول. أي ثغرة WCDC سابقة خارج نطاق OBS-01.
6. **Redis**: غير مستخدم إطلاقاً؛ لا فجوة، فقط يجب توثيق القرار (موجود في AD-038).
7. لم أُصدر أي حكم على «نسبة جاهزية» رقمية لأن ذلك سيكون اختراعاً؛ التصنيف مجالي ومبني على عدّ وقائع.

---

## 11. ملحق — خريطة أدلة سريعة

| الموضوع | الملف | السطر/الملاحظة |
| --- | --- | --- |
| قواعد التنبيه الفعلية | `packages/server/src/lib/observability/alerts.ts` | 181-189 |
| قاعدة الصمت غير الموصولة | نفس الملف | 128 (تعريف) · 246 (خلل الترتيب) |
| تسجيل المقاييس | `packages/server/src/lib/observability/metrics.ts` | 304-337 |
| تطبيع المسار | `packages/server/src/middleware/observability.ts` | `routeLabel()` |
| `/metrics` | `packages/server/src/modules/observability/routes.ts` | 29-48 |
| readiness 503 | `packages/server/src/modules/health/routes.ts` | 19-37 |
| `/channels` | نفس الملف | 68-80 |
| المجدول (12 مهمة) | `packages/server/src/lib/scheduler.ts` | 101-294 |
| الحاويات والفحوص | `docker-compose.yml`, `Dockerfile`, `Dockerfile.web` | — |
| nginx (لا TLS، لا `/metrics`) | `deploy/nginx.conf` | `listen 80`, locations |
| CI (4 وظائف) | `.github/workflows/ci.yml` | 64, 81, 157, 206 |
| النسخ + heartbeat | `scripts/backup-db.sh` | 302-303 |
| تمرين الاستعادة | `scripts/backup-restore.test.sh` | 960 سطراً |
| فحص المسار المالي (يدوي) | `packages/server/src/scripts/verify-money-path.ts` | — |
| بوابة الأدوات read-only | `packages/server/src/lib/ai/tool-registry.ts` | `AGENT_TOOL_LIST`, `UNBOUND_DECLARED_TOOLS` |
| Runbook | `docs/commercial-release/08-OPERATIONS-RUNBOOK.md` | §2, §5, §6, §7 |
| فجوات موثّقة سابقاً | `docs/PRODUCTION_GAP_LIST.md` | C2, E1, E4, E5 |
| مقاييس WCDC بلا تسجيل | `packages/server/src/modules/security/emergency-limit.ts`, `lib/wcdc/{detector,middleware}.ts` | 13 موضع إصدار · 0 تسجيل |
| تجاهل المقاييس غير المسجّلة | `packages/server/src/lib/observability/metrics.ts` | 105-109 (`incCounter`/`setGauge`/`observeHistogram`) |

---

**حالة المهمة:** `OBS-01 INITIAL AUDIT — COMPLETED`

**بانتظار قرار مالك WASIT بشأن خطة التنفيذ (ترتيب P0 واختيار المزوّدين).** لم يبدأ أي تنفيذ، ولم يُنشأ فرع، ولم يُعدَّل `master`.
