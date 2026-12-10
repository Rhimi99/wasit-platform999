# Market economic scenarios

One question per market: **after tax, payment, FX, customs, compliance and
operating cost, is there a profit left — and how many orders does it take to get
there?**

- Code: `packages/server/src/lib/market-economics/`
- API: `GET /api/admin/market-entry/economics`, `GET /api/admin/market-entry/economics/:code`
- UI: `/admin/market-economics`
- Consumes: the tax registry, the commission policy, the commission-tax study, and the gate's own scenario arithmetic.

---

## 1. What it refuses to do

| Refusal | Why |
| --- | --- |
| Invent a basket, a volume or an acquirer price | A made-up number in a cost model becomes a decision. |
| Treat a missing value as zero | A zero cost looks like a profitable market. |
| Count collected VAT as revenue | The buyer's VAT is not WASIT's money. |
| Put tax inside the commission base | The commission is 4% of the goods, before tax. |
| Call a hypothesis a finding | `HYPOTHESIS` can never produce a GO. |
| Open, close or price a market | The engine recommends; the owner decides. |

## 2. The model

```
GMV                 = orders × basket
sellerCommission    = GMV × 2%
buyerCommission     = GMV × 2%
WASIT revenue       = sellerCommission + buyerCommission      (= 4% of GMV)

payment             = (basket + commission) × feeRate + fixedFee
fx                  = (basket + commission) × spread
customs             = basket × duty        (only if WASIT bears DDP)
compliance          = perOrder + monthly / orders
operating           = (monthly operating + monthly invoicing) / orders
commissionTax       = commission × rate    (only when the study is settled)

netProfit/order     = revenue − (payment + fx + customs + compliance + operating + commissionTax)
netProfit/month     = netProfit/order × orders

goodsTax            = basket × standardRate   ← pass-through, reported separately
```

Two derived numbers matter more than the margin:

- **Break-even orders** = fixed monthly cost ÷ *contribution* per order (revenue
  minus variable cost, without the fixed share). The fully-loaded margin cannot
  answer "how many orders cover the rent", because the fixed share shrinks as
  volume grows.
- **Margin ceiling** = contribution ÷ revenue. No volume can push the net margin
  above it. When the ceiling is below the 15% target, `minViableOrders` is
  `null` — the target is unreachable, not "very high".

## 3. Data quality

| Quality | Meaning | Can it produce a GO? |
| --- | --- | --- |
| `VERIFIED` | Read from an official source | yes |
| `ESTIMATED` | Measured or quoted, with a source | yes |
| `ASSUMED` | A stated hypothesis | no |
| `UNKNOWN` | No value | no — nothing is computed |

The engine's `basis` is the weakest link:

- `INSUFFICIENT` — a mandatory input is `UNKNOWN`: no scenario is produced.
- `HYPOTHESIS` — at least one driving input is `ASSUMED`.
- `EVIDENCE` — everything is `VERIFIED` or `ESTIMATED`.

## 4. The hypothesis pack

Because WASIT has measured nothing yet, the engine ships **one** documented
hypothesis, identical for all seventeen markets, in EUR:

| Input | Value | Quality |
| --- | --- | --- |
| Basket | 300 | ASSUMED |
| Orders / month | 500 | ASSUMED |
| Payment fee | 1.9% + 0.25 | ASSUMED (typical acquirer pricing, no contract) |
| FX spread | 0.5% | ASSUMED (no treasury quote) |
| Compliance / order | 0.10 | ASSUMED |
| Compliance / month | 300 | ASSUMED |
| Operating / month | 1,200 | ASSUMED |
| Invoicing / month | 100 | ASSUMED |

Because the hypothesis is identical everywhere, **any difference between two
markets comes from tax alone** — which is the question the engine exists to
answer. Every output built on it is stamped `HYPOTHESIS`.

## 5. Results (hypothesis basis, 2026-11-20)

Revenue is 6,000/month in every market (4% of 150,000 GMV).

| Market | Revenue | Commission tax | Conservative | Base | Optimistic | Margin | Ceiling | Break-even | Min. viable |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TN | 6,000 | 0 | −773.50 | **480.00** | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| FR | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| DE | 6,000 | 1,140.00 | −1,452.50 | **−660.00** | 585.00 | −11.0% | 15.7% | 851 | 19,513 |
| IT | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| ES | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| GB | 6,000 | 1,200.00 | −1,487.50 | **−720.00** | 494.00 | −12.0% | 14.7% | 909 | unreachable |
| US | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| CA | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| AE | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| SA | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| MA | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| DZ | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| EG | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| TR | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| CN | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| SN | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |
| CI | 6,000 | 0 | −773.50 | 480.00 | 2,288.00 | 8.0% | 34.7% | 385 | 678 |

Three readings that matter:

1. **Germany and the UK are the only markets where the commission VAT is in the
   numbers** — and it is what turns a profit into a loss. That is not a reason to
   avoid them; it is a reason to price the commission with the tax in mind.
2. **The conservative scenario loses everywhere** at 500 orders, because the
   fixed cost does not fall with volume. Break-even sits at 385 orders in a
   market without commission VAT, and 851–909 in DE/GB.
3. **The UK's ceiling is 14.7%**, below the 15% target: no volume reaches the
   target margin there. The engine reports `null` rather than a large number.

## 6. What the gate does with it

`evaluateMarket` accepts an optional economic summary and adds one blocker:

| Condition | Blocker | Verdict |
| --- | --- | --- |
| basis `INSUFFICIENT` | `ECONOMICS_NOT_COMPUTABLE` | REVIEW |
| basis `HYPOTHESIS` | `ECONOMICS_ILLUSTRATIVE_ONLY` | REVIEW |
| `EVIDENCE` and base profit ≤ 0 | `ECONOMICS_NEGATIVE_PROFIT_EVIDENCED` | **NO-GO** |
| `EVIDENCE`, base > 0, conservative ≤ 0 | `ECONOMICS_STRESS_NEGATIVE` | REVIEW |

The rules are unchanged in spirit: **a high tax rate alone never produces
NO-GO** (goods VAT is a pass-through), and **an unknown or assumed value never
produces NO-GO either**.

## 7. Replacing the hypothesis

Pass your own `MarketEconomicInput` with `quality: 'ESTIMATED'` and a source.
The market moves to `EVIDENCE`, the recommendation becomes eligible for GO, and
the gate re-evaluates. Nothing else changes — the engine holds no state and
writes nothing.

## 8. Editable assumptions and the responsible party

The engine is a calculator, not a filing. Two things make it usable in a
meeting without making it dangerous:

**Every assumption is editable, and the edit is labelled.** `POST
/api/admin/market-entry/economics/:code` accepts:

```jsonc
{
  "overrides": {
    "averageOrderValue": { "value": "420", "quality": "ESTIMATED", "source": "pilot week 1", "asOf": "2026-11-18" }
  },
  "scenarios": [
    { "name": "conservative", "aovDelta": "-0.20", "volumeDelta": "-0.40", "costDelta": "0.15" },
    { "name": "base",         "aovDelta": "0",     "volumeDelta": "0",     "costDelta": "0"    },
    { "name": "optimistic",   "aovDelta": "0.20",  "volumeDelta": "0.40",  "costDelta": "-0.15" }
  ]
}
```

- An override without `quality` and `source` stays `ASSUMED`, so the market stays
  `HYPOTHESIS` and cannot reach GO.
- An override with `ESTIMATED` or `VERIFIED` and a source moves the market to
  `EVIDENCE` — which is the only way a GO becomes possible.
- Nothing is persisted: the response is a what-if, and `scenarioDefinition`
  echoes the deltas so the number can be reproduced.
- The UI exposes the three stress percentages and a recompute button; the result
  replaces the row in place.

**Responsibility travels with the number.** Each market carries
`responsible: { registrant, filer, payer, invoiceIssuer }` straight from the
commission-tax study, so the page answers "who files this?" next to "what does it
cost?". In a reverse charge those are different parties, and the model says so.

**Every input is inspectable.** `inputs` returns each field with its value,
quality, source and `asOf`, and the page renders that table beside the totals. A
number the reader cannot trace is a number the reader should not trust.
