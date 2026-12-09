import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, apiCall } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { ProductCard } from '@/components/ProductCard';
import { EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';
import { SeoHead } from '@/components/SeoHead';
import { useMarket } from '@/lib/market-context';
import { PublicLayout } from '@/components/layouts/PublicLayout';
import type { Country, JsonLd, ProductSummary } from '@/lib/types';

export function CategoryPage() {
  const { slug = '' } = useParams();
  const { t } = useI18n();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [jsonLd, setJsonLd] = useState<JsonLd | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiCall(() => api.listCategories()).then(async (res) => {
      const match = (res.data ?? []).find((c) => c.slug === slug);
      if (!mounted) return;
      setCategoryId(match?.id ?? null);
      setCategoryName(match ? match.nameAr ?? match.name : null);
      if (!match) {
        setError(res.error);
        setLoading(false);
        return;
      }
      const productsRes = await apiCall(() => api.listProducts({ categoryId: match.id, pageSize: '12' }));
      if (!mounted) return;
      setProducts(productsRes.data?.items ?? []);
      setError(res.error ?? productsRes.error);
      setLoading(false);
    });
    apiCall(() => api.getStructuredData('CATEGORY', slug)).then((res) => {
      if (mounted) setJsonLd(res.data ?? null);
    });
    return () => {
      mounted = false;
    };
  }, [slug]);

  return (
    <PublicLayout>
      <SeoHead
        title={`${categoryName ?? slug} — ${t('nav.categories')} | LE WASSIT`}
        canonicalPath={`/categories/${slug}`}
        jsonLd={jsonLd}
        noindex={!categoryId}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <SectionHeader title={categoryName ?? slug} subtitle={t('marketplace.desc')} />
        {loading ? (
          <Spinner />
        ) : !categoryId ? (
          <EmptyState title={t('common.noData')} />
        ) : error ? (
          <ErrorState message={error} />
        ) : products.length === 0 ? (
          <EmptyState title={t('common.noData')} />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

export function MarketPage() {
  const { code = '' } = useParams();
  const { t, locale } = useI18n();
  const { markets, market: selected, setMarketCode } = useMarket();
  const [country, setCountry] = useState<Country | null>(null);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [jsonLd, setJsonLd] = useState<JsonLd | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const market = markets.find((m) => m.code.toUpperCase() === code.toUpperCase()) ?? null;

  // Opening a market URL makes it the active market, so the header, currency and
  // language stay consistent with the page the visitor is looking at.
  useEffect(() => {
    if (market && selected?.code !== market.code) setMarketCode(market.code);
  }, [market?.code, selected?.code, setMarketCode]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiCall(() => api.getCountryByCode(code)).then(async (res) => {
      if (!mounted) return;
      setCountry(res.data ?? null);
      if (res.data) {
        const productsRes = await apiCall(() => api.listProducts({ countryId: res.data!.id, pageSize: '12' }));
        if (!mounted) return;
        setProducts(productsRes.data?.items ?? []);
      }
      setError(res.error);
      setLoading(false);
    });
    apiCall(() => api.getStructuredData('COUNTRY', code)).then((res) => {
      if (mounted) setJsonLd(res.data ?? null);
    });
    return () => {
      mounted = false;
    };
  }, [code]);

  const name = country?.nameAr ?? country?.name ?? code;

  return (
    <PublicLayout>
      <SeoHead
        title={`${name} — LE WASSIT`}
        canonicalPath={`/markets/${code}`}
        jsonLd={jsonLd}
        noindex={!country}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <SectionHeader title={name} subtitle={t('marketplace.desc')} />
        {market ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs" data-testid="market-summary">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">{t('market.currency')}: {market.currencyCode}</span>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">{t('market.language')}: {market.defaultLanguage.toUpperCase()}</span>
            <span className={`rounded-full px-3 py-1 font-semibold ${market.tradeEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              {market.tradeEnabled ? t('market.tradeEnabled') : t('market.browseOnly')}
            </span>
            {!market.taxConfigured ? (
              <span className="rounded-full bg-rose-50 px-3 py-1 font-semibold text-rose-700">{t('market.taxPending')}</span>
            ) : null}
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">{market.productCount} {t('market.productsIn')}</span>
          </div>
        ) : null}
        {loading ? (
          <Spinner />
        ) : !country ? (
          <EmptyState title={t('common.noData')} />
        ) : error ? (
          <ErrorState message={error} />
        ) : products.length === 0 ? (
          market && market.productCount === 0 ? (
            <div className="card p-8 text-center" data-testid="market-empty">
              <h3 className="text-base font-bold text-slate-800">{t('market.emptyTitle')}</h3>
              <p className="mx-auto mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">{t('market.emptyBody')}</p>
            </div>
          ) : (
            <EmptyState title={t('common.noData')} />
          )
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}