# Tunisian commercial pilot — measurement instrument

Status: ready to receive measurements. **No market is activated by this module.**

## What it is

`packages/server/src/lib/commercial-pilot/` records what actually happened in a
real Tunisian pilot — one row per transaction — and computes the economics from
those rows. It does not model, forecast or assume: every number carries its
evidence class, its source, its date and its author.

| File | Responsibility |
| --- | --- |
| `types.ts` | Record shape, evidence classes, validation |
| `store.ts` | Port + memory store + atomically written JSON store |
| `metrics.ts` | Aggregation, splits, missing data, confidence |
| `engine.ts` | Per-order economics, HT/TTC/SPLIT, projection |
| `gate.ts` | What the Market Entry Gate is allowed to see |
| `../../modules/admin/pilot-routes.ts` | `/api/admin/pilot/*` (ADMIN / SUPER_ADMIN) |

## Evidence classes

| Class | Meaning | Enforced requirement |
| --- | --- | --- |
| `MEASURED` | A real measurement from the pilot | `source` + `measuredAt` + `enteredBy` |
| `VERIFIED` | A fact established by a document | `source` + `measuredAt` |
| `ESTIMATED` | Derived from a reference or a calculation | `source` or a derivation `note` |
| `ASSUMED` | An experimental assumption | `note` explaining it |
| `UNKNOWN` | Not available | value must be `null` |

Every record also carries `synthetic: true|false`. Synthetic records are stored
and audited like any other, but they are excluded from every measured figure and
from gate sufficiency — a test file can never clear a blocker.

`UNKNOWN` is never zero. A missing payment fee is reported as missing and drags
confidence down; it is not silently added as 0.

## Entering measurements

Two ways, both validated by the same function:

```bash
# 1. Check a spreadsheet export before anything is stored
npx tsx src/scripts/pilot-validate.ts ./pilot-november.json 0.02 0.02

# 2. Record one transaction through the API (staff session required)
curl -X POST https://<host>/api/admin/pilot/transactions \
  -H 'content-type: application/json' \
  --data @record.json
```

A record is refused (422) when a `MEASURED` value has no source, when an
`UNKNOWN` carries a number, when the commission is not 2% + 2% of the goods
value, or when a cancelled transaction carries commission.

`docs/TAX-ENGINE/tn-pilot-record.example.json` is a complete, valid record.

### Duplicate submissions

Each record may carry `idempotencyKey` (8–128 chars of `[A-Za-z0-9_.:-]`).
Resubmitting the same key with the same payload returns the existing record
(`200`, `deduplicated: true`) and adds no commission or GMV. The same key with a
different payload is a `409` and is written to the audit trail as
`IDEMPOTENCY_CONFLICT` — the attempt itself is evidence.

Two legitimate transactions that happen to share a date and an amount are never
merged: without a key, or with different keys, they are two records.

### Concurrent writers

A file mutation is a read-modify-write inside an exclusive lock: re-read the
file, apply, write, release. A writer that loaded the file minutes ago therefore
sees the other writer's records before it writes its own snapshot. This is what
removes last-writer-wins; the hash chain stays valid because the reload
validates it before every write.

### Immutability and the audit chain

A PATCH may only change evidence and status. `id`, `market`, `recordedAt`,
`recordedBy` and `synthetic` are refused, as are `__proto__`/`constructor`/
`prototype` path segments. Each audit entry carries `seq`, `prevHash` and a
SHA-256 `hash` over its own fields, so deleting or editing an entry breaks the
chain. `GET /api/admin/pilot/audit` returns `integrity: { ok, brokenAt }`, and a
store file whose chain does not verify refuses to load.

### Where records live

- `PILOT_DATA_PATH=/abs/path/pilot.json` → file store: temp file + `rename`, an
  exclusive lock file, mode `0600`, and a corrupt file is refused (never
  overwritten).
- Unset → memory store: the desk works, but a restart forgets. Never silently
  writes anywhere else.

## The dashboard

`/admin/pilot` (sidebar: «الاختبار التجاري التونسي»). Six blocks, in this order:

1. **Measured** — completed count, GMV, average basket, commission, payment fees,
   net contribution, goods VAT (labelled pass-through), costs.
2. **HT / TTC / SPLIT** — the three readings priced side by side. No default.
3. **Projection** — monthly and annual from the measured average, explicitly
   labelled a projection.
4. **Unknown** — every field still missing, with how many records are affected.
5. **Gate** — the TN verdict and its blockers.
6. **Audit** — who changed what, when, and why.

## Confidence

| Level | Condition |
| --- | --- |
| `NONE` | no completed transaction |
| `LOW` | ≥ 30 completed over ≥ 14 days |
| `MEDIUM` | ≥ 100 completed over ≥ 30 days |
| `HIGH` | ≥ 300 completed over ≥ 60 days |

Any completed transaction with an unknown payment fee caps confidence at `LOW`.
The level is a property of the sample, not of how good the numbers look.

## What the gate sees

`pilotGateSummary()` returns `HYPOTHESIS` until the sample reaches 30 completed
transactions over 14 days with no unknown fees. Only then does it return
`EVIDENCE`, which is the sole way to clear `ECONOMICS_ILLUSTRATIVE_ONLY`.

Even then the verdict stays **REVIEW**: `TAX_COMMISSION_TREATMENT_UNRESOLVED`,
`PAYMENT_PROVIDERS_UNKNOWN` and `COMPLIANCE_PROGRAMS_UNKNOWN` are not economic
blockers, and no amount of measurement closes them.

## Deliberate limits

- No market activation endpoint exists.
- No payment provider is called; no money moves.
- The commission stays 2% + 2% from `commission_policies`; the pilot validates
  against it and never sets it.
- Commission VAT stays `UNKNOWN` until the official text or a tax opinion is
  recorded; the model shows HT, TTC and SPLIT rather than choosing.
- Goods VAT is stored and displayed, never counted as revenue or profit.
- No database table, migration or seed was added.
