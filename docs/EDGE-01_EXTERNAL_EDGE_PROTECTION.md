# EDGE-01 — الحماية الخارجية للحافة (WAF / CDN / DDoS / TLS)

**النوع:** تقييم وتصميم فقط — لا تنفيذ، ولا شراء، ولا تغيير DNS أو إعدادات إنتاج.
**المالك:** GM · **الفرع:** `docs/wcdc-edge-01-assessment` · **الأساس:** `master @ ad2cc00`
**تاريخ التدقيق والتحقق من المصادر:** 2026-11-20
**الحالة:** جاهز لقرار GM — لم يُفعَّل أي شيء.

---

## 0. الحكم المختصر

**الحافة الخارجية اليوم غير محمية.** ما هو موجود هو حماية **داخل التطبيق** (WCDC + حدود معدل + ترويسات أمان) تعمل **بعد** أن يصل الطلب إلى عملية Node. لا يوجد في المستودع أي CDN أو WAF أو امتصاص DDoS، وطبقة nginx التي يشحنها المشروع **تخدم HTTP فقط على المنفذ 80** ولا تُصدر HSTS ولا CSP للـSPA.

التوصية: **Cloudflare — خطة Business** ($200/شهر سنويًا) كطبقة الحافة الأولى، مع ربط الأحداث بـWCDC عبر GraphQL Analytics API للقراءة فقط. التفاصيل والمبررات في §3 و§4.

---

## 1. جرد الوضع الحالي

### 1.1 ما هو موجود في الكود (مُتحقَّق بالقراءة)

| العنصر | الموجود | الملف |
| --- | --- | --- |
| ترويسات أمان للـAPI | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` | `packages/server/src/middleware/security-headers.ts` |
| HSTS (API فقط) | `max-age=31536000; includeSubDomains` — **فقط** عند `cookieSecure && !isLocal` | نفسه |
| CSP (API فقط) | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:` | نفسه |
| CSP لتنزيل الوسائط | `default-src 'none'; sandbox` | `modules/media/routes.ts` |
| حلّ عنوان العميل | مقبس TCP افتراضيًا؛ لا ثقة بأي `X-Forwarded-For` إلا من شبكة مُدرَجة صريحًا + عدد قفزات معلن؛ fail-closed إلى `ip:unknown` | `lib/net/client-ip.ts`, `lib/net/cidr.ts` |
| حدود المعدل | API 300/60s لكل مستخدم/عنوان، بحث 120/60s لكل IP، حدود AI لكل فئة + backstop لكل IP، دخول/OTP/MFA بحدود خاصة | `middleware/rate-limit.ts`, `lib/rate-limit/*` |
| مخزن الحدود | `memory` أو `postgres` (افتراضي postgres في compose) — موزّع ودائم | `lib/rate-limit/{memory,postgres}.ts` |
| CORS | `CORS_ORIGIN` قائمة صريحة، وإلا انعكاس الأصل (سلوك dev) | `lib/env.ts: resolveCorsOrigin` |
| CSRF | رفض الكتابة المُصادَقة بكوكي من أصل أجنبي | `middleware/csrf.ts` |
| الجلسة | كوكي `HttpOnly`, `SameSite=Lax`, `Secure` عند HTTPS | `modules/auth/routes.ts` |
| WCDC | كشف وتجميع وإجراءات احتواء على **طبقة التطبيق فقط**؛ `WCDC_AUTO_CONTAINMENT=off` افتراضيًا | `lib/wcdc/*`, `modules/security/*` |
| تصريح الحافة | `WCDC_EDGE_PROVIDER` (`none|cloudflare|fastly|aws-shield|other`) يُعرَض للـGM، و`coversVolumetric` **ثابت false** بصدق | `lib/env.ts`, `modules/security/service.ts:260` |
| Webhooks دفع | توقيع HMAC + idempotency، بلا جلسة | `modules/payments/routes.ts` |
| `/metrics` | خارج `/api`، توكن Bearer اختياري | `modules/observability/routes.ts` |

### 1.2 ما هو موجود في ملفات النشر (غير مُفعَّل في أي بيئة مُثبتة)

| العنصر | الواقع في المستودع | الملاحظة |
| --- | --- | --- |
| `deploy/nginx.conf` | `listen 80` **فقط**؛ لا `ssl_*`؛ ترويسات: nosniff / X-Frame-Options / Referrer-Policy فقط | **لا HSTS، لا CSP، لا TLS** للـSPA |
| تمرير العنوان | `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for` (إلحاق) | صحيح كسلوك، لكن بلا `real_ip` لا يُستفاد منه |
| حدود الجسم | `client_max_body_size 20m` على `/api/`، و1 MiB افتراضيًا في التطبيق، و5 MiB للصور | متسق |
| `docker-compose.yml` | `db` و`api` على `expose` فقط؛ `web` ينشر `${WEB_PORT:-8080}:80` | لا منفذ API عام (جيد) |
| `Dockerfile` | non-root (`USER node`)، HEALTHCHECK | جيد |
| `Dockerfile.web` | `nginx:1.27-alpine`، المنفذ 80 | لا TLS |
| Trusted proxy | `TRUSTED_PROXY_HOPS=0` و`TRUSTED_PROXY_CIDRS=` افتراضيًا، وغير مضبوطين في compose | **انظر الفجوة G1** |
| CI | بناء/اختبار/E2E فقط — **لا خطوة نشر** | لا نشر إنتاجي من الـCI |

### 1.3 ما أُثبت تشغيله فعليًا (داخل بيئة التطوير هذه)

- `master` = `ad2cc00…`، شجرة نظيفة، CI أخضر (4/4) — تحقق 2026-12-02.
- حزمة الاختبارات المتكاملة تعمل على PostgreSQL حقيقي (531+ اختبارًا حسب آخر تشغيل موثق في `PRODUCTION_GAP_LIST.md`).
- `scripts/staging-smoke.sh` يبني ويقلع `db+api+web+backup` ويتحقق عبر nginx **على HTTP** — أي أن طبقة الوكيل العكسي مُثبتة وظيفيًا، **لا** مُثبتة كحافة آمنة.
- العرض العام الحالي يُقدَّم على رابط منصة الاستضافة (`work-1-….prod-runtime.all-hands.dev`) عبر HTTPS تديره المنصة — **ليست حافة نملكها أو نتحكم بها**.

### 1.4 ما لا يمكن إثباته من المستودع (يحتاج وصولًا لحسابات المزوّد/الاستضافة)

| # | غير قابل للإثبات | ما يلزم لإثباته |
| --- | --- | --- |
| U1 | وجود نطاق مُسجَّل وDNS فعلي (`app.wasit.tn` مذكور في الوثائق فقط) | وصول إلى المسجّل ومنطقة DNS |
| U2 | وجود شهادة TLS سارية وآلية تجديدها | فحص TLS خارجي + وصول إلى خادم الإصدار |
| U3 | وجود جدار حماية/مجموعة أمان على الخادم الأصلي | وصول إلى لوحة الاستضافة |
| U4 | عدم وجود منافذ مكشوفة غير 80/443 (SSH، 5432، 3000) | فحص منافذ خارجي **مُصرَّح به** |
| U5 | أن أي مزود حافة مفعّل فعلًا على النطاق | سجلّات المزود / `dig` |
| U6 | سياسات النسخ الاحتياطي الخارجية وعنوان IP الأصلي | لوحة الاستضافة |

> **قاعدة هذا التقرير:** لا يُعتبر أي عنصر «حماية قائمة» لمجرد وجود إعداد له في المستودع.

---

## 2. الفجوات القائمة (مرتبة بالأثر)

| # | الفجوة | الخطورة | الأثر المباشر |
| --- | --- | --- | --- |
| **G1** | **لا حافة**: لا CDN/WAF/امتصاص DDoS. كل هجوم حجمي يصل إلى نفس العملية والمنفذ | **حرج** | هجوم 10 Gbps أو HTTP flood يُسقط المنصة بالكامل؛ WCDC يرى الأثر بعد وصوله فقط |
| **G2** | **لا TLS في طبقة nginx المشحونة**: `listen 80` فقط، لا HSTS، لا إعادة توجيه HTTPS | **حرج** | اعتراض/تلاعب إن خُدمت البيئة على HTTP؛ الكوكي `Secure` يفشل عندها |
| **G3** | **لا CSP ولا HSTS لصفحات SPA** (CSP موجودة على ردود API فقط) | مرتفع | XSS في الواجهة بلا خط دفاع ثانٍ؛ لا `preload` |
| **G4** | **العنوان الأصلي مفقود خلف الوكيل**: compose لا يضبط `TRUSTED_PROXY_HOPS/CIDRS` ⇒ كل الطلبات تُنسب إلى IP حاوية nginx | **مرتفع** | (أ) حد البحث/AI/backstop يصبح **مشتركًا بين كل الزوار** — مستخدم واحد يستنفده للجميع؛ (ب) حظر عنوان من WCDC يستهدف **عنوان الوكيل** ⇒ تعطيل كامل؛ (ج) سجلات التدقيق بلا عنوان حقيقي |
| **G5** | **لا حماية لعناوين الإدارة** على مستوى الحافة | مرتفع | `/admin`, `/api/admin`, `/security/recovery` مكشوفة لهجمات الاعتماد والاستغلال مثل أي مسار عام |
| **G6** | **لا رؤية لحافة**: لا سجلات WAF/DDoS تُغذّي WCDC | مرتفع | الهجمات التي تصدّها الحافة (عند إضافتها) لن تُرى؛ اليوم لا شيء يُصدّ أصلًا |
| **G7** | **`coversVolumetric` ثابت `false`** — لا آلية إثبات | متوسط | لا يمكن للـGM الاعتماد على اللوحة لمعرفة إن كانت الحافة تحمي فعلًا |
| **G8** | **لا WebSocket/SSE** في المنصة | منخفض | يبسّط تصميم الحافة (لا حاجة لضبط upgrade) — تأكيد لا فجوة |
| **G9** | **لا خطة تعافي من تعطل المزود** | متوسط | انقطاع الحافة = انقطاع كامل إن لم يوجد break-glass موثّق |

---

## 3. مقارنة المزودين

> الأسعار والقيود أدناه من صفحات رسمية حيث أمكن، ومصادر ثانوية موسومة بذلك. **تاريخ التحقق: 2026-11-20.** يجب إعادة التحقق عند الشراء؛ الأسعار تتغير.

### 3.1 جدول المقارنة

| البُعد | **Cloudflare** | **Bunny.net (Shield)** | **AWS (CloudFront+WAF+Shield)** | **GCP (Cloud Armor)** | **Fastly** |
| --- | --- | --- | --- | --- | --- |
| DDoS شبكي (L3/4) | غير محدود على **كل** الخطط | مشمول (شبكة 250+ Tbps تصريح المزود) | Shield Standard مجانًا؛ Advanced $3,000/شهر | حماية شبكية تلقائية + Armor | مشمول |
| DDoS تطبيقي (L7) | مشمول + قواعد معدل | مشمول (HTTP flood/brute force) | WAF rate-based rules (مدفوعة بالطلب) | Cloud Armor rules | مشمول جزئيًا |
| WAF / OWASP | Free: Free Managed Ruleset · Pro/Business: Cloudflare + OWASP CRS | 71 قاعدة مجانًا، 255 في المدفوع | Managed rule groups ($1/قاعدة/شهر + $0.60/مليون طلب) | Managed rules add-on $0.75/مليون طلب (Standard) | Next-Gen WAF (عرض سعر) |
| Bot Management | Bot Fight Mode (Free) → Super Bot Fight Mode (Pro/Business) → Bot Management (Enterprise) | أساسي مجانًا، متقدم مدفوع | Bot Control ($10/ACL + $1/مليون) | — (خارج Armor) | إضافة |
| Rate limiting | 1 قاعدة (Free) / أكثر (Pro) / حتى 100 (Business) / عقد (Enterprise) | مدفوع (Advanced+) | rate-based rules | قواعد Armor | متاح |
| حماية API | API Shield (**Enterprise**) | لا يوجد منتج مخصص | WAF على API Gateway/ALB | Armor + Apigee | لا يوجد منتج مخصص |
| TLS وشهادات | Universal SSL مجانًا؛ شهادات مخصصة Business+؛ TLS 1.3 | مجانًا | ACM مجانًا | Google-managed | مدفوع/مخصص |
| حماية DNS | DNS مجاني + DNSSEC + CAA | DNS مجاني + DNSSEC | Route 53 مدفوع | Cloud DNS | لا يوجد |
| تصدير الأحداث | GraphQL Analytics (كل الخطط) · Logpush (حسب الاستحقاق؛ السجل الكامل عمليًا Enterprise) | سجلات حافة | CloudWatch/Athena | Cloud Logging | Real-time log streaming |
| تكامل WCDC | GraphQL `firewallEventsAdaptive` + `dosdAttackAnalyticsGroups` + REST | API/S3 | CloudWatch/API | Logging API | Syslog/HTTP |
| حماية IP الأصلي | AOP (mTLS) مجانًا على كل الخطط · Tunnel (بلا منفذ عام) | pull zone + allowlist | Origin Access Control | VPC-SC/allowlist | shielding |
| تونس | **PoP تونس (TUN) مُثبت** | 119 PoP، لا PoP معلن في تونس | أقرب: مرسيليا/باريس | أقرب: مرسيليا/تورينو | أقرب: مرسيليا |
| التكلفة المرجعية | Free $0 · Pro $20/شهر (سنوي، $25 شهري) · **Business $200/شهر سنوي ($250 شهري)** · Enterprise بعقد | CDN $0.01/GB (EU/NA) + Shield $0/9.50/99 شهريًا | WAF ≈ $21/شهر عند 10M طلب + نقل CloudFront | Standard $0.75/مليون طلب · Enterprise ≈ $200/شهر + $3,000/شهر (سنوي) | Basic $1,500/شهر · Starter $6,000/شهر · WAF بعرض |
| حدود/قيود | Bot Management وAPI Shield وLogpush الكامل في Enterprise | WAF أضيق عمقًا؛ لا منتج API | تكلفة متغيرة تنفجر مع الحركة؛ تعقيد إعداد | يتطلب بنية GCP (LB) | حد أدنى مرتفع |
| خطر الاعتماد على مزود واحد | مرتفع (DNS+CDN+WAF+شهادات) — يُخفَّف بـ§5.6 | متوسط | متوسط | متوسط | منخفض الاعتماد لكن التكلفة عالية |
| سهولة إدارة GM | عالية (لوحة واحدة، تقارير) | عالية | منخفضة (IAM/VPC/WAF ACL) | منخفضة | متوسطة |

**المصادر:** `cloudflare.com/plans` (أسعار Free/Pro/Business، 2026-11-20) · `cloudflare.com/ips` (قوائم CIDR الرسمية) · `developers.cloudflare.com/waf/rate-limiting-rules/` (مصفوفة الخطط) · `developers.cloudflare.com/logs/` (استحقاق Logpush) · `developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/` (AOP على كل الخطط) · `cloudflare.com/network` + `cloudflarestatus.com/locations` (PoP تونس) · `aws.amazon.com/waf/pricing/` ($5/ACL، $1/قاعدة، $0.60/مليون) · `cloud.google.com/armor/pricing` ($0.75/مليون، $0.0068/ساعة/سياسة ≈ $5/شهر) · `fastly.com/pricing` وملخصات طرف ثالث (Basic $1,500/Starter $6,000 — **يحتاج تأكيدًا مباشرًا**) · `bunny.net/pricing` وملخصات (Shield $0/9.50/99 — **يحتاج تأكيدًا مباشرًا**).

### 3.2 ما استُبعد ولماذا

- **Akamai / Imperva:** قدرات ممتازة لكن بعقود مؤسسية وحد أدنى مرتفع؛ غير متناسب مع مرحلة ما قبل الإيراد.
- **AWS/GCP:** لا معنى لهما ما لم تكن البنية أصلًا على AWS/GCP؛ إضافة حساب سحابي كامل لحافة فقط تزيد سطح الهجوم والتعقيد.
- **Fastly:** حد أدنى $1,500/شهر بلا داعٍ قبل وجود حركة تحتاج أداءً استثنائيًا.

---

## 4. التوصية

### 4.1 المزود: **Cloudflare — Business**

الأسباب، بترتيب الوزن:

1. **PoP في تونس مُثبت** (TUN) — أقرب نقطة لأكبر سوق مستهدف، وأثر مباشر على زمن الاستجابة للتجار والمشترين.
2. **DDoS غير محدود على كل الخطط** — لا يوجد سيناريو «فاتورة انفجرت بسبب هجوم»، وهو خطر حقيقي في التسعير بالطلب (AWS/GCP).
3. **WAF مُدار + OWASP CRS** ابتداءً من Pro، و**Rate limiting بخصائص NAT** ابتداءً من Business — ضروري لأن كثيرًا من المستخدمين التونسيين يشاركون عنوانًا واحدًا (مشغّل/مكتب).
4. **AOP مجانًا على كل الخطط** + **Tunnel مجانًا** ⇒ إغلاق الأصل ممكن دون تكلفة إضافية.
5. **GraphQL Analytics على كل الخطط** ⇒ تكامل WCDC ممكن **بدون** Enterprise (Logpush الكامل يبقى Enterprise، وهو كمال لا شرط).
6. **Turnstile مجانًا** لحماية الدخول/التسجيل لاحقًا.
7. إدارة من لوحة واحدة يفهمها GM — عامل حاسم لفريق صغير.

### 4.2 الخطة والتكلفة

| المرحلة | الخطة | التكلفة الشهرية | ما تُغطيه |
| --- | --- | --- | --- |
| **يوم 0** (فور الموافقة) | Free | $0 | DDoS غير محدود، TLS، DNSSEC، قواعد معدل واحدة، Free Managed Ruleset — يغلق G1/G2 فورًا |
| **الهدف** | Business (سنوي) | **$200** ($250 شهريًا) | WAF مُدار + OWASP، 100 قاعدة مخصصة، معدل بخصائص NAT، Instant Logs، SLA 100%، دعم |
| **لاحقًا (مشروط)** | Enterprise | بعرض | Bot Management، API Shield، Logpush الكامل، SLA أقوى |

**تقدير أول سنة:** ≈ **$2,400** (Business سنويًا) + نطاق + شهادة أصل (Let's Encrypt مجانًا). لا تكاليف طلب متغيرة.
**عتبة الانتقال إلى Enterprise:** ظهور credential stuffing فعلي على `/api/auth/login` **أو** حاجة إلى سجلات كاملة غير معاينة في WCDC **أو** تجاوز 100 قاعدة.

### 4.3 قرارات تحتاج GM (لا تُفترض)

| # | القرار | البدائل | التوصية |
| --- | --- | --- | --- |
| D1 | الخطة الابتدائية | Free → Business | Business مباشرة (Free لا يغطي OWASP ولا معدل NAT) |
| D2 | مكان تسجيل النطاق | مسجّل مستقل / Cloudflare Registrar | **مسجّل مستقل** (تقليل تركيز المخاطر) |
| D3 | إغلاق الأصل | AOP (mTLS) / Tunnel / قائمة CIDR فقط | AOP + جدار ناري؛ Tunnel بديل إن لم يوجد IP عام مستقر |
| D4 | حماية `/admin` | WAF فقط / Cloudflare Access | **Access** (بريد/OTP) على `/admin*` و`/security/recovery` |
| D5 | موقع قاعدة البيانات | تبقى حيث هي (خارج نطاق هذه المهمة) | لا تغيير |
| D6 | الاحتفاظ بأحداث الحافة | 30 / 90 / 180 يومًا | 30 يومًا (مطابق `WCDC_EVENT_RETENTION_DAYS`) |
| D7 | تصنيف عنوان IP كبيان شخصي | — | **DECISION REQUIRED** (قانون 2004-63 / INPDP) — انظر §6.5 |

---

## 5. التصميم الأمني المستهدف

### 5.1 المسار

```
الزائر
  │
  ▼
DNS  (Cloudflare authoritative · DNSSEC · CAA · سجلات الأصل لا تُنشر)
  │
  ▼
Cloudflare Edge  (Anycast · DDoS L3/4+L7 غير محدود · WAF مُدار+مخصص · Bot · Rate limit · TLS 1.3 · Cache)
  │  mTLS (Authenticated Origin Pulls) أو Cloudflare Tunnel
  ▼
Origin VM: nginx (TLS 1.3 · HSTS · CSP · real_ip من نطاقات CF فقط)
  │  شبكة خاصة
  ▼
WASIT Web (SPA)  /  WASIT API (Hono)  ──▶  Postgres · media (لا منافذ عامة)
```

### 5.2 منع الوصول المباشر إلى الأصل

ثلاث طبقات، **تُطبَّق معًا**:

1. **جدار ناري على الأصل**: السماح بـ443/80 **فقط** من قوائم Cloudflare الرسمية (`cloudflare.com/ips-v4`, `/ips-v6`)، وSSH من عنوان الإدارة فقط، ورفض كل ما عداه.
2. **AOP (mTLS)**: nginx يطلب شهادة عميل من Cloudflare ويقبل شهادتها فقط ⇒ حتى من يملك عنوانًا داخل نطاقات CF لا يستطيع الاتصال.
3. **عدم نشر عنوان الأصل**: سجلات `A/AAAA` للأصل غير منشورة (grey-cloud محليًا فقط)، وسجلّات البريد/التكاملات منفصلة.

> بديل أقوى: **Cloudflare Tunnel** ⇒ لا منفذ 443 عام على الأصل إطلاقًا. عندها AOP غير منطبق (المصادقة عبر بيانات الـconnector). يُختار إذا كان عنوان الأصل غير مستقر أو مشتركًا.

### 5.3 العنوان الحقيقي — الرياضيات الصحيحة (يحل G4)

المشكلة الحالية: `TRUSTED_PROXY_HOPS=0` خلف nginx ⇒ كل الطلبات = عنوان الوكيل.

**التصميم (مرجع `deploy/edge/nginx-edge.conf.example`):**

```nginx
# 1) nginx يستعيد عنوان الزائر من CF، فقط إذا كان النظير من نطاقات CF
set_real_ip_from 173.245.48.0/20;   # … القائمة الكاملة من cloudflare.com/ips
real_ip_header   CF-Connecting-IP;
real_ip_recursive on;

# 2) nginx يكتب سلسلة من قفزة واحدة فقط (استبدال، لا إلحاق)
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Real-IP       $remote_addr;
```

```bash
# 3) التطبيق يثق بنginx وحده — لا بنطاقات Cloudflare
TRUSTED_PROXY_CIDRS=<شبكة nginx التي يراها الـAPI>   # مثال: 172.18.0.0/16
TRUSTED_PROXY_HOPS=1
```

**لماذا الاستبدال لا الإلحاق؟** لأن `$proxy_add_x_forwarded_for` يحتفظ بما أرسله العميل؛ وحتى مع `real_ip` يبقى الخليط قابلًا للالتباس. الاستبدال يجعل السلسلة **منتِج nginx وحده**، فيصبح `hops=1` صحيحًا رياضيًا ولا يمكن للعميل حقن قفزة.

**قاعدة صارمة:** لا تُدرَج نطاقات Cloudflare في `TRUSTED_PROXY_CIDRS` إطلاقًا — نظير الـAPI هو nginx، وإدراج CF هناك يفتح تزويرًا.

**الفشل المُغلق مضمون:** سلسلة ناقصة/مشوّهة ⇒ `resolveClientIp` يعيد `null` ⇒ دلو `ip:unknown` مشترك (سلوك موجود ومُختبر في `client-ip.test.ts`).

### 5.4 حماية الأسطح الحساسة (دون كسر الطلبات المشروعة)

| السطح | الحافة | التطبيق (قائم) |
| --- | --- | --- |
| `/api/auth/login`, `register`, `forgot-password` | Rate limit (IP + NAT) + Managed Challenge عند تجاوز العتبة + Turnstile لاحقًا | حدود خاصة + MFA تحدي + Audit |
| `/api/search/*` | Cache + rate limit | 120/60s لكل IP |
| `/api/ai/*` | Rate limit + WAF | حدود لكل فئة + backstop + ميزانية |
| `/api/media/product-images` | حد حجم 20 MB + كشف محتوى | 5 MiB + فحص نوع |
| `/api/payment-webhooks` | **Bypass** لقواعد Bot/Challenge (توقيع HMAC هو الضابط) | تحقق توقيع + idempotency |
| `/admin*`, `/api/admin/*` | Access (OTP/SSO) + rate limit + WAF | RBAC + MFA + Audit |
| `/metrics` | **حجب كامل** على الحافة | توكن Bearer اختياري |
| الموقع العام/الصفحات | Cache + WAF مُدار (paranoia منخفض) | — |

**قواعد ضد الحظر الخاطئ:** WAF في وضع **Log** أول 7 أيام قبل **Block**؛ OWASP paranoia level 1؛ استثناء مسارات الدفع والتكاملات؛ مراقبة `403` على مسارات السوق؛ سجل استثناءات قابل للمراجعة من GM.

### 5.5 سلوك الفشل لكل مسار (Fail-open / Fail-closed)

| المسار | عند تعطل الحافة أو فقد الاتصال بالأصل | القرار | المبرر |
| --- | --- | --- | --- |
| صفحات تسويقية/أصول ثابتة | خدمة من الكاش | **Fail-open** (متدهور) | لا بيانات، لا معاملات |
| API (قراءة/كتابة) | لا وصول | **Fail-closed** | حماية البيانات مقدمة على التوفر |
| تسجيل الدخول/الدفع | لا وصول | **Fail-closed** | لا قناة غير محمية |
| Webhooks الدفع | لا وصول ⇒ إعادة محاولة المزود | **Fail-closed** + مراقبة | التوقيع يحمي، لكن الأصل محمي |
| Break-glass (فتح مؤقت) | إجراء بشري موثّق | **مصرَّح، بمدة محددة** | انظر 5.6 |

### 5.6 خطة الاستمرارية عند تعطل المزود / الخروج منه

1. **DNS قابل للنقل:** المنطقة قابلة للتصدير؛ سجلات الأصل محفوظة خارج المزود.
2. **Break-glass موثّق:** إجراء مكتوب: فتح 443 للعالم على الأصل (أو تحويل `A` إلى الأصل مباشرة) + تعطيل AOP مؤقتًا + إشعار WCDC + مدة أقصاها 60 دقيقة + مراجعة بعد الحادث. يتطلب موافقة GM (أو مناوب مفوَّض).
3. **الأصل يبقى قادرًا على TLS بنفسه** (شهادة Let's Encrypt عبر ACME) ⇒ إزالة الحافة تغيير DNS لا إعادة بناء.
4. **اختبار Break-glass مرة كل ربع** في نافذة صيانة معلنة (ليس الآن).

---

## 6. تكامل الحافة مع WCDC

### 6.1 المبدأ

WCDC يبقى **مراقبًا ومُوصيًا**؛ لا يغيّر إعدادات المزود ولا DNS. التوكن المستخدم **للقراءة فقط**: `Zone → Analytics → Read` و`Zone → Zone Settings → Read`، و**لا** `Zone → Edit`، **لا** `DNS → Edit`، **لا** أي `Account` write.

### 6.2 المصادر

| المصدر | مجموعة البيانات / الواجهة | التكرار | ما يعطيه |
| --- | --- | --- | --- |
| WAF/Firewall events | GraphQL `firewallEventsAdaptive` | كل 60 ثانية | قاعدة، إجراء، مسار، طريقة، حالة، IP، بلد، ASN، UA |
| هجمات DDoS | GraphQL `dosdAttackAnalyticsGroups` (حسب الاستحقاق) | كل 5 دقائق | نوع الهجوم، الحجم، المدة، الوجهة |
| حركة غير طبيعية | GraphQL `httpRequestsAdaptiveGroups` | كل 5 دقائق | RPS، معدل أخطاء، توزيع بلد/ASN، Cache hit |
| تغيّر DNS/شهادة | Cloudflare Audit Log API + فحص TLS خارجي (يُشغَّل من عندنا) | كل ساعة | من غيّر ماذا ومتى؛ صلاحية الشهادة وأيامها المتبقية |
| Logpush (اختياري) | HTTP endpoint إلى مُستقبِل WCDC | فوري | سجل كامل — **Enterprise فقط عمليًا** |

### 6.3 عقد الحدث (مقترح — يُنفَّذ في مرحلة EDGE-01F)

يُعاد استخدام جدول `security_events` القائم مع قيمة مصدر جديدة `EDGE` (migration إضافية لاحقة، لا الآن).

```jsonc
{
  "source": "EDGE",
  "rule": "EDGE_WAF_BLOCK",            // EDGE_WAF_BLOCK | EDGE_DDOS_ATTACK | EDGE_BOT_ATTACK |
                                        // EDGE_RATE_LIMIT | EDGE_CREDENTIAL_STUFFING |
                                        // EDGE_TRAFFIC_SPIKE | EDGE_DNS_CHANGE | EDGE_CERT_CHANGE
  "severity": "HIGH",                  // CRITICAL | HIGH | MEDIUM | LOW
  "occurredAt": "2026-11-20T18:04:11Z",
  "provider": "cloudflare",
  "providerEventId": "ray-or-hash",    // للمنع من التكرار
  "action": "block",                   // block | challenge | managed_challenge | js_challenge | log
  "route": "/api/auth/login",          // مسار مُطبَّع (:id → :id)
  "method": "POST",
  "status": 403,
  "address": "203.0.113.7",            // عنوان العميل كما أثبتته الحافة
  "asn": 12345,
  "country": "TN",
  "count": 1,                          // إجمالي في النافذة عند التجميع
  "windowSeconds": 300
  // ممنوع: أي ترويسة، كوكي، رمز جلسة، جسم طلب، بريد، اسم مستخدم، User-Agent كامل
}
```

**ممنوع صراحةً:** `cf_clearance`، `Authorization`، `Cookie`، `Set-Cookie`، أجسام الطلبات، معاملات الاستعلام كما هي (تُطبَّع أو تُحذف)، عناوين البريد، معرّفات الحسابات المجهولة.

### 6.4 الشدّة والتجميع ومنع التكرار

| الحدث | الشدّة | التجميع | التصعيد |
| --- | --- | --- | --- |
| `EDGE_WAF_BLOCK` (SQLi/XSS/RCE) | CRITICAL | `(rule, address, 5m)` | حادث فوري + إشعار GM |
| `EDGE_DDOS_ATTACK` | CRITICAL | `(attack-id)` | حادث + إشعار فوري |
| `EDGE_CREDENTIAL_STUFFING` (≥50 حسابًا/10 دقائق من مصدر) | HIGH | `(asn|address, 10m)` | حادث + توصية بتشديد |
| `EDGE_BOT_ATTACK` | HIGH | `(address, 10m)` | حادث عند تجاوز 500 |
| `EDGE_RATE_LIMIT` | MEDIUM | `(address, route, 10m)` | إشارة فقط |
| `EDGE_TRAFFIC_SPIKE` | MEDIUM | `(5m bucket)` | إشارة فقط |
| `EDGE_DNS_CHANGE` / `EDGE_CERT_CHANGE` | HIGH | `(change-id)` | إشعار فوري للـGM — تغيير DNS غير مُصرَّح = CRITICAL |

**منع التكرار:** مفتاح `providerEventId` فريد + قيد `UNIQUE`؛ ونافذة تهدئة 30 دقيقة لكل `(rule, subject)` قبل إشعار جديد لنفس الحادث.

### 6.5 الربط بالعنوان/الجلسة/الحساب

- الربط بالحساب **فقط** عندما يكون العنوان نفسه قد ظهر في طلب مُصادَق سابق (جدول `sessions` لا يخزّن العنوان — يُضاف ربط اختياري لاحقًا بقرار GM).
- **لا** يُخزَّن أي رمز جلسة أو كوكي من الحافة.
- **DECISION REQUIRED (D7):** تصنيف عنوان IP كبيان شخصي بموجب القانون التونسي 2004-63 يفرض غرضًا محددًا ومدة احتفاظ. التوصية: 30 يومًا، والوصول للإدارة فقط، والتصدير مُدقَّق.

### 6.6 الاحتفاظ

| البيانات | المدة | المكان |
| --- | --- | --- |
| أحداث الحافة المُطبَّعة | 30 يومًا (`WCDC_EVENT_RETENTION_DAYS`) | `security_events` |
| ملخّصات هجوم (DDoS) | 180 يومًا | جدول ملخّصات لاحق |
| سجل تغييرات DNS/الشهادات | دائم | `audit_logs` (لا يُحذف) |

### 6.7 عرضه للـGM

توسيع `/admin/security` (لا صفحة جديدة):

1. بطاقة **الحافة**: المزوّد، الخطة، آخر مزامنة، `coversVolumetric` — **مُشتق من سجل تحقّق** (اختبار امتصاص مُوقَّع بتاريخ) لا من متغيّر بيئة.
2. خط زمني للأحداث بفلترة (شدّة/قاعدة/بلد/ASN).
3. أعلى المصادر (ASN/بلد) وأعلى المسارات المستهدفة.
4. تنبيه «الحافة غير مُتحقَّق منها» إذا لم يوجد سجل تحقّق حديث (< 30 يومًا).

---

## 7. خطة التنفيذ المرحلية

| المرحلة | المدة | الملفات/الأنظمة | المخاطر | الاختبارات | شرط النجاح | التراجع | موافقة GM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **EDGE-01A** اعتماد المزود والتكلفة | 1–2 يوم | لا كود؛ عقد/فاتورة | تكلفة شهرية؛ بطاقة بالعملة الأجنبية | مراجعة سعر رسمي | خطة موقّعة | إلغاء الاشتراك (Free يبقى) | **نعم — التكلفة** |
| **EDGE-01B** DNS وربط CDN/WAF | 1 يوم | منطقة DNS، سجلات A/CNAME، DNSSEC، CAA | انقطاع أثناء تغيير NS (TTL) | `dig`، `curl -I`، فحص من 3 مواقع | `cf-ray` موجود، TLS صالح، الموقع يعمل | إعادة السجلات إلى قيمها السابقة (موثّقة مسبقًا) | **نعم — DNS** |
| **EDGE-01C** حماية الأصل | 1–2 يوم | جدار ناري، AOP/Tunnel، `deploy/edge/*`، `TRUSTED_PROXY_*` | إغلاق خاطئ = انقطاع كامل | فحص مباشر على IP الأصل (يجب أن يفشل)، تزوير XFF (يجب ألا يتغيّر الدلو) | الأصل غير قابل للوصول مباشرة؛ العناوين الحقيقية في السجلات | إعادة فتح 443 مؤقتًا (Break-glass) | **نعم — إعداد إنتاجي** |
| **EDGE-01D** TLS/HSTS/CSP | 1 يوم | `deploy/nginx.conf` (أو `deploy/edge/nginx-edge.conf`) | HSTS خاطئ يقفل الدومين؛ CSP يكسر الواجهة | `curl -I`، فحص CSP على كل الصفحات، `report-only` أسبوعًا | HSTS+TLS1.3+CSP بلا كسر وظيفي | خفض `max-age` مؤقتًا | نعم (يغيّر إعداد الإنتاج) |
| **EDGE-01E** قواعد WAF/DDoS/Rate | 2–3 أيام | لوحة المزود + قواعد كـcode (Terraform اختياري) | حجب زوّار مشروعين (خصوصًا NAT) | وضع Log 7 أيام، ثم Block؛ اختبار SQLi/سكربت؛ اختبار بحث شرعي | صفر `403` خاطئ على مسارات السوق ليومين | تعطيل القاعدة (زر واحد) | نعم |
| **EDGE-01F** ربط WCDC | 3–5 أيام | `modules/edge/*` (جديد)، migration إضافية لقيمة `EDGE`، صفحة `/admin/security` | تسريب بيانات في الأحداث؛ إغراق الجدول | اختبار حقن حدث مُصنَّع، تحقق عدم وجود أسرار، تحقق منع التكرار | حدث يظهر ≤ 2 دقيقة؛ صفر أسرار | إيقاف المزامنة (مفتاح) | نعم |
| **EDGE-01G** اختبارات اختراق وتجاوز وتعافٍ | 2–3 أيام | بيئة staging + أدوات (curl/playwright) | اختبار على الإنتاج = خطر | قائمة §8 | كل اختبارات §8 خضراء | — | **نعم — نافذة اختبار** |

**الإجمالي التقديري:** 11–18 يوم عمل، بشرط وجود وصول إلى DNS والاستضافة. بدون ذلك: المراحل A وF وG فقط قابلة للتنفيذ.

---

## 8. اختبارات القبول

كلها **قراءة فقط** أو على staging؛ لا اختبار ضغط على خدمات عامة.

| # | الاختبار | الأمر/الطريقة | النجاح |
| --- | --- | --- | --- |
| T1 | TLS وHSTS | `curl -sSI https://app.wasit.tn` | `strict-transport-security` موجود، `server` بلا إصدار، TLS 1.0/1.1 مرفوض |
| T2 | CSP | فحص ترويسة صفحة SPA | `content-security-policy` موجودة وتُطبَّق (لا أخطاء CSP في الكونسول) |
| T3 | الأصل محمي | `curl --resolve` إلى IP الأصل مباشرة | فشل الاتصال أو رفض mTLS |
| T4 | تزوير XFF | طلب عبر الحافة بـ`X-Forwarded-For: 1.2.3.4` | الدلو/السجل يعرض العنوان الحقيقي لا المُزوَّر |
| T5 | WAF | `?q=' OR 1=1--` | 403 مع `cf-ray` + حدث في اللوحة |
| T6 | لا حجب خاطئ | بحث شرعي بكلمة فيها `'` أو `--` | 200 |
| T7 | Rate limit دخول | N+1 محاولة | 429 من الحافة أو التطبيق، والرسالة لا تكشف التفاصيل |
| T8 | Webhook | حدث دفع موقّع/غير موقّع | 200 / 401 (قائم) |
| T9 | الإدارة | `/admin` من شبكة غير مُصرَّحة | تحدي Access؛ `/metrics` محجوب |
| T10 | مزامنة WCDC | حقن حدث مُصنَّع | يظهر ≤ 2 دقيقة، بلا أسرار، بلا تكرار |
| T11 | Break-glass | نافذة صيانة | الفتح المؤقت يعمل ثم يُغلق تلقائيًا |
| T12 | سجل التحقق | بطاقة الحافة | `coversVolumetric=true` فقط بعد سجل تحقّق حديث |

---

## 9. ما يحتاج موافقة GM قبل التنفيذ

1. **المزود والخطة والتكلفة** (Business $200/شهر سنويًا) — D1.
2. **مكان تسجيل النطاق** — D2.
3. **أسلوب إغلاق الأصل** (AOP مقابل Tunnel) — D3.
4. **تفعيل Cloudflare Access على مسارات الإدارة** — D4.
5. **أي تغيير DNS أو Nameservers** — مرحلة B.
6. **أي تغيير في إعدادات الإنتاج** (HSTS، CSP، جدار ناري) — مراحل C/D.
7. **نافذة اختبار التجاوز/التعافي** — مرحلة G.
8. **تصنيف IP كبيان شخصي ومدة الاحتفاظ** — D7 (يُسجَّل في `ARCHITECTURE_DECISIONS.md`).

---

## 10. الحكم النهائي

> **لا. الحافة الخارجية ليست محمية الآن.**
>
> لا يوجد CDN ولا WAF ولا امتصاص DDoS ولا TLS في طبقة الوكيل المشحونة، والمنصة لا ترى إلا ما يصل إلى عملية Node. الحماية القائمة حقيقية لكنها **داخل التطبيق وبعد وصول الهجوم**، وهي لا تصمد أمام هجوم حجمي.
>
> المسار الموصى به يغلق الفجوات G1–G7 على مراحل، بتكلفة ثابتة ≈ $2,400/سنة، ودون منح WCDC أي صلاحية تغيير خارجية.
>
> **نقطة التوقف:** بانتظار قرار GM بشأن المزود والتكلفة وأسلوب إغلاق الأصل. لا يبدأ أي تنفيذ خارجي قبل ذلك.

---

## 11. الملفات المرفقة بهذا التقييم

| الملف | الغرض | مُفعَّل؟ |
| --- | --- | --- |
| `docs/EDGE-01_EXTERNAL_EDGE_PROTECTION.md` | هذا التقرير (الجرد، المقارنة، التصميم، الخطة) | — |
| `deploy/edge/nginx-edge.conf.example` | nginx خلف Cloudflare: TLS، HSTS، CSP، `real_ip` من نطاقات CF فقط، XFF بقفزة واحدة | **لا** |
| `deploy/edge/sync-cloudflare-ranges.sh` | جلب قوائم Cloudflare الرسمية والتحقق منها وكشف الانحراف (قراءة فقط) | **لا** — لكنه **شُغِّل** للتحقق: 15 IPv4 + 7 IPv6 بتاريخ 2026-11-20 |
| `deploy/edge/README.md` | شروط التفعيل والتحذيرات | — |
| `scripts/edge/verify-edge.mjs` | فحص قبول للحافة (TLS، HSTS، CSP، إعادة توجيه، `cf-ray`) | **لا** — اختُبر محليًا على خادم TLS ذاتي التوقيع |

**ما لم يُنفَّذ عمدًا:** لا شراء، لا حساب مزوّد، لا تغيير DNS/Nameservers، لا شهادة حقيقية،
لا نشر قواعد WAF، لا اختبار DDoS أو ضغط، لا migration/seed، لا دمج في `master`.
