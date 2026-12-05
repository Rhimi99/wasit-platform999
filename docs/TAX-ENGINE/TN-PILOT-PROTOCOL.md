# Tunisian commercial pilot — protocol v1.0

Status: **prepared and rehearsed. Not activated.**

Code: `packages/server/src/lib/commercial-pilot/protocol.ts` (scope, lifecycle,
sample, transition conditions) and `scenarios.ts` (twelve scenarios + arithmetic
rehearsal). Run it with:

```bash
cd packages/server && npx tsx src/scripts/pilot-protocol.ts --scenarios
```

## 1. Scope

| Dimension | Allowed | Notes |
| --- | --- | --- |
| Channels | B2B, B2C | both must appear in the sample |
| Scope | DOMESTIC | the only scope that may carry real transactions |
| Scope | CROSS_BORDER | **scenario only**; `live: false`, enforced by `assertCrossBorderIsScenarioOnly()` |
| Currency | TND | one currency, no FX claim |
| Categories | office supplies, packaging, IT accessories, home decor, hand tools, generic textiles, consulting, graphic design, training | chosen for low regulatory complexity |
| Excluded | pharmaceuticals, food, medical devices, financial services, weapons, crypto, alcohol, tobacco | out of scope by construction |

Identities are synthetic by rule: `assertSyntheticIdentity()` refuses anything
that does not start with `SYN-`. No real supplier, buyer or customer appears in
any fixture.

## 2. WASIT is an intermediary, and only that

`assertIntermediaryOnly()` runs on every transition and refuses:

- WASIT as seller or buyer of the goods;
- WASIT holding customer funds (`custodianOfFunds: 'WASIT'`);
- any payment route other than buyer → seller direct;
- off-platform completion;
- a goods invoice issued by WASIT.

There is no wallet, no balance and no delivery function in the protocol.

## 3. Lifecycle

```
NEW → SELLER_REGISTERED → LISTED → REQUESTED → ACCEPTED → TERMS_CONFIRMED
    → COMMISSION_COMPUTED → PAYMENT_VERIFIED → INVOICED → CLOSED
                                                         ↘ CANCELLED
                                                         ↘ REFUNDED
                                                         → RECORDED (PilotStore)
```

Each step has a stage guard: calling `closeCase()` on a `NEW` case raises
`OUT_OF_ORDER` rather than producing a half-record. The commission is derived
from the policy (`2% + 2%`), never typed; a policy that drifted raises
`COMMISSION_POLICY_DRIFT`.

Three invoices are produced: goods (seller → buyer, with its own VAT), and two
commission invoices (WASIT → seller, WASIT → buyer). The commission VAT rate is
recorded as **ESTIMATED 19%** and the treatment stays `UNKNOWN` until a tax
position exists.

## 4. Sample plan

`buildSamplePlan()` returns 30 orders over 14 days:

| Slice | Target | Produced |
| --- | --- | --- |
| Orders | 30 | 30 |
| Days | 14 | 14 (each day has at least one order) |
| B2B / B2C | 12 / 18 | 12 / 18 |
| Domestic / cross-border | 26 / 4 | 26 / 4 |

`evaluateSample()` checks size, window, both channels and both scopes. Synthetic
rows never enter those counts. This is a data-quality sample, not a statistical
guarantee and not a launch authorisation.

## 5. Transition conditions

Five conditions must close before a real transaction. None of them can be closed
by measuring more transactions:

| Code | Owner |
| --- | --- |
| `TAX_COMMISSION_TREATMENT_UNRESOLVED` | tax adviser |
| `PAYMENT_PROVIDERS_UNKNOWN` | payment provider |
| `COMPLIANCE_PROGRAMS_UNKNOWN` | compliance |
| `LEGAL_CONTRACT_REVIEW_PENDING` | WASIT |
| `PLATFORM_OWNER_APPROVAL_MISSING` | platform owner |

`protocolGateState()` has no branch that returns `GO`; `activation` is `BLOCKED`
by construction. It also downgrades the verdict when the cost inputs are
`ASSUMED` — assumptions cannot carry a verdict, however many orders they sit on.

## 6. Scenarios

Twelve scenarios, all synthetic, all run through the real lifecycle and store:

| Key | What it proves |
| --- | --- |
| `B2B_SUCCESS` | 1 200.00 order → 48.00 commission |
| `B2C_SUCCESS` | 250.00 order → 10.00 commission |
| `CANCELLED` | no commission, payment `NOT_ATTEMPTED` |
| `REFUNDED` | commission reversed, fees kept |
| `REJECTED_NO_EVIDENCE` | a MEASURED fee without a source is refused |
| `UNKNOWN_FEE` | the fee stays unknown and is reported as missing |
| `HT` / `TTC` / `SPLIT` | three readings of one measurement, none chosen |
| `DUPLICATE` | same idempotency key recorded once |
| `CONCURRENT` | two writers, two records, chain valid |
| `UNAUTHORISED` | a CUSTOMER cannot operate the pilot |

`runArithmeticRehearsal()` builds the 30-record sample in memory to exercise the
aggregate path. It refuses to run when `PILOT_DATA_PATH` is set: the rehearsal is
arithmetic, not a measurement, and must never reach a real store.
