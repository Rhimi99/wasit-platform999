#!/usr/bin/env node
// EDGE-01 — فحص قبول للحافة الخارجية. قراءة فقط، طلب واحد لكل فحص، بلا حمل.
//
//   node scripts/edge/verify-edge.mjs --url https://app.wasit.tn [--expect-cloudflare] [--json] [--insecure]
//
// يتحقق من: TLS (الإصدار والصلاحية)، HSTS، CSP، تسريب إصدار الخادم، إعادة توجيه
// HTTP→HTTPS، ووجود cf-ray عند توقّع Cloudflare. لا يعدّل شيئًا ولا يُصادِق على
// أي شيء: النتيجة دليل فحص فقط.
//
// الخروج: 0 = كل الفحوص ناجحة · 1 = فحص فاشل · 2 = خطأ استخدام/شبكة.

import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { connect as tlsConnect } from 'node:tls';
import { URL } from 'node:url';

const args = process.argv.slice(2);
const getArg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const target = getArg('--url');
const expectCloudflare = args.includes('--expect-cloudflare');
const asJson = args.includes('--json');
// staging / self-signed origins only; never needed against a real edge.
const insecure = args.includes('--insecure');

if (!target) {
  console.error('usage: verify-edge.mjs --url https://host [--expect-cloudflare] [--json]');
  process.exit(2);
}

let url;
try {
  url = new URL(target);
} catch {
  console.error(`invalid url: ${target}`);
  process.exit(2);
}
if (url.protocol !== 'https:') {
  console.error('refusing to run over plain http: this check is about the https edge');
  process.exit(2);
}

const results = [];
const record = (name, ok, detail) => results.push({ name, ok, detail });

function fetchHead(u, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = lib(
      u,
      {
        method: 'GET',
        timeout: timeoutMs,
        rejectUnauthorized: !insecure,
        headers: { 'user-agent': 'wasit-edge-check/1' },
      },
      (res) => {
        res.resume();
        resolve({ status: res.statusCode ?? 0, headers: res.headers });
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

function tlsProbe(host, port = 443) {
  return new Promise((resolve, reject) => {
    const socket = tlsConnect({ host, port, servername: host, rejectUnauthorized: false });
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate();
      const out = {
        protocol: socket.getProtocol(),
        cipher: socket.getCipher()?.name ?? null,
        validTo: cert?.valid_to ? new Date(cert.valid_to) : null,
        authorized: socket.authorized,
      };
      socket.end();
      resolve(out);
    });
    socket.once('error', reject);
  });
}

const main = async () => {
  const head = await fetchHead(url);

  const hsts = head.headers['strict-transport-security'];
  record(
    'HSTS',
    Boolean(hsts) && /max-age=\d+/.test(String(hsts)),
    hsts ? String(hsts) : 'missing',
  );

  const csp = head.headers['content-security-policy'];
  record('CSP', Boolean(csp), csp ? 'present' : 'missing');

  const server = String(head.headers['server'] ?? '');
  record('server header hides version', !/\d+\.\d+/.test(server), server || '(empty)');

  const nosniff = head.headers['x-content-type-options'] === 'nosniff';
  record('X-Content-Type-Options', nosniff, String(head.headers['x-content-type-options'] ?? 'missing'));

  if (expectCloudflare) {
    const ray = head.headers['cf-ray'];
    record('cloudflare in front', Boolean(ray), ray ? String(ray) : 'cf-ray missing');
  }

  const tls = await tlsProbe(url.hostname, Number(url.port || 443));
  record('TLS >= 1.2', ['TLSv1.2', 'TLSv1.3'].includes(tls.protocol ?? ''), tls.protocol ?? 'unknown');
  const daysLeft = tls.validTo ? Math.floor((tls.validTo.getTime() - Date.now()) / 86_400_000) : -1;
  record('certificate valid > 14 days', daysLeft > 14, `${daysLeft} day(s) left`);

  const httpUrl = new URL(url.toString());
  httpUrl.protocol = 'http:';
  try {
    const plain = await fetchHead(httpUrl);
    const redirects = [301, 302, 307, 308].includes(plain.status);
    const location = String(plain.headers.location ?? '');
    record('http → https redirect', redirects && location.startsWith('https://'), `${plain.status} ${location}`);
  } catch (error) {
    record('http → https redirect', false, `http probe failed: ${error.message}`);
  }

  const failed = results.filter((r) => !r.ok);

  if (asJson) {
    console.log(JSON.stringify({ url: url.toString(), checkedAt: new Date().toISOString(), results }, null, 2));
  } else {
    for (const r of results) {
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(30)} ${r.detail}`);
    }
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  }

  process.exit(failed.length === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error(`edge check failed: ${error.message}`);
  process.exit(2);
});
