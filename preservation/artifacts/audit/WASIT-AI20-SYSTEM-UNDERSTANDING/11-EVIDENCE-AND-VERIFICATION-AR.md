# WASIT — الأدلة والتحقق
### EVIDENCE & VERIFICATION

> كل استنتاج في هذا التقرير له مرجع. هذا الملف يجمعه، ويعلن ما لم يُتحقَّق منه.

---

## 1. حالة المستودع: قبل وبعد (متطابقة)

| البند | قبل الدراسة | بعد الدراسة |
| --- | --- | --- |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` | **مطابق** |
| HEAD | `dbe4ac8` | **مطابق** |
| staged / modified / untracked | 0 / 13 / 18 | **0 / 13 / 18** |
| `sha256(git status --porcelain)` | `7da931890ccc0830feba3c8b74b6a45880d4ee405714c7f13c0f27e722293b31` | **نفس البصمة** |

**ملاحظة أمانة:** المستودع **ليس نظيفاً** — فيه 13 ملفاً معدّلاً و18 غير متتبّع من عمل سابق (OBS-01). لم ألمسها ولم أنظّفها.

**كل مخرجات هذه الدراسة** تحت `/workspace/audit/WASIT-AI20-SYSTEM-UNDERSTANDING/` — خارج المستودع.

---

## 2. منهج الاستخراج

| الخطوة | الأداة/الأمر |
| --- | --- |
| قراءة الكتالوج | `sed`/`grep` على `catalogue.ts` |
| عدّ الوكلاء | استخراج `key:` + `tier:` + `executable:` |
| تأكيد العدد | اختبارات `r1-agent-catalogue` و`ai-reg01-agent-layer` |
| رسم المنفّذين | تقسيم `agent-implementations.ts` عند كل `exec*` |
| الجداول لكل منفّذ | `\.from\((\w+)\)` |
| استدعاء LLM | بحث `runAIFeature` داخل كل منفّذ |
| الأدوات | `tool-registry.ts` + `UNBOUND_DECLARED_TOOLS` |
| الفيديو | `lib/media/*` سطراً بسطر |
| الحوكمة | `agents.ts` (الموافقة)، `tool-gateway.ts` (الفحوص) |

**لم يُشغَّل أي اختبار** (يحتاج قاعدة بيانات وبيئة كاملة) — الاختبارات **قُرئت** كأدلة، لا نُفِّذت.

---

## 3. جدول الأدلة (ادعاء ← دليل)

| # | الادعاء | الدليل |
| --- | --- | --- |
| 1 | 20 وكيلاً قابلاً للتنفيذ | `ai-reg01-agent-layer.test.ts:115` (`filter(executable).length === 20`) |
| 2 | 21 إدخالاً في الكتالوج | `r1-agent-catalogue.test.ts:20` (`agentCount() === 21`) |
| 3 | 12 وكيلاً أساسياً | `catalogue.ts:63` (`CORE_SPECIALIST_KEYS`) |
| 4 | المشرف ليس منفّذاً | `catalogue.ts:1134` + `executable: false` |
| 5 | Copilot خارج العدّ | `catalogue.ts:120` + `agentCount()` سطر 1201 |
| 6 | 20 أداة قراءة مسجّلة | `ai-gateway-enforcement-01.test.ts:163` |
| 7 | 13 أداة UNBOUND | `tool-registry.ts` — `UNBOUND_DECLARED_TOOLS` |
| 8 | كل الأدوات `read` | `tool-registry.ts:32` (`ToolEffect = 'read'`) |
| 9 | 9 وكلاء بموافقة بشرية | `requiresHumanApproval: true` في الكتالوج |
| 10 | بوابة واحدة بـ9 فحوص | `tool-gateway.ts:266` (`invokeTool`) |
| 11 | الموافقة تحوّل الحالة | `agents.ts:468-469` |
| 12 | لا استدعاء بين وكلاء | لا مرجع لأي `createAgentTask` داخل منفّذ |
| 13 | Copilot إداري | `admin/ai-routes.ts:369` (`route('/copilot', …)`) |
| 14 | أقصى 6 خطوات | `copilot/planner.ts` (`MAX_COPILOT_STEPS = 6`) |
| 15 | تبعيات حقيقية | `copilot/planner.ts` (`DEPENDENCY_RULES`) |
| 16 | المشرف لا يمنح صلاحية | `supervisor.ts` — capabilities: observe/contain/escalate فقط |
| 17 | الفيديو ينتج MP4 | `marketing-video.ts:393` (`produceMarketingVideo`) |
| 18 | الفيديو بلا صور | لا مرجع `image` في `marketing-video.ts` |
| 19 | الفيديو بتدرّجات | `marketing-video.ts:369` (`gradients=…`) |
| 20 | 4 أصوات مرخّصة | `tts.ts:80-115` (MIT, commercialUse: true) |
| 21 | `ar-TN` مرفوض | `tts.ts` — `VOICE_GAPS` |
| 22 | موسيقى داخلية | `music.ts:1-10` (مذبذبات، بلا عينات) |
| 23 | بوابة جودة ~18 فحصاً | `video-quality.ts:283-440` |
| 24 | 35–120 ثانية | `shared/constants/media.ts:15` |
| 25 | وكيل التطوير لا يقرأ الكود | `tool-registry.ts:197` (`development.read_platform` = عدّادات) |
| 26 | `likelyFiles` قوالب | `diagnostics.ts:451` (`SPEC_BY_FAMILY`) |
| 27 | أفعال التعديل بلا منفّذ | `SENSITIVE_ACTIONS` + `UNBOUND_DECLARED_TOOLS` |
| 28 | 18 منفّذاً يستخدم LLM | بحث `runAIFeature` في كل منفّذ |
| 29 | sales/support بلا LLM | نفس البحث: لا `runAIFeature` |
| 30 | GM يفصل التوليدي عن الحتمي | `admin/gm/types.ts:89-97` |

---

## 4. الاختبارات التي تثبت السلوك (مقروءة، لا منفَّذة)

| المجال | الملف |
| --- | --- |
| بنية الوكلاء والعدد | `r1-agent-catalogue.test.ts`, `unit/ai-reg01-agent-layer.test.ts` |
| نطاق البيانات (A2) | `a2-agent-scope.test.ts`, `agent-scope-contract.test.ts`, `agent-scope-enforcement.test.ts` |
| البوابة ومنع المسار الثاني | `ai-gateway-enforcement-01.test.ts` |
| مفتاح الإيقاف | `a1-kill-switch.test.ts`, `a1-kill-switch-unit.test.ts` |
| الميزانية | `afc10-ai-spend.test.ts`, `ai-rate-limit-01.test.ts` |
| الفيديو | `ai-video-agent.test.ts`, `marketing-video.test.ts`, `video-requirements.test.ts`, `agent-video-download.test.ts`, `agent-video-retention.test.ts`, `media-toolchain.test.ts` |
| النزاعات | `afc08-dispute-assistant-automation.test.ts` |
| Copilot | `ai-arch-align-copilot.test.ts` |
| الإعلانات | `phase15-ads-ai.test.ts` |
| الوكلاء المتخصصون | `phase14-agents.test.ts` |

---

## 5. ما لم أتحقق منه (صراحة)

| # | غير متحقَّق | السبب | كيف يُتحقق |
| --- | --- | --- | --- |
| U-01 | أن الوكيل يعطي نتائج **صحيحة** على بيانات إنتاج حقيقية | لم أشغّل الخادم ولا القاعدة | تشغيل E2E على `wasit_dev` |
| U-02 | جودة صياغة LLM فعلياً | لا مزوّد مُهيّأ في هذه البيئة | تشغيل بمفتاح مزوّد |
| U-03 | إنتاج فيديو فعلي في هذه الحاوية | **نماذج الأصوات غير منزّلة** (`scripts/install-tts.sh` لم يُشغَّل) | تشغيل السكربت ثم إعادة المحاولة |
| U-04 | زمن الاستجابة الفعلي | لا قياس أداء | قياس على بيئة staging |
| U-05 | أن Copilot يخطّط بجودة عالية | يعتمد على LLM اختياري + قواعد | اختبار سيناريوهات |
| U-06 | سلوك الوكلاء تحت حمل متزامن | لم يُختبر | اختبار حمل |
| U-07 | دقة `likelyFiles` في وكيل التطوير | قوالب ثابتة، لا يمكن قياس «دقة» بلا قراءة كود | بعد إضافة القراءة |

**ملاحظة:** U-03 مهمة: الكود مكتمل لكن البيئة تحتاج خطوة تنزيل. أي تقرير يقول «الفيديو يعمل الآن» في هذه الحاوية سيكون **غير دقيق**.

---

## 6. تعارضات موثّقة (لا أُخفيت)

| # | التعارض | المرجع |
| --- | --- | --- |
| C-01 | «21 agents» مقابل «agent #20» للمشرف | رأس `catalogue.ts` |
| C-02 | وصف الفيديو «human-gated production» مقابل منفّذ ينتج | `catalogue.ts` (marketing-video) |
| C-03 | أدوات فيديو معلنة غير موجودة في السجل | `tool-registry.ts` |
| C-04 | «20 أداة» مقابل 13 معلنة غير مربوطة | `tool-registry.ts` |

---

## 7. بصمات المخرجات

| الملف | الحجم (بايت) | SHA-256 (16) |
| --- | --- | --- |
| `01-EXECUTIVE-OVERVIEW-AR.md` | 9,384 | `d1ea90490cea682b` |
| `02-OFFICIAL-AI20-INVENTORY-AR.md` | 11,364 | `a74e64ab8c34686c` |
| `03-AGENT-BY-AGENT-EXPLANATION-AR.md` | 29,338 | `3a936998f9941f6a` |
| `04-AGENT-WORKFLOWS-AR.md` | 8,974 | `f950a96f47287fdf` |
| `05-AGENT-COLLABORATION-AR.md` | 8,771 | `8b207616528208de` |
| `06-MARKETING-VIDEO-AGENT-AR.md` | 10,850 | `3321a2b9a77d0435` |
| `07-SOFTWARE-DEVELOPMENT-AGENT-AR.md` | 8,397 | `5e2ceadf35217943` |
| `08-COPILOT-SUPERVISOR-GM-AR.md` | 8,998 | `7ad4a62f5ef56d7f` |
| `09-COMMERCIAL-VALUE-AR.md` | 9,072 | `548752eaaab99450` |
| `10-GAPS-AND-RECOMMENDATIONS-AR.md` | 8,412 | `3e72d02d36d6ddc3` |
| `11-EVIDENCE-AND-VERIFICATION-AR.md` | — | (بصمة ذاتية غير قابلة للاحتساب بعد إضافة الجدول) |
| `12-OWNER-EXECUTIVE-GUIDE-AR.md` | 11,145 | `d71c47fb7c7405ca` |

**تحقق الاتساق الآلي:** الأسماء الرسمية العشرون موجودة كلها في `02` و`03` (20/20)، ولا يوجد أي اسم وكيل مخترع أو مكرر في أي ملف.

---

## 7.1 أوامر التحقق المنفّذة

```bash
# 1. عدّ الوكلاء وتصنيفهم
grep -n "key: '" packages/server/src/modules/ai/catalogue.ts
# 2. تأكيد العدد من الاختبارات
grep -n "toBe(21)\|toHaveLength(20)" packages/server/tests/**/*.test.ts
# 3. المنفّذون
grep -n "^async function exec" packages/server/src/modules/ai/agent-implementations.ts
# 4. الأدوات غير المربوطة
sed -n '/UNBOUND_DECLARED_TOOLS/,/^];/p' packages/server/src/lib/ai/tool-registry.ts
# 5. حالة Git قبل/بعد
git status --porcelain | sha256sum
```

---

## 8. إقرار

- لم يُعدَّل أي ملف داخل `/workspace/project/wasit-platform999`.
- لم تُشغَّل خدمة، ولا قاعدة بيانات، ولا migration، ولا seed.
- لم يُنشأ commit/push/merge.
- لم تُمنح أي صلاحية.
- لم تُنفَّذ أي توصية من هذا التقرير.
