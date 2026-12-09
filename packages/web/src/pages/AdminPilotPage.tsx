import { useCallback, useEffect, useState } from 'react';
import { api, type PilotAuditEntry, type PilotGateResult, type PilotSummary } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

/**
 * Tunisian commercial pilot — measurement desk.
 *
 * Three blocks, deliberately kept apart and labelled: what was measured, what is
 * a projection, and what is still unknown. The page cannot enable a market, and
 * a full sample does not turn the gate green: the tax, provider and compliance
 * blockers live outside the pilot.
 */

const CONFIDENCE_COLOR = { NONE: 'red', LOW: 'amber', MEDIUM: 'teal', HIGH: 'green' } as const;
const DECISION_COLOR = { GO: 'green', REVIEW: 'amber', 'NO-GO': 'red' } as const;

const money = (v: string | null, currency: string) =>
  v === null ? '—' : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;

const pct = (v: string) => `${(Number(v) * 100).toFixed(1)}%`;

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </Card>
  );
}

export function AdminPilotPage() {
  const { t } = useI18n();
  const [summary, setSummary] = useState<PilotSummary | null>(null);
  const [gate, setGate] = useState<PilotGateResult | null>(null);
  const [audit, setAudit] = useState<PilotAuditEntry[]>([]);
  const [auditOk, setAuditOk] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, g, a] = await Promise.all([api.pilotSummary(), api.pilotGate(), api.pilotAudit()]);
      setSummary(s);
      setGate(g);
      setAudit(a.entries);
      setAuditOk(a.integrity.ok);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <AppLayout><Spinner /></AppLayout>;
  if (error) return <AppLayout><ErrorState message={error} onRetry={load} /></AppLayout>;
  if (!summary) return <AppLayout><EmptyState title={t('pilot.empty')} /></AppLayout>;

  const m = summary.metrics;
  const r = summary.report;

  return (
    <AppLayout>
      <SectionHeader title={t('pilot.title')} subtitle={t('pilot.subtitle')} />

      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        {t('pilot.noActivation')}
      </div>

      {m.synthetic.excluded ? (
        <div className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
          {t('pilot.syntheticNotice')} — {m.synthetic.total} {t('pilot.records')} ({m.synthetic.completed}{' '}
          {t('pilot.kpi.records')})
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">{t('pilot.confidence')}:</span>
        <Badge color={CONFIDENCE_COLOR[m.confidence]}>{t(`pilot.confidenceLevel.${m.confidence}`)}</Badge>
        <span className="text-slate-500">
          {t('pilot.window')}: {m.firstOccurredAt ?? '—'} → {m.lastOccurredAt ?? '—'} ({m.days} {t('pilot.days')})
        </span>
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.measuredTitle')}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t('pilot.kpi.records')} value={String(m.completed)} hint={`${t('pilot.kpi.ofTotal')} ${m.totalRecords}`} />
        <Kpi label={t('pilot.kpi.gmv')} value={money(m.gmv, m.currency)} />
        <Kpi label={t('pilot.kpi.averageBasket')} value={money(m.averageBasket, m.currency)} />
        <Kpi label={t('pilot.kpi.commission')} value={money(m.commission.total, m.currency)} hint={`${t('pilot.kpi.seller')} ${money(m.commission.seller, m.currency)} · ${t('pilot.kpi.buyer')} ${money(m.commission.buyer, m.currency)}`} />
        <Kpi label={t('pilot.kpi.paymentFees')} value={money(m.payment.fees, m.currency)} hint={m.payment.hasUnknownFees ? t('pilot.kpi.unknownFee') : undefined} />
        <Kpi label={t('pilot.kpi.netContribution')} value={money(m.netContribution, m.currency)} hint={`${t('pilot.kpi.perOrder')} ${money(m.contributionPerOrder, m.currency)}`} />
        <Kpi label={t('pilot.kpi.goodsVat')} value={money(m.goodsVatPassThrough, m.currency)} hint={t('pilot.kpi.goodsVatHint')} />
        <Kpi label={t('pilot.kpi.costs')} value={money(m.costs.total, m.currency)} />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <Card className="p-4">
          <p className="mb-2 text-xs font-semibold text-slate-700">{t('pilot.split.status')}</p>
          {m.statuses.map((s) => (
            <div key={s.status} className="flex justify-between text-xs text-slate-600">
              <span>{t(`pilot.status.${s.status}`)}</span>
              <span>{s.count} · {pct(s.share)}</span>
            </div>
          ))}
        </Card>
        <Card className="p-4">
          <p className="mb-2 text-xs font-semibold text-slate-700">{t('pilot.split.channel')}</p>
          {m.channels.map((s) => (
            <div key={s.channel} className="flex justify-between text-xs text-slate-600">
              <span>{s.channel}</span>
              <span>{s.count} · {money(s.gmv, m.currency)}</span>
            </div>
          ))}
        </Card>
        <Card className="p-4">
          <p className="mb-2 text-xs font-semibold text-slate-700">{t('pilot.split.scope')}</p>
          {m.scopes.map((s) => (
            <div key={s.scope} className="flex justify-between text-xs text-slate-600">
              <span>{t(`pilot.scope.${s.scope}`)}</span>
              <span>{s.count} · {money(s.gmv, m.currency)}</span>
            </div>
          ))}
        </Card>
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.conventionsTitle')}</h3>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="p-2 text-start">{t('pilot.col.convention')}</th>
              <th className="p-2 text-start">{t('pilot.col.contribution')}</th>
              <th className="p-2 text-start">{t('pilot.col.rate')}</th>
              <th className="p-2 text-start">{t('pilot.col.vat')}</th>
              <th className="p-2 text-start">{t('pilot.col.note')}</th>
            </tr>
          </thead>
          <tbody>
            {r.conventions.map((row) => (
              <tr key={row.convention} className="border-t border-slate-100">
                <td className="p-2 font-medium">{row.convention}</td>
                <td className="p-2">{money(row.contribution, r.currency)}</td>
                <td className="p-2">{pct(row.contributionRate)}</td>
                <td className="p-2">{money(row.vatRemitted, r.currency)}</td>
                <td className="p-2 text-slate-500">{t(`pilot.convention.${row.convention}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.projectionTitle')}</h3>
      <Card className="p-4">
        <p className="mb-2 text-[11px] text-amber-700">{r.projection.caveat}</p>
        <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
          <div>{t('pilot.kpi.ordersPerMonth')}: <strong>{r.projection.ordersPerMonth}</strong></div>
          <div>{t('pilot.kpi.monthlyContribution')}: <strong>{money(r.projection.monthly.contribution, r.currency)}</strong></div>
          <div>{t('pilot.kpi.annualContribution')}: <strong>{money(r.projection.annual.contribution, r.currency)}</strong></div>
          <div>{t('pilot.kpi.breakEven')}: <strong>{r.projection.breakEvenOrders ?? '—'}</strong></div>
        </div>
      </Card>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.unknownTitle')}</h3>
      {m.missing.length === 0 ? (
        <p className="text-xs text-slate-500">{t('pilot.noMissing')}</p>
      ) : (
        <Card className="p-4">
          <ul className="grid gap-1 text-xs text-slate-600 sm:grid-cols-2">
            {m.missing.map((x) => (
              <li key={x.field} className="flex justify-between">
                <code className="text-slate-700">{x.field}</code>
                <span>{x.records} {t('pilot.records')}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.gateTitle')}</h3>
      {gate ? (
        <Card className="p-4">
          <div className="mb-2 flex items-center gap-2">
            <Badge color={DECISION_COLOR[gate.decision]}>{gate.decision}</Badge>
            <span className="text-xs text-slate-600">{gate.headline}</span>
          </div>
          <ul className="space-y-1 text-xs text-slate-600">
            {gate.blockers.map((b) => (
              <li key={b.code}><code className="text-slate-800">{b.code}</code> — {b.message}</li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">{gate.activation}</p>
        </Card>
      ) : null}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">{t('pilot.auditTitle')}</h3>
      <p className={`mb-2 text-[11px] ${auditOk ? 'text-emerald-700' : 'text-rose-700'}`}>
        {auditOk ? t('pilot.auditOk') : t('pilot.auditBroken')}
      </p>
      {audit.length === 0 ? (
        <p className="text-xs text-slate-500">{t('pilot.noAudit')}</p>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2 text-start">{t('pilot.col.at')}</th>
                <th className="p-2 text-start">{t('pilot.col.actor')}</th>
                <th className="p-2 text-start">{t('pilot.col.action')}</th>
                <th className="p-2 text-start">{t('pilot.col.record')}</th>
                <th className="p-2 text-start">{t('pilot.col.reason')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.slice(-20).reverse().map((e, i) => (
                <tr key={`${e.at}-${i}`} className="border-t border-slate-100">
                  <td className="p-2">{e.at}</td>
                  <td className="p-2">{e.actor}</td>
                  <td className="p-2">{e.action}</td>
                  <td className="p-2">{e.recordId}</td>
                  <td className="p-2 text-slate-500">{e.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </AppLayout>
  );
}
