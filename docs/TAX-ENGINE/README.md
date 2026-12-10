# WASIT GLOBAL TAX ENGINE

A country-driven tax engine for the 17 WASIT markets. It separates four things
that are usually conflated, and it refuses to compute anything it cannot defend:

| Layer | Question it answers | Where |
| --- | --- | --- |
| Country Tax Registry | What does the country study record for this market? | `src/lib/tax-engine/registry/` |
| Official Tax Sources Registry | What official document backs this rule? | citations on every rule |
| Tax Rules Engine | Which rule governs this transaction on this date? | `rules-engine.ts` |
| Tax Responsibility Resolver | Who owes / collects / reports / bears the tax? | `responsibility.ts` |
| Tax Calculation Engine | What amount, in which currency, with which rounding? | `calculation.ts` |
| Tax Invoice Rules | What must the document carry? | `invoice.ts` |
| Tax Compliance Validator | May this transaction proceed at all? | `compliance.ts` |
| Tax Audit Trail | What was applied, and can the record be trusted? | `audit.ts` |
| Tax Rule Versioning | How does a rate change without rewriting history? | `versioning.ts` |
| Tax Reporting | What is ready, and what still blocks a market? | `reporting.ts` |

## Non-negotiable invariants

1. **No rate in logic.** Every percentage lives in the registry, with a citation.
2. **No invented law.** A rule without an official source is `NEEDS_VERIFICATION`
   and can never produce an amount. `effectiveFrom: null` means "commencement
   date not established" and is equally unusable — no placeholder dates.
3. **Nothing activates itself.** The lifecycle is
   `DRAFT → NEEDS_VERIFICATION → VERIFIED → APPROVED → ACTIVE`, plus `SUSPENDED`
   and `EXPIRED`. The engine never promotes a rule; `ACTIVE` requires an explicit
   owner decision.
4. **Commit vs preview.** `commit` accepts only `ACTIVE` rules. `preview` also
   accepts `VERIFIED`/`APPROVED`, and is never persisted as a tax decision.
5. **WASIT is an intermediary.** A rule that would make the platform collect or
   remit tax is surfaced with `requiresOwnerApproval: true` and
   `assertPlatformMayCollect()` refuses it until that decision is recorded.
6. **Tax is not commission.** Commission is a rate on the goods total (4% = 2%
   seller + 2% buyer). Tax is a rate on the taxable base. `commissionBase()` and
   `assertCommissionIndependent()` prove the two never compound.
7. **No money movement.** The engine reads no payment, ledger or settlement
   state and writes none. It returns amounts; it never holds or transfers them.

## Failing closed

| Situation | Result |
| --- | --- |
| Country not in the registry | `UNKNOWN_COUNTRY` |
| Profile asked about another country | `COUNTRY_MISMATCH` |
| No rule for the tax type / scope / party | `NO_RULE` |
| Rule has no verified commencement date | `RULE_DATE_UNKNOWN` |
| Rule expired before the transaction | `RULE_EXPIRED` |
| Rule starts after the transaction | `RULE_NOT_YET_EFFECTIVE` |
| Rule exists but is not usable in this mode | `RULE_NOT_VERIFIED` / `RULE_STATUS_NOT_USABLE` |
| Two equally specific rules start the same day | `AMBIGUOUS_RULES` |
| Same obligation applied twice | `DOUBLE_TAXATION` |
| Rate written as `19` instead of `0.19` | `INVALID_RATE` |

## Using it

```ts
import {
  getCountryProfile,
  resolveTaxRule,
  calculateTax,
  resolveResponsibility,
  validateTransaction,
} from '../lib/tax-engine/index.js';

const profile = getCountryProfile('FR');
const resolution = resolveTaxRule(profile, {
  countryCode: 'FR', taxType: 'VAT', at: '2026-06-15', scope: 'DOMESTIC', party: 'B2C',
});
if (!resolution.ok) {
  // DECISION_REQUIRED: do not compute, do not guess. The order keeps the marker.
}
```

Readiness report:

```bash
npx tsx src/scripts/tax-engine-report.ts
```

## What is deliberately absent

- **Rates as fact.** The registry records the study; **25 of 60** rules carry an
  official citation *and* a commencement date established from that source
  (TN ×3, MA ×2, TR ×2, CN ×4, FR ×4, IT, CA, ES ×2, AE ×3, DE, GB, SA). One
  rule is `EXPIRED` (MA 7%). The remaining 34 are `NEEDS_VERIFICATION` and
  cannot be used. See `SOURCES.md` and `DECISIONS.md`.
- **A rising VERIFIED count is not the goal.** The 2026-11-20 passes verified 19
  rules and demoted 5 whose rate was confirmed but whose commencement was not.
  A smaller, defensible set is the objective; a larger, unprovable one is not.
- **`ACTIVE` rules.** Zero at delivery, by design: activation is an owner and
  legal decision, not an engineering one.
- **Database persistence.** No migration, no seed and no table was added or
  changed in this task. The engine is pure; wiring it to `order_tax_decisions`
  is a separate, approved step.
- **Platform tax collection.** Nothing in the engine moves tax money, and every
  platform-side duty is flagged for owner approval.
