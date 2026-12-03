# EDGE-02 — local edge lab (no external account, no real domain)

Reproduces the production path with real processes on loopback:

```
scenario script ──TLS──▶ cloudflare-sim.mjs ──TLS+mTLS──▶ nginx ──HTTP──▶ WASIT API ──▶ PostgreSQL
   (client)                (127.0.0.2:9443)              (127.0.0.1:8443)     (127.0.0.1:3400)
```

What is real here: nginx 1.26 (same binary family as `Dockerfile.web`), its
`real_ip` module, TLS, client-certificate verification, the Hono API, the
database, WCDC, rate limiting.

What is simulated: Cloudflare itself. `cloudflare-sim.mjs` copies the *documented*
behaviour that matters for the chain — it terminates client TLS, sets
`CF-Connecting-IP` to the address it observed, appends to `X-Forwarded-For`,
adds `CF-Ray`, and connects to the origin with a client certificate. The WAF
rule in `nginx.lab.conf` is a two-line stand-in, **not** Cloudflare's WAF.

Nothing here proves anything about Cloudflare's own service. That needs a real
zone, which EDGE-01 §9 keeps behind a separate GM decision.

## Run

```bash
scripts/edge/lab/run-lab.sh          # needs: nginx, node, a disposable database
```

The runner uses `DATABASE_URL` (a **disposable** database), starts the API on
3400, nginx on 8443 and the simulator on 9443, runs the scenarios, prints a
PASS/FAIL table and tears everything down. Certificates live in a temp
directory and are deleted on exit.

## What each scenario proves

| # | Scenario | Property |
| --- | --- | --- |
| L1 | visitor address through the chain | the client address reaches the API |
| L2 | forged `X-Forwarded-For` | the prefix is discarded |
| L3 | forged `CF-Connecting-IP` via the simulator | the simulator's value wins, not the client's |
| L4 | `CF-Connecting-IP` sent straight to nginx | ignored (peer not trusted) |
| L5 | two visitors behind one proxy | separate rate-limit buckets |
| L6 | block one client | other visitors and the proxy still served |
| L7 | request straight to the API | forged chain ignored, socket used |
| L8 | SQLi through the chain | blocked, and recorded against the client |
| L9 | legitimate search | not blocked |
| L10 | unsigned webhook | rejected |
| L11 | TLS 1.0/1.1 and no client certificate | refused |
| L12 | media path and CORS preflight through the proxy | the hop does not break them |
| L13 | API with an empty allowlist | no implicit trust |
