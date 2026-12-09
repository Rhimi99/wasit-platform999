# Alert Delivery & Escalation (OBS-01 / P2-3)

Additive module under `watchdog/src/delivery/`. It does not modify the P2-2
watchdog: an operator loop calls `createMonitorRuntime(...).runOnce()`.

```ts
const runtime = createMonitorRuntime({ watchdog, delivery });
await runtime.runOnce();          // evaluate -> sync deliveries -> drain due jobs
runtime.state();                  // watchdog snapshot + delivery monitor
```

## Delivery state machine

```
PENDING ──▶ DELIVERING ──▶ DELIVERED
                │
                └─▶ RETRY_PENDING ──▶ (attempt 2) ──▶ (attempt 3) ──▶ DEAD_LETTER (path)
                                                                          │
                                                          primary exhausted ──▶ backup path
                                                                          │
                                                          backup exhausted ──▶ DEAD_LETTER (job)

Escalations cancelled by a recovery: CANCELLED (not a failure)
```

Incident state (`OPEN`/`ACK`/`RESOLVED`) lives in the watchdog and is never
written by this module.

## Policy (AD-P2-06)

| Rule | Value |
| --- | --- |
| Attempts per path | 3 (primary, then backup) — 6 total, no further fallback |
| Retry delays | 30 s, then 120 s (configurable, injected clock in tests) |
| Attempt timeout | 5 s, enforced even if the provider ignores the abort signal |
| L1 | On open |
| L2 | +10 min if not acknowledged |
| L3 | +30 min if not acknowledged |
| Resolution | Requires the watchdog's own sustained-health rule; delivery never resolves anything |
| Guarantee | at-least-once; receivers dedupe on `deliveryId` |

ACK stops further escalation levels only. The incident keeps being evaluated
until it actually recovers, and its resolution notification is still delivered.

## Dead letter

One entry per failed path, with `incidentId`, `deliveryId`, `providerId`,
`channel`, `attempts`, `lastErrorClass`, `lastHttpStatus`, `lastAttemptAt`,
`deadLetteredAt`, `processingStatus`. No secret, token, customer or payment data
is stored — the message schema is a fixed whitelist of incident fields.

## Configuration (owner decision pending)

`primary` and `backup` are `AlertProvider | null`. **No address, account or
credential is defined in this repository.** Until the owner provides the L1/L2/L3
destinations, both are `null` and every delivery is dead-lettered with
`provider_unconfigured` — visible and reversible, never silently dropped.

## Supervisor signals (AD-P2-07)

`monitorState()` exposes `tickAgeMs` (stalled loop), `deadLetters.unprocessed`
(backlog) and `needsAttention()`. The independent supervisor is **not deployed**;
`supervisor.deployed` stays `false` on purpose.
