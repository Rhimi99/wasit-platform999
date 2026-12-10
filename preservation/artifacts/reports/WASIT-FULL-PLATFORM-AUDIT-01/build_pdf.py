"""Render the WASIT audit report (Arabic) to a print-ready PDF.

Source of truth: source-report.md (verbatim copy of the WASIT-FULL-PLATFORM-AUDIT-01 report).
This script only formats; it never edits the audit findings.
"""

import html
import os
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent

# Bitmap (CBDT) emoji fonts cannot be relied on in every PDF viewer; Symbola keeps
# the status glyphs vector, and their colour comes from CSS.
os.environ.setdefault("FONTCONFIG_FILE", str(BASE / "fonts-noemoji.conf"))

import markdown
from weasyprint import HTML
SOURCE = BASE / "source-report.md"
OUT_HTML = BASE / "report.html"
OUT_PDF = BASE / "WASIT-FULL-PLATFORM-AUDIT-01-AR.pdf"

AUDIT_SHA = "aa573e702b4ccca9f23283e08c21a08c074e13c0"
AUDIT_DATE = "2026-12-03"

raw = SOURCE.read_text(encoding="utf-8").strip()
raw = re.sub(r"^<div dir=\"rtl\">\s*", "", raw)
raw = re.sub(r"</div>\s*$", "", raw)

# Split the preamble (title block) from the numbered body.
parts = re.split(r"\n(?=## 0\.)", raw, maxsplit=1)
preamble, body = parts[0], parts[1]

# Assign stable ids to headings so the table of contents can page-reference them.
headings = []  # (level, text, id)
counter = {"h2": 0, "h3": 0}
lines = body.split("\n")
for i, line in enumerate(lines):
    m = re.match(r"^(#{2,3})\s+(.*)$", line)
    if not m:
        continue
    level = len(m.group(1))
    text = m.group(2).strip()
    if level == 2:
        counter["h2"] += 1
        hid = f"sec{counter['h2']}"
    else:
        counter["h3"] += 1
        hid = f"sub{counter['h3']}"
    headings.append((level, text, hid))
    needs_break = level == 2 and (text[:1].isdigit() or text.startswith("ملحق أ"))
    attrs = f"{{#{hid} .sec-break}}" if needs_break else f"{{#{hid}}}"
    lines[i] = f"{m.group(1)} {text} {attrs}"
body = "\n".join(lines)

md = markdown.Markdown(extensions=["tables", "fenced_code", "attr_list", "sane_lists"])
body_html = md.convert(body)


def strip_md(text: str) -> str:
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"`(.+?)`", r"\1", text)
    return text.strip()


# --- table of contents -------------------------------------------------------
def build_toc(page_map=None):
    page_map = page_map or {}
    rows = []
    for level, text, hid in headings:
        cls = "toc-l2" if level == 2 else "toc-l3"
        page = page_map.get(hid, "")
        rows.append(
            f'<li class="{cls}"><a href="#{hid}"><span class="toc-t">{html.escape(strip_md(text))}</span>'
            f'<span class="pg">{page}</span></a></li>'
        )
    return '<ol class="toc">' + "\n".join(rows) + "</ol>"

# --- severity / priority / score chips --------------------------------------
SEV = {
    "Critical": "sev-critical",
    "High": "sev-high",
    "Medium": "sev-medium",
    "Low": "sev-low",
    "Improvement": "sev-improve",
}
for word, cls in SEV.items():
    body_html = re.sub(
        rf"<td>\s*(?:<strong>)?{word}(?:</strong>)?\s*</td>",
        f'<td><span class="chip {cls}">{word}</span></td>',
        body_html,
    )
for p in ("P0", "P1", "P2", "P3"):
    body_html = re.sub(
        rf"<td>\s*(?:<strong>)?{p}(?:</strong>)?\s*</td>",
        f'<td><span class="chip chip-{p.lower()}">{p}</span></td>',
        body_html,
    )


def score_chip(match: re.Match) -> str:
    value = int(match.group(1))
    cls = "score-good" if value >= 80 else ("score-mid" if value >= 60 else "score-low")
    return f'<td><span class="score {cls}">{value}</span></td>'


def mark_symbols(html_text):
    for ch, cls in (("\u2705", "ok"), ("\u274c", "no"), ("\u26a0\ufe0f", "warn"), ("\u26a0", "warn")):
        html_text = html_text.replace(ch, f'<span class="sym {cls}">{ch.replace(chr(0xfe0f), "")}</span>')
    return html_text


body_html = mark_symbols(body_html)


body_html = re.sub(r"<td><strong>(\d{2,3})</strong></td>", score_chip, body_html)


ARCH_HTML = """
<div class="arch">
  <div class="row">
    <div class="box"><b>Cloudflare</b><span>خارجي / غير مُتحقَّق</span></div>
    <div class="arw">⟵ HTTPS</div>
    <div class="box"><b>nginx :80</b><span>رؤوس أمان</span></div>
    <div class="arw">⟵ proxy /api</div>
    <div class="box"><b>Hono API :3000</b><span>41 وحدة · 409 مسار</span></div>
  </div>
  <div class="note">nginx يقدّم الواجهة الثابتة · Hono يقرأ ويكتب في قاعدة البيانات · SPA ينادي API على نفس الأصل (/api)</div>
  <div class="row">
    <div class="box"><b>React/Vite SPA</b><span>91 مساراً · 37k سطراً</span></div>
    <div class="arw">⟷</div>
    <div class="box"><b>PostgreSQL 16/17</b><span>125 جدولاً · 53 ترحيلاً</span></div>
  </div>
  <div class="note">مكوّنات تابعة لـAPI</div>
  <div class="row">
    <div class="box"><b>SMTP/SMS</b><span>log الآن</span></div>
    <div class="box"><b>مزوّد دفع</b><span>غير مفعّل</span></div>
    <div class="box"><b>مزوّد AI</b><span>حتمي الآن</span></div>
    <div class="box"><b>تخزين وسائط</b><span>محلي</span></div>
  </div>
</div>
"""
body_html = re.sub(
    r"<pre><code[^>]*>(?:(?!</code></pre>).)*Cloudflare(?:(?!</code></pre>).)*</code></pre>",
    ARCH_HTML,
    body_html,
    flags=re.S,
)

# Paths, SHAs and test names inside tables read left-to-right.
body_html = re.sub(r"<code>", '<code dir="ltr">', body_html)

CSS = """
@page {
  size: A4;
  margin: 20mm 15mm 18mm 15mm;
  @bottom-right {
    content: "WASIT BUSINESS GLOBAL";
    font-family: "Amiri"; font-size: 7.5pt; color: #64748b;
  }
  @bottom-left {
    content: "صفحة " counter(page) " من " counter(pages);
    font-family: "Amiri"; font-size: 7.5pt; color: #64748b;
  }
  @bottom-center {
    content: "WASIT-FULL-PLATFORM-AUDIT-01 · تقرير داخلي";
    font-family: "Amiri"; font-size: 7.5pt; color: #94a3b8;
  }
}
@page cover { margin: 0; @bottom-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } }

html { font-family: "Amiri", "Symbola", "DejaVu Sans", serif; font-size: 10.4pt; color: #1e293b; }
body { margin: 0; line-height: 1.72; text-align: justify; text-justify: inter-word; }

/* ---------- cover ---------- */
.cover { page: cover; height: 297mm; width: 210mm; position: relative; background: #050c24; color: #e8eefc; break-after: page; }
.cover .band { position: absolute; top: 0; inset-inline: 0; height: 12mm; background: #b08d3f; }
.cover .inner { padding: 40mm 22mm 0 22mm; }
.cover .brand { font-family: "Amiri"; font-size: 13pt; letter-spacing: .32em; color: #c9a55a; }
.cover .brand small { display: block; font-size: 9.5pt; letter-spacing: .42em; color: #8fa2c7; margin-top: 3mm; }
.cover h1 { font-size: 34pt; line-height: 1.25; margin: 22mm 0 4mm 0; color: #ffffff; font-weight: 700; }
.cover .code { font-family: "DejaVu Sans Mono", monospace; font-size: 11pt; color: #c9a55a; letter-spacing: .06em; }
.cover .subtitle { font-size: 15pt; margin-top: 9mm; color: #dbe4f7; line-height: 1.6; }
.cover .rule { height: 2px; background: linear-gradient(to left, #b08d3f, rgba(176,141,63,0)); margin: 12mm 0 10mm 0; }
.cover dl { display: grid; grid-template-columns: 42mm 1fr; gap: 3.5mm 6mm; font-size: 10pt; margin: 0; }
.cover dt { color: #8fa2c7; }
.cover dd { margin: 0; color: #eef3ff; }
.cover dd.mono { font-family: "DejaVu Sans Mono", monospace; font-size: 8.8pt; direction: ltr; text-align: left; }
.cover .foot { position: absolute; bottom: 20mm; left: 22mm; right: 22mm; border-top: 1px solid #24345c; padding-top: 6mm; font-size: 9pt; color: #93a6cc; }
.cover .foot table { width: 100%; border-collapse: collapse; }
.cover .foot td { padding: 0; vertical-align: middle; border: none; background: transparent; }
.cover .foot td.l { text-align: right; }
.cover .foot td.r { text-align: left; }
.cover .stamp { border: 1px solid #b08d3f; color: #c9a55a; padding: 2mm 4mm; font-size: 8.5pt; letter-spacing: .12em; }

/* ---------- document info + toc ---------- */
.docinfo { background: #f5f7fb; border-inline-start: 4px solid #0b1f3a; padding: 5mm 6mm; font-size: 9.2pt; margin: 0 0 8mm 0; }
.docinfo p { margin: 1.2mm 0; }
.docinfo code { background: #e8edf6; white-space: nowrap; }
.toc-title { font-size: 17pt; color: #0b1f3a; border-bottom: 2px solid #b08d3f; padding-bottom: 2mm; margin: 0 0 6mm 0; }
ol.toc { list-style: none; margin: 0; padding: 0; font-size: 10pt; }
ol.toc li { margin: 0; padding: 0; }
ol.toc li.toc-l3 { font-size: 9pt; padding-inline-start: 9mm; color: #475569; }
ol.toc a { text-decoration: none; color: inherit; display: block; position: relative; padding: 1.1mm 0 1.1mm 12mm; border-bottom: 1px dotted #cbd5e1; }
ol.toc .pg { position: absolute; left: 0; top: 1.1mm; color: #0b1f3a; font-weight: 700; font-size: 9pt; }
ol.toc li.toc-l3 > a { border-bottom: none; padding-top: .7mm; padding-bottom: .7mm; }
ol.toc li.toc-l3 > a .pg { top: .7mm; }


/* ---------- status symbols ---------- */
.sym { font-family: "Symbola", "DejaVu Sans", serif; font-size: .95em; }
.sym.ok { color: #15803d; }
.sym.no { color: #b91c1c; }
.sym.warn { color: #b45309; }

/* ---------- architecture diagram ---------- */
.arch { border: 1px solid #dbe3ef; background: #f6f9fd; border-radius: 2mm; padding: 5mm 4mm; margin: 3mm 0 6mm 0; font-size: 8.4pt; }
.arch .row { display: flex; align-items: stretch; justify-content: center; gap: 2mm; margin: 0 0 2mm 0; }
.arch .box { flex: 0 0 auto; border: 1px solid #b9c6db; background: #ffffff; border-radius: 1.5mm; padding: 2mm 3mm; text-align: center; min-width: 30mm; }
.arch .box b { display: block; font-size: 9pt; color: #0b1f3a; direction: ltr; }
.arch .box span { display: block; color: #475569; font-size: 7.8pt; }
.arch .arw { align-self: center; color: #b08d3f; font-weight: 700; font-size: 8pt; white-space: nowrap; }
.arch .note { text-align: center; color: #64748b; font-size: 7.8pt; margin: 1mm 0 3mm 0; }

/* ---------- headings ---------- */
h1 { font-size: 20pt; }
h2 { font-size: 15pt; color: #0b1f3a; margin: 8mm 0 5mm 0; padding: 0 0 2mm 0; border-bottom: 2px solid #b08d3f; break-after: avoid; }
h2.sec-break { break-before: page; margin-top: 0; }
h2:first-of-type { }
h3 { font-size: 12pt; color: #0b1f3a; margin: 7mm 0 3mm 0; break-after: avoid; }
h4 { font-size: 10.6pt; color: #334155; break-after: avoid; }
p { margin: 0 0 3mm 0; orphans: 2; widows: 2; }
strong { color: #0b1f3a; }
hr { border: none; border-top: 1px solid #e2e8f0; margin: 6mm 0; }
ul, ol { margin: 0 0 3.5mm 0; padding-inline-start: 7mm; }
li { margin: 0 0 1.4mm 0; }

/* ---------- tables ---------- */
table { width: 100%; border-collapse: collapse; margin: 3mm 0 6mm 0; font-size: 8.4pt; line-height: 1.5; }
thead { display: table-header-group; }
tfoot { display: table-footer-group; }
tr { break-inside: avoid; }
th { background: #0b1f3a; color: #ffffff; font-weight: 700; text-align: start; padding: 2.1mm 2.2mm; border: 1px solid #0b1f3a; font-size: 8.4pt; }
td { padding: 1.9mm 2.2mm; border: 1px solid #dbe3ef; vertical-align: top; unicode-bidi: plaintext; }
tbody tr:nth-child(even) td { background: #f7f9fc; }
table code { font-size: 7.6pt; }

code { font-family: "DejaVu Sans Mono", monospace; background: #eef2f8; padding: 0 .8mm; border-radius: 1mm; font-size: 8.4pt; unicode-bidi: isolate; }
pre { background: #f4f7fc; border: 1px solid #dbe3ef; border-radius: 1.5mm; padding: 3mm; font-size: 7.8pt; line-height: 1.45; direction: ltr; text-align: left; break-inside: avoid; overflow-wrap: anywhere; white-space: pre-wrap; }
pre code { background: none; padding: 0; }
blockquote { margin: 3mm 0; padding: 3mm 5mm; background: #f5f7fb; border-inline-start: 4px solid #b08d3f; color: #334155; }

/* ---------- chips ---------- */
.chip { display: inline-block; padding: .3mm 2mm; border-radius: 1.2mm; font-size: 7.6pt; font-weight: 700; color: #fff; letter-spacing: .02em; }
.sev-critical { background: #991b1b; }
.sev-high { background: #c2410c; }
.sev-medium { background: #b45309; }
.sev-low { background: #0f766e; }
.sev-improve { background: #475569; }
.chip-p0 { background: #991b1b; }
.chip-p1 { background: #c2410c; }
.chip-p2 { background: #b45309; }
.chip-p3 { background: #64748b; }
.score { display: inline-block; min-width: 9mm; text-align: center; padding: .6mm 1.5mm; border-radius: 1.2mm; font-weight: 700; color: #fff; font-size: 8.6pt; }
.score-good { background: #15803d; }
.score-mid { background: #b45309; }
.score-low { background: #b91c1c; }
"""

COVER = f"""
<section class="cover">
  <div class="band"></div>
  <div class="inner">
    <div class="brand">LE WASSIT<small>BUSINESS GLOBAL</small></div>
    <h1>التقرير الشامل للتدقيق<br>التقني والتجاري والأمني والوظيفي</h1>
    <div class="code">WASIT-FULL-PLATFORM-AUDIT-01</div>
    <div class="subtitle">تدقيق مستقل لمنصة الوساطة التجارية B2B / B2C<br>من الألف إلى الياء — إصدار موجّه لمالك المنصة والمدير العام</div>
    <div class="rule"></div>
    <dl>
      <dt>تاريخ التقرير</dt><dd>{AUDIT_DATE}</dd>
      <dt>SHA الذي جرى تدقيقه</dt><dd class="mono">{AUDIT_SHA}</dd>
      <dt>المستودع</dt><dd class="mono">Rhimi99/wasit-platform999</dd>
      <dt>الفرع</dt><dd class="mono">master</dd>
      <dt>مسار العمل</dt><dd class="mono">/workspace/project/wasit-platform999</dd>
      <dt>نوع المهمة</dt><dd>تدقيق فقط — لا تعديل، لا دمج، لا نشر</dd>
    </dl>
  </div>
  <div class="foot">
    <table><tr>
      <td class="l">تقرير داخلي — سري · معدّ لمالك المنصة والمدير العام</td>
      <td class="r"><span class="stamp">AUDIT ONLY</span></td>
    </tr></table>
  </div>
</section>
"""

meta_lines = [ln.strip() for ln in preamble.splitlines() if ln.strip().startswith("**")]
preamble_html = "".join(
    markdown.markdown(ln, extensions=["tables", "fenced_code"]) for ln in meta_lines
)
preamble_html = re.sub(r"<code>", '<code dir="ltr">', preamble_html)

def build_html(toc_html):
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>WASIT-FULL-PLATFORM-AUDIT-01 — التقرير الشامل للتدقيق</title>
<meta name="author" content="WASIT BUSINESS GLOBAL — Platform Audit">
<meta name="description" content="تدقيق شامل لمنصة WASIT BUSINESS GLOBAL على SHA {AUDIT_SHA}">
<style>{CSS}</style>
</head>
<body>
{COVER}
<section>
  <div class="docinfo">{preamble_html}</div>
  <div class="toc-title">فهرس المحتويات</div>
  {toc_html}
</section>
{body_html}
</body>
</html>
"""


def bookmark_pages(document):
    """Map heading order -> printed page number, using the PDF outline."""
    flat = []

    def walk(items):
        for item in items:
            if isinstance(item, tuple) and len(item) >= 3:
                flat.append(item)
                walk(item[2])
            elif isinstance(item, list):
                walk(item)

    walk(document.make_bookmark_tree())
    flat = flat[1:]  # drop the cover title
    assert len(flat) == len(headings), (len(flat), len(headings))
    return {hid: flat[i][1][0] + 1 for i, (_, _, hid) in enumerate(headings)}


page_map = {}
for attempt in range(3):
    doc = HTML(string=build_html(build_toc(page_map)), base_url=str(BASE)).render()
    fresh = bookmark_pages(doc)
    if fresh == page_map:
        break
    page_map = fresh
else:
    doc = HTML(string=build_html(build_toc(page_map)), base_url=str(BASE)).render()

OUT_HTML.write_text(build_html(build_toc(page_map)), encoding="utf-8")
doc.write_pdf(str(OUT_PDF))
print("written:", OUT_PDF, OUT_PDF.stat().st_size, "bytes")
print("pages:", len(doc.pages))
print("headings:", len(headings), "| h2:", counter["h2"], "| h3:", counter["h3"])
print("toc:", page_map)
