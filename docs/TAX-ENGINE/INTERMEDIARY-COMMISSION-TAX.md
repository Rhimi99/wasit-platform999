# Intermediary commission tax — the 17-market study

WASIT charges a commission for bringing a buyer and a seller together. That
commission is a **service**, not a sale of goods. The question this study answers
is whether that service bears VAT/GST in each market, at what rate, and who must
register, invoice, file and pay.

- Code: `packages/server/src/lib/intermediary-tax/`
- Consumed by: `lib/market-entry` (the Market Entry Gate)
- Status vocabulary: `VERIFIED` · `NEEDS_VERIFICATION` · `LEGAL_REVIEW_REQUIRED` · `NOT_APPLICABLE`
- **No `APPROVED` and no `ACTIVE` state exists here.** Nothing in this module
  activates a market or a tax rule.

---

## 1. The model under study

```
Buyer ── commission (2%) ──▶ WASIT ── commission (2%) ──▶ Seller
                (WASIT never owns the goods and never holds the money)
```

Four fact patterns are answered separately, because the law treats them
differently and a single answer would be wrong for at least two of them:

| Scenario | What changes |
| --- | --- |
| `DOMESTIC_B2C` | Supplier and consumer in the same country; the supplier charges tax |
| `DOMESTIC_B2B` | Same country, business customer; usually the same treatment |
| `CROSS_BORDER_B2B` | Customer abroad; the place of supply usually moves to the customer (reverse charge) |
| `CROSS_BORDER_B2C` | Consumer abroad; destination rules / OSS may apply |

The **2% + 2% split is a billing arrangement**. The study does not assume it
creates two taxable services: whether the seller-side and buyer-side halves are
one service or two is a legal question, recorded per market.

---

## 2. What was verified, and against what

Two markets were verified in this pass, and only two, because only two official
texts were read end to end for the deciding question.

| Market | Finding | Source read |
| --- | --- | --- |
| **DE** | The commission is a *sonstige Leistung* under § 1(1) UStG, taxed at 19%. For a business customer abroad, § 3a(2) UStG moves the place of supply to the customer, so the supplier charges no German VAT and the customer accounts for it. | `gesetze-im-internet.de/ustg_1980/__1.html`, `__3a.html` |
| **GB** | VATA 1994 s. 4 charges VAT on any supply of services made in the UK by a taxable person other than an exempt supply; the standard rate is 20%. For a business customer outside the UK, Notice 741A applies the general rule (place = where the customer belongs) and the reverse charge. | `legislation.gov.uk/ukpga/1994/23/section/4`, `gov.uk/guidance/vat-place-of-supply-of-services-notice-741a`, `gov.uk/vat-rates` |

Everything else is left open on purpose. Where a national text was not retrieved,
the status says `NEEDS_VERIFICATION` (the framework is known, the wording is not)
or `LEGAL_REVIEW_REQUIRED` (the question needs a local adviser), and the open
question names the article to check.

## 3. The matrix

| Market | Status | Rate usable | Confidence | Open questions |
| --- | --- | --- | --- | --- |
| DE | VERIFIED | 19% | HIGH | § 12(1) text; § 13b reverse-charge mechanism |
| GB | VERIFIED | 20% | HIGH | Schedule 9 exemptions not read article by article |
| FR | NEEDS_VERIFICATION | — | MEDIUM | art. 256 / 259 / 283-2 CGI |
| IT | NEEDS_VERIFICATION | — | MEDIUM | art. 7-ter / 17 DPR 633/72; SdI |
| ES | NEEDS_VERIFICATION | — | MEDIUM | art. 69 / 84 LIVA |
| CA | NEEDS_VERIFICATION | — | MEDIUM | ETA Schedule IX; provincial HST/QST |
| AE | NEEDS_VERIFICATION | — | MEDIUM | place of supply (art. 30-32); reverse charge (art. 48) |
| SA | NEEDS_VERIFICATION | — | MEDIUM | place of supply (art. 12); non-resident rules |
| MA | NEEDS_VERIFICATION | — | MEDIUM | art. 115 place of supply; art. 117 export |
| TN | NEEDS_VERIFICATION | — | MEDIUM | art. 10 CGI; export exemption |
| TR | NEEDS_VERIFICATION | — | MEDIUM | art. 6 place of performance; art. 9 reverse charge |
| US | LEGAL_REVIEW_REQUIRED | — | LOW | 50 state regimes; facilitator duties |
| DZ | LEGAL_REVIEW_REQUIRED | — | LOW | CTCA text unreachable |
| EG | LEGAL_REVIEW_REQUIRED | — | LOW | eta.gov.eg unreachable |
| CN | LEGAL_REVIEW_REQUIRED | — | LOW | service category; cross-border consumption |
| SN | LEGAL_REVIEW_REQUIRED | — | LOW | only private CGI editions |
| CI | LEGAL_REVIEW_REQUIRED | — | LOW | Treasury confirms 18% but publishes no article/date |

**Counts: 2 VERIFIED · 9 NEEDS_VERIFICATION · 6 LEGAL_REVIEW_REQUIRED · 0 NOT_APPLICABLE.**

`NOT_APPLICABLE` is empty because none was proven. The US has no federal VAT, but
its state-level service rules were not read, so the market is a legal review, not
a clean exemption.

## 4. Who is responsible — the seven questions

Every profile answers them separately, because in a reverse charge the answer
differs per question:

| Question | DE (domestic) | DE (B2B cross-border) |
| --- | --- | --- |
| Who supplies the service | WASIT | WASIT |
| Who bears the tax economically | the customer | the customer |
| Who issues the invoice | WASIT | WASIT (VAT-free, citing the customer VAT ID) |
| Who must be registered | WASIT | WASIT (for its establishment) |
| Who files | WASIT | **the customer** |
| Who pays the authority | WASIT | **the customer** |
| Reverse charge | no | **yes** |

The Gate displays this per market, so "who files" is never guessed in a meeting.

## 5. Place of supply, in one line per market

| Market | Rule applied (as recorded) | Settled |
| --- | --- | --- |
| DE | Supplier's establishment domestically; customer's business location for B2B (§ 3a(2)) | yes |
| GB | Supplier's establishment domestically; where the customer belongs for B2B | yes |
| FR / IT / ES | Same EU general rule, national article to confirm | no |
| CA | Schedule IX place-of-supply rules for services | no |
| AE / SA | Recipient establishment for B2B, reverse charge | no |
| MA / TN | Place of use / supply, with an export exemption to confirm | no |
| TR | Where the service is performed; non-resident services reverse-charged | no |
| US | State sourcing rules; no national VAT question | no |
| DZ / EG / CN / SN / CI | Not established | no |

## 6. Other taxes, kept apart

Recorded separately and never merged into the commission VAT:

- **Withholding** on service payments to non-residents (MA, TN, SA, TR, CN).
- **Digital services tax** (FR 3%, IT 3%, ES 3%, GB 2%, CA 3% with a status that
  changed during 2025) — threshold-based, so a group-revenue question.
- **Corporate income tax / permanent establishment** — the risk that a market
  entry creates a taxable presence, which is larger than the VAT on the fee.

## 7. What the Market Entry Gate does with this

`commissionTaxGate(market)` returns the modelled scenario (`DOMESTIC_B2C`), the
rate only when the status is settled, and the responsible parties. The gate:

1. Uses the settled rate for the commission-tax line, and only that line.
2. Emits `TAX_COMMISSION_TREATMENT_UNRESOLVED` when the study is open — which
   **blocks GO** regardless of how good the margin looks.
3. Never turns an unresolved question into a zero cost: `scenarios` stays empty
   until the rate is known.
4. Keeps the goods tax and the commission tax in separate columns, so a high VAT
   on goods never looks like a tax on WASIT's revenue.

## 8. What closes the open items

- A local adviser confirms the article, the rate and the registration duty, and
  the study is updated with the citation and the date it was read.
- Only then does the status become `VERIFIED`, and only then can the gate move a
  market off `REVIEW`.
