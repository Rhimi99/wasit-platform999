# EDGE-02 — الثقة بالبروكسي ومختبر Cloudflare المحلي

الحالة: **منفَّذ ومتحقَّق — بانتظار المراجعة والدمج**
الفرع: `fix/wcdc-edge-02-trusted-proxy-lab` (من `ad2cc00`)
مرجع التصميم: `docs/EDGE-01_EXTERNAL_EDGE_PROTECTION.md` على الفرع `docs/wcdc-edge-01-assessment` (لم يُدمج).

---

## 1. المشكلة (G4)

عند وضع nginx/CDN أمام WASIT، كانت كل الطلبات تُنسَب إلى عنوان nginx نفسه:

- حدود المعدل لكل عنوان تتحوّل إلى **دلو واحد مشترك** لكل الزوار.
- أحداث WCDC وحظر العناوين تُسجَّل على **عنوان البروكسي**، فحظر «مهاجم» يعني حجب المنصة كلها.
- سجلات التدقيق تحمل عنوان البروكسي لا الزائر.

السبب: `resolveClientIp` يقرأ سلسلة `X-Forwarded-For`، لكن nginx كان يكتب
`$proxy_add_x_forwarded_for` (يُبقي ما أرسله العميل ويضيف عليه)، ولا توجد قائمة
بروكسيات موثوقة، فإما لا تُقرأ السلسلة أبداً أو تُقرأ سلسلة يستطيع العميل تزوير بادئتها.

## 2. ما تغيّر

### 2.1 طبقة التطبيق — `packages/server/src/lib/net/client-ip.ts`

- تُقرأ السلسلة **فقط** إذا كان العنوان المتصل (peer) داخل `TRUSTED_PROXY_CIDRS`؛
  وإلا يُستخدم عنوان المقبس ولا يُقرأ أي ترويسة.
- عدد القفزات من `TRUSTED_PROXY_HOPS` (من اليمين)، وما دون ذلك يُرفض (fail-closed → `unknown`).
- **`CF-Connecting-IP` لا يُقرأ في هذه الطبقة إطلاقاً**: الـAPI لا يتحدث إلى Cloudflare،
  بل إلى nginx. قراءته هنا تسمح لأي عميل يصل إلى منفذ الـAPI بتزوير عنوانه.
- عدّادات تشخيص جديدة تُعرض على `GET /api/health/channels` ضمن `clientIp`:
  `forwardedSeen` / `forwardedIgnored` / `chainRejected` / `mode` / `hops` / `trustedProxies`.
  الغرض: كشف **سوء الضبط الصامت** (نسيان `TRUSTED_PROXY_HOPS` ⇒ دلو مشترك) قبل أن يتحول إلى حادث.

### 2.2 الاحتواء — `packages/server/src/lib/wcdc/address-guard.ts`

`assertAddressCanBeContained` يرفض (409) أي عنوان هو **بروكسي معلن** في القائمة،
لأن عنوانه يمثل كل الزوار خلفه. القائمة هي التصريح الصريح فقط — لا `127.0.0.1`
ولا النطاقات الخاصة ضمناً.

### 2.3 الحافة — `deploy/nginx.conf` + `deploy/nginx/wasit-real-ip.conf`

- `X-Forwarded-For` يُكتب بـ`$remote_addr` بدل `$proxy_add_x_forwarded_for`: سلسلة من
  عنصر واحد مؤلّف من nginx، فلا تنجو بادئة مزوّرة.
- ملف `real-ip.conf` يُضمَّن دائماً، ويُشحن **فارغاً**: بلا `set_real_ip_from` لا ثقة ضمنية.
- `deploy/nginx/wasit-real-ip.cloudflare.conf.example`: نطاقات Cloudflare الحالية (22 سطراً)
  تُركَّب فوق الملف الفارغ عند جعل Cloudflare المدخل الوحيد.

### 2.4 الحاويات — `docker-compose.yml` + `Dockerfile.web`

- شبكة `edge` بعنوان ثابت لـ`web` (`172.28.0.10/24`)، و`TRUSTED_PROXY_CIDRS=172.28.0.10/32`
  (عنوان واحد، لا الشبكة كاملة: حاوية مجاورة لا يجب أن تستطيع تزوير عميل).
- `TRUSTED_PROXY_HOPS=1` و`TRUSTED_PROXY_CIDRS` قابلان للتجاوز من البيئة.

## 3. الاختبارات

### 3.1 `packages/server/tests/edge-trusted-proxy.test.ts` — 25/25

| المحور | ما يُثبته |
| --- | --- |
| `clientIpDiagnostics` | العدّادات تتحرك فقط عند وصول ترويسات، و`mode` يتبع `HOPS` |
| `isConfiguredTrustedProxy` | يعتمد القائمة المعلنة فقط؛ فارغة ⇒ false |
| `resolveClientIp` | سلسلة موثوقة تُقرأ من اليمين، وسلسلة من peer غير موثوق تُتجاهل |
| `CF-Connecting-IP` | لا يُقرأ حتى لو كان peer موثوقاً |
| حدود المعدل | زائرَان خلف بروكسي واحد ⇒ دلوان مستقلان؛ عميل مباشر لا يناور بترويسة |
| WCDC | يُسجّل عنوان الزائر لا البروكسي |
| الاحتواء | رفض استهداف البروكسي (409) وقبول استهداف الزائر |
| nginx | `X-Forwarded-For $remote_addr`، ولا `$proxy_add_x_forwarded_for` فعّال، و`include` موجود |
| webhook | التوقيع ما زال يُتحقق منه (401/403)، لا 200 |

### 3.2 مختبر الحافة — `scripts/edge/lab` — 13/13

nginx 1.26 حقيقي + API حقيقي + PostgreSQL حقيقي على loopback، مع محاكٍ يقلّد
سلوك Cloudflare الموثّق (CF-Connecting-IP، إضافة XFF، CF-Ray، TLS، وشهادة عميل للأصل).

| # | ما أُثبت |
| --- | --- |
| L1 | عنوان الزائر يصل إلى الـAPI عبر السلسلة |
| L2 | بادئة `X-Forwarded-For` المزوّرة تُسقط |
| L3 | `CF-Connecting-IP` المزوّرة من العميل لا تنجو |
| L4 | `CF-Connecting-IP` من peer غير مصرَّح به تُتجاهل في nginx |
| L5 | زائرَان خلف نفس البروكسي ⇒ دلوان (A: 200×5 ثم 429، B: 200) |
| L6 | حظر عميل ⇒ 403 له و200 لغيره |
| L7 | طلب مباشر إلى الـAPI ⇒ السلسلة تُتجاهل |
| L8 | SQLi يوقفه الوافد الواقي (403) |
| L9 | بحث شرعي يمر (200) |
| L10 | webhook بلا توقيع ⇒ 401 |
| L11 | TLS 1.0/1.1 مرفوض، وطلب بلا شهادة عميل مرفوض |
| L12 | مسار الوسائط وCORS preflight يعملان عبر الحافة |
| L13 | قائمة فارغة ⇒ لا ثقة: العنوان = عنوان nginx |

التشغيل: `DATABASE_URL=<قاعدة تُرمى> scripts/edge/lab/run-lab.sh`.

## 3.3 مخرجات المراجعة الأمنية (REVIEW-01)

ثلاثة عيوب وُجدت في المراجعة المستقلة وأُصلحت على الفرع نفسه:

| # | العيب | الأثر | الإصلاح |
| --- | --- | --- | --- |
| R1 | `isIpLiteral` كان فحصاً حرفياً (regex) لا تحليلاً فعلياً: `:::::` و`1:2:3:4:5:6:7:8:9` تُقبل كعناوين | سلسلة مشوّهة تُقبل جزئياً بدل أن تُرفض، ويصبح النص الحر مفتاح دلو لمعدّل الطلبات وقيمة في التدقيق | `isIpLiteral` صار يستخدم `toAddress` (نفس محلّل الـCIDR)، و`canonicalIp` يعيد `null` لأي نص ليس عنواناً (fail-closed) |
| R2 | لا تطبيع لعناوين IPv6: `2001:DB8::1` و`2001:0db8:0000::1` مفتاحان مختلفان | نفس الزائر يظهر كيانين في حدود المعدل والتدقيق عند اختلاف الصياغة | `canonicalIp` يُصدر صيغة RFC 5952 (أحرف صغيرة، بلا أصفار بادئة، ضغط أطول سلسلة أصفار) |
| R3 | `/api/health/channels` عام ويكشف `hops` و`trustedProxies` وعدّادات تراكمية | وصف بنية الشبكة وحجم الحركة لغير المخوّلين | الحمولة العامة صارت `{mode, forwardedHeadersSeen, forwardedHeadersIgnored, chainRejected}` (قيم منطقية)، والتفصيل الكامل انتقل إلى `GET /api/admin/observability/client-ip` (`admin:system`) |

اختبارات الانحدار: 21–25 في `tests/edge-trusted-proxy.test.ts` (رفض السلاسل المشوّهة، مفتاح واحد لكل IPv6، السلسلة الأطول من عدد القفزات، حمولة عامة بلا بنية، endpoint إداري 401/200).

**فجوة متبقية (معلنة)**: المسار متعدد الوكلاء (قفزتان) مُثبت على مستوى دالة الحل (اختبار 23) لا في المختبر، لأن طوبولوجيا الإنتاج المنشورة قفزة واحدة، والسلسلة ذات القفزتين تتطلب `$proxy_add_x_forwarded_for` الذي لا نشحنه.

## 4. حدود الإثبات

- **لا شيء هنا يُثبت سلوك Cloudflare الحقيقي**: المحاكي يقلّد السلوك الموثّق فقط،
  والوافد الواقي في المختبر سطران وليس WAF الخاص بهم. إثبات Cloudflare يحتاج نطاقاً
  حقيقياً (قرار منفصل في EDGE-01 §9).
- المختبر على loopback فقط، ولا يغطي: أي بي، حجب DDoS، حدود الحافة، أو تسريب DNS.
- اختبارات الجلسات/CSRF/CSP عبر الحافة تعتمد على اختباراتها القائمة؛ لم تُعَد هنا.

## 5. حالة المجموعة الكاملة

`npx tsc --noEmit` = 0 أخطاء. `vitest run` = **215/215 ملفاً · 2968 ناجحة · 1 متخطاة · 0 فاشلة · exit 0**.

- المتخطاة واحدة في `tests/unit/voice-pack.test.ts`: زوج اختبارين متكاملين (`skipIf` متعاكسان) — يُتخطى أحدهما دائماً بحكم التصميم، لا علاقة له بهذا التغيير.
- في التشغيل الأول فشلت 4 اختبارات في `ai-video-agent` / `agent-video-download` بسبب **غياب `ffprobe`** في الحاوية (بوابة الجودة ترفض التصديق على ملف لم تُتحقّق منه، فيصبح `renders=false` ثم 409). بعد تثبيت حزمة `ffmpeg` النظامية (التي تحمل `ffprobe`) نجحت الاثنتا عشرة كلها، ثم أُعيدت المجموعة كاملة فخرجت نظيفة. أي: العطل بيئي لا برمجي، ولا علاقة له بملفات EDGE-02.

## 6. ملفات التغيير

```
packages/server/src/lib/net/client-ip.ts            عدّادات تشخيص + مساعد البروكسي المعلن
packages/server/src/lib/wcdc/address-guard.ts       رفض احتواء البروكسي
packages/server/src/modules/health/routes.ts        إظهار clientIp
packages/server/tests/edge-trusted-proxy.test.ts    20 اختباراً
deploy/nginx.conf                                   XFF = $remote_addr + include
deploy/nginx/wasit-real-ip.conf                     فارغ افتراضياً
deploy/nginx/wasit-real-ip.cloudflare.conf.example  نطاقات Cloudflare
Dockerfile.web                                      نسخ الملف إلى الصورة
docker-compose.yml                                  شبكة edge + allowlist
scripts/edge/lab/*                                  المختبر (nginx + محاكي + سيناريوهات)
```

## 7. قرارات مطلوبة (لم تُتخذ)

1. **تفعيل Cloudflare فعلياً** على نطاق حقيقي: يحتاج حساباً ونطاقاً وDNS — قرار مالك.
2. **`real_ip_recursive`**: مضبوط `on`؛ مع CF-Connecting-IP (قيمة واحدة) لا فرق،
   ويصبح مهماً إن أضيف بروكسي داخلي لاحقاً.
3. **حدود المعدل بعد الحافة**: هل تبقى على الـAPI أم تنتقل جزئياً إلى الحافة؟
   (مؤجّل حتى وجود قياسات حقيقية.)
