// EDGE-02 — a stand-in for the Cloudflare edge, on loopback only.
//
// It copies the documented behaviour that the trust chain depends on:
//   * terminate TLS from the client (self-signed lab CA)
//   * observe the client address and write it to `CF-Connecting-IP`
//   * append to `X-Forwarded-For` (Cloudflare appends; it does not replace)
//   * add `CF-Ray`
//   * connect to the origin over TLS with a client certificate (AOP equivalent)
//
// It is NOT Cloudflare: no WAF, no bot scoring, no DDoS mitigation. The lab
// report says so; nothing here may be cited as evidence about Cloudflare.
//
//   node cloudflare-sim.mjs --port 9443 --bind 127.0.0.2 --origin https://127.0.0.1:8443 \
//     --ca <ca.pem> --cert <client.pem> --key <client.key>
//
// The test client chooses the address the edge "observes" with `X-Lab-Client`,
// because every lab connection really comes from 127.0.0.2.

import https from 'node:https';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};

const port = Number(arg('--port', '9443'));
const bind = arg('--bind', '127.0.0.2');
const origin = new URL(arg('--origin', 'https://127.0.0.1:8443'));
const ca = readFileSync(arg('--ca', 'ca.pem'));
// Serving certificate (what the client sees) and the certificate presented to
// the origin are different material, exactly as at a real edge.
const cert = readFileSync(arg('--cert', 'sim.pem'));
const key = readFileSync(arg('--key', 'sim.key'));
const originCert = readFileSync(arg('--origin-cert', arg('--cert', 'client.pem')));
const originKey = readFileSync(arg('--origin-key', arg('--key', 'client.key')));

let counter = 0;

const server = https.createServer({ cert, key }, (req, res) => {
  const observed = req.headers['x-lab-client'] ?? '203.0.113.200';
  const visitor = String(observed).split(',')[0].trim();

  const forwarded = req.headers['x-forwarded-for'];
  const chain = forwarded ? `${forwarded}, ${visitor}` : visitor;

  const headers = {
    ...req.headers,
    host: origin.host,
    'cf-connecting-ip': visitor, // the edge's own observation wins
    'x-forwarded-for': chain, // appended, as Cloudflare does
    'cf-ray': `edge02-${Date.now().toString(16)}-LAB`,
    'x-forwarded-proto': 'https',
    'x-real-ip': visitor,
  };
  delete headers['x-lab-client'];
  delete headers['content-length'];

  const upstream = https.request(
    {
      protocol: origin.protocol,
      hostname: origin.hostname,
      port: origin.port,
      method: req.method,
      path: req.url,
      headers,
      // The origin must see the edge's declared address, not the default
      // loopback one: that is what `set_real_ip_from` in nginx names.
      localAddress: bind,
      ca,
      cert: originCert,
      key: originKey,
      servername: origin.hostname,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );

  upstream.on('error', (error) => {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'EDGE_LAB_UPSTREAM', message: error.message } }));
  });

  req.pipe(upstream);
  counter += 1;
});

server.listen(port, bind, () => {
  console.log(`edge-sim listening on https://${bind}:${port} → ${origin.origin}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
