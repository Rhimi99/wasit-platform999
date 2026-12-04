# Official sources — verification ledger

Recorded on 2026-11-20. **Confidence is per source, not per country**: a market
can have a verified authority and still have unverified rates.

## Retrieved and confirmed in this environment

| Country | Authority | Source | What it confirms | Confidence |
| --- | --- | --- | --- | --- |
| FR | DGFiP | https://www.impots.gouv.fr/international-professionnel/fiscalite-des-entreprises | 20% normal; 10%, 5.5%, 2.1% reduced bands | OFFICIAL_VERIFIED |
| ES | Agencia Tributaria | https://sede.agenciatributaria.gob.es/Sede/iva/calculo-iva-repercutido-clientes/tipos-impositivos-iva.html | 21% general; 10% and 4% reduced | OFFICIAL_VERIFIED |
| GB | HMRC | https://www.gov.uk/vat-rates | 20% standard (since 4 Jan 2011), 5% reduced, 0% zero | OFFICIAL_VERIFIED |
| CI | Direction Générale du Trésor et de la Comptabilité Publique | https://tresor.gouv.ci/tres/extension-de-lassiette-fiscale-la-tva-de-18-appliquee-desormais-sur-les-commissions-des-operateurs-des-plateformes-de-vente-en-ligne | VAT applies to the **commission** earned by online marketplaces | OFFICIAL_VERIFIED |

These four sources are enough to state the rate. They are **not** enough to
approve it: `APPROVED` and `ACTIVE` are owner decisions (see DECISIONS.md).

## Authority identified, page not retrieved

The authority and its official domain are recorded, but the page carrying the
rate was not retrieved in this environment. Every rate in these markets is
therefore `NEEDS_VERIFICATION` and unusable for computation.

| Country | Authority | Official domain | Status |
| --- | --- | --- | --- |
| TN | Direction Générale des Impôts | impots.finances.gov.tn | NEEDS_VERIFICATION |
| DE | Bundesministerium der Finanzen / Landesfinanzämter | bundesfinanzministerium.de | NEEDS_VERIFICATION |
| IT | Agenzia delle Entrate | agenziaentrate.gov.it | NEEDS_VERIFICATION |
| US | IRS + state departments of revenue | irs.gov | NEEDS_VERIFICATION |
| CA | Canada Revenue Agency | canada.ca/en/revenue-agency.html | NEEDS_VERIFICATION |
| AE | Federal Tax Authority | tax.gov.ae | NEEDS_VERIFICATION |
| SA | ZATCA | zatca.gov.sa | NEEDS_VERIFICATION |
| MA | Direction Générale des Impôts | tax.gov.ma | NEEDS_VERIFICATION |
| DZ | Direction Générale des Impôts | mfdgi.gov.dz | NEEDS_VERIFICATION |
| EG | Egyptian Tax Authority | eta.gov.eg | NEEDS_VERIFICATION |
| TR | Gelir İdaresi Başkanlığı | gib.gov.tr | NEEDS_VERIFICATION |
| CN | State Taxation Administration | chinatax.gov.cn | NEEDS_VERIFICATION |
| SN | DGID | impotsetdomaines.gouv.sn | NEEDS_VERIFICATION |

## Rules that cannot exist without a decision

| Market | Why |
| --- | --- |
| US | There is no national sales-tax rate. Rates are state and local, and marketplace-facilitator duties differ per state. A single `US` rule would be a fabricated average — the registry deliberately stores `rate: null`. |
| CA | GST 5% is federal, but HST blends provincial portions (13%/15%) and QST applies in Quebec. Province-level rows are required before any computation. |
| SA / AE / EG / IT / CN / TR | E-invoicing is mandatory or phasing in, with clearing models and thresholds that the study has not yet pinned to an official page. |

## Rules for adding a source

1. The URL must be on the authority's own domain (ministry of finance, tax
   administration, official gazette, customs).
2. Record the article/section when the source exposes one; leave `null` rather
   than guess.
3. Record the publication date and the date you checked it (`lastCheckedAt`).
4. A secondary source (law firm, accounting network, tax-technology vendor) may
   be recorded as `SECONDARY_ONLY` for context. It never becomes the citation
   that makes a rule usable.
5. Never fill a missing value with a plausible one. `NEEDS_VERIFICATION` is the
   correct answer, and it is what the engine expects.
