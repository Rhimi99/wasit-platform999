// EDGE-02 — lab scenarios. Real sockets, real nginx, real API, real database.
//
//   node scenarios.mjs --ca <ca.pem> --client-cert <client.pem> --client-key <client.key> \
//     --database-url <url> [--phase main|no-trust]
//
// Exit code 0 only when every check passes. Each check prints one line so the
// report can quote it verbatim.

import { readFileSync } from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import tls from 'node:tls';
import pg from 'pg';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};

const CA = readFileSync(arg('--ca'));
const CLIENT_CERT = readFileSync(arg('--client-cert'));
const CLIENT_KEY = readFileSync(arg('--client-key'));
const DATABASE_URL = arg('--database-url');
const PHASE = arg('--phase', 'main');

const SIM = new URL('https://127.0.0.2:9443');
const NGINX = new URL('https://127.0.0.1:8443');
const API = new URL('http://127.0.0.1:3400');

const db = new pg.Client({ connectionString: DATABASE_URL });

function request(url, { method = 'GET', headers = {}, body, clientCert = false } = {}) {
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers,
        ca: url.protocol === 'https:' ? CA : undefined,
        cert: clientCert ? CLIENT_CERT : undefined,
        key: clientCert ? CLIENT_KEY : undefined,
        servername: url.hostname,
        timeout: 8000,
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const results = [];
async function check(id, name, fn) {
  try {
    const detail = await fn();
    results.push({ id, name, ok: true, detail: detail ?? '' });
  } catch (error) {
    results.push({ id, name, ok: false, detail: error.message });
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForEvent(address, rule, timeoutMs = 3000, since = new Date(Date.now() - 60_000)) {
  const deadline = Date.now() + timeoutMs;
  let rows = [];
  while (Date.now() < deadline) {
    const res = await db.query(
      'select ip_address, rule_id, route, status_code from security_events where ip_address = $1 and occurred_at >= $2 order by occurred_at desc limit 5',
      [address, since],
    );
    rows = res.rows;
    if (rows.some((r) => r.rule_id === rule)) return rows;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`no ${rule} event for ${address}; saw ${JSON.stringify(rows)}`);
}

async function eventsFor(address) {
  const res = await db.query('select ip_address, rule_id from security_events where ip_address = $1', [address]);
  return res.rows;
}

const simGet = (path, client, extra = {}) =>
  request(new URL(path, SIM), {
    headers: { 'x-lab-client': client, ...extra },
  });

async function mainPhase() {
  await check('L1', 'visitor address reaches the API through the chain', async () => {
    const client = '203.0.113.201';
    const res = await simGet('/api/search?q=1%20and%20pg_sleep(5)', client);
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    const rows = await waitForEvent(client, 'SQL_INJECTION');
    assert(rows.length > 0, 'no event');
    return `recorded against ${client}`;
  });

  await check('L2', 'a forged X-Forwarded-For prefix is discarded', async () => {
    const client = '203.0.113.202';
    const forged = '198.51.100.77';
    const res = await simGet('/api/search?q=1%20and%20pg_sleep(5)', client, { 'x-forwarded-for': forged });
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    await waitForEvent(client, 'SQL_INJECTION');
    const forgedRows = await eventsFor(forged);
    assert(forgedRows.length === 0, `forged address was recorded: ${JSON.stringify(forgedRows)}`);
    return 'client recorded, forged prefix absent';
  });

  await check('L3', 'a forged CF-Connecting-IP sent to the edge does not survive', async () => {
    const client = '203.0.113.203';
    const forged = '9.9.9.9';
    const res = await simGet('/api/search?q=1%20and%20pg_sleep(5)', client, { 'cf-connecting-ip': forged });
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    await waitForEvent(client, 'SQL_INJECTION');
    const forgedRows = await eventsFor(forged);
    assert(forgedRows.length === 0, 'the forged CF-Connecting-IP was trusted');
    return 'edge observation wins';
  });

  await check('L4', 'CF-Connecting-IP from an undeclared peer is ignored by nginx', async () => {
    const client = '203.0.113.204';
    const forged = '9.9.9.8';
    // Straight to nginx from 127.0.0.1 — a peer nginx does not trust for real_ip.
    const res = await request(new URL('/api/search?q=1%20and%20pg_sleep(5)', NGINX), {
      headers: { 'cf-connecting-ip': forged, 'x-forwarded-for': forged },
      clientCert: true,
    });
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    await waitForEvent('127.0.0.1', 'SQL_INJECTION');
    const forgedRows = await eventsFor(forged);
    assert(forgedRows.length === 0, 'nginx trusted the header from an undeclared peer');
    assert(client !== '127.0.0.1', 'sanity');
    return 'socket address used, header ignored';
  });

  await check('L5', 'two visitors behind one proxy get separate rate-limit buckets', async () => {
    const a = '203.0.113.205';
    const b = '203.0.113.206';
    // `/api/health` is exempt from the API limiter on purpose, so the isolation
    // check uses a limited route: search.
    const statusesA = [];
    for (let i = 0; i < 7; i++) {
      const res = await simGet('/api/search?q=lab', a);
      statusesA.push(res.status);
    }
    const resB = await simGet('/api/search?q=lab', b);
    assert(statusesA.includes(429), `no 429 for A: ${statusesA.join(',')}`);
    assert(resB.status === 200, `B was affected: ${resB.status}`);
    return `A=${statusesA.join(',')} B=${resB.status}`;
  });

  await check('L6', 'blocking one client leaves other visitors and the proxy served', async () => {
    const blocked = '203.0.113.207';
    const other = '203.0.113.208';
    await db.query(
      `insert into security_blocks (id, kind, target, reason, expires_at)
       values ($1, 'IP', $2, 'edge-02 lab fixture', now() + interval '5 minutes')`,
      [`edge02-${Date.now()}`, blocked],
    );
    await new Promise((r) => setTimeout(r, 2500)); // block cache TTL is 2s
    const fromBlocked = await simGet('/api/search?q=lab', blocked);
    const fromOther = await simGet('/api/search?q=lab', other);
    assert(fromBlocked.status === 403, `blocked client got ${fromBlocked.status}`);
    assert(fromOther.status === 200, `other client got ${fromOther.status}`);
    await db.query('delete from security_blocks where target = $1', [blocked]);
    return 'blocked=403 other=200';
  });

  await check('L7', 'a request straight to the API ignores the forwarded chain', async () => {
    const forged = '198.51.100.99';
    const since = new Date();
    // A distinct payload family from L4 so the observation cannot be folded into
    // an earlier row by WCDC's de-duplication window.
    const res = await request(new URL('/api/search?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E', API), {
      headers: { 'x-forwarded-for': forged, 'cf-connecting-ip': forged },
    });
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    await waitForEvent('127.0.0.1', 'XSS', 3000, since);
    const forgedRows = await eventsFor(forged);
    assert(forgedRows.length === 0, 'the API trusted a chain from an undeclared peer');
    return 'socket address used';
  });

  await check('L8', 'the edge stand-in blocks an obvious SQLi payload', async () => {
    const res = await simGet('/api/search?q=%27%20OR%201%3D1%20--', '203.0.113.209');
    assert(res.status === 403, `expected 403 from the edge stand-in, got ${res.status}`);
    return '403 at the edge (simulated WAF, not Cloudflare)';
  });

  await check('L9', 'legitimate search passes the same edge rule', async () => {
    const res = await simGet('/api/search?q=caf%C3%A9%20tunisien', '203.0.113.210');
    assert(res.status === 200, `legitimate search got ${res.status}`);
    return '200';
  });

  await check('L10', 'an unsigned webhook is still rejected', async () => {
    const body = JSON.stringify({ provider: 'manual', eventId: 'lab-unsigned', type: 'payment.succeeded' });
    const res = await request(new URL('/api/payment-webhooks', SIM), {
      method: 'POST',
      headers: {
        'x-lab-client': '203.0.113.211',
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        'x-wasit-signature': 'forged',
      },
      body,
    });
    assert([401, 403].includes(res.status), `expected a rejection, got ${res.status}`);
    return `${res.status} — signature checked by the provider, not by the proxy`;
  });

  await check('L11', 'TLS 1.0/1.1 and a missing client certificate are refused', async () => {
    const legacy = await new Promise((resolve) => {
      const socket = tls.connect(
        { host: '127.0.0.1', port: 8443, minVersion: 'TLSv1', maxVersion: 'TLSv1', servername: 'localhost', ca: CA },
        () => {
          socket.end();
          resolve('accepted');
        },
      );
      socket.on('error', () => resolve('refused'));
    });
    const noCert = await request(new URL('/api/health/live', NGINX)).then(
      (res) => `http-${res.status}`,
      () => 'refused',
    );
    assert(legacy === 'refused', 'TLS 1.0 was accepted');
    assert(noCert !== 'http-200', `a request without a client certificate succeeded (${noCert})`);
    return `legacy=${legacy} no-cert=${noCert}`;
  });

  await check('L12', 'media paths and CORS behave through the proxy', async () => {
    const media = await simGet('/api/media/does-not-exist.png', '203.0.113.212');
    const cors = await request(new URL('/api/health/live', SIM), {
      method: 'OPTIONS',
      headers: {
        'x-lab-client': '203.0.113.213',
        origin: 'https://lab.example',
        'access-control-request-method': 'GET',
      },
    });
    assert(media.status < 500, `media path returned ${media.status}`);
    assert(cors.status < 500, `preflight returned ${cors.status}`);
    const allowOrigin = cors.headers['access-control-allow-origin'];
    assert(allowOrigin === 'https://lab.example', `unexpected allow-origin: ${allowOrigin}`);
    return `media=${media.status} preflight=${cors.status} allow-origin=${allowOrigin}`;
  });
}

async function noTrustPhase() {
  await check('L13', 'an empty allowlist grants no trust (the proxy address is the client)', async () => {
    const client = '203.0.113.220';
    const res = await simGet('/api/search?q=1%20and%20pg_sleep(5)', client);
    assert([200, 400, 403].includes(res.status), `unexpected status ${res.status}`);
    // With no allowlist the API cannot see past its peer: nginx's own address.
    await waitForEvent('127.0.0.3', 'SQL_INJECTION');
    const clientRows = await eventsFor(client);
    assert(clientRows.length === 0, `the client was trusted without an allowlist: ${JSON.stringify(clientRows)}`);
    return 'recorded against 127.0.0.3 (nginx), never the visitor';
  });
}

await db.connect();
// The lab reuses one database across runs; drop only the addresses this lab owns
// so a stale row from an earlier run cannot satisfy an assertion.
await db.query(
  "delete from security_events where ip_address like '203.0.113.%' or ip_address in ('127.0.0.1','127.0.0.3','198.51.100.99','9.9.9.8','9.9.9.9')",
);
try {
  if (PHASE === 'no-trust') await noTrustPhase();
  else await mainPhase();
} finally {
  await db.end();
}

const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id}  ${r.name}${r.detail ? `  [${r.detail}]` : ''}`);
}
console.log(`\n${results.length - failed.length}/${results.length} lab checks passed (phase: ${PHASE})`);
process.exit(failed.length === 0 ? 0 : 1);
