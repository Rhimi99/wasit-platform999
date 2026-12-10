# 06 — تصميم تكامل LLM

**القيد الحاكم:** P1 **لا يفعّل مزوّداً**. يبني المنفذ (Port) فقط، ويترك التوصيل لـP4 بعد D1.

---

## 1. ما هو موجود اليوم (لا يُعاد بناؤه)

| المكوّن | الملف | الدور |
| --- | --- | --- |
| واجهة المزوّد | `lib/ai/provider.ts` | `local-heuristic` · `noop` · OpenAI · Anthropic |
| إعداد المزوّد من DB | `lib/ai/provider-config.ts` | اختيار + أسرار مشفّرة + `last_test_status` |
| تشغيل ميزة | `lib/ai/runtime.ts` | ميزانية → استدعاء → تكلفة → `ai_requests` |
| الصياغة الآمنة | `lib/ai/llm/{contract,service,sanitize,grounding,schema}.ts` | عقود مغلقة + سياج غير الموثوق + تحقق |
| العقود | `contract.ts` | `AGENT_GENERATIVE_CAPABILITY` (3 وكلاء فقط) |

**الواقع:** `AI_PROVIDER=none` افتراضياً؛ في الـDemo `local-heuristic` فقط؛ لا مفتاح لأي مزوّد خارجي.

---

## 2. المبدأ: طبقتان منفصلتان

```
┌─────────────────────────────────────────────┐
│ ① Interpreter  (نص → نية/حقول)              │  ← جديد في P4
│    ConversationInterpreter                  │
├─────────────────────────────────────────────┤
│ ② Responder    (نتيجة → صياغة بشرية)        │  ← موجود جزئياً
│    runLlmDraft / runAIFeatureStructured     │
└─────────────────────────────────────────────┘
```

| الطبقة | متى | من يستهلكها |
| --- | --- | --- |
| Interpreter | رسالة مستخدم قبل إنشاء مهمة | Conversation API |
| Responder | بعد نتيجة المهمة | الوكيل (3 وكلاء حالياً) |

**P1:** يبني **العقد** فقط لكلتيهما، مع تنفيذ حتمي (deterministic) للـInterpreter.
**P4:** يصل Interpreter بمزوّد حقيقي.

---

## 3. عقد الـInterpreter

```ts
export interface ConversationInterpreter {
  interpret(input: InterpretInput): Promise<InterpretResult>;
}

interface InterpretInput {
  agentKey: string;
  text: string;                       // ≤ 8000 حرف
  locale: 'ar' | 'fr' | 'en' | 'zh';
  knownContext: Record<string, unknown>;  // حقائق من DB (منتقاة)
  allowedTaskTypes: readonly string[];    // من الكتالوج
  allowedFields: readonly string[];       // مخطط الوكيل
}

interface InterpretResult {
  outcome: 'TASK' | 'CLARIFY' | 'REFUSE';
  taskType?: string;                  // من allowedTaskTypes فقط
  input?: Record<string, unknown>;    // مطابق للمخطط
  missing?: string[];                 // أسئلة مطلوبة
  reason?: string;                    // للرفض/التوضيح
  confidence: number;                 // 0..1
  source: 'DETERMINISTIC' | 'LLM';
}
```

### 3.1 القواعد الصارمة

| # | القاعدة |
| --- | --- |
| I1 | `taskType` يجب أن يكون في `allowedTaskTypes` — وإلا `REFUSE` |
| I2 | `input` يُتحقق بـZod ضد مخطط الوكيل — وإلا `CLARIFY` |
| I3 | أي حقل غير مذكور ولا مشتق من `knownContext` = `missing`، **لا تخمين** |
| I4 | `confidence < threshold` → `CLARIFY` لا تنفيذ |
| I5 | النص يُمرَّر مُسيَّجاً (`fenceUntrusted`)؛ لا يُدمج مع تعليمات النظام |
| I6 | لا حقل يُقبل من المستخدم يغيّر الهوية/المالك/السقف |
| I7 | `source=LLM` يعني أن النتيجة قد تُرفض إن فشل التحقق |

### 3.2 التنفيذ الحتمي في P1

| المدخل | النتيجة |
| --- | --- |
| أي نص | `outcome: 'CLARIFY'` مع «هذه النسخة تستقبل طلبات مُهيكلة» |
| جسم يحمل `taskType` + `input` صالح | `outcome: 'TASK'` |

**لماذا؟** لأن P1 يسلّم بنية تحتية، لا فهماً لغوياً. الرسائل النصية تُحفظ وتُستأنف، لكنها لا تُنفَّذ حتى P4.

---

## 4. عقد الـResponder

| البند | التصميم |
| --- | --- |
| المدخل | `facts` مغلقة (من executor) + `agentKey` + `locale` |
| المخرج | نص + `factsUsed[]` (grounding) |
| التحقق | كل رقم/اسم في النص يجب أن يكون في `facts` — وإلا يُرفض ويُستبدل بالحتمي |
| الفشل | سقوط إلى النص الحتمي، لا خطأ للمستخدم |
| التسجيل | `model`, `tokensInput/Output`, `cost`, `fallback: true/false` |

**موجود:** `runLlmDraft` + `sanitizeFacts` + مخططات `llm/contract.ts`. **P1 لا يغيّره.**

---

## 5. الرايات (Feature Flags)

| الراية | الافتراضي | الأثر |
| --- | --- | --- |
| `AI_HUB_ENABLED` | `false` | يفتح مسارات المحادثة |
| `AI_HUB_NLU_ENABLED` | `false` | يفعّل Interpreter الحتمي المتقدم |
| `AI_HUB_LLM_INTERPRET` | `false` | يسمح لـInterpreter باستخدام مزوّد (يتطلب D1) |
| `AI_HUB_LLM_RESPOND` | يتبع `AI_PROVIDER` القائم | صياغة الردود |
| `AI_HUB_QUEUE_ENABLED` | `false` | تنفيذ غير متزامن |
| `AI_HUB_RETENTION_ENABLED` | `false` | تنقية المحادثات |

**قاعدة:** كل راية مطفأة = سلوك اليوم حرفياً. لا مزوّد يُستدعى بلا تفعيل صريح.

---

## 6. تقليل البيانات المرسلة

| ما يُرسل | ما لا يُرسل |
| --- | --- |
| آخر 20 رسالة (أو ملخص) | كل السجل |
| حقائق منتقاة (عنوان/سعر/فئة) | صفوف كاملة |
| `locale` + `agentKey` | هوية المستخدم الكاملة |
| مخطط المخرجات | أسرار النظام أو تعليمات داخلية |

**قبل أي إرسال خارجي (P4):** مراجعة قانونية لموقع البيانات (D1).

---

## 7. التكلفة والحصص

| الضابط | المصدر |
| --- | --- |
| ميزانية لكل مستخدم/فترة | `cost-control.ts` (قائم) |
| سقف لكل وكيل | `limits.maxCostUsdPerRun` (قائم) |
| حدود إنفاق عامة/مزوّد/وكيل | `spend-limits.ts` (قائم) |
| حد معدل AI | 8 فئات (قائم) |

**P1:** لا استدعاء مزوّد ← تكلفة صفر. البنية تحفظ `model='local-heuristic'` و`cost=null`.

---

## 8. الفشل

| الحالة | السلوك |
| --- | --- |
| مزوّد غير مهيأ | `source: 'DETERMINISTIC'`، لا خطأ |
| مهلة | سقوط حتمي + `fallback=true` |
| JSON غير صالح | إعادة محاولة واحدة، ثم `CLARIFY` |
| حقل خارج المخطط | `CLARIFY` (لا تنفيذ) |
| ادعاء غير مُسنَد | يُرفض ويُستبدل بالحتمي |
| تجاوز الميزانية | `REFUSE` بسبب واضح |

**قاعدة:** لا يرى المستخدم خطأ مزوّد خاماً أبداً.

---

## 9. الخصوصية والحقن

| الحماية | الآلية |
| --- | --- |
| سياج النص | `fenceUntrusted` (قائم) |
| تنظيف الحقائق | `sanitizeFacts` (قائم) |
| أسرار في النص | فلتر مفاتيح (`sk-`, `Bearer`, `password=`) قبل التخزين والإرسال |
| تعليمات داخل النص | تُعامل كبيانات؛ لا تصل كتعليمات نظام |
| سجل التدقيق | `AI.FEATURE_RUN` القائم + `source`/`fallback` |

---

## 10. ما يُبنى في P1 بالضبط

| البند | الحجم |
| --- | --- |
| `ConversationInterpreter` interface + تنفيذ حتمي | ~120 سطر |
| `InterpretResult` + Zod schemas | ~80 |
| ربط اختياري بـ`runAIFeatureStructured` (معطّل) | ~40 |
| اختبارات | ~150 |

**لا مزوّد، لا مفتاح، لا شبكة.**

---

## 11. معايير القبول

1. `AI_HUB_LLM_INTERPRET=false` → صفر استدعاء خارجي (اختبار يعطّل الشبكة).
2. `interpret` لا يعيد `taskType` خارج القائمة أبداً.
3. حقل ناقص → `CLARIFY` لا تنفيذ.
4. فشل المزوّد → نتيجة حتمية، لا 500.
5. كل استدعاء (إن فُعّل) له `cost` و`tokens` و`source`.
6. لا محتوى رسائل في السجلات.
