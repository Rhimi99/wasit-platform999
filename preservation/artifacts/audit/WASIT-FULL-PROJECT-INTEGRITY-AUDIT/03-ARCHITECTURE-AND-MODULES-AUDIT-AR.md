# 03 — تدقيق المعمارية والوحدات

**المنهج:** قراءة كاملة لشجرة المصدر، تتبّع التركيب في `app.ts`، تحليل الاعتماديات، كشف الحلقات، وقياس التوزيع.

---

## 1. البنية العامة

```
packages/
├─ shared/     (1,310 سطر)  الأدوار + الصلاحيات + ApiError + مساعدات RBAC
├─ server/     (85,376 سطر)
│  └─ src/
│     ├─ app.ts           52 نقطة تركيب + middleware عام
│     ├─ index.ts         الإقلاع + scheduler
│     ├─ middleware/      auth · validate · rate-limit · csrf · core · observability
│     ├─ modules/         41 وحدة (routes.ts → service.ts → db)
│     ├─ lib/             ~60 وحدة مشتركة (commission, policy-engine, audit, ai, media…)
│     ├─ db/              schema (125 جدولاً) + migrations (53)
│     └─ scripts/         seed/bootstrap/verify (13)
└─ web/        (38,703 سطر)  51 صفحة · 26 مكوّناً · 91 مساراً
```

**الطبقات:** `routes` (تحقق + auth + RBAC) → `service` (منطق + DB + Audit) → `db`. لا استدعاء من `service` إلى `routes`، ولا من `lib` إلى `modules` إلا في حالات موثّقة (`lib/scheduler.ts` → `modules/ai/dispatcher`).

---

## 2. التركيب: هل كل وحدة حيّة؟

| الفحص | النتيجة |
| --- | --- |
| وحدات لها `routes.ts` | **40** |
| مركّبة في `app.ts` | **40/40** ✅ |
| `ai/copilot/routes.ts` | مركّب داخل `admin/ai-routes.ts:369` تحت `/api/admin/ai/copilot` |
| وحدات بلا routes (خدمات) | **3**: `payouts`, `settlements`, `reconciliation` |
| هل الخدمات الثلاث ميتة؟ | **لا** — تُستدعى من `payments`, `orders`, `finance` |

**لا توجد وحدة يتيمة.**

---

## 3. الاعتماديات الدائرية

| النتيجة | التفصيل |
| --- | --- |
| العقد | **354** ملفاً · **حلقة واحدة** |
| الحلقة | `lib/media/tts.ts` → `lib/media/voice-pack.ts` → `lib/media/tts.ts` |
| طبيعة الحلقة | `voice-pack` يستورد **نوعاً** `VideoLanguage` + الدالة `isVideoLanguage` من `tts` |
| الخطر الفعلي | منخفض (دوال ESM)، لكنها هشّة أمام إعادة التنظيم |
| الإصلاح المقترح | نقل `VideoLanguage`/`isVideoLanguage` إلى `lib/media/video-types.ts` الموجود أصلاً |

---

## 4. التكرار والتصادم

| # | البند | النوع | الأثر |
| --- | --- | --- | --- |
| A1 | `resolveOwnedSellerId` (inventory) ⟷ `resolveOwnedSellerIds` (lib) | **تكرار منطق** | إن أُضيف نوع بائع رابع، يُحدَّث أحدهما ويُنسى الآخر ⇒ ثغرة ملكية |
| A2 | `kill-switch.ts` ⟷ `execution-switch.ts` | واجهة توافق | مقصود وموثّق — لكن اسمان لمفهوم واحد |
| A3 | `ai/metrics.ts` ⟷ `ai/agent-metrics.ts` | تشابه تسمية | الخطر: خلط مقاييس التشغيل بمؤشرات الشركة |
| A4 | `entities.getMyEntities` ⟷ `directory.listMyEntities` | تشابه اسم | دلالتان مختلفتان — لبس للمطوّر |
| A5 | `lib/notifications-service.ts` ⟷ `modules/notifications/service.ts` | غلاف/واجهة | مقبول، لكن التسمية مضللة |
| A6 | `modules/tax` ⟷ `lib/tax-engine` (فروع) | **تعارض تنفيذ** | انظر `09` |

---

## 5. تركيز الحجم (مخاطر الصيانة)

| الوحدة | الأسطر | النسبة من كود الوحدات |
| --- | --- | --- |
| `ai` | **16,937** | **~45%** |
| `admin` | 3,914 | 10% |
| `rfq` | 3,160 | 8% |
| `payments` | 2,499 | 7% |
| `security` | 2,262 | 6% |
| بقية الـ36 وحدة | ~9,000 | 24% |

داخل `ai`: `agent-implementations.ts` **3,033** سطراً · `catalogue.ts` 1,343 · `agents.ts` 1,198 · `metrics.ts` 1,132 · `memory.ts` 1,004.

**الحكم:** التركيز مبرَّر وظيفياً (20 وكيلاً + بوابة + ذاكرة + تصعيد)، لكن `agent-implementations.ts` تجاوز حدّ الصيانة المريح ⇒ مرشح للتقسيم حسب الوكيل (P3، ليس خطراً).

---

## 6. ترتيب التركيب والحجب (Route Shadowing)

`app.ts` يركّب مسارات متعددة على `/api/admin`:

```
/api/admin/ai/providers  ← قبل /api/admin
/api/admin/ai/spend      ← قبل /api/admin
/api/admin/staff         ← قبل /api/admin
/api/admin/security      ← قبل /api/admin
/api/admin               ← adminRoutes
/api/admin               ← adminEnginesRoutes
/api/admin/ai            ← adminAiRoutes
```

| الفحص | النتيجة |
| --- | --- |
| تعليق يوثّق الترتيب | ✅ `app.ts:265-266`, `269-270` |
| تصادم مسارات فعلي بين `adminRoutes` و`adminEnginesRoutes` | **لا** (10 مسارات مختلفة) |
| تصادم بين `adminAiRoutes` والتركيبات المنفصلة | **لا** (`/providers`, `/spend` غير معرّفة في `ai-routes.ts`) |

**الحكم:** الترتيب هشّ بطبيعته (يعتمد على أول مطابقة في Hono)، لكنه موثّق ومُختبَر ضمناً. تحسين مقترح: تسمية صريحة بدل الاعتماد على الترتيب (P3).

---

## 7. طبقة قاعدة البيانات

| البند | القيمة |
| --- | --- |
| جداول | **125** موزعة على 36 ملف schema |
| Migrations | **53** — journal 53/53 مطابق |
| Snapshots | **50** (3 أقدم بلا snapshot — P3) |
| عمليات مدمّرة في migrations | **لا شيء** سوى `DROP TRIGGER IF EXISTS` (آمن) |
| فصل صلاحيات | `MIGRATION_DATABASE_URL` منفصل عن `DATABASE_URL` ✅ |

**الوحدات المالية:** `payments` → `settlements` → `payouts` → `reconciliation`، والمسار محكوم بقاعدة `Payment ≠ Settlement` (كاتب `SETTLED` واحد فقط).

---

## 8. الواجهة (Web)

| البند | القيمة |
| --- | --- |
| صفحات | **51** — كلها مركّبة (0 يتيمة) |
| مكوّنات | **26** — كلها مستخدمة (0 يتيمة) |
| مسارات | **91** |
| حرّاس | `RequireAuth` + `AdminOnly` + `StaffOnly` |
| صفحات إدارية | **25** |
| اعتماديات | **4** فقط (react, react-dom, react-router-dom, recharts) |

**ملاحظة:** الحماية الحقيقية في الخادم؛ الحرّاس في الواجهة لإخفاء فقط — مطابق للقاعدة الذهبية.

---

## 9. الأنماط المعمارية المخالفة

| # | المخالفة | الموقع | الحكم |
| --- | --- | --- | --- |
| V1 | استدعاء `lib` لوحدة (`lib/scheduler.ts` → `modules/ai/dispatcher`) | `lib/scheduler.ts:7` | مقبول: المجدول يحتاج استرداد الخطوات العالقة |
| V2 | `search` يكتب في `customer-library` | `search/routes.ts:7` | مقصود (تاريخ البحث) لكنه اقتران أفقي |
| V3 | استعلام SQL خام في `inventory/service` بدل `lib` | `inventory/service.ts:24` | أصل التكرار A1 |
| V4 | ملف 3,033 سطراً | `agent-implementations.ts` | مقبول مؤقتاً، مرشح للتقسيم |

---

## 10. الحكم

| السؤال | الجواب |
| --- | --- |
| هل البنية تخدم النظام؟ | **نعم** — طبقات واضحة، 0 وحدة يتيمة |
| هل توجد وحدات مكررة؟ | **تكرار منطقي واحد** (A1) + تشابهات تسمية |
| هل توجد حلقات اعتماد؟ | **واحدة** هامشية (media) |
| هل التركيب سليم؟ | **نعم** — 40/40 مركّبة، لا حجب فعلي |
| هل التركيز خطر؟ | **لا الآن** — لكن `ai` يستحوذ على 45% من كود الوحدات |
| هل قابلة للصيانة؟ | **نعم** — 0 ملف ميت، 0 TODO، تغطية اختبارات واسعة |
