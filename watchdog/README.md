# WASIT Watchdog (OBS-01 / P2-2)

Standalone receiver and evaluator for the P2-1 heartbeats. It lives **outside**
the application packages on purpose: it imports nothing from `packages/server`,
holds no WASIT credential, and never calls out.

## What it does

| Step | Behaviour |
| --- | --- |
| `POST /ingest` | Verifies HMAC, ±5 min timestamp, monotonic `seq`, `generation`, known `instanceId`, env, body size and rate. |
| `evaluate()` | Compares the received beats against the explicit `expectedInstances` manifest and the scheduler evidence, then opens/refreshes/resolves incidents. |
| `GET /state` | Read-only snapshot for a dashboard. No secrets. |
| `GET /health` | The watchdog's own liveness (used later by the monitor-of-monitor, AD-P2-07). |

## What it deliberately does not do

- No notification delivery (P2-3).
- No access to WASIT, its database, its RBAC or its admin API.
- No command channel: a heartbeat can never make the watchdog do anything but
  record and evaluate.

## Fleet rules (AD-P2-02)

| Situation | Result |
| --- | --- |
| Every expected instance beat within `2 × interval` | `HEALTHY` |
| At least one healthy, at least one silent | `WARNING` |
| Every expected instance silent (or never seen) | `CRITICAL` |
| Beat from an instance outside the manifest | `CONFIGURATION_DRIFT` (rejected `403`) |
| Two live generations for one instance | `DUPLICATE_INSTANCE` (`409`, incident after 2 stale beats) |
| No manifest configured | `UNCONFIGURED` — never `HEALTHY` |

## Scheduler rules (AD-P2-04)

`age = alertLoopAgeMs (at beat time) + (now − beatReceivedAt)`, measured with the
watchdog clock. Threshold = `max(3 × interval, 15 min)`, identical to P0-3.
A beat without `alertLoopAgeMs` is `UNKNOWN`, never `RUNNING`. A scheduler that
is switched off reports `DISABLED`, which is a configuration, not an outage.

## Storage

- `MemoryStore` — tests, ephemeral runs.
- `FileStore` — one JSON document written atomically (temp + rename). Survives a
  restart: `seq`, `generation` and incidents are preserved, so a replay is still
  rejected after a restart.
- A failed write degrades durability only; monitoring continues and the failure
  is reported in `snapshot().storage`.

**Limitation:** without an external durable store, a crash between two writes
loses the last interval of state. That is acceptable for P2-2 and documented in
the report; it is not claimed as production-grade durability.

## Running locally

```bash
cd watchdog
npm test            # 65 tests, no database, no network
npm run typecheck
```

The HTTP entry point (`src/server.ts`) binds `127.0.0.1` by default and is not
started by the tests. Deploying it on a real host is a separate, authorised step.
