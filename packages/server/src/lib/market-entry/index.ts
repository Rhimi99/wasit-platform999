/**
 * WASIT TAX & MARKET ENTRY GATE — public surface.
 *
 * Layers:
 *   types.ts     → contracts (SourcedValue, scenarios, verdicts)
 *   engine.ts    → scenario arithmetic + decision policy
 *   catalog.ts   → the 17-market baseline and the batch evaluator
 *   journal.ts   → hash-chained decision record (in-memory port)
 *
 * Invariants:
 *   1. Only a VERIFIED, in-force tax rule can produce a tax line. A
 *      NEEDS_VERIFICATION or EXPIRED rule blocks a GO; it never defaults a rate.
 *   2. Missing data produces REVIEW, never a guessed number and never a GO.
 *   3. The commission comes from the goods value alone. No tax enters its base.
 *   4. The gate cannot open, close or activate a market. It only produces a
 *      recommendation that an owner records with a reason.
 *   5. Nothing here holds or moves money, and no function touches payments.
 */
export * from './types.js';
export * from './engine.js';
export * from './catalog.js';
export * from './journal.js';
export * from './governance.js';
