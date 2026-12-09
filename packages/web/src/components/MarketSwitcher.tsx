import { useNavigate } from 'react-router-dom';
import { useI18n } from '@/lib/i18n-context';
import { marketName, useMarket } from '@/lib/market-context';
import { Icon } from '@/components/Icon';

/**
 * Country/market picker. Changing the market also follows that market's
 * default language (see `MarketProvider`); the currency shown next to it is the
 * market's own currency, never a converted one.
 */
export function MarketSwitcher({ dark = false, full = false }: { dark?: boolean; full?: boolean }) {
  const { t, locale } = useI18n();
  const { markets, market, setMarketCode, loading } = useMarket();
  const navigate = useNavigate();

  const onChange = (code: string) => {
    setMarketCode(code);
    if (window.location.pathname.startsWith('/markets/')) navigate(`/markets/${code}`);
  };

  const label = market ? marketName(market, locale) : t('market.loading');

  return (
    <div
      className={`relative inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3 transition-colors ${
        dark
          ? 'border-white/25 text-white hover:border-white/40'
          : 'border-slate-200 text-ink-1000 hover:border-brand-300'
      }`}
      data-testid="market-switcher"
      title={t('market.switchHint')}
    >
      <Icon name="globe" className={`h-4 w-4 shrink-0 ${dark ? 'text-white/80' : 'text-slate-500'}`} />
      {/* Narrow headers keep the ISO code; wide ones show the market name. */}
      <span className={`text-sm font-semibold ${full ? 'hidden' : '2xl:hidden'}`} aria-hidden>
        {market?.code ?? '··'}
      </span>
      <span className={`max-w-[7.5rem] truncate text-sm font-semibold ${full ? '' : 'hidden 2xl:inline'}`} aria-hidden>
        {label}
      </span>
      <span className={`text-xs font-bold ${dark ? 'text-white/70' : 'text-slate-500'}`} aria-hidden>
        {market?.currencyCode ?? '—'}
      </span>
      <svg viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 ${dark ? 'text-white/70' : 'text-slate-400'}`} aria-hidden>
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <select
        value={market?.code ?? ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={loading || markets.length === 0}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={t('market.switch')}
      >
        {markets.length === 0 && <option value="">{t('market.loading')}</option>}
        {markets.map((m) => (
          <option key={m.code} value={m.code} className="text-slate-900">
            {marketName(m, locale)} · {m.currencyCode}
            {m.tradeEnabled ? '' : ` · ${t('market.browseOnly')}`}
          </option>
        ))}
      </select>
    </div>
  );
}
