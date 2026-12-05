# Tunisia — measured economic pilot

The first market where WASIT stops guessing. It still does not have enough to
decide, but it now knows exactly what it is missing.

- Code: `packages/server/src/lib/tn-pilot/`
- Dossier: `/workspace/reports/WASIT-TN-MEASURED-ECONOMIC-PILOT-01/`
- Regenerate: `npx tsx src/scripts/tn-pilot-report.ts`
- Gate verdict: **REVIEW**

## What was actually read

| Source | What it says | Status |
| --- | --- | --- |
| MoF FAQ `finances.gov.tn/fr/node/886` | «Les services sont imposables à la TVA s'ils sont exploités ou utilisés en Tunisie nonobstant le lieu de leur réalisation» | OFFICIAL, quoted |
| Loi de finances 2020 (PDF) | refers to «le taux de la TVA de 19%» | OFFICIAL |
| MoF «Aperçu général» | 18% general / 6% reduced — **pre-2018, stale** | OFFICIAL but outdated |
| Paymee `paymee.tn/tarifs` | 1.9% national cards, 2.9% international, no subscription fee | PROVIDER, 2022-10-28 |
| BCT Bulletin N°14 (30/09/2025) | 1,148 active merchant sites | OFFICIAL |
| US ITA (citing BCT) | 20.2M e-payments, ~$412M, 1,126 sites (2024) | SECONDARY |

The conflict is recorded, not resolved by preference: the legal text wins, but
CGI art. 10 itself was not read, so 19% stays **ESTIMATED**.

## The register

26 records: **8 MEASURED · 6 ESTIMATED · 9 ASSUMED · 3 UNKNOWN**.

`validateEvidenceRegister()` is code, not advice:

- MEASURED needs a URL, the source's own date and a check date.
- UNKNOWN carries `null` — never 0.
- An assumption cannot claim an authority.
- Percentages are decimal fractions (`0.19`), never `19`.

The register is the single source of the model: `tnPilotInput()` reads it, so the
paper and the engine cannot drift.

## The numbers

Basket **63.23 TND** — derived: `(412,000,000 USD ÷ 20,200,000) × 3.10`.

| Scenario | Revenue | Net profit | Margin | Break-even |
| --- | --- | --- | --- | --- |
| conservative | 448.35 | −1,786.05 | −398.8% | 2,421 |
| **base** | 1,265.00 | **−1,010.00** | −79.9% | **1,356** |
| optimistic | 2,822.30 | +329.55 | +11.7% | 817 |

Two VAT readings, because the convention is an owner decision, not a legal fact:

- **HT** — 4% excluding VAT: 240.35 collected and remitted, cost 0.
- **TTC** — 4% all-in: 201.97 lost (19/119 of revenue), net −1,211.97.

## Why Tunisia loses at this basket

At 63.23 TND the commission is 2.53 per order, and the payment fee alone is 1.25
— **49% of revenue** before compliance and operations. Break-even needs 1,356
orders/month; an average Tunisian merchant site handles ~1,495.

The lever is the basket, not the volume:

| Basket | Net at 500 orders | Break-even |
| --- | --- | --- |
| 63.23 | −1,010 | 1,356 |
| 150 | −130 | 545 |
| 250 | +880 | 323 |
| 1,000 | +8,470 | 80 |

The crossover is around **155 TND**.

## Gate

`REVIEW`, with four blockers: `TAX_COMMISSION_TREATMENT_UNRESOLVED`,
`ECONOMICS_ILLUSTRATIVE_ONLY`, `COMPLIANCE_PROGRAMS_UNKNOWN`,
`PAYMENT_PROVIDERS_UNKNOWN`.

No GO (no measured volume, commission treatment open). No NO-GO (missing data is
not evidence of absence, and a high tax rate alone never refuses a market).

`tnGateInput()` downgrades every ASSUMED value to UNKNOWN before the gate sees
it: an assumption must not be laundered into data.
