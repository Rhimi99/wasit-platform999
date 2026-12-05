import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiCall, type MarketEntryDecision, type MarketEntryEvaluation } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { useAuth } from '@/lib/auth-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

/**
 * بوابة الضرائب ودخول الأسواق.
 *
 * Read-only for `admin:policies`; recording a decision is offered to
 * SUPER_ADMIN only and the server enforces the same rule. The page never shows
 * a market as open: it shows a verdict and the evidence behind it.
 */

const DECISION_COLOR: Record<MarketEntryDecision, 'green' | 'amber' | 'red'> = {
  GO: 'green',
  REVIEW: 'amber',
  'NO-GO': 'red',
};

const RISK_COLOR = { LOW: 'green', MEDIUM: 'amber', HIGH: 'red' } as const;

const BLOCKER_KEYS: Record<string, string> = {
  TAX_NO_VERIFIED_STANDARD_RATE: 'marketEntry.blocker.noStandardRate',
  TAX_COMMISSION_TREATMENT_UNKNOWN: 'marketEntry.blocker.commissionTaxUnknown',
  COMPLIANCE_PROGRAMS_UNKNOWN: 'marketEntry.blocker.complianceUnknown',
  PAYMENT_PROVIDERS_UNKNOWN: 'marketEntry.blocker.paymentUnknown',
  ECONOMIC_NEGATIVE_MARGIN: 'marketEntry.blocker.negativeMargin',
  ECONOMIC_NEGATIVE_MARGIN_CONSERVATIVE: 'marketEntry.blocker.negativeMarginStress',
  ECONOMIC_MARGIN_UNPROVEN: 'marketEntry.blocker.marginUnproven',
};

const INPUT_KEYS: Record<string, string> = {
  averageOrderValue: 'marketEntry.input.aov',
  monthlyOrders: 'marketEntry.input.orders',
  paymentFeeRate: 'marketEntry.input.paymentFee',
  fxSpreadRate: 'marketEntry.input.fx',
  complianceCostMonthly: 'marketEntry.input.compliance',
  operatingCostMonthly: 'marketEntry.input.operating',
};

function riskOf(e: MarketEntryEvaluation): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (e.decision === 'NO-GO') return 'HIGH';
  if (e.decision === 'GO') return 'LOW';
  return e.missingInputs.length > 0 || e.tax.needsVerificationRules > 0 ? 'HIGH' : 'MEDIUM';
}

function pct(rate: string | null): string {
  if (rate === null) return '—';
  return `${(Number(rate) * 100).toFixed(2)}%`;
}

export function AdminMarketEntryPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const isOwner = user?.roles.includes('SUPER_ADMIN') ?? false;

  const [evaluations, setEvaluations] = useState<MarketEntryEvaluation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draftDecision, setDraftDecision] = useState<MarketEntryDecision>('REVIEW');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiCall(() => api.adminMarketEntry());
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error ?? t('marketEntry.error'));
      return;
    }
    setEvaluations(res.data.evaluations);
    setSelected((prev) => prev ?? res.data!.evaluations[0]?.market ?? null);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(
    () =>
      evaluations.reduce(
        (acc, e) => ({ ...acc, [e.decision]: acc[e.decision] + 1 }),
        { GO: 0, REVIEW: 0, 'NO-GO': 0 } as Record<MarketEntryDecision, number>,
      ),
    [evaluations],
  );

  const current = evaluations.find((e) => e.market === selected) ?? null;
  const base = current?.scenarios.find((s) => s.name === 'base') ?? null;

  const submit = async () => {
    if (!current) return;
    setBusy(true);
    setInfo(null);
    const res = await apiCall(() => api.adminMarketEntryDecide(current.market, { decision: draftDecision, reason: reason.trim() }));
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setReason('');
    setInfo(`${t('marketEntry.recorded')} — ${current.market} · ${draftDecision} · #${res.data!.record.seq}`);
    await load();
  };

  return (
    <AppLayout>
      <SectionHeader title={t('marketEntry.title')} subtitle={t('marketEntry.subtitle')} />

      <Card className="mb-4">
        <p className="text-sm text-slate-600">{t('marketEntry.intro')}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge color="slate">{t('marketEntry.summaryTotal')}: {evaluations.length}</Badge>
          <Badge color="green">{t('marketEntry.go')}: {counts.GO}</Badge>
          <Badge color="amber">{t('marketEntry.review')}: {counts.REVIEW}</Badge>
          <Badge color="red">{t('marketEntry.nogo')}: {counts['NO-GO']}</Badge>
        </div>
        <p className="mt-3 text-xs text-slate-500">{t('marketEntry.noActivation')}</p>
        {!isOwner && (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('marketEntry.ownerOnly')}</p>
        )}
      </Card>

      {info && (
        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">
          {info}
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : evaluations.length === 0 ? (
        <EmptyState title={t('marketEntry.empty')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card>
            <h2 className="mb-3 text-sm font-semibold text-slate-700">{t('marketEntry.ranking')}</h2>
            <div className="space-y-2">
              {evaluations.map((e) => {
                const risk = riskOf(e);
                return (
                  <button
                    key={e.market}
                    type="button"
                    onClick={() => setSelected(e.market)}
                    className={`w-full rounded-lg border p-3 text-start transition ${
                      selected === e.market ? 'border-slate-400 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                    data-testid={`market-entry-row-${e.market}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        {e.market} · {e.countryName}
                      </span>
                      <span className="flex gap-1">
                        <Badge color={DECISION_COLOR[e.decision]}>{t(`marketEntry.decision.${e.decision}`)}</Badge>
                        <Badge color={RISK_COLOR[risk]}>{t(`marketEntry.risk.${risk}`)}</Badge>
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-600 sm:grid-cols-4">
                      <span>{t('marketEntry.standardRate')}: {pct(e.tax.standardRate)}</span>
                      <span>{t('marketEntry.verifiedTax')}: {e.tax.verifiedRules}</span>
                      <span>{t('marketEntry.openTax')}: {e.tax.needsVerificationRules}</span>
                      <span>{t('marketEntry.gaps')}: {e.missingInputs.length}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="space-y-4">
            {current && (
              <>
                <Card>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-800">
                      {current.market} · {current.countryName} · {current.currencyCode}
                    </h2>
                    <Badge color={DECISION_COLOR[current.decision]}>{t(`marketEntry.decision.${current.decision}`)}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{current.headline}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t('marketEntry.evaluatedAt')}: {current.evaluatedAt}
                  </p>

                  <h3 className="mt-4 text-xs font-semibold uppercase text-slate-500">{t('marketEntry.blockers')}</h3>
                  {current.blockers.length === 0 ? (
                    <p className="mt-1 text-sm text-green-700">{t('marketEntry.noBlockers')}</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm text-slate-700">
                      {current.blockers.map((b) => (
                        <li key={b.code} className="rounded border border-slate-200 px-2 py-1" data-testid={`blocker-${b.code}`}>
                          <Badge color={b.category === 'LEGAL' || b.category === 'ECONOMIC' ? 'red' : 'amber'}>
                            {t(`marketEntry.category.${b.category}`)}
                          </Badge>{' '}
                          {BLOCKER_KEYS[b.code] ? t(BLOCKER_KEYS[b.code]) : b.message}
                        </li>
                      ))}
                    </ul>
                  )}

                  {current.missingInputs.length > 0 && (
                    <>
                      <h3 className="mt-4 text-xs font-semibold uppercase text-slate-500">{t('marketEntry.missing')}</h3>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {current.missingInputs.map((k) => (
                          <Badge key={k} color="slate">{INPUT_KEYS[k] ? t(INPUT_KEYS[k]) : k}</Badge>
                        ))}
                      </div>
                    </>
                  )}
                </Card>

                <Card>
                  <h3 className="text-sm font-semibold text-slate-700">{t('marketEntry.taxEvidence')}</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <div><dt className="text-slate-500">{t('marketEntry.standardRule')}</dt><dd>{current.tax.standardRuleId ?? '—'}</dd></div>
                    <div><dt className="text-slate-500">{t('marketEntry.standardRate')}</dt><dd>{pct(current.tax.standardRate)}</dd></div>
                    <div><dt className="text-slate-500">{t('marketEntry.commissionRule')}</dt><dd>{current.tax.commissionRuleId ?? '—'}</dd></div>
                    <div><dt className="text-slate-500">{t('marketEntry.commissionTax')}</dt><dd>{pct(current.tax.commissionRate)}</dd></div>
                    <div><dt className="text-slate-500">{t('marketEntry.eInvoicing')}</dt><dd>{t(`marketEntry.einv.${current.tax.eInvoicing}`)}</dd></div>
                    <div><dt className="text-slate-500">{t('marketEntry.expired')}</dt><dd>{current.tax.expiredRules.length}</dd></div>
                    <div>
                      <dt className="text-slate-500">{t('marketEntry.commissionTaxStatus')}</dt>
                      <dd>
                        <Badge color={current.tax.commissionTaxSettled ? 'green' : current.tax.commissionTaxStatus === 'LEGAL_REVIEW_REQUIRED' ? 'red' : 'amber'}>
                          {t(`marketEntry.ctStatus.${current.tax.commissionTaxStatus}`)}
                        </Badge>{' '}
                        {pct(current.tax.commissionTaxRate)}
                      </dd>
                    </div>
                  </dl>

                  {current.commissionTax?.responsible && (
                    <div className="mt-3 rounded border border-slate-200 p-2 text-xs text-slate-600">
                      <p className="font-semibold text-slate-700">{t('marketEntry.responsible')}</p>
                      <p>{t('marketEntry.registrant')}: {current.commissionTax.responsible.registrant}</p>
                      <p>{t('marketEntry.filer')}: {current.commissionTax.responsible.filer}</p>
                      <p>{t('marketEntry.payer')}: {current.commissionTax.responsible.payer}</p>
                    </div>
                  )}

                  {current.commissionTax && current.commissionTax.openQuestions.length > 0 && (
                    <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                      <p className="font-semibold">{t('marketEntry.openQuestions')}</p>
                      <ul className="mt-1 list-disc ps-4">
                        {current.commissionTax.openQuestions.slice(0, 4).map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {current.sources.length > 0 && (
                    <>
                      <h4 className="mt-3 text-xs font-semibold uppercase text-slate-500">{t('marketEntry.sources')}</h4>
                      <ul className="mt-1 max-h-32 space-y-1 overflow-auto text-xs text-blue-700">
                        {current.sources.map((s) => (
                          <li key={s} className="truncate">
                            {s.startsWith('http') ? <a href={s} target="_blank" rel="noreferrer" className="underline">{s}</a> : s}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Card>

                <Card>
                  <h3 className="text-sm font-semibold text-slate-700">{t('marketEntry.scenarios')}</h3>
                  {current.scenarios.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">{t('marketEntry.noScenario')}</p>
                  ) : (
                    <div className="mt-2 overflow-x-auto">
                      <table className="min-w-full text-xs">
                        <thead className="text-slate-500">
                          <tr>
                            <th className="p-1 text-start">{t('marketEntry.scenario')}</th>
                            <th className="p-1 text-end">{t('marketEntry.commission')}</th>
                            <th className="p-1 text-end">{t('marketEntry.goodsTax')}</th>
                            <th className="p-1 text-end">{t('marketEntry.commissionTax')}</th>
                            <th className="p-1 text-end">{t('marketEntry.costs')}</th>
                            <th className="p-1 text-end">{t('marketEntry.margin')}</th>
                            <th className="p-1 text-end">{t('marketEntry.monthlyMargin')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {current.scenarios.map((s) => {
                            const costs = ['paymentFee', 'fxCost', 'complianceCost', 'operatingCost']
                              .reduce((sum, k) => sum + Number(s[k as keyof typeof s]), 0)
                              .toFixed(2);
                            return (
                              <tr key={s.name} className="border-t border-slate-100">
                                <td className="p-1">{t(`marketEntry.scenarioName.${s.name}`)}</td>
                                <td className="p-1 text-end">{s.commission}</td>
                                <td className="p-1 text-end">{s.goodsTax}</td>
                                <td className="p-1 text-end">{s.commissionTax}</td>
                                <td className="p-1 text-end">{costs}</td>
                                <td className={`p-1 text-end ${Number(s.marginPerOrder) < 0 ? 'text-red-600' : 'text-slate-800'}`}>
                                  {s.marginPerOrder}
                                </td>
                                <td className="p-1 text-end">{s.monthlyMargin}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="mt-2 text-xs text-slate-500">
                    {t('marketEntry.commissionPolicy')}: {(Number(current.assumptions.commissionPolicy.sellerRate) * 100).toFixed(0)}%
                    {' + '}
                    {(Number(current.assumptions.commissionPolicy.buyerRate) * 100).toFixed(0)}% · {current.assumptions.commissionPolicy.policyRef}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{t('marketEntry.estimateNotice')}</p>
                </Card>

                {isOwner && (
                  <Card>
                    <h3 className="text-sm font-semibold text-slate-700">{t('marketEntry.record')}</h3>
                    <p className="mt-1 text-xs text-slate-500">{t('marketEntry.recordHint')}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <select
                        value={draftDecision}
                        onChange={(e) => setDraftDecision(e.target.value as MarketEntryDecision)}
                        className="rounded border border-slate-300 px-2 py-1 text-sm"
                        aria-label={t('marketEntry.decisionLabel')}
                      >
                        {(['GO', 'REVIEW', 'NO-GO'] as const).map((d) => (
                          <option key={d} value={d}>{t(`marketEntry.decision.${d}`)}</option>
                        ))}
                      </select>
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={t('marketEntry.reason')}
                        className="min-w-[16rem] flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                        aria-label={t('marketEntry.reason')}
                      />
                      <button
                        type="button"
                        onClick={submit}
                        disabled={busy || reason.trim().length < 20}
                        className="rounded bg-slate-800 px-3 py-1 text-sm text-white disabled:opacity-50"
                      >
                        {busy ? t('marketEntry.saving') : t('marketEntry.save')}
                      </button>
                    </div>
                    {base && (
                      <p className="mt-2 text-xs text-slate-500">
                        {t('marketEntry.gateSays')}: <strong>{t(`marketEntry.decision.${current.decision}`)}</strong>
                      </p>
                    )}
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
