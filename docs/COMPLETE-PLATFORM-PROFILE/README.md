# الملف التعريفي الشامل للمنصة — مخرجات البناء

هذا المجلد ينتج وثيقتين عربيتين (RTL) جاهزتين للطباعة والتوزيع الداخلي:

| المخرَج | الملف | الصيغة |
| --- | --- | --- |
| الملف التعريفي الشامل (25 فصلاً + ملحقان) | `print/WASIT-COMPLETE-PLATFORM-PROFILE-AR.pdf` · `.docx` | PDF 63 صفحة · DOCX |
| الملخص التنفيذي للمسؤولين | `print/WASIT-EXECUTIVE-BRIEF-AR.pdf` · `.docx` | PDF 5 صفحات · DOCX |

المصادر النصية: `WASIT-COMPLETE-PLATFORM-PROFILE-AR.md`، `WASIT-EXECUTIVE-BRIEF-AR.md`،
`WASIT-LEGAL-AND-TECHNICAL-SOURCES.md`. تقرير التدقيق: `WASIT-PROFILE-AUDIT-REPORT-AR.md`.

## البناء

```bash
# خطوط عربية (Amiri woff2) — مرة واحدة
mkdir -p /tmp/fonts && # ضع Amiri-Regular/Bold/Italic woff2 في /tmp/fonts

FONT_DIR=/tmp/fonts python3 tools/build-profile.py            # الوثيقتان
FONT_DIR=/tmp/fonts python3 tools/build-profile.py --doc main # وثيقة واحدة
FONT_DIR=/tmp/fonts python3 tools/build-profile.py --no-pdf   # HTML فقط
```

المتطلبات: `python3` + `pypdf` (قياس الصفحات) + `python-docx` (تصدير DOCX) + Node `playwright`
مع Chromium نظامي (`/usr/bin/chromium` أو `CHROMIUM=/path/to/chrome`).

## ما يفعله المحوّل

- `md_to_html()`: Markdown ← HTML بصفحات فصول (`# ` = فصل جديد)، جداول، قوائم مرقّمة عبر CSS counters.
- `inline()` + `merge_ltr_groups()`: عزل كل مقطع لاتيني/رقمي داخل `<bdi dir="ltr">` حتى لا ينقلب
  ترتيبه داخل النص العربي (يشمل الحروف اللاتينية المزخرفة `À-ÿ`).
- `toc_html()`: فهرس بمقاس صفحة واحد؛ أرقام الصفحات تُقاس من PDF فعلياً (`pypdf`) وتُعاد الدورة حتى
  تستقرّ الترقيمات.
- `build_pdf()`: Chromium headless عبر `tools/render-pdf.mjs` (ترويسة/تذييل، A4، هوامش طباعة).
- `build_docx()`: نسخة Word قابلة للتحرير: `w:bidi` على كل فقرة، `w:rtl` على كل مقطع،
  `w:bidiVisual` على كل جدول، خط `Arial` (تغطية عربية كاملة على أنظمة المكتب).

## ملاحظات

- ASCII art استُبدل بجداول (المسارات، المعمارية، النشر) لأن الرسوم النصية تنقلب داخل سياق RTL.
- DOCX لا يحمل فهرساً بأرقام صفحات (يحتاج تحديث حقول في Word)؛ الفهرس الكامل في PDF.
- كل الأرقام في الوثيقة مُشتقّة من المستودع؛ انظر `WASIT-PROFILE-AUDIT-REPORT-AR.md`.
