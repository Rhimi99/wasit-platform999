# A1 — المخططات

> مخططات Mermaid تُعرض في GitHub/VS Code. كل مخطط يطابق ما هو مُنفَّذ فعلاً أو ما هو مُقترح — ويُذكر أيهما.

---

## 1. البنية المعمارية الكاملة (الحالة المستهدفة)

```mermaid
flowchart TB
  subgraph Client["العميل — Mobile First"]
    HUB["AI HUB<br/>شبكة الوكلاء"]
    CHAT["شاشة المحادثة"]
    PICK["منتقي الوكيل"]
  end

  subgraph API["طبقة API"]
    CONV["Conversation API<br/>(جديد)"]
    TASK["Task API<br/>(موجود)"]
    AGENTS["Agents API<br/>(موجود)"]
  end

  subgraph CORE["نواة المحادثة (جديدة)"]
    CM["Conversation Manager"]
    MM["Message Manager"]
    AM["Attachment Manager"]
    CTX["Context Manager"]
    ROUTER["Agent Router"]
    NLU["NLU Layer<br/>(جديد)"]
    TSM["Task Status Manager"]
    ART["Artifact Manager"]
    NOTIF["Notification Manager"]
  end

  subgraph EXEC["طبقة التنفيذ (موجودة)"]
    ADP["Execution Adapter"]
    GW["Tool Gateway<br/>10 فحوص"]
    KILL["Kill Switch"]
    SCOPE["Agent Scope<br/>Proxy"]
    IMPL["20 Executor"]
    COST["Spend / Cost Control"]
  end

  subgraph DATA["البيانات"]
    PG[("PostgreSQL")]
    STORE[("Media Storage")]
  end

  subgraph GOV["الحوكمة (موجودة)"]
    AUDIT["Audit 74 إجراءً"]
    SUP["Supervisor"]
    COP["Copilot (إداري)"]
  end

  HUB --> CONV
  CHAT --> CONV
  PICK --> AGENTS
  CONV --> CM & MM & AM & CTX
  MM --> ROUTER --> NLU
  NLU --> TASK --> ADP
  ADP --> GW --> KILL & SCOPE & COST --> IMPL
  TSM --> MM
  ART --> STORE
  MM --> PG
  CM --> PG
  NOTIF --> MM
  GW --> AUDIT
  SUP --> EXEC
  COP --> EXEC

  style CORE fill:#e8f4ff,stroke:#2b6cb0
  style NLU fill:#fff5e6,stroke:#c05621
  style EXEC fill:#eefaf0,stroke:#2f855a
```

**الأزرق:** يُبنى. **البرتقالي:** جديد وحاسم. **الأخضر:** موجود ولا يُمسّ.

---

## 2. رحلة المستخدم

```mermaid
journey
  title من الفكرة إلى النتيجة
  section الدخول
    فتح AI HUB: 5: المستخدم
    رؤية الوكلاء المتاحين: 5: المستخدم
  section الاختيار
    اختيار وكيل التسويق: 4: المستخدم
    أو سؤال الموجّه: 3: المستخدم
  section المحادثة
    وصف الطلب بلغة طبيعية: 4: المستخدم
    إرفاق صورة المنتج: 4: المستخدم
    سؤال توضيحي من الوكيل: 3: الوكيل
  section النتيجة
    خطة مقترحة: 5: الوكيل
    موافقة: 4: المستخدم
    نتيجة متحققة: 5: الوكيل
    تنزيل/طلب تعديل: 4: المستخدم
```

---

## 3. دورة حياة المحادثة

```mermaid
stateDiagram-v2
  [*] --> OPEN: إنشاء (وكيل مصرّح)
  OPEN --> OPEN: رسالة + مهمة
  OPEN --> AWAITING: مهمة تتطلب موافقة
  AWAITING --> OPEN: موافقة/رفض
  OPEN --> ARCHIVED: 30 يوماً بلا نشاط
  ARCHIVED --> OPEN: استئناف
  OPEN --> CLOSED: إغلاق يدوي
  CLOSED --> [*]
  ARCHIVED --> PURGED: انتهاء الاحتفاظ
  PURGED --> [*]

  note right of OPEN
    كل رسالة تُدقَّق
    وكل قراءة تتحقق من الملكية
  end note
```

---

## 4. التعاون بين الوكلاء

```mermaid
sequenceDiagram
  autonumber
  participant U as المستخدم
  participant M as marketing-agent
  participant G as Tool Gateway
  participant V as marketing-video-agent
  participant A as Audit

  U->>M: «حملة لهذا العطر + فيديو»
  M->>M: قراءة المنتج (نطاق مالك)
  M->>G: A2A envelope (to=video)
  G->>G: R1 سماح؟ R2 تقاطع؟ R4 عمق؟ R6 ميزانية؟
  alt مسموح
    G->>A: AI.A2A_REQUESTED
    G->>V: agent.marketing-video-agent.run
    V->>V: خطة + عرض + تحقق
    V-->>G: artifact + verification
    G->>A: AI.A2A_COMPLETED
    G-->>M: نتيجة فرعية
    M->>U: خطة واحدة + فيديو
  else مرفوض
    G->>A: AI.A2A_REFUSED
    G-->>M: 403 + سبب
    M->>U: «تعذّر إنتاج الفيديو: السبب»
  end
```

---

## 5. مسار الطلب داخل النظام

```mermaid
flowchart LR
  MSG["رسالة المستخدم"] --> AUTH{"مصادق؟"}
  AUTH -- لا --> R401["401"]
  AUTH -- نعم --> OWN{"مالك المحادثة؟"}
  OWN -- لا --> R404["404"]
  OWN -- نعم --> AG{"الوكيل مرئي؟"}
  AG -- لا --> R403["403"]
  AG -- نعم --> KS{"Kill Switch؟"}
  KS -- مفعّل --> R503["503"]
  KS -- لا --> RL{"حد المعدل؟"}
  RL -- تجاوز --> R429["429"]
  RL -- لا --> NLU["فهم النص"]
  NLU --> MISS{"ناقص؟"}
  MISS -- نعم --> CLAR["سؤال توضيحي"]
  MISS -- لا --> Q["طابور المهمة"]
  Q --> GW["Tool Gateway"]
  GW --> EX["Executor"]
  EX --> VER{"تحقق؟"}
  VER -- نعم --> OK["SUCCEEDED"]
  VER -- لا --> UNV["UNVERIFIED"]
  EX -- خطأ --> FAIL["FAILED"]
```

---

## 6. توزيع الوكلاء على الطبقات

> **تصحيح (2026-12-08):** النسخة السابقة وسمت وكلاء A بالأزرق (درجة B) والعكس.
> الوسم أدناه مطابق لجدول `05 §4`.

```mermaid
flowchart TB
  subgraph CORE["12 وكيلاً أساسياً"]
    S1[sales]:::b
    S2[marketing]:::b
    S3[ads]:::b
    S4[product]:::a
    S5[support]:::b
    S6[analytics]:::a
    S7[market-research]:::b
    S8[b2b]:::b
    S9[risk]:::b
    S10[dispute]:::b
    S11[development]:::b
    S12[marketing-video]:::a
  end
  subgraph SUP["8 مساندين"]
    P13[finance]:::b
    P14[payment-settlement]:::b
    P15[compliance]:::c
    P16[supplier]:::b
    P17[merchant]:::b
    P18[customer-intelligence]:::b
    P19[operations]:::b
    P20[outreach]:::c
  end
  subgraph GOV["حوكمة (خارج العشرين)"]
    SV[supervisor]:::b
    CP[copilot]:::c
  end
  classDef a fill:#eefaf0,stroke:#2f855a
  classDef b fill:#e8f4ff,stroke:#2b6cb0
  classDef c fill:#fff5e6,stroke:#c05621
```

**أخضر = A (3) · أزرق = B (15) · برتقالي = C (2) — للعشرين.
الحوكمة منفصلة: supervisor = B، copilot = C.**

---

## 7. تدفق البيانات والعزل

```mermaid
flowchart TB
  REQ["طلب الوكيل"] --> CTX["Run Context<br/>(taskId, agentKey, roles)"]
  CTX --> PROXY["Scoped DB Proxy"]
  PROXY --> CHK{"جدول مسموح<br/>لهذا الوكيل؟"}
  CHK -- لا --> DENY["AgentScopeError + Audit"]
  CHK -- نعم --> Q["استعلام Drizzle"]
  Q --> PG[("PostgreSQL")]
  PROXY -.-> BLOCK["execute / transaction / query<br/>= مرفوض"]
```

---

## 8. حالة البنية اليوم (كما هي فعلاً)

```mermaid
flowchart LR
  UI["/dashboard/ai<br/>نماذج"] --> API["/api/ai<br/>28 مساراً"]
  API --> AG["agents.ts"]
  AG --> EX["executors.ts"]
  EX --> GW["Tool Gateway"]
  GW --> IMPL["20 Executor"]
  IMPL --> DB[("DB بسياق نطاق")]
  UI2["/dashboard/video-studio"] -.->|مسار موازٍ| MEDIA["media service"]
  ADMIN["/admin/ai + Copilot"] --> PLAN["planner/dispatcher"]

  X1["❌ لا conversations"]:::no
  X2["❌ لا رسائل"]:::no
  X3["❌ لا إلغاء"]:::no
  classDef no fill:#ffe5e5,stroke:#c53030
```

**الفرق بين 1 و8 هو بالضبط ما تبنيه P1–P3.**
