/**
 * WASIT MARKET ECONOMIC SCENARIOS — public surface.
 *
 * One question per market: after tax, payment, FX, customs, compliance and
 * operating cost, is there a sustainable profit?
 *
 * Invariants:
 *   1. Tax on goods is a pass-through: reported beside profit, never as revenue.
 *   2. The commission is read from policy, never hardcoded, and tax never enters
 *      its base.
 *   3. A hypothesis is labelled HYPOTHESIS and can never produce a GO.
 *   4. The engine recommends. It does not activate, close or price a market.
 */
export * from './types.js';
export * from './inputs.js';
export * from './engine.js';
