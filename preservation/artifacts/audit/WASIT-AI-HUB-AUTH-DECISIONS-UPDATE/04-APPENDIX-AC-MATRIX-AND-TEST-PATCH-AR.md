# 04 — ملحق: تغطية المطلوب · معايير القبول · مصفوفة الوكيل × الخطة

**الغرض:** جعل حزمة `AUTH-DECISIONS-UPDATE` مكتفية بذاتها وقابلة للتدقيق بلا الرجوع إلى تقرير سابق.

---

## 1. تغطية المطلوب العشرة

| # | المطلوب | الموضع |
| --- | --- | --- |
| 1 | تحديث السجل + AUTH-01…04 | `01 §1` |
| 2 | مصفوفة الموافقات 37 → 42 | `03 §2` |
| 3 | أثر O2 على AP2 | `03 §1` |
| 4 | تصور الاستحقاقات + حالات تحتاج قراراً | `02 §6` + `§8` + هذا الملف §3 |
| 5 | مصفوفة CUSTOMER/SELLER/SUPPLIER/ADMIN/SUPER_ADMIN | `02 §5` + `§5.1` + هذا الملف §3 |
| 6 | وضع CUSTOMER_FREE صريح | `02 §7` |
| 7 | تحديث ai-reg01 + معايير القبول | `03 §3` + هذا الملف §2 و§4 |
| 8 | تقدير P1a/P1b/P8 | `03 §5` |
| 9 | تفويض البيانات المرجعية | `03 §6` |
| 10 | O2 بلا DDL + الدليل | `02 §1` |

---

## 2. معايير قبول التفويض الثلاثي — القائمة الكاملة (1–20)

| ID | المعيار | الفحص | الملف |
| --- | --- | --- | --- |
| AC-AUTH-1 | `ai:use` وحدها لا تُظهر الوكيل ولا تسمح بفتح محادثة | A/B | `ai-hub-authz` |
| AC-AUTH-2 | تجاوز الحصة يعطي رمزاً مختلفاً عن «غير مرئي» | B | نفسه |
| AC-AUTH-3 | تعطيل الوكيل بعد الفتح → التنفيذ مرفوض | C | نفسه |
| AC-AUTH-4 | تخفيض الدور بعد الفتح → التنفيذ مرفوض | C | نفسه |
| AC-AUTH-5 | انتهاء الخطة بعد الفتح → التنفيذ مرفوض | C | نفسه |
| AC-AUTH-6 | `tenantId` من الجسم يُتجاهل ويُحسم من الجلسة | A/B | نفسه |
| AC-AUTH-7 | 3 رموز رفض مختلفة + 3 إجراءات تدقيق | A/B/C | نفسه |
| AC-AUTH-8 | لا إعادة استخدام نتيجة فحص من طلب سابق | C | نفسه |
| AC-AUTH-9 | صفر صلاحية جديدة في `shared` | — | `git diff` |
| AC-AUTH-10 | الكتالوج مفلتر ويختلف بحسب الدور/الخطة | A | `ai-reg01` |
| AC-AUTH-11 | وكيل غير موجود → 404 من الفحوص الثلاثة | A/B/C | `ai-hub-authz` |
| AC-AUTH-12 | خطأ قراءة السياسة → رفض (fail-closed) | A | نفسه |
| AC-AUTH-13 | `development-agent` غير مرئي لغير المنصة حتى لو أُدرج | A | نفسه |
| AC-AUTH-14 | تغيير `aiCosts`/`aiPerDay` لا يغيّر الاستحقاق | A | نفسه |
| AC-AUTH-15 | تغيير الخطة/الاستحقاق يسري على الفحص التالي بلا كاش | A/B/C | نفسه |
| AC-AUTH-16 | الكتالوج = استحقاق ∩ صلاحيات ∩ رؤية | A | نفسه |
| AC-AUTH-17 | «بلا اشتراك» يتبع DEC-01 حرفياً | A | نفسه |
| AC-AUTH-18 | `features.agents` غير مصفوفة → deny + تسجيل | A | نفسه |
| AC-AUTH-19 | مفتاح مجهول في الخطة → يُتجاهل + تسجيل | A | نفسه |
| AC-AUTH-20 | تغيير الاستحقاق موثّق في سجل تغيير مرجعي | — | G-02/G-03 |

---

## 3. مصفوفة الوكيل × الخطة (مقترح — كل خلية تحتاج اعتماداً)

> الرموز: ✓ مقترح للشمول · ○ يحتاج قراراً · ✗ ممنوع · ⚠ تعارض مع صلاحية قائمة
> **الجدول ليس قراراً.** كل ○/⚠ مرتبط بـDEC في §3.3.

### 3.1 الخطط التجارية

| الوكيل | CUSTOMER_FREE | SMALL_MERCHANT | COMPANY | PRO_MAX |
| --- | --- | --- | --- | --- |
| sales-agent | ✗ | ✓ | ✓ | ✓ |
| marketing-agent | ✗ | ○ (DEC-12) | ✓ | ✓ |
| ads-agent | ✗ | ⚠ (DEC-04) | ⚠ (DEC-04) | ✓ |
| product-agent | ○ (DEC-02) | ✓ | ✓ | ✓ |
| support-agent | ○ (DEC-05) | ✓ | ✓ | ✓ |
| analytics-agent | ✗ | ○ (DEC-13) | ✓ | ✓ |
| market-research-agent | ○ (DEC-02) | ○ (DEC-12) | ✓ | ✓ |
| b2b-agent | ✗ | ✓ | ✓ | ✓ |
| supplier-agent | ✗ | ✓ | ✓ | ✓ |
| merchant-agent | ✗ | ✓ | ✓ | ✓ |
| customer-intelligence-agent | ✗ | ○ (DEC-13) | ✓ | ✓ |
| operations-agent | ✗ | ✓ | ✓ | ✓ |
| marketing-video-agent | ✗ | ✗ | ○ (DEC-15) | ✓ |
| finance-agent | ✗ | ✗ | ✗ | ✗ |
| payment-settlement-agent | ✗ | ✗ | ✗ | ✗ |
| compliance-agent | ✗ | ✗ | ✗ | ✗ |
| risk-agent | ✗ | ✗ | ✗ | ✗ |
| dispute-assistant | ✗ | ✗ | ✗ | ✗ |
| outreach-acquisition-agent | ✗ | ✗ | ✗ | ✗ |
| development-agent | ✗ | ✗ | ✗ | ✗ |
| agent-supervisor | ✗ | ✗ | ✗ | ✗ |

### 3.2 أدوار المنصة

| الوكيل | SUPPORT | RISK | DISPUTE | ADMIN | SUPER_ADMIN |
| --- | --- | --- | --- | --- | --- |
| sales-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| marketing-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| ads-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| product-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| support-agent | ✓ | ✗ | ✗ | ✓ | ✓ |
| analytics-agent | ○ | ✗ | ✗ | ✓ | ✓ |
| market-research-agent | ○ | ✗ | ✗ | ✓ | ✓ |
| b2b-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| supplier-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| merchant-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| customer-intelligence-agent | ✓ | ✗ | ✗ | ✓ | ✓ |
| operations-agent | ○ | ✗ | ✗ | ✓ | ✓ |
| marketing-video-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| finance-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| payment-settlement-agent | ✗ | ✗ | ✗ | ✓ | ✓ |
| compliance-agent | ○ | ✗ | ✗ | ✓ | ✓ |
| risk-agent | ✗ | ✓ | ✗ | ✓ | ✓ |
| dispute-assistant | ✓ | ✗ | ✓ | ✓ | ✓ |
| outreach-acquisition-agent | ✗ | ✗ | ✗ | ○ (DEC-06) | ○ (DEC-06) |
| development-agent | ✗ | ✗ | ✗ | ✗ (DEC-11) | ○ (DEC-11) |
| agent-supervisor | ✗ | ✗ | ✗ | ✓ | ✓ |

**`wasit-copilot`** خارج الجدولين: `ai:manage` + `isCopilot` — للـADMIN/SUPER_ADMIN فقط، ولا يظهر في `/api/ai/agents`.

### 3.3 القرارات المرتبطة بالخلايا

| ID | السؤال |
| --- | --- |
| DEC-12 | وكلاء النمو/المحتوى في SMALL_MERCHANT: `marketing-agent` و`market-research-agent` — مشمولان أم ترقية؟ |
| DEC-13 | وكلاء البيانات في SMALL_MERCHANT: `analytics-agent` و`customer-intelligence-agent` (`analytics:read:own` متوفرة) |
| DEC-15 | `marketing-video-agent` في COMPANY (مكلف + موافقة بشرية) |
| DEC-16 | محتوى استحقاق SUPPORT: تحليلات · بحث سوق · عمليات · امتثال |

---

## 4. تعديل `ai-reg01` — النص المقترح (لا يُطبَّق)

### 4.1 الحالي

```ts
const agents = r.data.data.agents as Array<{ key: string; executable?: boolean }>;
expect(agents).toHaveLength(21);
expect(new Set(agents.map((a) => a.key)).size).toBe(21);
expect(agents.filter((a) => a.executable === true)).toHaveLength(20);
```

### 4.2 المقترح

```ts
const agents = r.data.data.agents as Array<{ key: string; executable?: boolean }>;

// 1) ما يراه العميل = ما تستحقه خطته حرفياً (لا 21، ولا "كل شيء")
const entitled = await entitledAgentKeysForUser(db, userId);   // helper في الاختبار
expect(agents.map((a) => a.key).sort()).toEqual([...entitled].sort());

// 2) الوكلاء الداخليون لا يظهرون حتى لو أُدرجوا في الخطة بالخطأ
for (const internal of ['development-agent', 'wasit-copilot', 'agent-supervisor']) {
  expect(agents.some((a) => a.key === internal)).toBe(false);
}

// 3) حقيقة الكتالوج في الخدمة لا تتغيّر
expect(allAgentSpecs().length).toBe(22);
expect(allAgentSpecs().filter((a) => a.executable === true)).toHaveLength(20);
```

**لماذا هذا الشكل:**
- لا يثبّت رقماً يعتمد على DEC-02 غير المحسوم.
- يقارن بالاستحقاق الفعلي → يفشل إن انحرف الكود عن البيانات.
- يحمي القاعدة 6 بشكل مستقل عن البيانات.
- يفصل «حقيقة الكتالوج» (22) عن «المرئي» (استحقاق).

**تحذير:** إن اختير DEC-01 = رفض بلا خطة، فـ`entitled` = `[]` والاختبار يبقى صحيحاً — لأنه يقارن بالاستحقاق لا برقم ثابت.

---

## 5. تحقق Git

| البند | القيمة |
| --- | --- |
| الفرع | `feat/obs-01-p2-5-monitoring-drills` |
| `HEAD` | `dbe4ac8` |
| `git status` | 49 (26 + 23) — بلا تغيير |
| `rbac.ts` / `permissions.ts` | نظيفان |
