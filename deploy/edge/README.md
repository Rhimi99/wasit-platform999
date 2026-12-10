# `deploy/edge` — ملفات تصميم الحافة (غير مُفعَّلة)

هذه الملفات جزء من **EDGE-01** (تقييم وتصميم فقط). **لا شيء منها مُفعَّل**، ولا يُنسخ إلى
إعداد إنتاج قبل موافقة GM وتنفيذ المراحل EDGE-01B..01D.

| الملف | الغرض | الحالة |
| --- | --- | --- |
| `nginx-edge.conf.example` | nginx يخدم SPA خلف Cloudflare: TLS، HSTS، CSP، `real_ip` من نطاقات CF فقط، سلسلة XFF من قفزة واحدة | مثال — غير مُركَّب |
| `sync-cloudflare-ranges.sh` | توليد قائمة نطاقات Cloudflare الرسمية والتحقق منها ومقارنتها بالمُثبَّت | قراءة فقط افتراضيًا |
| `../../scripts/edge/verify-edge.mjs` | فحص قبول للحافة (ترويسات، TLS، وجود `cf-ray`) — بلا حمل | قراءة فقط |

## قبل أي تفعيل

1. `TRUSTED_PROXY_CIDRS` يجب أن يحتوي **شبكة nginx فقط**، و`TRUSTED_PROXY_HOPS=1`.
   إدراج نطاقات Cloudflare هناك يفتح تزوير `X-Forwarded-For` (انظر
   `docs/commercial-release/04-DEPLOYMENT-GUIDE.md` §Trusted client IP).
2. ترويسة CSP تُشغَّل أولًا في وضع `Content-Security-Policy-Report-Only` لمدة أسبوع.
3. `Strict-Transport-Security` تُضاف بـ`max-age=300` ثم تُرفع تدريجيًا؛ لا `preload`
   قبل التأكد من كل النطاقات الفرعية.
4. الأصل لا يُنشر في DNS، والمنفذ 443 مقفل على كل ما ليس نطاقات Cloudflare.
