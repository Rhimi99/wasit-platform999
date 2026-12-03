import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LOCALES, type Locale } from './i18n';
import { useI18n } from './i18n-context';

/**
 * A commercial market, as returned by `GET /api/geo/markets`. It carries the
 * country's own currency, default language and operating mode — the platform
 * never derives one market's settings from another's.
 */
export interface Market {
  id: string;
  code: string;
  iso3: string | null;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  currencyCode: string;
  currencySymbol: string | null;
  currencyDecimals: number;
  defaultLanguage: string;
  mode: 'trade' | 'browse';
  tradeEnabled: boolean;
  taxConfigured: boolean;
  productCount: number;
  regionCount: number;
}

interface MarketCtx {
  markets: Market[];
  market: Market | null;
  loading: boolean;
  error: string | null;
  /** Switches the active market and follows its default language. */
  setMarketCode: (code: string) => void;
  refresh: () => void;
}

const Ctx = createContext<MarketCtx | null>(null);
const STORAGE_KEY = 'wasit.market';

/** One in-flight request shared by every consumer, so the header and pages agree. */
let marketsPromise: Promise<{ items: Market[]; defaultMarket: string | null }> | null = null;

function loadMarkets(): Promise<{ items: Market[]; defaultMarket: string | null }> {
  if (!marketsPromise) {
    marketsPromise = fetch('/api/geo/markets', { headers: { Accept: 'application/json' } })
      .then((res) => {
        if (!res.ok) throw new Error(`markets: HTTP ${res.status}`);
        return res.json();
      })
      .then((body) => body?.data ?? { items: [], defaultMarket: null })
      .catch((err) => {
        marketsPromise = null;
        throw err;
      });
  }
  return marketsPromise;
}

export function MarketProvider({ children }: { children: ReactNode }) {
  const { setLocale } = useI18n();
  const [markets, setMarkets] = useState<Market[]>([]);
  const [defaultMarket, setDefaultMarket] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    marketsPromise = null;
    setLoading(true);
    loadMarkets()
      .then((data) => {
        setMarkets(data.items);
        setDefaultMarket(data.defaultMarket);
        setError(null);
      })
      .catch((err) => setError(String(err?.message ?? err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const market = useMemo(() => {
    if (markets.length === 0) return null;
    const wanted = code ?? defaultMarket;
    return markets.find((m) => m.code === wanted) ?? markets.find((m) => m.code === defaultMarket) ?? markets[0];
  }, [markets, code, defaultMarket]);

  const setMarketCode = useCallback(
    (next: string) => {
      const target = markets.find((m) => m.code === next);
      if (!target) return;
      setCode(target.code);
      window.localStorage.setItem(STORAGE_KEY, target.code);
      // A market carries its own language; following it keeps the two consistent.
      // The user can still override the language afterwards with the language picker.
      if (LOCALES.some((l) => l.code === target.defaultLanguage)) {
        setLocale(target.defaultLanguage as Locale);
      }
    },
    [markets, setLocale],
  );

  const value = useMemo<MarketCtx>(
    () => ({ markets, market, loading, error, setMarketCode, refresh }),
    [markets, market, loading, error, setMarketCode, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMarket(): MarketCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMarket must be used inside MarketProvider');
  return ctx;
}

/** Market name in the active UI language, falling back to the English name. */
export function marketName(market: Market, locale: Locale): string {
  if (locale === 'ar') return market.nameAr ?? market.name;
  if (locale === 'fr') return market.nameFr ?? market.name;
  return market.name;
}
