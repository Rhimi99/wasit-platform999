# 06 — الدمج دون فقدان العمل غير الملتزم

**الواقع:** الفرع يحمل 49 تغييراً غير ملتزم، منها ملفات تحتاجها P1a. القاعدة: **لا نستخدم `git checkout` / `git stash` / إعادة كتابة ملف كامل** — أي منها قد يمحو عملاً قائماً.

---

## 1. جرد الملفات المتداخلة

| الملف | تعديل قائم | يحتاجه P1a؟ | الإجراء |
| --- | --- | --- | --- |
| `packages/server/src/lib/env.ts` | +10 أسطر (P2 heartbeat + redaction) | ✅ نعم (رايات) | **إضافة فقط** عند مرساة محددة |
| `packages/server/.env.example` | +10 أسطر (P2 heartbeat) | ✅ نعم (توثيق الرايات) | **إضافة في نهاية الملف** |
| `AGENTS.md` | +18 سطراً (قسم P2) | ⚠️ اختياري | **مؤجل** — P1a يكتب `docs/AI_HUB_P1A.md` |
| `packages/server/src/lib/scheduler.ts` | +8/−1 (P2 heartbeat) | ❌ لا (P1a) | **لا يُلمس** |
| `packages/server/src/index.ts` | معدّل | ❌ لا | لا يُلمس |
| `packages/server/src/modules/ai/agent-scope.ts` | معدّل | ❌ لا | لا يُلمس |
| `packages/server/src/modules/ai/agent-implementations.ts` | معدّل | ❌ لا | لا يُلمس |
| `packages/shared/src/errors/api-error.ts` | +5 (P2) | ❌ لا | لا يُلمس |

**النتيجة:** P1a يلامس **ملفين** فقط من القائمة المتسخة، وكلاهما بإضافة في موقع منفصل عن تعديل P2.

---

## 2. التقاط خط الأساس (قبل أي تعديل)

```bash
cd /workspace/project/wasit-platform999
BASE=/workspace/audit/WASIT-AI-HUB-FINAL-OWNER-SIGNOFF/baseline
mkdir -p "$BASE"

# 1) نسخ الملفات كما هي (مرجع الاستعادة — لا git)
cp packages/server/src/lib/env.ts           "$BASE/env.ts.pre"
cp packages/server/.env.example             "$BASE/env.example.pre"
cp packages/server/src/lib/scheduler.ts     "$BASE/scheduler.ts.pre"

# 2) بصمات
sha256sum packages/server/src/lib/env.ts packages/server/.env.example \
  > "$BASE/pre.sha256"

# 3) patch خط الأساس
git diff -- packages/server/src/lib/env.ts    > "$BASE/env.ts.patch"
git diff -- packages/server/.env.example      > "$BASE/env.example.patch"

# 4) الأسطر المضافة مسبقاً (للفحص الحرفي)
git diff -U0 -- packages/server/src/lib/env.ts \
  | grep '^+' | grep -v '^+++' | sed 's/^+//' > "$BASE/env.additions.txt"
git diff -U0 -- packages/server/.env.example \
  | grep '^+' | grep -v '^+++' | sed 's/^+//' > "$BASE/env-example.additions.txt"

# 5) لقطة الحالة
git status --porcelain > "$BASE/status.pre"
```

---

## 3. نقاط الإدراج (مراسٍ دقيقة)

### 3.1 `lib/env.ts`

| البند | القيمة |
| --- | --- |
| المرساة | السطر `AGENT_VIDEO_DRAFT_RETENTION_DAYS: z.coerce.number().int().positive().default(30),` |
| الإدراج | **بعده** وقبل `});` (نهاية `z.object`) |
| المسافة عن تعديل P2 | ~75 سطراً ← hunk منفصل |
| المحتوى | مفاتيح `AI_HUB_*` فقط |

### 3.2 `.env.example`

| البند | القيمة |
| --- | --- |
| المرساة | نهاية الملف (`AI_ESCALATION_MAX_CASES=200`) |
| الإدراج | كتلة `# AI HUB (P1a)` في النهاية |
| المسافة عن تعديل P2 | ~90 سطراً |

### 3.3 ما يُمنع

- إعادة كتابة الملف كاملاً (حتى لو بدا «أنظف»).
- تشغيل مُنسّق على مستوى المستودع (قد يعيد تنسيق أسطر P2 فيضيع attributions).
- تعديل أي سطر من أسطر P2.
- لمس `scheduler.ts` في P1a.

---

## 4. التحقق بعد التعديل

### 4.1 فحص حرفي لكل سطر P2

السكربت: `tools/verify-baseline.sh` (مرفق في هذا المجلد)

```bash
/workspace/audit/WASIT-AI-HUB-FINAL-OWNER-SIGNOFF/tools/verify-baseline.sh \
  packages/server/src/lib/env.ts \
  /workspace/audit/WASIT-AI-HUB-FINAL-OWNER-SIGNOFF/baseline/env.additions.txt
```

النتيجة المطلوبة: `OK: all N baseline lines present`.

### 4.2 فحص أن patch P2 لا يزال مطبَّقاً

```bash
git apply --reverse --check \
  /workspace/audit/WASIT-AI-HUB-FINAL-OWNER-SIGNOFF/baseline/env.ts.patch
echo "exit=$?"   # 0 = تعديل P2 ما زال موجوداً كما هو
```

### 4.3 فحص أن التغيير الجديد إضافي فقط

```bash
git diff --stat -- packages/server/src/lib/env.ts
# يجب: عدد الأسطر المضافة = 10 (P2) + N (P1a)، والحذف = 0
git diff --numstat -- packages/server/src/lib/env.ts
```

### 4.4 فحص الحالة العامة

```bash
git status --porcelain | wc -l          # يزيد فقط بالملفات الجديدة المقصودة
diff <(git status --porcelain | grep -v '^??') \
     <(grep -v '^??' "$BASE/status.pre")  # يجب أن يكون فارغاً (لا ملف متعقّب جديد)
```

---

## 5. الاستعادة عند الفشل

| الحالة | الإجراء |
| --- | --- |
| فشل أي فحص | **توقف فوري** |
| استعادة | `cp "$BASE/env.ts.pre" packages/server/src/lib/env.ts` (من النسخة، **لا** من git) |
| ثم | إعادة المحاولة بمرساة أضيق، أو إبلاغ المالك |
| ممنوع | `git checkout -- file` · `git restore file` · `git stash` |

---

## 6. استراتيجيات الـcommit (تتطلب الفئة F)

| الخيار | الوصف | المزايا | العيوب |
| --- | --- | --- | --- |
| **1 (موصى)** | commit لعمل P2 أولاً، ثم P1a | diff نظيف، مراجعة سهلة، rollback مستقل | يحتاج إذن commit مبكراً |
| 2 | commit واحد مختلط | لا يحتاج ترتيباً | رسالة معقدة، مراجعة أصعب |
| 3 | لا commit | يحفظ الحالة | تزداد المخاطرة مع كل تعديل |

**التوصية:** الخيار 1. وإن رفضت، الخيار 3 حتى نهاية P1a ثم commit واحد بإذن.

---

## 7. خطة P1b/P1c لاحقاً

`lib/scheduler.ts` سيتداخل عند P1b/P1c. نفس الإجراء يُطبَّق مع مرساة منفصلة:

| المرحلة | ما يُضاف | المرساة |
| --- | --- | --- |
| P1b | استدعاء watchdog | نهاية `startScheduler` (كتلة مستقلة) |
| P1c | مهمة الأرشفة/التنقية | كتلة `setInterval` جديدة بعد كتلة التنبيهات |

**لا استيراد في كتلة الاستيرادات القائمة** إن كان سيلامس سطر P2 — استخدم استيراداً ديناميكياً داخل الدالة أو أضف السطر في موضع منفصل، ثم تحقّق بنفس السكربت.
