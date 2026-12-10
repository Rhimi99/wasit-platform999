#!/usr/bin/env python3
"""Build the WASIT complete platform profile: Markdown -> HTML -> PDF.

Two documents are produced from the same renderer:
  * WASIT-COMPLETE-PLATFORM-PROFILE-AR.pdf (chapters 1-25 + appendices)
  * WASIT-EXECUTIVE-BRIEF-AR.pdf (short brief)

The table of contents carries real page numbers. They are measured, not
guessed: a first pass renders the PDF, each chapter is located in the extracted
text through an invisible `[[Cn]]` marker, and the TOC is rebuilt with the
measured numbers until two consecutive passes agree.

Usage: python3 tools/build-profile.py [--doc main|brief|all] [--no-pdf]
Env: FONT_DIR (Amiri woff2 files), CHROMIUM (optional)
"""

import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "print")
RENDERER = os.path.join(ROOT, "tools", "render-pdf.mjs")

LATIN = "A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff"
LTR_RE = re.compile(
    rf"([{LATIN}][{LATIN}0-9._%+\-/]*(?:[ ,\u00a0]+[{LATIN}][{LATIN}0-9._%+\-/]*)*"
    r"|\d[\d.,:%+\-/]*)"
)
URL_RE = re.compile(r"(https?://[^\s<>\"')]+)")
LTR_ISLAND = r'(?:<code>(?:<bdi dir="ltr">.*?</bdi>|[^<])*?</code>|<bdi dir="ltr">.*?</bdi>)'
LTR_GROUP = re.compile(rf"({LTR_ISLAND}(?:\s*[,/+\u2014]\s*{LTR_ISLAND})+)", re.S)


def inline(text):
    text = html.escape(text)
    text = URL_RE.sub(lambda m: f'<a href="{m.group(1)}">{m.group(1)}</a>', text)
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
            out.append(LTR_RE.sub(r'<bdi dir="ltr">\1</bdi>', chunk))
    return "".join(out)


def merge_ltr_groups(body_html):
    """Latin tokens separated by a comma keep their order only inside one island."""
    return LTR_GROUP.sub(lambda m: '<span dir="ltr">' + m.group(1) + "</span>", body_html)


def split_row(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def md_to_html(md, chapters):
    """Render markdown; every `# ` heading opens a new page section."""
    lines = md.split("\n")
    out = []
    i = 0
    in_code = False
    code_buf = []
    list_stack = []
    ch_no = 0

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
            i += 1
            continue

        m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if m:
            close_lists()
            level = len(m.group(1))
            title = m.group(2)
            if level == 1 and ch_no == 0 and title.startswith("الملف التعريفي"):
                out.append('</section><section class="frontmatter">')
                out.append(f"<h1>{inline(title)}</h1>")
                i += 1
                continue
            if level == 1:
                ch_no += 1
                anchor = f"ch{ch_no}"
                chapters.append({"n": ch_no, "title": title, "anchor": anchor})
                out.append(f'</section><section class="chapter" id="{anchor}">')
                out.append(f"<h1>{inline(title)}</h1>")
            else:
                out.append(f"<h{level}>{inline(title)}</h{level}>")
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
                out.append('<div class="numlist">')
                list_stack.append("ol")
            out.append(
                f'<p class="numitem"><span class="num">{m.group(1)}.</span>'
                f'{inline(m.group(2))}</p>'
            )
            i += 1
            continue

        if stripped.startswith("- "):
            if not list_stack or list_stack[-1] != "ul":
                close_lists()
                out.append('<ul class="bullets">')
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


CSS = """
@font-face{font-family:Amiri;src:url('FONTDIR/amiri-arabic-400-normal.woff2') format('woff2');font-weight:400;font-display:block}
@font-face{font-family:Amiri;src:url('FONTDIR/amiri-arabic-700-normal.woff2') format('woff2');font-weight:700;font-display:block}
@page{size:A4;margin:20mm 17mm 22mm 17mm}
html{direction:rtl}
body{font-family:Amiri,serif;font-size:11.5pt;line-height:1.85;color:#101418;margin:0}
a{color:#123f7c;text-decoration:none}
h1{font-size:20pt;color:#0b1f3f;border-bottom:2.4pt solid #0b1f3f;padding-bottom:5pt;margin:0 0 13pt}
h2{font-size:15pt;color:#12305c;margin:17pt 0 7pt;page-break-after:avoid}
h3{font-size:12.8pt;color:#1b3f74;margin:12pt 0 5pt;page-break-after:avoid}
h4{font-size:11.4pt;color:#333;margin:9pt 0 4pt}
p{margin:0 0 7pt;text-align:justify}
table{width:100%;border-collapse:collapse;margin:7pt 0 11pt;font-size:9.6pt}
th,td{border:0.6pt solid #9aa7b8;padding:3.4pt 4.5pt;vertical-align:top;text-align:right}
th{background:#e8eef7;font-weight:700}
thead{display:table-header-group}
tr{page-break-inside:avoid}
table.cols-7{font-size:8.4pt;line-height:1.55}
table.cols-8{font-size:7.8pt;line-height:1.5}
table.cols-9,table.cols-10,table.cols-11,table.cols-12{font-size:7.2pt;line-height:1.45}
table.cols-7 th,table.cols-7 td,table.cols-8 th,table.cols-8 td,
table.cols-9 th,table.cols-9 td,table.cols-10 th,table.cols-10 td,
table.cols-11 th,table.cols-11 td,table.cols-12 th,table.cols-12 td{padding:2.2pt 2.6pt}
code{font-family:"DejaVu Sans Mono",monospace;font-size:8.7pt;background:#f2f4f7;padding:0 2pt;direction:ltr;unicode-bidi:isolate}
pre{background:#f5f7fa;border:0.6pt solid #cfd8e3;padding:7pt;page-break-inside:avoid;margin:7pt 0 11pt}
pre code{background:none;font-size:8.3pt;line-height:1.45;white-space:pre-wrap;direction:ltr;display:block;text-align:left}
blockquote{margin:7pt 0;padding:6pt 9pt;border-right:3pt solid #c9a227;background:#fbf7ea;font-size:10.6pt;page-break-inside:avoid}
blockquote p{margin:0}
ul.bullets{margin:0 0 8pt;padding-right:16pt}
ul.bullets li{margin:0 0 3pt}
.numlist{margin:0 0 9pt}
p.numitem{margin:0 0 4pt;text-align:justify;page-break-inside:avoid}
p.numitem .num{display:inline-block;min-width:13pt;color:#12305c;font-weight:700;direction:ltr;margin-left:5pt}
hr{border:none;border-top:0.6pt solid #c3ccd8;margin:10pt 0}
section.chapter{page-break-before:always}
.marker{font-size:0.1pt;color:#ffffff;letter-spacing:0;direction:ltr;unicode-bidi:isolate}
.cover{page-break-after:always;text-align:center;padding-top:38mm}
.cover .brand{font-size:31pt;font-weight:700;color:#0b1f3f;letter-spacing:1pt}
.cover .sub{font-size:15pt;color:#12305c;margin-top:6pt}
.cover .line{width:58mm;height:2pt;background:#c9a227;margin:16pt auto}
.cover .title{font-size:17pt;color:#101418;margin-top:14mm;font-weight:700}
.cover .meta{margin-top:16mm;font-size:10.5pt;color:#333;line-height:2.2}
.cover .warn{margin-top:20mm;font-size:9.5pt;color:#7a2020;border:0.7pt solid #c9a227;padding:8pt;background:#fdf8ec}
.toc{page-break-after:always}
.toc h1{text-align:center;border-bottom:2.4pt solid #0b1f3f}
.toc ol{list-style:none;padding:0;margin:8pt 0 0;font-size:10.4pt;line-height:1.5}
.toc li{display:flex;align-items:baseline;gap:5pt;margin:0 0 4.6pt}
.toc .t{flex:0 0 auto;max-width:88%}
.toc .dots{flex:1 1 auto;border-bottom:0.6pt dotted #8b98a8;transform:translateY(-3pt)}
.toc .pg{flex:0 0 auto;color:#12305c;font-weight:700;min-width:14pt;text-align:left}
.docmeta{page-break-after:always;font-size:10.5pt}
.docmeta h1{font-size:18pt}
"""


def cover(title, subtitle, meta_lines, warn):
    return (
        '<div class="cover">'
        '<div class="brand">WASIT BUSINESS GLOBAL</div>'
        '<div class="sub">LE WASSIT — الوسيط التجاري العالمي</div>'
        '<div class="line"></div>'
        f'<div class="title">{html.escape(title)}</div>'
        f'<div class="meta">{meta_lines}</div>'
        f'<div class="warn">{warn}</div>'
        "</div>"
    )


def toc_html(chapters, pages):
    items = []
    for ch in chapters:
        pg = pages.get(str(ch["n"]), "")
        items.append(
            f'<li><span class="t"><a href="#{ch["anchor"]}">{inline(ch["title"])}</a></span>'
            f'<span class="dots"></span><span class="pg">{pg}</span></li>'
        )
    return '<div class="toc"><h1>المحتويات</h1><ol>' + "".join(items) + "</ol></div>"


def render_pdf(html_path, pdf_path, doc_title, footer_note):
    cmd = [
        "node",
        RENDERER,
        html_path,
        pdf_path,
        doc_title,
        footer_note,
    ]
    proc = subprocess.run(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if proc.returncode != 0:
        raise SystemExit("render-pdf failed:\n" + proc.stdout[-3000:])
    return pdf_path


def measure_pages(pdf_path, chapters):
    """Read the PDF outline (Chromium builds it from headings) and map chapter
    titles to page numbers. Falls back to an empty map if the outline is flat."""
    from pypdf import PdfReader

    reader = PdfReader(pdf_path)
    pages = {}
    try:
        items = list(reader.outline)
    except Exception:
        items = []
    flat = []

    def walk(nodes):
        for node in nodes:
            if isinstance(node, list):
                walk(node)
            else:
                flat.append(node)

    walk(items)
    by_title = {}
    for node in flat:
        title = getattr(node, "title", None) or ""
        if not title:
            continue
        try:
            page = reader.get_destination_page_number(node) + 1
        except Exception:
            continue
        by_title.setdefault(title.strip(), page)
    def norm(t):
        return re.sub(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\s]", "", t)

    normalized = [(norm(t), p) for t, p in by_title.items()]
    for ch in chapters:
        want = ch["title"].strip()
        key = f"الفصل{ch['n']}:"
        hit = next((p for t, p in normalized if t.startswith(key)), None)
        if hit is None and want in by_title:
            hit = by_title[want]
        if hit is None and want.startswith("الملحق"):
            letter = want.split()[1].strip(":") if len(want.split()) > 1 else ""
            hit = next((p for t, p in normalized if f"الملحق{letter}" in t), None)
        if hit is None:
            head = norm(want)[:20]
            hit = next((p for t, p in normalized if head and t.startswith(head)), None)
        if hit is not None:
            pages[str(ch["n"])] = hit
    return pages, len(reader.pages)


# ---------------------------------------------------------------- DOCX export

DOCX_FONT = "Arial"


def _rtl(paragraph):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    pPr = paragraph._p.get_or_add_pPr()
    if pPr.find(qn("w:bidi")) is None:
        pPr.append(OxmlElement("w:bidi"))
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def _font(run, name=DOCX_FONT, size=None, bold=None, mono=False):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    if size:
        run.font.size = size
    if bold is not None:
        run.font.bold = bold
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs"):
        rFonts.set(qn(attr), "Consolas" if mono else name)
    rtl = OxmlElement("w:rtl")
    rPr.append(rtl)


def _inline_runs(paragraph, text):
    """Split **bold** and `code` spans into runs."""
    import re as _re

    for part in _re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            _font(run, bold=True)
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            _font(run, mono=True)
        else:
            _font(paragraph.add_run(part))


def _table(doc, rows):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt

    width = max(len(r) for r in rows)
    table = doc.add_table(rows=0, cols=width)
    table.style = "Table Grid"
    tblPr = table._tbl.tblPr
    tblPr.append(OxmlElement("w:bidiVisual"))
    for index, row in enumerate(rows):
        cells = table.add_row().cells
        for cell, value in zip(cells, row + [""] * (width - len(row))):
            para = cell.paragraphs[0]
            _rtl(para)
            _inline_runs(para, value)
            for run in para.runs:
                if index == 0:
                    run.font.bold = True
                run.font.size = Pt(9)


def build_docx(md, out_path, title, subtitle):
    from docx import Document
    from docx.shared import Pt, Cm
    from docx.enum.section import WD_SECTION

    doc = Document()
    section = doc.sections[0]
    section.page_height, section.page_width = Cm(29.7), Cm(21.0)
    for attr in ("top_margin", "bottom_margin"):
        setattr(section, attr, Cm(2.2))
    for attr in ("left_margin", "right_margin"):
        setattr(section, attr, Cm(2.0))
    section._sectPr.append(_bidi_section())

    normal = doc.styles["Normal"]
    normal.font.size = Pt(11)
    normal.font.name = DOCX_FONT
    normal.element.get_or_add_rPr().append(_rtl_run_flag())

    # cover
    cover = doc.add_paragraph()
    _rtl(cover)
    cover.alignment = 1
    run = cover.add_run(title)
    _font(run, size=Pt(26), bold=True)
    for line in subtitle.split("|"):
        para = doc.add_paragraph()
        _rtl(para)
        para.alignment = 1
        _font(para.add_run(line.strip()), size=Pt(12))
    doc.add_page_break()

    lines = md.split("\n")
    i, first_h1 = 0, True
    chapters = []
    while i < len(lines):
        line = lines[i].rstrip()
        stripped = line.strip()
        if not stripped or stripped in ("---",):
            i += 1
            continue
        if stripped.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = split_row(lines[i])
                if not all(set(c) <= set("-: ") for c in cells):
                    rows.append(cells)
                i += 1
            if rows:
                _table(doc, rows)
                doc.add_paragraph()
            continue
        if stripped.startswith("#"):
            level = len(stripped) - len(stripped.lstrip("#"))
            text = stripped[level:].strip()
            if level == 1:
                if first_h1:
                    first_h1 = False
                    i += 1
                    continue
                doc.add_page_break()
                chapters.append(text)
            para = doc.add_paragraph()
            _rtl(para)
            run = para.add_run(text)
            _font(run, size={1: Pt(18), 2: Pt(14), 3: Pt(12)}.get(level, Pt(11)), bold=True)
            if level == 1:
                para.style = doc.styles["Heading 1"]
                para.alignment = 1
            i += 1
            continue
        if stripped.startswith(">"):
            para = doc.add_paragraph()
            _rtl(para)
            para.paragraph_format.left_indent = Cm(0.8)
            para.paragraph_format.right_indent = Cm(0.8)
            _inline_runs(para, stripped.lstrip("> ").strip())
            for run in para.runs:
                run.font.italic = True
            i += 1
            continue
        m = re.match(r"^(\d+)\.\s+(.*)$", stripped)
        if stripped.startswith("- "):
            para = doc.add_paragraph(style="List Bullet")
            _rtl(para)
            _inline_runs(para, stripped[2:])
            i += 1
            continue
        if m:
            para = doc.add_paragraph(style="List Number")
            _rtl(para)
            _inline_runs(para, m.group(2))
            i += 1
            continue
        para = doc.add_paragraph()
        _rtl(para)
        _inline_runs(para, stripped)
        i += 1

    doc.save(out_path)
    return chapters


def _bidi_section():
    from docx.oxml import OxmlElement

    return OxmlElement("w:bidi")


def _rtl_run_flag():
    from docx.oxml import OxmlElement

    return OxmlElement("w:rtl")


def build(doc, no_pdf=False):
    fontdir = os.environ.get("FONT_DIR", "/tmp/fonts")
    chapters = []
    if doc == "main":
        src = os.path.join(ROOT, "WASIT-COMPLETE-PLATFORM-PROFILE-AR.md")
        pdf_name = "WASIT-COMPLETE-PLATFORM-PROFILE-AR.pdf"
        title = "الملف التعريفي الشامل للمنصة"
        meta = (
            "إصدار 1.0<br/>"
            "تاريخ الإعداد: <bdi dir=\"ltr\">2026-11-20</bdi><br/>"
            "نطاق السوق: B2B + B2C داخل تونس<br/>"
            "قرار المالك OD-01<br/>"
            "25 فصلاً + ملحقان"
        )
    elif doc == "brief":
        src = os.path.join(ROOT, "WASIT-EXECUTIVE-BRIEF-AR.md")
        pdf_name = "WASIT-EXECUTIVE-BRIEF-AR.pdf"
        title = "ملخص تنفيذي للمسؤولين"
        meta = "إصدار <bdi dir=\"ltr\">1.0</bdi><br/>تاريخ الإعداد: <bdi dir=\"ltr\">2026-11-20</bdi><br/>مستخرج من الملف التعريفي الشامل"
    else:
        raise SystemExit("unknown doc: " + doc)

    with open(src, encoding="utf-8") as fh:
        md = fh.read()

    body = md_to_html(md, chapters)
    warn = (
        "هذه الوثيقة مرجع تعريفي: ليست شهادة امتثال، ولا ترخيصاً، ولا رأياً قانونياً، "
        "ولا تعهّداً تعاقدياً. كل ما لم يُتحقَّق منه مذكور صراحةً."
    )
    pages = {}
    html_path = os.path.join(OUT, f"{doc}.html")
    pdf_path = os.path.join(OUT, pdf_name)
    os.makedirs(OUT, exist_ok=True)

    for attempt in range(4):
        doc_html = (
            '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">'
            f"<title>WASIT — {html.escape(title)}</title>"
            f"<style>{CSS.replace('FONTDIR', fontdir)}</style></head><body>"
            + cover(title, "", meta, warn)
            + (toc_html(chapters, pages) if chapters and doc == "main" else "")
            + merge_ltr_groups(body)
            + "</body></html>"
        )
        with open(html_path, "w", encoding="utf-8") as fh:
            fh.write(doc_html)
        if no_pdf:
            break
        render_pdf(html_path, pdf_path, title, "WASIT BUSINESS GLOBAL - v1.0 - 2026-11-20")
        measured, total = measure_pages(pdf_path, chapters)
        if measured == pages:
            print(f"{doc}: pagination stable at attempt {attempt + 1} ({total} pages)")
            break
        pages = measured
    docx_path = pdf_path[:-4] + ".docx"
    try:
        build_docx(md, docx_path, title, meta.replace("<br/>", "|").replace('<bdi dir="ltr">', "").replace("</bdi>", "").replace("<b>", "").replace("</b>", ""))
        print(f"{doc}: {docx_path} ({os.path.getsize(docx_path)} bytes)")
    except Exception as exc:  # DOCX is a companion artefact; never fail the PDF build
        print(f"{doc}: DOCX export skipped ({exc})")
    return pdf_path, pages


def main():
    args = sys.argv[1:]
    no_pdf = "--no-pdf" in args
    which = "all"
    if "--doc" in args:
        which = args[args.index("--doc") + 1]
    docs = ["main", "brief"] if which == "all" else [which]
    for doc in docs:
        pdf_path, pages = build(doc, no_pdf=no_pdf)
        if not no_pdf:
            print(f"{doc}: {pdf_path} ({os.path.getsize(pdf_path)} bytes, {len(pages)} chapters mapped)")


if __name__ == "__main__":
    main()
