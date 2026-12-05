/**
 * WASIT INTERMEDIARY COMMISSION TAX — public surface.
 *
 * Answers one question per market: does the WASIT commission bear VAT/GST, at
 * what rate, and who registers, invoices, files and pays?
 *
 * Invariants:
 *   1. An unanswered question is NEEDS_VERIFICATION or LEGAL_REVIEW_REQUIRED.
 *      It is never "probably taxable" and never silently zero.
 *   2. The commission is a service; the goods tax and the commission tax are
 *      separate lines and are never merged.
 *   3. The 4% commission is split (2% seller, 2% buyer) for billing, but the
 *      study does not assume two taxable services without checking the law.
 *   4. No APPROVED or ACTIVE state exists here.
 */
export * from './types.js';
export * from './profiles.js';
export * from './resolver.js';
