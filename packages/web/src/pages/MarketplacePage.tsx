import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, apiCall } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { ProductCard } from '@/components/ProductCard';
import { AdSlot } from '@/components/AdSlot';
import { EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';
import { SeoHead } from '@/components/SeoHead';
import type { Category, ProductSummary } from '@/lib/types';
import { PublicLayout } from '@/components/layouts/PublicLayout';
import { marketName, useMarket } from '@/lib/market-context';

const SORT_OPTIONS = [
  { value: '', key: 'marketplace.sort.newest' },
  { value: 'price_asc', key: 'marketplace.sort.price_asc' },
  { value: 'price_desc', key: 'marketplace.sort.price_desc' },
  { value: 'popular', key: 'marketplace.sort.popular' },
];

export function MarketplacePage() {
  const { t, locale } = useI18n();
  const { market, markets, setMarketCode } = useMarket();
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const categoryId = params.get('category') ?? '';
  const sort = params.get('sort') ?? '';
  const page = Number(params.get('page') ?? '1');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    Promise.all([
      apiCall(() => api.listProducts({
        categoryId: categoryId || undefined,
        countryId: market?.id,
        sort: sort || undefined,
        page,
        pageSize: '12',
      })),
      apiCall(() => api.listCategories()),
    ]).then(([p, c]) => {
      if (!mounted) return;
      setProducts(p.data?.items ?? []);
      setTotal(p.data?.pagination.total ?? 0);
      setCategories(c.data ?? ([] as Category[]));
      setError(p.error);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [categoryId, sort, page, market?.id]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next);
  };

  return (
    <PublicLayout>
      <SeoHead
        title={`${t('marketplace.title')} — LE WASSIT`}
        description={t('marketplace.desc')}
        canonicalPath="/marketplace"
        noindex={Boolean(categoryId || sort) || page > 1}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <SectionHeader
          title={`${t('marketplace.title')} — ${market ? marketName(market, locale) : t('market.loading')}`}
          subtitle={t('marketplace.desc')}
        />

        {market ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs" data-testid="market-summary">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {t('market.currency')}: {market.currencyCode}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {t('market.language')}: {market.defaultLanguage.toUpperCase()}
            </span>
            <span className={`rounded-full px-3 py-1 font-semibold ${market.tradeEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              {market.tradeEnabled ? t('market.tradeEnabled') : t('market.browseOnly')}
            </span>
            {!market.taxConfigured ? (
              <span className="rounded-full bg-rose-50 px-3 py-1 font-semibold text-rose-700">{t('market.taxPending')}</span>
            ) : null}
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {market.productCount} {t('market.productsIn')}
            </span>
          </div>
        ) : null}

        {markets.length > 1 ? (
          <div className="mb-6 flex flex-wrap gap-2" data-testid="market-chips">
            {markets.map((m) => (
              <button
                key={m.code}
                type="button"
                onClick={() => setMarketCode(m.code)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  m.code === market?.code
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700'
                }`}
              >
                {marketName(m, locale)} · {m.currencyCode}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={categoryId}
            onChange={(e) => setParam('category', e.target.value)}
            className="input w-full sm:w-56"
            aria-label={t('nav.categories')}
          >
            <option value="">{t('nav.categories')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.nameAr ?? c.name}</option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setParam('sort', e.target.value)}
            className="input w-full sm:w-52"
            aria-label={t('common.sort')}
          >
            {SORT_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{t(s.key)}</option>
            ))}
          </select>
          <p className="text-sm text-slate-500 ms-auto">{total} {t('nav.products')}</p>
        </div>

        {loading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={() => window.location.reload()} />
        ) : products.length === 0 ? (
          market && market.productCount === 0 ? (
            <div className="card p-8 text-center" data-testid="market-empty">
              <h3 className="text-base font-bold text-slate-800">{t('market.emptyTitle')}</h3>
              <p className="mx-auto mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">{t('market.emptyBody')}</p>
              <Link to={`/markets/${market.code}`} className="mt-4 inline-flex text-sm font-semibold text-brand-700 hover:underline">
                {marketName(market, locale)} →
              </Link>
            </div>
          ) : (
            <EmptyState title={t('common.noData')} />
          )
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}

        <AdSlot placement="MARKETPLACE" className="mt-10" />
      </div>
    </PublicLayout>
  );
}