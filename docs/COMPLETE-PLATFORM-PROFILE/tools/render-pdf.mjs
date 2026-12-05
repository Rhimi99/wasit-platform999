// Render an HTML file to A4 PDF with a running footer (page x / y) and a
// clickable outline built from the document headings.
//
// usage: node tools/render-pdf.mjs <html> <pdf> <docTitle> <footerNote>
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// playwright is installed at the repo root, not next to this file
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(path.join(repoRoot, 'package.json'));
const { chromium } = require('playwright');

const [, , htmlPath, pdfPath, docTitle = 'WASIT', footerNote = ''] = process.argv;
if (!htmlPath || !pdfPath) {
  console.error('usage: node render-pdf.mjs <html> <pdf> <title> <footer>');
  process.exit(2);
}

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Prefer the distro Chromium (already present in this image) over the
// Playwright bundle, which may not be downloaded.
const candidates = [process.env.CHROMIUM, '/usr/bin/chromium', '/usr/bin/google-chrome'].filter(Boolean);
const executablePath = candidates.find((p) => { try { return require('node:fs').existsSync(p); } catch { return false; } });
const browser = await chromium.launch({ args: ['--no-sandbox'], ...(executablePath ? { executablePath } : {}) });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.resolve(htmlPath)).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    outline: true,
    tagged: true,
    headerTemplate: `<div style="width:100%;font-size:7.5pt;color:#6b7785;font-family:serif;padding:0 17mm;direction:rtl;text-align:center"><span dir="rtl">${escapeHtml(docTitle)}</span></div>`,
    footerTemplate: `<div style="width:100%;font-size:8pt;color:#3d4753;font-family:serif;padding:0 17mm;direction:ltr;display:flex;justify-content:space-between;align-items:center">
      <span dir="ltr">${escapeHtml(footerNote)}</span>
      <span dir="ltr"><span class="pageNumber"></span> / <span class="totalPages"></span></span>
    </div>`,
    margin: { top: '20mm', right: '17mm', bottom: '22mm', left: '17mm' },
  });
} finally {
  await browser.close();
}
console.log('pdf:', pdfPath);
