# الملف التعريفي المؤسسي — WASIT BUSINESS GLOBAL

**إصدار 1.0 · 2026-11-20** · فرع `feature/wasit-institutional-dossier-01`

مرجع رسمي واحد يغطّي: الطبيعة القانونية والتجارية، الوظائف، البنية التقنية، الذكاء الاصطناعي، حماية
المعطيات، الأمن السيبراني، الإطار القانوني التونسي، الضرائب، الدفع، الحوكمة، الجاهزية.

> **ليس رأياً قانونياً، ولا شهادة امتثال، ولا التزاماً تعاقدياً.** كل مسألة غير محسومة معلّمة
> `LEGAL_REVIEW_REQUIRED` أو `TAX_ADVICE_REQUIRED` أو `SOURCE_NOT_VERIFIED`.

## الملفات

| # | الملف | المحتوى |
| --- | --- | --- |
| 00 | `00-MASTER-INDEX-AR.md` | الفهرس ومفتاح الحالات ومسارات القراءة |
| 01 | `01-COMPLETE-INSTITUTIONAL-PROFILE-AR.md` | الهوية، الطبيعة القانونية، نموذج الأعمال، رحلة المستخدم |
| 02 | `02-EXECUTIVE-SUMMARY-AR.md` | الملخص التنفيذي ولوحة الجاهزية |
| 03 | `03-FUNCTIONAL-AND-MODULE-INVENTORY.md` | وظائف B2C/B2B والكتالوج والطلبات + جرد 42 وحدة |
| 04 | `04-BUSINESS-MODEL-AND-OPERATIONS.md` | تدفّق القيمة، الإيرادات، العمليات، الشكاوى، الاستمرارية |
| 05 | `05-AI-AND-AGENT-ARCHITECTURE.md` | الوكلاء العشرون، الضوابط، التكلفة، الحدود |
| 06 | `06-PERSONAL-DATA-PROTECTION.md` | جرد المعطيات، التدفق، الموافقات، الحقوق، INPDP |
| 07 | `07-CYBERSECURITY-AND-WCDC.md` | طبقات الحماية، 16 قاعدة كشف، حدود WCDC |
| 08 | `08-LEGAL-COMPLIANCE-TUNISIA.md` | جدول النصوص التونسية وحماية المستهلك |
| 09 | `09-TAX-AND-INVOICING.md` | محرّك الضرائب، المسائل المفتوحة، الفوترة الإلكترونية |
| 10 | `10-PAYMENT-AND-FINANCIAL-BOUNDARIES.md` | العمولة، المزوّدون، التسوية، حدود الحيازة |
| 11 | `11-GOVERNANCE-AND-RESPONSIBILITY-MATRIX.md` | الأدوار، `SECURITY_READ`، مصفوفة RACI |
| 12 | `12-EXTERNAL-AUTHORITIES-AND-QUESTIONS.md` | الجهات والأسئلة الموجّهة إليها |
| 13 | `13-READINESS-AND-LAUNCH-BLOCKERS.md` | الجاهزية وبوابات الإطلاق الخمس |
| 14 | `14-GLOSSARY-AR.md` | المصطلحات (عربي/فرنسي/إنجليزي) |
| 15 | `15-OFFICIAL-SOURCES-REGISTER.md` | المصادر ودرجة الثقة |
| 16 | `16-EXECUTIVE-SUMMARY-FR.md` | Synthèse exécutive (FR) |
| 17 | `17-GOVERNMENT-BRIEF-AR.md` | ملخص للمسؤول الحكومي |

## المخرجات المطبوعة

- `print/WASIT-INSTITUTIONAL-DOSSIER-AR.pdf` — A4، RTL، خط Amiri مضمّن.
- `print/WASIT-INSTITUTIONAL-DOSSIER-AR.docx` — نسخة قابلة للتحرير (RTL).
- `print/dossier.html` — وسيط التوليد.

## إعادة التوليد

```bash
# خطوط Amiri (OFL) — تُحمَّل مرة واحدة
mkdir -p /tmp/fonts && cd /tmp/fonts
curl -fsSLO https://cdn.jsdelivr.net/npm/@fontsource/amiri@5.0.0/files/amiri-arabic-400-normal.woff2
curl -fsSLO https://cdn.jsdelivr.net/npm/@fontsource/amiri@5.0.0/files/amiri-arabic-700-normal.woff2

cd docs/INSTITUTIONAL-DOSSIER
FONT_DIR=/tmp/fonts python3 tools/build-print.py          # PDF + DOCX
FONT_DIR=/tmp/fonts python3 tools/build-print.py --no-pdf # HTML + DOCX فقط
```

المتطلّبات: `chromium` (أو `CHROMIUM=/path/to/chrome`)، Python 3.11+ (مكتبة قياسية فقط).

## تحقّق سريع من الـPDF

```bash
pdfinfo print/WASIT-INSTITUTIONAL-DOSSIER-AR.pdf | grep -E "Pages|Page size"
pdftoppm -f 1 -l 1 -r 70 -png print/WASIT-INSTITUTIONAL-DOSSIER-AR.pdf /tmp/cover
```

## قواعد التحرير

1. لا رقم قانوني بلا صفّ في `15-OFFICIAL-SOURCES-REGISTER.md`.
2. لا حالة `IMPLEMENTED_AND_TESTED` بلا مسار كود/اختبار مذكور.
3. لا تحويل `PLANNED`/`EXTERNAL_DEPENDENCY` إلى «يعمل».
4. لا شهادة أمنية أو قانونية غير صادرة فعلاً.
