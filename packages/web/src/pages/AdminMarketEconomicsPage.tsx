import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiCall, type EconomicScenario, type MarketEconomics } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

/**
 * السيناريوهات الاقتصادية للأسواق.
 *
 * Read-only. The page answers one question per market — after tax, payment, FX,
 * compliance and operating cost, is there a profit? — and says plainly when the
 * answer rests on a hypothesis rather than on measured data. It cannot open,
 * close or activate a market, and it never presents tax collected for a
 * government as WASIT revenue.
 */

const BASIS_COLOR = { EVIDENCE: 'green', HYPOTHESIS: 'amber', INSUFFICIENT: 'red' } as const;
const REC_COLOR = { GO: 'green', REVIEW: 'amber', 'NO-GO': 'red' } as const;

const money = (v: string | null, currency: string) =>
  v === null ? '—' : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;

const pct = (v: string | null) => (v === null ? '—' : `${(Number(v) * 100).toFixed(1)}%`);

function ScenarioCard({ s, currency }: { s: EconomicScenario; currency: string }) {
  const { t } = useI18n();
  const negative = Number(s.netProfit) < 0;
  return (
    <div className={`rounded-lg border p-3 ${negative ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50'}`}>
      <p className="text-sm font-semibold text-slate-800">{t(`marketEntry.scenarioName.${s.name}`)}</p>
      <dl className="mt-2 space-y-1 text-xs text-slate-600">
        <div className="flex justify-between"><dt>{t('econ.gmv')}</dt><dd>{money(s.gmv, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.sellerCommission')}</dt><dd>{money(s.sellerCommission, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.buyerCommission')}</dt><dd>{money(s.buyerCommission, currency)}</dd></div>
        <div className="flex justify-between font-medium"><dt>{t('econ.totalRevenue')}</dt><dd>{money(s.totalRevenue, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.paymentCost')}</dt><dd>{money(s.paymentCost, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.fxCost')}</dt><dd>{money(s.fxCost, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.complianceCost')}</dt><dd>{money(s.complianceCost, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.operatingCost')}</dt><dd>{money(s.operatingCost, currency)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.commissionTax')}</dt><dd>{money(s.commissionTax, currency)}</dd></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold">
          <dt>{t('econ.netProfit')}</dt>
          <dd className={negative ? 'text-rose-700' : 'text-emerald-700'}>{money(s.netProfit, currency)}</dd>
        </div>
        <div className="flex justify-between"><dt>{t('econ.marginRate')}</dt><dd>{pct(s.marginRate)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.ceiling')}</dt><dd>{pct(s.ceilingMarginRate)}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.breakEven')}</dt><dd>{s.breakEvenOrders ?? t('econ.unreachable')}</dd></div>
        <div className="flex justify-between"><dt>{t('econ.minViable')}</dt><dd>{s.minViableOrders ?? t('econ.unreachable')}</dd></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-slate-500">
          <dt>{t('econ.goodsTax')}</dt>
          <dd>{money(s.goodsTaxPassThrough, currency)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function AdminMarketEconomicsPage() {
  const { t } = useI18n();
  const [rows, setRows] = useState<MarketEconomics[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [stress, setStress] = useState({ aov: '15', volume: '30', cost: '10' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiCall(() => api.adminMarketEconomics());
      if (res.error || !res.data) {
        setError(res.error ?? t('marketEntry.error'));
        return;
      }
      setRows(res.data.economics);
      setSelected((prev) => prev ?? res.data!.economics[0]?.market ?? null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const recompute = useCallback(async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const neg = (p: string) => `-${(Number(p) / 100).toFixed(4)}`;
      const pos = (p: string) => `${(Number(p) / 100).toFixed(4)}`;
      const res = await apiCall(() =>
        api.adminMarketEconomicsRecompute(selected, {
          scenarios: [
            { name: 'conservative', aovDelta: neg(stress.aov), volumeDelta: neg(stress.volume), costDelta: pos(stress.cost) },
            { name: 'base', aovDelta: '0', volumeDelta: '0', costDelta: '0' },
            { name: 'optimistic', aovDelta: pos(stress.aov), volumeDelta: pos(stress.volume), costDelta: neg(stress.cost) },
          ],
        }),
      );
      if (res.error || !res.data) {
        setError(res.error ?? t('marketEntry.error'));
        return;
      }
      setRows((prev) => prev?.map((r) => (r.market === res.data!.market ? res.data! : r)) ?? prev);
    } finally {
      setBusy(false);
    }
  }, [selected, stress, t]);

  const current = useMemo(() => rows?.find((r) => r.market === selected) ?? null, [rows, selected]);
  const ranked = useMemo(
    () => (rows ? [...rows].sort((a, b) => Number(b.scenarios.find((s) => s.name === 'base')?.netProfit ?? 0) - Number(a.scenarios.find((s) => s.name === 'base')?.netProfit ?? 0)) : []),
    [rows],
  );

  return (
    <AppLayout>
      <SectionHeader title={t('econ.title')} subtitle={t('econ.subtitle')} />

      <Card className="mb-4 border-amber-200 bg-amber-50">
        <p className="text-xs text-amber-900">{t('econ.disclaimer')}</p>
      </Card>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !rows && <Spinner />}
      {rows && rows.length === 0 && <EmptyState title={t('marketEntry.empty')} />}

      {rows && rows.length > 0 && (
        <Card className="mb-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-start text-xs uppercase text-slate-500">
              <tr>
                <th className="p-2 text-start">{t('econ.market')}</th>
                <th className="p-2 text-start">{t('econ.basis')}</th>
                <th className="p-2 text-end">{t('econ.totalRevenue')}</th>
                <th className="p-2 text-end">{t('econ.commissionTax')}</th>
                <th className="p-2 text-end">{t('econ.netProfit')}</th>
                <th className="p-2 text-end">{t('econ.marginRate')}</th>
                <th className="p-2 text-end">{t('econ.breakEven')}</th>
                <th className="p-2 text-start">{t('econ.recommendation')}</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const b = r.scenarios.find((s) => s.name === 'base');
                return (
                  <tr
                    key={r.market}
                    onClick={() => setSelected(r.market)}
                    className={`cursor-pointer border-t border-slate-100 ${r.market === selected ? 'bg-slate-50' : ''}`}
                  >
                    <td className="p-2 font-medium">{r.market}</td>
                    <td className="p-2"><Badge color={BASIS_COLOR[r.basis]}>{t(`econ.basisName.${r.basis}`)}</Badge></td>
                    <td className="p-2 text-end">{money(b?.totalRevenue ?? null, r.currencyCode)}</td>
                    <td className="p-2 text-end">{money(b?.commissionTax ?? null, r.currencyCode)}</td>
                    <td className={`p-2 text-end font-medium ${Number(b?.netProfit ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {money(b?.netProfit ?? null, r.currencyCode)}
                    </td>
                    <td className="p-2 text-end">{pct(b?.marginRate ?? null)}</td>
                    <td className="p-2 text-end">{b?.breakEvenOrders ?? '—'}</td>
                    <td className="p-2"><Badge color={REC_COLOR[r.recommendation.recommendation]}>{r.recommendation.recommendation}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {current && (
        <>
          <SectionHeader title={`${current.market} — ${t('econ.scenarios')}`} subtitle={`${t('econ.currency')}: ${current.currencyCode}`} />
          <div className="mb-4 grid gap-3 md:grid-cols-3">
            {current.scenarios.map((s) => (
              <ScenarioCard key={s.name} s={s} currency={current.currencyCode} />
            ))}
          </div>

          <Card className="mb-4">
            <p className="text-sm font-semibold text-slate-800">{t('econ.stressTitle')}</p>
            <p className="mb-2 text-xs text-slate-500">{t('econ.stressHint')}</p>
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span>{t('econ.stressAov')} (%)</span>
                <input className="w-20 rounded border border-slate-300 px-2 py-1" value={stress.aov} onChange={(e) => setStress({ ...stress, aov: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span>{t('econ.stressVolume')} (%)</span>
                <input className="w-20 rounded border border-slate-300 px-2 py-1" value={stress.volume} onChange={(e) => setStress({ ...stress, volume: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span>{t('econ.stressCost')} (%)</span>
                <input className="w-20 rounded border border-slate-300 px-2 py-1" value={stress.cost} onChange={(e) => setStress({ ...stress, cost: e.target.value })} />
              </label>
              <button className="rounded bg-slate-800 px-3 py-1.5 text-white disabled:opacity-50" onClick={recompute} disabled={busy}>
                {busy ? t('marketEntry.saving') : t('econ.recompute')}
              </button>
            </div>
          </Card>

          {current.responsible && (
            <Card className="mb-4">
              <p className="text-sm font-semibold text-slate-800">{t('econ.responsible')}</p>
              <dl className="mt-2 grid gap-1 text-xs text-slate-600 md:grid-cols-2">
                <div><dt className="text-slate-500">{t('marketEntry.registrant')}</dt><dd>{current.responsible.registrant}</dd></div>
                <div><dt className="text-slate-500">{t('marketEntry.filer')}</dt><dd>{current.responsible.filer}</dd></div>
                <div><dt className="text-slate-500">{t('marketEntry.payer')}</dt><dd>{current.responsible.payer}</dd></div>
                <div><dt className="text-slate-500">{t('econ.invoiceIssuer')}</dt><dd>{current.responsible.invoiceIssuer}</dd></div>
              </dl>
            </Card>
          )}

          <Card className="mb-4 overflow-x-auto">
            <p className="text-sm font-semibold text-slate-800">{t('econ.inputs')}</p>
            <table className="mt-2 w-full text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="p-1 text-start">{t('econ.input')}</th>
                  <th className="p-1 text-start">{t('econ.value')}</th>
                  <th className="p-1 text-start">{t('econ.quality')}</th>
                  <th className="p-1 text-start">{t('econ.source')}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(current.inputs).map(([field, v]) => (
                  <tr key={field} className="border-t border-slate-100">
                    <td className="p-1">{t(`marketEntry.input.${field}`) || field}</td>
                    <td className="p-1">{v.value === null ? t('econ.unknown') : String(v.value)}</td>
                    <td className="p-1"><Badge color={v.quality === 'UNKNOWN' ? 'red' : v.quality === 'ASSUMED' ? 'amber' : 'green'}>{v.quality}</Badge></td>
                    <td className="p-1 text-slate-500">{v.source ?? '—'}{v.asOf ? ` · ${v.asOf}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {current.sources.length > 0 && (
              <p className="mt-2 text-xs text-slate-500">
                {t('marketEntry.sources')}:{' '}
                {current.sources.map((u) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer" className="me-2 underline">{u.replace(/^https?:\/\//, '').slice(0, 40)}</a>
                ))}
              </p>
            )}
          </Card>

          <Card className="mb-4">
            <p className="text-sm font-semibold text-slate-800">{t('econ.recommendation')}</p>
            <ul className="mt-1 list-disc ps-5 text-xs text-slate-600">
              {current.recommendation.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Card>

          <Card className="mb-4">
            <p className="text-sm font-semibold text-slate-800">{t('econ.caveats')}</p>
            <ul className="mt-1 list-disc ps-5 text-xs text-slate-600">
              {current.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            {current.missingInputs.length > 0 && (
              <p className="mt-2 text-xs text-rose-700">
                {t('marketEntry.missing')}: {current.missingInputs.join(', ')}
              </p>
            )}
          </Card>
        </>
      )}
    </AppLayout>
  );
}

export default AdminMarketEconomicsPage;
