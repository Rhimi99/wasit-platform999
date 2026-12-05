# Official sources — verification ledger

Last pass: **2026-11-20**, branch `feature/tax-remaining-51-verification-01`.
Scope: the 51 rules left `NEEDS_VERIFICATION` after the first pass, plus a
re-check of the 9 rules already verified.

Result: **25 VERIFIED · 34 NEEDS_VERIFICATION · 1 EXPIRED · 0 APPROVED · 0 ACTIVE.**

A rule is `VERIFIED` only when an official source proves **the rate, its scope,
and its commencement date**. A rate without a dated source stays
`NEEDS_VERIFICATION` and cannot produce an amount.

---

## 1. Verified rules (25)

| Rule | Country | Rate | From | Legal basis | Source |
| --- | --- | --- | --- | --- | --- |
| TN-VAT-STANDARD | Tunisia | 19% | 2018-01-01 | Loi 2017-66 art. 43(1), art. 67(1) | https://lake.jort.tn/journal-officiel/fr/2017/101.pdf |
| TN-VAT-REDUCED-13 | Tunisia | 13% | 2018-01-01 | Loi 2017-66 art. 43(3) | same JORT n°101 |
| TN-VAT-REDUCED-7 | Tunisia | 7% | 2018-01-01 | Loi 2017-66 art. 43(2) | same JORT n°101 |
| MA-VAT-STANDARD | Morocco | 20% | 2026-01-01 | CGI art. 99-A (LF 2026 art. 7) | https://www.sgg.gov.ma/BO/FR/2873/2025/BO_7465-bis_fr.pdf |
| MA-VAT-REDUCED-10 | Morocco | 10% | 2026-01-01 | CGI art. 99-B (LF 2026 art. 7) | same BO n°7465 bis |
| TR-VAT-STANDARD | Turkey | 20% | 2023-07-10 | Decision 7346, Resmî Gazete 32241 | https://gib.gov.tr/mevzuat/kanun/436/ozelge/32101 |
| TR-VAT-REDUCED-10 | Turkey | 10% | 2023-07-10 | Decision 7346, list II | same GİB page |
| CN-VAT-STANDARD-13 | China | 13% | 2026-01-01 | VAT Law art. 10(1) | https://shanghai.chinatax.gov.cn/gate/big5/shanghai.chinatax.gov.cn/zcfw/zcfgk/zzs/202412/t474694.html |
| CN-VAT-REDUCED-9 | China | 9% | 2026-01-01 | VAT Law art. 10(2) | same |
| CN-VAT-SERVICES-6 | China | 6% | 2026-01-01 | VAT Law art. 10(3) | same |
| CN-VAT-EXPORT-ZERO | China | 0% | 2026-01-01 | VAT Law art. 10(4)-(5) | same |
| IT-VAT-STANDARD | Italy | 22% | 2013-10-01 | art. 40 c.1-ter DL 98/2011; art. 16 DPR 633/72 | Agenzia delle Entrate Circolare 32/E of 2013-11-05 |
| CA-GST-STANDARD | Canada | 5% | 2008-01-01 | ETA s. 165(1); S.C. 2007 c. 35 | https://laws-lois.justice.gc.ca/eng/acts/E-15/section-165.html |
| ES-VAT-REDUCED-10 | Spain | 10% | 2012-09-01 | art. 91.Uno LIVA (RDL 20/2012) | https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740 |
| AE-VAT-ZERO | UAE | 0% | 2018-01-01 | FDL 8/2017, zero-rate chapter + art. 85 | https://uaelegislation.gov.ae/en/legislations/1227/download |
| AE-VAT-EXPORT-ZERO | UAE | 0% | 2018-01-01 | FDL 8/2017 art. 45 + art. 85 | same |
| FR-VAT-STANDARD | France | 20% | 2014-01-01 | art. 278 CGI | Legifrance |
| FR-VAT-REDUCED-10 | France | 10% | 2023-01-01 | art. 278 bis CGI | Legifrance |
| FR-VAT-REDUCED-55 | France | 5.5% | 2026-03-01 | art. 278-0 bis CGI | Legifrance |
| FR-VAT-SUPER-REDUCED-21 | France | 2.1% | 2022-01-01 | art. 281 octies CGI | Legifrance |
| DE-VAT-STANDARD | Germany | 19% | 2007-01-01 | § 12 Abs. 1 UStG | gesetze-im-internet + BMF 12/2019 |
| ES-VAT-STANDARD | Spain | 21% | 2012-09-01 | art. 90.Uno LIVA | BOE |
| GB-VAT-STANDARD | United Kingdom | 20% | 2011-01-04 | VAT Act 1994 | https://www.gov.uk/vat-rates |
| AE-VAT-STANDARD | UAE | 5% | 2018-01-01 | FDL 8/2017 art. 3 + art. 85 | official portal |
| SA-VAT-STANDARD | Saudi Arabia | 15% | 2020-07-01 | VAT Law art. 2 + Royal Order A/638 | https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx |

## 2. Expired (1)

| Rule | Rate | Ended | Basis |
| --- | --- | --- | --- |
| MA-VAT-REDUCED-7 | 7% | 2025-12-31 | The amended CGI art. 99 (LF 2026) lists only 20% and 10%. The 7% and 14% bands are gone from 2026-01-01. |

Kept as history, not deleted: transactions dated before 2026 still need an
explanation, and the rule now cannot match a later date.

## 3. What changed in this pass

- **Newly verified (16):** TN ×3, MA ×2, TR ×2, CN ×4, IT, CA, ES 10%, AE zero ×2.
- **Expired (1):** MA 7%.
- **Re-checked and left as they were (9):** the first-pass set.
- **Still open (34):** see §4.

## 4. Still `NEEDS_VERIFICATION` (34) and why

| Country | Open rules | Missing element |
| --- | --- | --- |
| FR | export | art. 262 version and date not established |
| DE | 7%, export | statute gives 7% but only the year 1983; export exemption version undated |
| IT | 10%, 5%, 4%, export | rates in DPR 633/1972, no official commencement for the current wording |
| ES | 4%, export | the 4% band predates 2012; its own commencement is not established |
| GB | 5%, 0%, export | HMRC publishes the rates but no commencement date |
| US | 2 | no federal rate exists; state/local + marketplace-facilitator duties are 50 regimes |
| CA | zero-rated, export | ETA Schedule VI, no dated commencement |
| SA | zero-rated, export | zero-rate list and its date not confirmed on the ZATCA page |
| MA | export | zero-rating article and date not confirmed |
| DZ | 3 | AAPI confirms 19%/9% but no commencement date |
| EG | 3 | eta.gov.eg not reachable; law 67/2016 art. 3 seen only via secondary text |
| TR | 1%, export | the 1% list predates decision 7346 and its commencement is not in the GİB table |
| SN | 2 | CGI art. 369 (18%) seen only in private consolidated editions |
| CI | 4 | Treasury confirms 18% on commissions but publishes no date; the 9% band and exports unconfirmed |
| TN | export | zero-rated exports are stated in the code de la TVA, but the version in force and its commencement date are not established; only secondary material was read |

## 5. Sources that could not be reached

| Source | Result |
| --- | --- |
| eta.gov.eg | no official rate page retrieved |
| impotsetdomaines.gouv.sn (DGID) | only private CGI editions |
| mfdgi.gov.dz (DGI Algeria) | no dated page; AAPI used instead |
| tax.gov.ae | script-rendered; official legislation portal used instead |
| Resmî Gazete (Turkey) | decision text not retrieved, but GİB reproduces the decision's content and dates |

## 6. Rules for adding a source (unchanged)

1. The URL must sit on the authority's own domain (ministry of finance, tax
   administration, official gazette, customs, official legislation portal).
2. Record the article/section when the source exposes one; leave `null` rather
   than guess.
3. Record the publication date and the date you checked it (`lastCheckedAt`).
4. A secondary source may be recorded as `SECONDARY_ONLY` for context. It never
   makes a rule usable.
5. Never fill a missing value with a plausible one. `NEEDS_VERIFICATION` is the
   correct answer, and the engine expects it.
6. `VERIFIED` is not `APPROVED` and not `ACTIVE`: activation stays an owner and
   legal decision.
