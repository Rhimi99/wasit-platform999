import { describe, expect, it } from 'vitest';
import {
  applyMarketMode,
  evaluateMarketReadiness,
  isTradeEnabled,
  parseMarketPolicy,
  type ReadinessInputs,
  type ResolvedMarket,
} from '../src/lib/market-policy';

/**
 * Pure policy rules for market enforcement. No database: these functions are
 * what the service layer and the admin desk both rely on, so a regression here
 * would silently open (or wrongly close) a market.
 */

function market(policyConfig: string | null, isActive = true): ResolvedMarket {
  return {
    countryId: 'c1',
    code: 'TN',
    name: 'Tunisia',
    isActive,
    policy: parseMarketPolicy(policyConfig),
  };
}

const TRADE_CONFIG = JSON.stringify({
  verificationLevels: ['BASIC'],
  commission: { enabled: true, policy: 'BASE' },
  market: { mode: 'trade', tradeEnabled: true, isDefault: true, currencyCode: 'TND' },
});

const BROWSE_CONFIG = JSON.stringify({ market: { mode: 'browse', tradeEnabled: false } });

describe('parseMarketPolicy', () => {
  it('treats a missing config as browse-only', () => {
    const p = parseMarketPolicy(null);
    expect(p.mode).toBe('browse');
    expect(p.tradeEnabled).toBe(false);
  });

  it('treats malformed JSON as browse-only instead of failing open', () => {
    expect(parseMarketPolicy('{not json').tradeEnabled).toBe(false);
    expect(parseMarketPolicy('[]').mode).toBe('browse');
    expect(parseMarketPolicy('{"market":null}').tradeEnabled).toBe(false);
  });

  it('requires mode and flag to agree before a market can trade', () => {
    expect(parseMarketPolicy(JSON.stringify({ market: { mode: 'trade' } })).tradeEnabled).toBe(false);
    expect(parseMarketPolicy(JSON.stringify({ market: { mode: 'browse', tradeEnabled: true } })).tradeEnabled).toBe(false);
    expect(parseMarketPolicy(TRADE_CONFIG).tradeEnabled).toBe(true);
  });

  it('reads the default flag', () => {
    const p = parseMarketPolicy(JSON.stringify({ market: { mode: 'browse', isDefault: true } }));
    expect(p.isDefault).toBe(true);
  });

  it('ignores a stored listing override in a browse market (no bypass)', () => {
    const p = parseMarketPolicy(JSON.stringify({ market: { mode: 'browse', tradeEnabled: false, allowListingsInBrowse: true } }));
    expect(p.mode).toBe('browse');
    expect(p.tradeEnabled).toBe(false);
    expect('allowListingsInBrowse' in p).toBe(false);
  });
});

describe('isTradeEnabled', () => {
  it('is false for an inactive country even when its config says trade', () => {
    expect(isTradeEnabled(market(TRADE_CONFIG, true))).toBe(true);
    expect(isTradeEnabled(market(TRADE_CONFIG, false))).toBe(false);
    expect(isTradeEnabled(null)).toBe(false);
  });
});

describe('evaluateMarketReadiness', () => {
  const ready: ReadinessInputs = {
    isActive: true,
    tradeEnabled: true,
    taxConfigured: true,
    paymentProviderId: 'open-checkout',
    paymentFunctional: true,
    paymentDemo: false,
    payoutProviderId: 'open-checkout',
    payoutFunctional: true,
    payoutDemo: false,
    verifiedSellers: 2,
    amlProvider: 'screening-vendor',
    catalogueSize: 5,
  };

  it('is ready only when every mandatory check passes', () => {
    const result = evaluateMarketReadiness(ready);
    expect(result.ready).toBe(true);
    expect(result.missing).toEqual([]);
  });

  it('refuses a demo payment harness as a real rail', () => {
    const result = evaluateMarketReadiness({ ...ready, paymentProviderId: 'manual', paymentDemo: true });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain('payment');
  });

  it('refuses to open a market with no AML provider', () => {
    const result = evaluateMarketReadiness({ ...ready, amlProvider: '   ' });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain('aml');
  });

  it('treats a missing catalogue as a warning, not a blocker', () => {
    const result = evaluateMarketReadiness({ ...ready, catalogueSize: 0 });
    expect(result.ready).toBe(true);
    expect(result.checks.find((c) => c.key === 'catalogue')?.passed).toBe(false);
  });

  it('reports every missing prerequisite at once', () => {
    const result = evaluateMarketReadiness({
      ...ready,
      isActive: false,
      tradeEnabled: false,
      taxConfigured: false,
      verifiedSellers: 0,
      amlProvider: '',
    });
    expect(result.missing).toEqual(
      expect.arrayContaining(['active', 'trade_enabled', 'tax', 'verified_sellers', 'aml']),
    );
  });
});

describe('applyMarketMode', () => {
  it('preserves unrelated policy keys when switching mode', () => {
    const next = applyMarketMode(TRADE_CONFIG, 'browse');
    const parsed = JSON.parse(next);
    expect(parsed.market.mode).toBe('browse');
    expect(parsed.market.tradeEnabled).toBe(false);
    expect(parsed.market.currencyCode).toBe('TND');
    expect(parsed.verificationLevels).toEqual(['BASIC']);
    expect(parsed.commission).toEqual({ enabled: true, policy: 'BASE' });
  });

  it('creates a market block when the config had none', () => {
    const parsed = JSON.parse(applyMarketMode(null, 'trade'));
    expect(parsed.market).toEqual({ mode: 'trade', tradeEnabled: true });
  });

  it('refuses to overwrite an unparseable config', () => {
    expect(() => applyMarketMode('{oops', 'trade')).toThrow(/not valid JSON/);
    expect(() => applyMarketMode('[]', 'trade')).toThrow(/JSON object/);
  });
});

describe('browse policy snapshot', () => {
  it('keeps a browse market closed even when its config is complete', () => {
    const m = market(BROWSE_CONFIG);
    expect(m.policy.mode).toBe('browse');
    expect(isTradeEnabled(m)).toBe(false);
  });
});
