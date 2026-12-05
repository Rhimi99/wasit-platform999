#!/usr/bin/env python3
"""Build the printable dossier (HTML -> PDF via Chromium) and an editable DOCX.

Markdown subset supported: ATX headings, pipe tables, bullet/numbered lists,
fenced code blocks, blockquotes, horizontal rules, **bold**, `code`.
Arabic text renders RTL; Latin/digit runs are isolated LTR so numbers inside
Arabic sentences keep their order.

Usage: python3 tools/build-print.py [--no-pdf]
Fonts: set FONT_DIR to a directory holding amiri-arabic-{400,700}-normal.woff2
(default /tmp/fonts). Chromium path overridable with CHROMIUM.
"""

import html
import os
import re
import subprocess
import sys
import zipfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "print")

AR_FILES = [
    ("00-MASTER-INDEX-AR.md", "الفهرس الرئيسي"),
    ("01-COMPLETE-INSTITUTIONAL-PROFILE-AR.md", "الهوية ونموذج الأعمال ورحلة المستخدم"),
    ("02-EXECUTIVE-SUMMARY-AR.md", "الملخص التنفيذي"),
    ("03-FUNCTIONAL-AND-MODULE-INVENTORY.md", "الوظائف والوحدات"),
    ("04-BUSINESS-MODEL-AND-OPERATIONS.md", "نموذج الأعمال والعمليات"),
    ("05-AI-AND-AGENT-ARCHITECTURE.md", "الذكاء الاصطناعي والوكلاء"),
    ("06-PERSONAL-DATA-PROTECTION.md", "حماية المعطيات الشخصية"),
    ("07-CYBERSECURITY-AND-WCDC.md", "الأمن السيبراني وWCDC"),
    ("08-LEGAL-COMPLIANCE-TUNISIA.md", "الإطار القانوني التونسي"),
    ("09-TAX-AND-INVOICING.md", "الضرائب والفوترة"),
    ("10-PAYMENT-AND-FINANCIAL-BOUNDARIES.md", "العمولة والدفع"),
    ("11-GOVERNANCE-AND-RESPONSIBILITY-MATRIX.md", "الحوكمة ومصفوفة المسؤولية"),
    ("12-EXTERNAL-AUTHORITIES-AND-QUESTIONS.md", "الجهات الخارجية والأسئلة"),
    ("13-READINESS-AND-LAUNCH-BLOCKERS.md", "الجاهزية وبوابات الإطلاق"),
    ("14-GLOSSARY-AR.md", "المصطلحات"),
    ("15-OFFICIAL-SOURCES-REGISTER.md", "سجل المصادر الرسمية"),
    ("17-GOVERNMENT-BRIEF-AR.md", "ملخص للمسؤول الحكومي"),
    ("16-EXECUTIVE-SUMMARY-FR.md", "Synthèse exécutive (FR)"),
]

LTR_RE = re.compile(
    r"([A-Za-z][A-Za-z0-9._%+\-/]*(?:[ ,\u00a0]+[A-Za-z][A-Za-z0-9._%+\-/]*)*"
    r"|\d[\d.,:%+\-/]*)"
)


def inline(text):
    text = html.escape(text)
    # a paren group holding Arabic after a Latin/digit run needs an explicit RTL
    # context, otherwise the opening paren drifts to the far side of the run
    text = re.sub(r"(?<![\u0600-\u06FF])\(([^()]*[\u0600-\u06FF][^()]*)\)",
                  lambda m: "\u200f(" + m.group(1) + ")", text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    parts, out, pos = [], [], 0
    for m in re.finditer(r"<[^>]+>|&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);", text):
        parts.append(("text", text[pos:m.start()]))
        parts.append(("tag", m.group(0)))
        pos = m.end()
    parts.append(("text", text[pos:]))
    for kind, chunk in parts:
        if kind == "tag":
            out.append(chunk)
        else:
            chunk = LTR_RE.sub(r'<bdi dir="ltr">\1</bdi>', chunk)
            out.append(chunk)
    return "".join(out)


def split_row(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def md_to_html(md, doc_id):
    lines = md.split("\n")
    out = [f'<section class="doc" id="{doc_id}">']
    i = 0
    in_code = False
    code_buf = []
    list_stack = []

    def close_lists():
        while list_stack:
            out.append(f"</{list_stack.pop()}>")

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if stripped.startswith("```"):
            if in_code:
                out.append("<pre><code>" + html.escape("\n".join(code_buf)) + "</code></pre>")
                code_buf, in_code = [], False
            else:
                close_lists()
                in_code = True
            i += 1
            continue
        if in_code:
            code_buf.append(line)
            i += 1
            continue

        if not stripped:
            close_lists()
            i += 1
            continue

        if re.match(r"^-{3,}$", stripped) or re.match(r"^={3,}$", stripped):
            close_lists()
            out.append("<hr/>")
            i += 1
            continue

        m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if m:
            close_lists()
            level = len(m.group(1))
            out.append(f"<h{level}>{inline(m.group(2))}</h{level}>")
            i += 1
            continue

        if stripped.startswith(">"):
            close_lists()
            buf = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip().lstrip(">").strip())
                i += 1
            out.append("<blockquote>" + inline(" ".join(buf)) + "</blockquote>")
            continue

        if stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip()):
            close_lists()
            header = split_row(stripped)
            i += 2
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(split_row(lines[i].strip()))
                i += 1
            out.append(
                f'<table class="cols-{len(header)}"><thead><tr>'
                + "".join(f"<th>{inline(c)}</th>" for c in header)
                + "</tr></thead><tbody>"
            )
            for r in rows:
                out.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>")
            out.append("</tbody></table>")
            continue

        m = re.match(r"^(\d+)\.\s+(.*)$", stripped)
        if m:
            if not list_stack or list_stack[-1] != "ol":
                close_lists()
                out.append("<ol>")
                list_stack.append("ol")
            out.append(f"<li>{inline(m.group(2))}</li>")
            i += 1
            continue

        if stripped.startswith("- "):
            if not list_stack or list_stack[-1] != "ul":
                close_lists()
                out.append("<ul>")
                list_stack.append("ul")
            out.append(f"<li>{inline(stripped[2:])}</li>")
            i += 1
            continue

        close_lists()
        out.append(f"<p>{inline(stripped)}</p>")
        i += 1

    if in_code:
        out.append("<pre><code>" + html.escape("\n".join(code_buf)) + "</code></pre>")
    close_lists()
    out.append("</section>")
    return "\n".join(out)


LTR_ISLAND = r'(?:<code>(?:<bdi dir="ltr">.*?</bdi>|[^<])*?</code>|<bdi dir="ltr">.*?</bdi>)'
LTR_GROUP = re.compile(rf"({LTR_ISLAND}(?:\s*[,/+\u2014]\s*{LTR_ISLAND})+)", re.S)


def merge_ltr_groups(body_html):
    """Two Latin tokens separated by a comma keep their order only inside one
    LTR island; without this the RTL paragraph reverses them."""
    return LTR_GROUP.sub(lambda m: '<span dir="ltr">' + m.group(1) + "</span>", body_html)


CSS = """
@font-face{font-family:Amiri;src:url('FONTDIR/amiri-arabic-400-normal.woff2') format('woff2');font-weight:400;font-display:block}
@font-face{font-family:Amiri;src:url('FONTDIR/amiri-arabic-700-normal.woff2') format('woff2');font-weight:700;font-display:block}
@page{size:A4;margin:18mm 16mm 20mm 16mm}
html{direction:rtl}
body{font-family:Amiri,serif;font-size:11.5pt;line-height:1.85;color:#111;margin:0}
h1{font-size:21pt;color:#0b1f3f;border-bottom:2.5pt solid #0b1f3f;padding-bottom:5pt;margin:0 0 12pt}
h2{font-size:15.5pt;color:#12305c;margin:16pt 0 7pt;page-break-after:avoid}
h3{font-size:13pt;color:#1b3f74;margin:12pt 0 5pt;page-break-after:avoid}
h4{font-size:11.5pt;color:#333;margin:9pt 0 4pt}
p{margin:0 0 7pt;text-align:justify}
table{width:100%;border-collapse:collapse;margin:7pt 0 11pt;font-size:9.6pt}
th,td{border:0.6pt solid #9aa7b8;padding:3.4pt 4.5pt;vertical-align:top;text-align:right}
th{background:#e8eef7;font-weight:700}
tr{page-break-inside:avoid}
table.cols-7{font-size:8.4pt;line-height:1.55}
table.cols-8{font-size:7.8pt;line-height:1.5}
table.cols-9,table.cols-10,table.cols-11,table.cols-12{font-size:7.2pt;line-height:1.45}
table.cols-7 th,table.cols-7 td,table.cols-8 th,table.cols-8 td,
table.cols-9 th,table.cols-9 td,table.cols-10 th,table.cols-10 td,
table.cols-11 th,table.cols-11 td,table.cols-12 th,table.cols-12 td{padding:2.2pt 2.6pt}
code{font-family:"DejaVu Sans Mono",monospace;font-size:8.8pt;background:#f2f4f7;padding:0 2pt;direction:ltr;unicode-bidi:isolate}
pre{background:#f5f7fa;border:0.6pt solid #cfd8e3;padding:7pt;page-break-inside:avoid}
pre code{background:none;font-size:8.4pt;line-height:1.45;white-space:pre-wrap;direction:ltr;display:block;text-align:left}
blockquote{margin:7pt 0;padding:6pt 9pt;border-right:3pt solid #c9a227;background:#fbf7ea;font-size:10.6pt}
blockquote p{margin:0}
ul,ol{margin:0 0 8pt;padding-right:16pt}
li{margin:0 0 3pt}
hr{border:none;border-top:0.6pt solid #c3ccd8;margin:12pt 0}
section.doc{page-break-before:always}
.cover{page-break-after:always;text-align:center;padding-top:45mm}
.cover .brand{font-size:30pt;font-weight:700;color:#0b1f3f;letter-spacing:1pt}
.cover .sub{font-size:15pt;color:#12305c;margin-top:6pt}
.cover .line{width:55mm;height:2pt;background:#c9a227;margin:14pt auto}
.cover .meta{margin-top:18mm;font-size:11pt;color:#333;line-height:2.1}
.toc{page-break-after:always}
.toc h1{text-align:center}
.toc ol{font-size:12pt;line-height:2.2}
"""


def build_html():
    fontdir = os.environ.get("FONT_DIR", "/tmp/fonts")
    body = [
        '<div class="cover">'
        '<div class="brand">WASIT BUSINESS GLOBAL</div>'
        '<div class="sub">LE WASSIT — الوسيط التجاري العالمي</div>'
        '<div class="line"></div>'
        '<div class="sub" style="font-size:13pt">الملف التعريفي المؤسسي والقانوني والتقني</div>'
        '<div class="meta">إصدار 1.0 · 2026-11-20<br/>'
        "نطاق السوق: B2B + B2C داخل تونس · قرار المالك OD-01<br/>"
        "هذه الوثيقة ليست رأياً قانونياً ولا شهادة امتثال</div>"
        "</div>"
    ]
    toc = ['<div class="toc"><h1>المحتويات</h1><ol>']
    for _fname, title in AR_FILES:
        toc.append(f"<li>{html.escape(title)}</li>")
    toc.append("</ol></div>")
    body.append("\n".join(toc))

    for idx, (fname, _title) in enumerate(AR_FILES, start=1):
        with open(os.path.join(ROOT, fname), encoding="utf-8") as fh:
            body.append(md_to_html(fh.read(), f"doc{idx:02d}"))

    doc = (
        '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">'
        "<title>WASIT — الملف التعريفي المؤسسي</title>"
        f"<style>{CSS.replace('FONTDIR', fontdir)}</style></head><body>"
        + merge_ltr_groups("\n".join(body))
        + "</body></html>"
    )
    os.makedirs(OUT, exist_ok=True)
    html_path = os.path.join(OUT, "dossier.html")
    with open(html_path, "w", encoding="utf-8") as fh:
        fh.write(doc)
    return html_path


def build_pdf(html_path):
    pdf_path = os.path.join(OUT, "WASIT-INSTITUTIONAL-DOSSIER-AR.pdf")
    cmd = [
        os.environ.get("CHROMIUM", "/usr/bin/chromium"),
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--no-pdf-header-footer",
        "--print-to-pdf-no-header",
        f"--print-to-pdf={pdf_path}",
        "--virtual-time-budget=15000",
        f"file://{html_path}",
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return pdf_path


def split_bold(text):
    parts = re.split(r"\*\*(.+?)\*\*", text)
    out = []
    for i, p in enumerate(parts):
        if p:
            out.append((p, i % 2 == 1))
    return out or [("", False)]


def docx_paragraph(text, style=None, bold=False):
    runs = []
    for seg, is_bold in split_bold(text):
        rpr = (
            '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'
            + ("<w:b/>" if (bold or is_bold) else "")
            + '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>'
        )
        runs.append(f'<w:r>{rpr}<w:t xml:space="preserve">{html.escape(seg)}</w:t></w:r>')
    ppr = '<w:pPr><w:bidi/><w:jc w:val="both"/></w:pPr>'
    if style:
        ppr = f'<w:pPr><w:pStyle w:val="{style}"/><w:bidi/><w:jc w:val="both"/></w:pPr>'
    return f"<w:p>{ppr}{''.join(runs)}</w:p>"


def build_docx():
    body = []
    for fname, _title in AR_FILES:
        with open(os.path.join(ROOT, fname), encoding="utf-8") as fh:
            lines = fh.read().split("\n")
        in_code = False
        for line in lines:
            s = line.rstrip()
            if s.strip().startswith("```"):
                in_code = not in_code
                continue
            if in_code:
                body.append(docx_paragraph(s))
                continue
            if not s.strip():
                continue
            m = re.match(r"^(#{1,4})\s+(.*)$", s.strip())
            if m:
                body.append(docx_paragraph(m.group(2), style=f"Heading{min(len(m.group(1)), 3)}"))
                continue
            if s.strip().startswith("|"):
                cells = [c.strip() for c in s.strip().strip("|").split("|")]
                if all(re.fullmatch(r"[\s:\-]+", c) for c in cells):
                    continue
                body.append(docx_paragraph(" • ".join(c for c in cells if c)))
                continue
            body.append(docx_paragraph(s.strip().lstrip("> ")))

    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        + "".join(body)
        + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>'
        "<w:bidi/></w:sectPr></w:body></w:document>"
    )
    styles = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>'
        '<w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>'
        '<w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/>'
        '<w:pPr><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>'
        "</w:styles>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        "</Relationships>"
    )
    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        "</Relationships>"
    )
    docx_path = os.path.join(OUT, "WASIT-INSTITUTIONAL-DOSSIER-AR.docx")
    with zipfile.ZipFile(docx_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", doc_xml)
        z.writestr("word/styles.xml", styles)
        z.writestr("word/_rels/document.xml.rels", doc_rels)
    return docx_path


def main():
    html_path = build_html()
    print("html:", html_path, os.path.getsize(html_path))
    if "--no-pdf" not in sys.argv:
        pdf = build_pdf(html_path)
        print("pdf:", pdf, os.path.getsize(pdf))
    docx = build_docx()
    print("docx:", docx, os.path.getsize(docx))
    print("built:", datetime.now(timezone.utc).isoformat())


if __name__ == "__main__":
    main()
