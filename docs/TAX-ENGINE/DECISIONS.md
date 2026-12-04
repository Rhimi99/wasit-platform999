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
