/**
 * WASIT GLOBAL TAX ENGINE — public surface.
 *
 * Layers:
 *   Country Tax Registry        → registry/ (17 markets, per-country study)
 *   Official Tax Sources        → citations carried by every rule
 *   Tax Rules Engine            → rules-engine.ts (resolution, precedence, dates)
 *   Tax Responsibility Resolver → responsibility.ts (who owes / collects / reports)
 *   Tax Calculation Engine      → calculation.ts (rounding, currency, no double tax)
 *   Tax Invoice Rules           → invoice.ts
 *   Tax Compliance Validator    → compliance.ts
 *   Tax Audit Trail             → audit.ts (hash-chained, snapshot per transaction)
 *   Tax Rule Versioning         → versioning.ts (lifecycle, never auto-ACTIVE)
 *   Tax Reporting               → reporting.ts (readiness and gaps)
 *
 * Invariants:
 *   1. No rate, threshold or jurisdiction is hardcoded in logic — only in the
 *      registry, and only with a citation.
 *   2. A rule reaches ACTIVE only by an explicit transition; the engine never
 *      promotes one by itself.
 *   3. Nothing here reads or writes payment, ledger or settlement state, and no
 *      function holds or moves money.
 *   4. WASIT is an intermediary: a platform collection duty is always surfaced
 *      as requiring owner approval.
 */
export * from './types.js';
export * from './versioning.js';
export * from './rules-engine.js';
export * from './responsibility.js';
export * from './calculation.js';
export * from './invoice.js';
export * from './compliance.js';
export * from './audit.js';
export * from './reporting.js';
export * from './integration.js';
export * from './registry/index.js';
