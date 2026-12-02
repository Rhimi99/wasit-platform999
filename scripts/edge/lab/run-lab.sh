#!/usr/bin/env bash
# EDGE-02 — run the local edge lab.
#
#   DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/disposable scripts/edge/lab/run-lab.sh
#
# Starts the real API, a real nginx and the Cloudflare stand-in on loopback,
# runs the scenarios, then tears everything down. Requires: nginx, node/npx,
# openssl and a DISPOSABLE database (it writes blocks and events).
#
# Nothing leaves 127.0.0.0/8. No external account, no domain, no real WAF.
set -uo pipefail

API_PORT="${API_PORT:-3400}"
EDGE_PORT="${EDGE_PORT:-8443}"
SIM_PORT="${SIM_PORT:-9443}"
SIM_BIND="${SIM_BIND:-127.0.0.2}"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
SERVER="$ROOT/packages/server"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required and must point at a disposable database" >&2
  exit 2
fi
for bin in nginx node npx openssl; do
  command -v "$bin" >/dev/null 2>&1 || { echo "missing dependency: $bin" >&2; exit 2; }
done

LAB_DIR="$(mktemp -d "${TMPDIR:-/tmp}/wasit-edge02-lab.XXXXXX")"
PIDS=()

cleanup() {
  # Negative pid = the whole process group (the API runs under setsid).
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] && kill -TERM -- "-$pid" 2>/dev/null
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null
  done
  sleep 0.3
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] && kill -9 "$pid" 2>/dev/null
  done
  if [ "${KEEP_LAB:-0}" = "1" ]; then
    echo "lab directory kept: $LAB_DIR" >&2
  else
    rm -rf "$LAB_DIR"
  fi
}
trap cleanup EXIT INT TERM

log() { printf '%s\n' "$*"; }

# --- certificates -----------------------------------------------------------
# A lab CA, a server certificate for nginx and a client certificate for the
# edge stand-in (the Authenticated Origin Pulls equivalent). Temp only.
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$LAB_DIR/ca.key" -out "$LAB_DIR/ca.pem" \
  -days 2 -subj "/CN=wasit-edge02-lab-ca" >/dev/null 2>&1
openssl req -newkey rsa:2048 -nodes -keyout "$LAB_DIR/server.key" -out "$LAB_DIR/server.csr" \
  -subj "/CN=localhost" >/dev/null 2>&1
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:127.0.0.2\n' > "$LAB_DIR/server.ext"
openssl x509 -req -in "$LAB_DIR/server.csr" -CA "$LAB_DIR/ca.pem" -CAkey "$LAB_DIR/ca.key" \
  -CAcreateserial -out "$LAB_DIR/server.pem" -days 2 -extfile "$LAB_DIR/server.ext" >/dev/null 2>&1
openssl req -newkey rsa:2048 -nodes -keyout "$LAB_DIR/client.key" -out "$LAB_DIR/client.csr" \
  -subj "/CN=cloudflare-sim" >/dev/null 2>&1
openssl x509 -req -in "$LAB_DIR/client.csr" -CA "$LAB_DIR/ca.pem" -CAkey "$LAB_DIR/ca.key" \
  -CAcreateserial -out "$LAB_DIR/client.pem" -days 2 >/dev/null 2>&1
# The edge stand-in's own serving certificate: clients connect to 127.0.0.2.
openssl req -newkey rsa:2048 -nodes -keyout "$LAB_DIR/sim.key" -out "$LAB_DIR/sim.csr" \
  -subj "/CN=edge-sim" >/dev/null 2>&1
printf 'subjectAltName=DNS:localhost,IP:127.0.0.2\n' > "$LAB_DIR/sim.ext"
openssl x509 -req -in "$LAB_DIR/sim.csr" -CA "$LAB_DIR/ca.pem" -CAkey "$LAB_DIR/ca.key" \
  -CAcreateserial -out "$LAB_DIR/sim.pem" -days 2 -extfile "$LAB_DIR/sim.ext" >/dev/null 2>&1

# --- nginx ------------------------------------------------------------------
mkdir -p "$LAB_DIR/tmp/body" "$LAB_DIR/tmp/proxy" "$LAB_DIR/tmp/fastcgi" "$LAB_DIR/tmp/uwsgi" "$LAB_DIR/tmp/scgi"
sed -e "s#__LAB_DIR__#$LAB_DIR#g" -e "s#__API_PORT__#$API_PORT#g" -e "s#__EDGE_PORT__#$EDGE_PORT#g" \
  "$HERE/nginx.lab.conf.template" > "$LAB_DIR/nginx.conf"
if ! nginx -t -c "$LAB_DIR/nginx.conf" -p "$LAB_DIR" >/dev/null 2>&1; then
  echo "nginx rejected the lab configuration:" >&2
  nginx -t -c "$LAB_DIR/nginx.conf" -p "$LAB_DIR" 2>&1 | tail -5 >&2
  exit 3
fi
nginx -c "$LAB_DIR/nginx.conf" -p "$LAB_DIR"
PIDS+=("$(cat "$LAB_DIR/nginx.pid")")

port_in_use() {
  curl -fsS --max-time 1 "http://127.0.0.1:$API_PORT/api/health/live" >/dev/null 2>&1
}

start_api() {
  local cidrs="$1"
  log "   api TRUSTED_PROXY_HOPS=1 TRUSTED_PROXY_CIDRS='${cidrs}'"
  if port_in_use; then
    echo "port $API_PORT is already serving an API; stop it first (the lab must not test a stale process)" >&2
    exit 6
  fi
  # setsid: the API runs in its own process group so stop_api can take the whole
  # tree down. `npx` spawns a child; killing only the wrapper leaves the server
  # listening and the next phase would silently test the previous configuration.
  setsid bash -c "cd '$SERVER' && \
    PORT="$API_PORT" \
    NODE_ENV=development \
    DATABASE_URL="$DATABASE_URL" \
    RATE_LIMIT_STORE=memory \
    RATE_LIMIT_API_MAX="${RATE_LIMIT_API_MAX:-5}" \
    RATE_LIMIT_SEARCH_MAX="${RATE_LIMIT_SEARCH_MAX:-5}" \
    PAYMENT_PROVIDER=manual \
    PAYMENT_WEBHOOK_SECRET=edge02-lab-not-a-secret \
    CORS_ORIGIN="https://lab.example" \
    DEMO_PAYMENT_MODE=true \
    WCDC_BURST_MAX="${WCDC_BURST_MAX:-1000}" \
    SCHEDULER_ENABLED=false \
    TRUSTED_PROXY_HOPS=1 \
    TRUSTED_PROXY_CIDRS="$cidrs" \
    npx tsx src/index.ts" >"$LAB_DIR/api.log" 2>&1 &
  API_PID="$!"
  PIDS+=("$API_PID")
  for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$API_PORT/api/health/live" >/dev/null 2>&1; then
      log "   api clientIp: $(curl -fsS "http://127.0.0.1:$API_PORT/api/health/channels" | sed -n 's/.*"clientIp":\([^}]*\}\).*/\1/p')"
      return 0
    fi
    sleep 0.5
  done
  echo "the API did not become ready; last log lines:" >&2
  tail -20 "$LAB_DIR/api.log" >&2
  return 1
}

stop_api() {
  kill -TERM -- -"$API_PID" 2>/dev/null
  sleep 1.5
  kill -KILL -- -"$API_PID" 2>/dev/null
  for _ in $(seq 1 20); do port_in_use || return 0; sleep 0.25; done
  echo "could not stop the API on port $API_PORT" >&2
  return 1
}

log "== starting API (allowlist 127.0.0.3/32 — the nginx hop) =="
start_api "127.0.0.3/32" || exit 4

log "== starting edge stand-in on https://$SIM_BIND:$SIM_PORT =="
node "$HERE/cloudflare-sim.mjs" --port "$SIM_PORT" --bind "$SIM_BIND" \
  --origin "https://127.0.0.1:$EDGE_PORT" --ca "$LAB_DIR/ca.pem" \
  --cert "$LAB_DIR/sim.pem" --key "$LAB_DIR/sim.key" \
  --origin-cert "$LAB_DIR/client.pem" --origin-key "$LAB_DIR/client.key" >"$LAB_DIR/sim.log" 2>&1 &
PIDS+=("$!")
sleep 1

run_phase() {
  local phase="$1"
  node "$HERE/scenarios.mjs" --ca "$LAB_DIR/ca.pem" --client-cert "$LAB_DIR/client.pem" \
    --client-key "$LAB_DIR/client.key" --database-url "$DATABASE_URL" --phase "$phase"
}

STATUS=0
run_phase main || STATUS=1

log ""
log "== restarting the API with an empty allowlist (no implicit trust) =="
stop_api
start_api "" || exit 5
run_phase no-trust || STATUS=1

log ""
if [ "$STATUS" -eq 0 ]; then
  log "LAB RESULT: all checks passed"
else
  log "LAB RESULT: failures above"
fi
exit "$STATUS"
