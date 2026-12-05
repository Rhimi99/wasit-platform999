# WASIT TAX & MARKET ENTRY GATE

A gate, not a growth chart. It answers one question per market — should WASIT
trade here? — and refuses to answer when the evidence is missing.

- Code: `packages/server/src/lib/market-entry/` (pure), `packages/server/src/modules/market-entry/` (routes + service)
- UI: `/admin/market-entry`
- API: `/api/admin/market-entry`

---

## 1. Why it exists

Entering a market costs money before it earns any: registrations, e-invoicing,
KYC/KYB, sanctions screening, support in a new language, local accounting, a
payment provider, and a tax position that may be wrong. A marketplace that
expands because a map looks good pays for that mistake for years.

The gate forces the question to be answered with numbers that have a source, and
it fails closed: no data, no GO.

## 2. Three verdicts

| Verdict | Meaning |
| --- | --- |
| `GO` | Every mandatory input is present with a source, the tax basis is verified, no legal blocker exists, and the conservative scenario stays profitable. |
| `REVIEW` | Something is missing, unverified or expensive. The blockers name exactly what. |
| `NO-GO` | A legal prohibition, or complete data showing that even the base (or stressed) case loses money. |

Deliberate asymmetries:

- **A high tax rate alone never produces NO-GO.** VAT on goods is a pass-through;
  it does not reduce the commission. The gate compares total cost and margin.
- **A missing number never produces NO-GO either.** Absence of evidence is
  `REVIEW`. Only evidence can close a market.
- **A legal blocker always produces NO-GO**, whatever the margin says.

## 3. The money model

Per order, in the market currency:

```
commission        = AOV × (sellerRate + buyerRate)          ← from commission_policies
goodsTax          = AOV × standardRate                      ← pass-through, buyer pays
commissionTax     = commission × commissionTaxRate          ← reduces WASIT revenue
paymentFee        = (AOV + commission) × feeRate + fixedFee
fxCost            = (AOV + commission) × fxSpread
customsDuty       = AOV × dutyRate                          ← only charged to WASIT if DDP
complianceCost    = perOrder + monthlyCompliance / orders
operatingCost     = monthlyOperating / orders
marginPerOrder    = commission − (commissionTax + paymentFee + fxCost + absorbedDuty + compliance + operating)
breakEvenOrders   = ceil((monthlyCompliance + monthlyOperating) / marginPerOrder)
```

Two invariants are enforced by tests:

1. **Tax never enters the commission base.** Two markets with 5% and 25% VAT earn
   the same commission on the same basket.
2. **No rate is hardcoded.** The commission comes from `commission_policies`
   (`resolveBaseCommissionPolicy`), and every tax rate comes from the registry.

Scenarios: `conservative` (AOV −15%, volume −30%, costs +10%), `base`, and
`optimistic` (the reverse). The stress values are a modelling convention and are
printed with every evaluation — they are not market data.

## 4. Where each number comes from

| Cost block | Source | When missing |
| --- | --- | --- |
| Goods tax | `lib/tax-engine` registry: a rule that is `VERIFIED`, dated, and in force at the evaluation date | `TAX_NO_VERIFIED_STANDARD_RATE` blocker |
| Commission tax | A `VERIFIED` `*-PLATFORM-COMMISSION` rule, else an analyst value with `confidence: OFFICIAL` and a source | `TAX_COMMISSION_TREATMENT_UNKNOWN` blocker |
| Payment / FX | Analyst input with a provider tariff or treasury quote | `DATA_MISSING_*` blockers |
| Customs | Analyst input from a tariff schedule | shown as unknown, blocks GO |
| Compliance | Analyst catalogue of obligations + monthly cost | `COMPLIANCE_PROGRAMS_UNKNOWN` blocker |
| Operating | Analyst plan | `DATA_MISSING_operatingCostMonthly` |
| Commercial | Pilot measurements | `DATA_MISSING_averageOrderValue` / `monthlyOrders` |

`NEEDS_VERIFICATION` and `EXPIRED` rules never produce a tax line. They are listed
by id in `tax.unusableRules` / `tax.expiredRules` so the gap is visible rather
than silently defaulted.

## 5. Governance

- Reading the gate: `requireAuth` + `admin:policies`.
- Recording a decision: additionally `SUPER_ADMIN`. The owner decides; the
  analyst and the model do not.
- `assertDecisionAllowed` refuses an upgrade: no `GO` over an open blocker, and
  no `REVIEW` over a hard `NO-GO`. Caution (GO → REVIEW/NO-GO, REVIEW → NO-GO) is
  always allowed.
- Every recorded decision writes `MARKET_ENTRY.DECISION_RECORDED` to `audit_logs`
  with the evidence hash, the rules version, the journal sequence and the hash.
- The journal is hash-chained (`DecisionJournal.verify()`), so a record cannot be
  edited without breaking the chain.

The gate has no function that opens, closes, activates or deactivates a market.
That is asserted by a test that scans the module's exports.

## 6. Integration

| System | How the gate uses it | What it does not do |
| --- | --- | --- |
| Global Tax Engine | `listCountryProfiles`, `buildTaxEvidence`, `resolveRegistryTax` semantics | no rate of its own |
| Official Sources Registry | citation URLs travel with every rule | no new sources invented |
| Commission policy (`commission_policies`) | seller/buyer rates + policy ref | no hardcoded 4% |
| Policy Engine / Market Registry | read-only: a market's mode is separate from its verdict | never writes `policy_config.market` |
| RBAC | `admin:policies`, `SUPER_ADMIN` | no bypass |
| Audit Trail | one entry per decision | no silent changes |
| AI Copilot / Supervisor | may call the read endpoints and explain the blockers | cannot record a decision or activate a market |

`VERIFIED` is not `APPROVED` and not `ACTIVE`. The gate reads `VERIFIED` because
it needs a *fact* to compute a cost; it never treats that fact as permission to
trade.

## 7. State of the 17 markets (2026-11-20)

Every market is `REVIEW`, and that is the correct answer: no market has a
measured basket, a signed payment provider or a catalogued compliance programme
yet.

| Market | Verdict | Tax basis | Verified / unverified rules | Expired | Blockers |
| --- | --- | --- | --- | --- | --- |
| AE | REVIEW | 5% | 3 / 0 | — | 9 |
| CA | REVIEW | 5% | 1 / 2 | — | 9 |
| CI | REVIEW | none | 0 / 4 | — | 10 |
| CN | REVIEW | 13% | 4 / 0 | — | 9 |
| DE | REVIEW | 19% | 1 / 2 | — | 9 |
| DZ | REVIEW | none | 0 / 3 | — | 10 |
| EG | REVIEW | none | 0 / 3 | — | 10 |
| ES | REVIEW | 21% | 2 / 2 | — | 9 |
| FR | REVIEW | 20% | 4 / 1 | — | 9 |
| GB | REVIEW | 20% | 1 / 3 | — | 9 |
| IT | REVIEW | 22% | 1 / 4 | — | 9 |
| MA | REVIEW | 20% | 2 / 1 | MA 7% | 9 |
| SA | REVIEW | 15% | 1 / 2 | — | 9 |
| SN | REVIEW | none | 0 / 2 | — | 10 |
| TN | REVIEW | 19% | 3 / 1 | — | 9 |
| TR | REVIEW | 20% | 2 / 2 | — | 9 |
| US | REVIEW | none (50 regimes) | 0 / 2 | — | 10 |

Two blockers are universal today:

- `TAX_COMMISSION_TREATMENT_UNKNOWN` — no market has a `VERIFIED` rule stating
  how VAT treats the WASIT commission, and no analyst has supplied a sourced
  answer. Until that is settled, the commission's tax cost is unknown.
- `COMPLIANCE_PROGRAMS_UNKNOWN` / `PAYMENT_PROVIDERS_UNKNOWN` — no catalogue and
  no signed provider.

Four markets cannot compute a goods tax at all (CI, DZ, EG, SN) and the US cannot
by design: there is no national rate.

## 8. What closes a gap

1. An analyst supplies a measured basket and volume from a pilot, with a date.
2. Treasury supplies the FX corridor quote.
3. A payment provider signs; its tariff is recorded with a URL.
4. Legal catalogues the compliance obligations per market with citations.
5. Tax settles the commission treatment — by a `VERIFIED` rule in the registry
   (preferred) or a sourced analyst answer.
6. Re-run the gate. Only then can a market reach `GO`, and only the owner can
   record it.
