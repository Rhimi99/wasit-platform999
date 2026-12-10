"""Static delivery server: serves the PDFs as direct downloads (attachment)."""
import http.server
import os
import socketserver

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "WASIT-PROFILE-2026-11-20")
PORT = int(os.environ.get("DELIVERY_PORT", "12001"))

INDEX = """<!doctype html>
<html lang="ar" dir="rtl"><meta charset="utf-8">
<title>WASIT — تسليم الوثائق</title>
<style>
body{font-family:system-ui,sans-serif;background:#050c24;color:#e8eefc;margin:0;padding:48px}
h1{font-size:22px;margin:0 0 6px}p{color:#9fb0d0;margin:0 0 28px}
a.card{display:block;background:#0d1733;border:1px solid #22305c;border-radius:10px;
padding:18px 20px;margin:0 0 14px;text-decoration:none;color:#e8eefc}
a.card:hover{border-color:#c9a227}
b{display:block;font-size:16px;margin-bottom:6px}
span{color:#9fb0d0;font-size:13px;direction:ltr;display:block}
</style>
<h1>WASIT BUSINESS GLOBAL — ملفات التسليم</h1>
<p>إصدار 1.0 · 2026-11-20 · اضغط للتحميل المباشر</p>
<a class="card" href="/WASIT-COMPLETE-PLATFORM-PROFILE-AR.pdf" download>
  <b>الملف التعريفي الشامل للمنصة</b>
  <span>WASIT-COMPLETE-PLATFORM-PROFILE-AR.pdf · 63 صفحة · 2.1 MB</span></a>
<a class="card" href="/WASIT-EXECUTIVE-BRIEF-AR.pdf" download>
  <b>الملخص التنفيذي للمسؤولين</b>
  <span>WASIT-EXECUTIVE-BRIEF-AR.pdf · 5 صفحات · 214 KB</span></a>
<a class="card" href="/SHA256SUMS.txt"><b>بصمات التحقّق</b><span>SHA256SUMS.txt</span></a>
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            body = INDEX.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        if self.path.lower().endswith(".pdf"):
            name = os.path.basename(self.path)
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
            self.send_header("Cache-Control", "public, max-age=300")
        super().end_headers()


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


with Server(("0.0.0.0", PORT), Handler) as httpd:
    print(f"serving {ROOT} on :{PORT}", flush=True)
    httpd.serve_forever()
