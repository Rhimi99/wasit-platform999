# Official sources — verification ledger

Last pass: **2026-11-20** (branch `feature/tax-official-sources-verification-01`).
Scope: all 60 rules across the 17 markets, including a re-check of the 11 that
were previously marked `VERIFIED`.

Result: **9 VERIFIED · 51 NEEDS_VERIFICATION · 0 APPROVED · 0 ACTIVE.**

A rule is `VERIFIED` only when an official source proves **the rate, its scope,
and its commencement date**. A rate without a dated source stays
`NEEDS_VERIFICATION` and cannot produce an amount.

---

## 1. Rules verified in this pass (9)

| Rule | Country | Rate | Effective from | Article | Source |
| --- | --- | --- | --- | --- | --- |
| FR-VAT-STANDARD | France | 20% | 2014-01-01 | Art. 278 CGI | https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000026950057 |
| FR-VAT-REDUCED-10 | France | 10% | 2023-01-01 | Art. 278 bis CGI | https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069577/LEGISCTA000006191654 |
| FR-VAT-REDUCED-55 | France | 5.5% | 2026-03-01 | Art. 278-0 bis CGI | https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047622738 |
| FR-VAT-SUPER-REDUCED-21 | France | 2.1% | 2022-01-01 | Art. 281 octies CGI | https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042686056 |
| DE-VAT-STANDARD | Germany | 19% | 2007-01-01 | § 12 Abs. 1 UStG | https://www.gesetze-im-internet.de/ustg_1980/__12.html + BMF Monatsbericht 12/2019 |
| ES-VAT-STANDARD | Spain | 21% | 2012-09-01 | Art. 90.Uno LIVA | https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740 |
| GB-VAT-STANDARD | United Kingdom | 20% | 2011-01-04 | VAT Act 1994 | https://www.gov.uk/vat-rates |
| AE-VAT-STANDARD | UAE | 5% | 2018-01-01 | Art. 3 + Art. 85, FDL 8/2017 | https://uaelegislation.gov.ae/en/legislations/1227/download |
| SA-VAT-STANDARD | Saudi Arabia | 15% | 2020-07-01 | Art. 2 VAT Law + Royal Order A/638 | https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx |

Notes that matter operationally:

- **FR**: art. 278 is listed as abrogated by Ordonnance n°2025-1247 (recast into
  the code des impositions sur les biens et services). The rate is proven for the
  current period, but the governing text must be re-checked once the recast
  applies. The FR 5.5% and 10% dates are the dates the *current wording* took
  effect, not the date the band first appeared.
- **ES**: the 21% rate covers the mainland and the Balearics only. Ceuta, Melilla
  (IPSI) and the Canary Islands (IGIC) do not apply IVA.
- **DE**: the BMF monthly report states the 19% standard rate applies "seit dem
  1. Januar 2007". Trade tax (Gewerbesteuer) is a separate municipal tax.
- **SA**: Zakat, not corporate income tax, applies to Saudi/GCC-owned entities.

## 2. Demoted in this pass (5)

These carried `VERIFIED` before. The rate is confirmed, but **no official source
states when it took effect**, so they were moved back to `NEEDS_VERIFICATION`.

| Rule | Why demoted |
| --- | --- |
| ES-VAT-REDUCED-10 | Art. 91 states 10%; commencement of the current wording not isolated from the BOE version history |
| ES-VAT-REDUCED-4 | Art. 91 states 4%; same reason |
| GB-VAT-REDUCED-5 | gov.uk confirms 5% but publishes no commencement date |
| GB-VAT-ZERO | gov.uk confirms 0% but publishes no commencement date |
| CI-VAT-PLATFORM-COMMISSION | tresor.gouv.ci confirms 18% on marketplace commissions; no date on the page |

## 3. Per-country outcome (17 markets)

| Country | Verified | Blocking finding |
| --- | --- | --- |
| TN | 0/4 | **The official Ministry of Finance VAT code (2017) still shows 18% / 12% / 6%.** The 19% / 13% / 7% structure in the registry comes from the 2018 Finance Law and is not confirmed by any page retrieved. The JORT text of the amending law must be cited. |
| FR | 4/5 | Verified above. Export rule awaits the art. 262 version. |
| DE | 1/3 | 19% verified. 7% is confirmed by the statute but BMF only gives the year 1983, not a day. Export exemption version undated. |
| IT | 0/5 | DPR 633/1972 art. 16 states 22% / 10% / 5% / 4%, but the 1 October 2013 commencement appears only in secondary sources. No Normattiva version date retrieved. |
| ES | 1/4 | 21% verified; reduced bands demoted (see above). |
| GB | 1/4 | 20% verified with its date; 5% and 0% demoted; export rule undated. |
| US | 0/2 | No federal sales tax exists. State and local rates plus marketplace-facilitator duties cannot be collapsed into one national rule; the rate stays `null`. |
| CA | 0/3 | CRA confirms 5% GST and place-of-supply logic, but no commencement date. HST (13%/15%) and QST (9.975%) are separate provincial obligations and are not modelled. Nova Scotia HST fell to 14% on 1 April 2025. |
| AE | 1/3 | 5% verified from the official decree (Art. 3 + Art. 85). Zero-rated and designated-zone treatment not verified. |
| SA | 1/3 | 15% verified with the Royal Order date. Zero-rated list not verified. |
| MA | 0/4 | **The 7% band appears to have been abolished on 1 January 2026** as the structure converges to 20% / 10% (loi-cadre 69-19, Finance Laws 2024-2026). Secondary sources only; the DGI text was not retrieved. The rule is flagged, not silently deleted. |
| DZ | 0/3 | AAPI (official government agency) states 19% / 9% with art. 23 CTCA, but no commencement date. |
| EG | 0/3 | Law 67/2016 art. 3 sets 13% for FY2016/17 and 14% from FY2017/18. The ETA site was not retrievable, so neither rate nor date is officially confirmed here. |
| TR | 0/4 | **Law 3065 art. 28 sets the statutory rate at 10%**, with the President empowered to raise it up to 4×. Today's 20% comes from a Presidential decision (10 July 2023) that was not retrieved from the Resmî Gazete. The statute alone does not prove 20%. |
| CN | 0/4 | A new **VAT Law took effect 1 January 2026** (art. 10: 13% / 9% / 6%), replacing the 1993 interim regulations. Only secondary sources were retrieved; the NPC text was not. |
| SN | 0/2 | CGI art. 369 sets 18% (Loi 2015-06), but the text retrieved is a private consolidated edition. A 10% band for approved tourist accommodation and the non-resident digital registration (art. 355 bis, since July 2024) are not modelled. |
| CI | 0/4 | Treasury confirms 18% on marketplace **commissions** (not on the seller's goods); no date. |

## 4. Sources that could not be reached

| Source | Attempted | Result |
| --- | --- | --- |
| eta.gov.eg (Egyptian Tax Authority) | search + domain filter | no official rate page retrieved |
| chinatax.gov.cn (State Taxation Administration) | search | no official VAT Law text retrieved |
| gib.gov.tr / mevzuat.gov.tr (Turkey) | search | only secondary reproductions of art. 28 |
| tax.gov.ma / DGI Morocco | search | only secondary summaries of the 2026 convergence |
| impotsetdomaines.gouv.sn (DGID Senegal) | search | only private consolidated CGI editions |
| tax.gov.ae (FTA UAE) | extract | page is script-rendered; the official legislation portal was used instead |
| Normattiva (Italy) | search | article text via secondary sources only; no version metadata |
| Resmî Gazete (Turkey) | search | Presidential decision 2023 not retrieved |
| DGI Tunisia | domain-filtered search | official PDF is the 2017 code (18/12/6), outdated |

## 5. Rules that need specialised legal review

See `DECISIONS.md`: D1 activation, D2 commencement dates, D3 platform collection,
D4 US state layer, D5 Canada provincial layer, D6 e-invoicing providers,
D7 order wiring, D8 withholding, plus **D9 Tunisia**, **D10 Morocco**, **D11 Turkey** and **D12 China** raised by this pass.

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
