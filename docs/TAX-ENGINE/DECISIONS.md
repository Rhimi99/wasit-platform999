# DECISION REQUIRED — Global Tax Engine

Nothing below is decided. Each item changes a legal position, a money flow, or
the platform's liability, so the engine refuses to act until the owner records a
decision.

---

## D1. Activating any rule (`APPROVED → ACTIVE`)

**State:** 0 of 60 rules are `ACTIVE`. Every market reports `computable: no`.

**Why it is blocked:** `VERIFIED` means "the citation was checked". `ACTIVE`
means "WASIT relies on this in a real transaction". The second is a legal
decision, and the engine deliberately has no code path that promotes a rule on
its own.

**Decision needed:** who signs off a rule, and against which document (a signed
legal opinion, a filed tax position, an accountant's confirmation)? Until that is
recorded, orders in these markets resolve to `DECISION_REQUIRED`.

---

## D2. Commencement dates

**State:** 49 of 60 rules have `effectiveFrom: null` and are therefore unusable
even for preview.

**Why:** the study could not establish a legal commencement date from an official
source for those rates. Writing a plausible date would be fabricating law, and it
would silently change which rule applies to a historical order.

**Decision needed:** accept a documented commencement date per rule, or accept
that those markets stay non-computable. The engine treats `null` as "unknown",
not as "always".

---

## D3. Platform tax collection (marketplace deemed supplier)

**State:** `platformCollectsTax` is `undecided` in 16 of 17 markets. Côte d'Ivoire
is the only market where the study found an official rule, and it taxes WASIT's
own **commission** — not the seller's goods.

**Why it is blocked:** any rule that makes WASIT collect or remit tax turns the
platform into a tax collector. That is a different business, a different risk
profile, and in several jurisdictions a registration obligation. Every such rule
carries `requiresOwnerApproval: true` and `assertPlatformMayCollect()` refuses it.

**Decision needed:** in which markets, if any, will WASIT collect tax? With which
registration, which filing cycle, and which money flow? No collection path exists
in the code today.

---

## D4. United States sales tax

**State:** modelled as a single rule with `rate: null`.

**Why:** there is no national rate. State and local rates plus marketplace
facilitator laws (which differ per state and per threshold) cannot be represented
by one row.

**Decision needed:** either fund a per-state registry (51+ jurisdictions, each
with its own effective dates), or keep US transactions untaxed by the platform
with the liability staying with the seller.

---

## D5. Canada HST/QST

**State:** federal GST 5% is recorded; provincial blends are not.

**Why:** HST (13%/15%) and QST (9.975%) are separate obligations with separate
registration and filing.

**Decision needed:** province-level modelling, or GST-only with provincial tax
left to the seller.

---

## D6. E-invoicing integration

**State:** SA, EG, IT, CN, TR are `MANDATORY`; FR, AE, MA, SN, CI are `PHASING_IN`.

**Why it is blocked:** mandatory clearance models require accredited providers,
certificates, and in some cases real-time clearance before the invoice is legally
valid. That is an integration and procurement decision, not a code change.

**Decision needed:** per market, which accredited provider, and whether WASIT
issues invoices at all (as intermediary, it may not be the invoicing party).

---

## D7. Wiring the engine into orders

**State:** the engine is pure and not called by `orders/service.ts`. The P1 layer
(`lib/tax.ts`, `order_tax_decisions`) remains the only persisted tax record.

**Why it is deferred:** activating a computation path changes what customers are
charged. That needs D1 and D2 resolved first.

**Decision needed:** approve the integration sequence — read-only preview on the
product page first, then order-time computation, then persistence of the rule
snapshot alongside `order_tax_decisions`.

---

## D8. Withholding on cross-border service payments

**State:** `withholding.applies` is `undecided` in all 17 markets.

**Why:** withholding depends on the payer's status, the payee's residence, the
treaty, and the nature of the service. It cannot be a single per-country boolean.

**Decision needed:** whether WASIT withholds on any payment it makes (supplier
payouts, AI provider fees, advertising), and in which markets.

---

# Raised by the official-sources pass (2026-11-20)

## D9. Tunisia — the official code contradicts the registry

**State:** the Ministry of Finance publishes the VAT code (2017 edition) showing
**18% / 12% / 6%**. The registry carries **19% / 13% / 7%**, which comes from the
2018 Finance Law.

**Why it is blocked:** the only official document retrieved is older than the
change it is supposed to prove. Citing it would document the wrong rate.

**Decision needed:** obtain the JORT publication of the amending Finance Law and
cite it per article, or keep TN non-computable.

---

## D10. Morocco — the 7% band may no longer exist

**State:** the registry carries 20% / 10% / 7%. Secondary sources report that the
7% and 14% bands were abolished and the structure converged to 20% / 10% on
1 January 2026 (loi-cadre 69-19, Finance Laws 2024-2026).

**Why it is blocked:** if confirmed, `MA-VAT-REDUCED-7` is not merely unverified
— it is **expired**, and applying it would under-collect. The DGI text was not
retrieved.

**Decision needed:** confirm against the Finance Law 2026 published text and, if
confirmed, move the rule to `EXPIRED` with `effectiveTo = 2025-12-31` (a dated
decision, not an engineering guess).

---

## D11. Turkey — the statute does not contain the rate applied today

**State:** Law 3065 art. 28 fixes the statutory rate at **10%** and empowers the
President to raise it up to four times. The **20%** applied since 10 July 2023
comes from a Presidential decision, not from the statute.

**Why it is blocked:** a citation to art. 28 alone would "prove" 10%, not 20%.
The decree was not retrieved from the Resmî Gazete.

**Decision needed:** cite the Presidential decision (number and Resmî Gazete
date) for each band, or treat TR as non-computable.

---

## D12. China — a new VAT Law replaced the interim regulations

**State:** the VAT Law adopted 25 December 2024 took effect **1 January 2026**
(art. 10: 13% / 9% / 6% / 0%, art. 11: 3% simplified). The registry's rules were
written against the interim regulations.

**Why it is blocked:** the rates survived the recodification, but the legal basis,
the definitions and the digital-platform reporting duties (State Council Decree
810/2025) changed. Only secondary sources were retrieved.

**Decision needed:** obtain the NPC text and the Implementing Regulations
(Decree 826), then re-cite all four CN rules against the new law.

---

# Resolution of D9–D12 (2026-11-20, second pass)

**D9 Tunisia — RESOLVED.** JORT n°101 of 19 December 2017 (Law 2017-66) art. 43
sets 19% / 13% / 7%, and art. 67(1) applies the law from 1 January 2018. The
three rates are `VERIFIED`. The Ministry of Finance summary page is out of date
and must not be used as a source.

**D10 Morocco — RESOLVED.** Bulletin Officiel n°7465 bis of 16 December 2025
(Finance Law 2026 art. 7) applies the amended CGI art. 99 from 1 January 2026,
with only two rates: 20% (A) and 10% (B). The 7% band is now `EXPIRED`
(effectiveTo 2025-12-31).

**D11 Turkey — RESOLVED.** Presidential Decision 7346, Resmî Gazete 7 July 2023
n°32241, in force 10 July 2023: 20% general, 10% for list II, list I unchanged at
1%. GİB reproduces both the decision and its dates. The 1% band stays
`NEEDS_VERIFICATION` because its own commencement is not in that table.

**D12 China — RESOLVED.** The VAT Law of 25 December 2024 took effect
1 January 2026; art. 10 fixes 13% / 9% / 6% / 0%. All four CN rules are
`VERIFIED` against the State Taxation Administration text.

## D13. US sales tax — still no national rule (open)

**State:** there is no federal sales tax. Fifty states plus localities set their
own rates, and marketplace-facilitator duties differ per state.

**Decision needed:** either model state-by-state (a large, dated dataset with an
economic-nexus rule) or keep the US non-computable. A national average would be
a fabricated rate, so `rate` stays `null`.

## D14. Canada provincial layer (open)

**State:** the 5% federal GST is verified. HST (13%/15%), QST (9.975%) and the
Alberta/GST-only provinces are separate obligations. Nova Scotia HST fell to 14%
on 1 April 2025.

**Decision needed:** confirm whether WASIT will register for GST/HST in each
province or stay federal-only, and model the provincial rates with their dates.
