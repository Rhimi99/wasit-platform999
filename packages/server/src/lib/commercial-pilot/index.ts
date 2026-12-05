/**
 * WASIT Tunisian commercial pilot — measurement, not a launch.
 *
 * The module records what actually happened in a pilot, aggregates it, prices it
 * three ways (HT / TTC / SPLIT) without choosing, and hands the result to the
 * Market Entry Gate only when the sample can carry it. It never activates a
 * market, never charges anyone and never writes to the database.
 */
export * from './types.js';
export * from './store.js';
export * from './metrics.js';
export * from './engine.js';
export * from './gate.js';
export * from './protocol.js';
export * from './scenarios.js';
export * from './operations.js';
