import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiCall } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { useAuth } from '@/lib/auth-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

type MarketMode = 'trade' | 'browse';

type ReadinessCheck = {
  key: string;
  label: string;
  mandatory: boolean;
  passed: boolean;
  detail?: string;
};

type AdminMarket = {
  countryId: string;
  code: string;
  name: string;
  isActive: boolean;
  mode: MarketMode;
  tradeEnabled: boolean;
  isDefault: boolean;
  currencyCode: string | null;
  defaultLanguage: string | null;
  ready: boolean;
  missing: string[];
  checks: ReadinessCheck[];
};

type Draft = { mode: MarketMode; reason: string; confirm: boolean };

const MIN_REASON = 20;

/**
 * Central market desk. Read-only for ADMIN (the policy pages need the list);
 * changing a market's mode is offered only to SUPER_ADMIN, and the server
 * enforces the same rule — hiding a control is never the authorization.
 */
export function AdminMarketsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const isSuperAdmin = user?.roles.includes('SUPER_ADMIN') ?? false;

  const [markets, setMarkets] = useState<AdminMarket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiCall(() => api.adminMarkets());
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to load markets');
      return;
    }
    setMarkets(res.data.items);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    const trading = markets.filter((m) => m.tradeEnabled).length;
    const ready = markets.filter((m) => m.ready).length;
    return { total: markets.length, trading, ready, blocked: markets.length - trading };
  }, [markets]);

  const draftFor = (m: AdminMarket): Draft =>
    drafts[m.code] ?? { mode: m.mode === 'trade' ? 'browse' : 'trade', reason: '', confirm: false };

  const updateDraft = (code: string, patch: Partial<Draft>, current: Draft) => {
    setDrafts((prev) => ({ ...prev, [code]: { ...current, ...patch } }));
  };

  const submit = async (m: AdminMarket) => {
    const draft = draftFor(m);
    setRowErrors((prev) => ({ ...prev, [m.code]: '' }));
    setInfo(null);
    if (!draft.confirm) {
      setRowErrors((prev) => ({ ...prev, [m.code]: t('admin.markets.confirmRequired') }));
      return;
    }
    if (draft.reason.trim().length < MIN_REASON) {
      setRowErrors((prev) => ({ ...prev, [m.code]: t('admin.markets.reasonTooShort') }));
      return;
    }
    setBusy(m.code);
    const res = await apiCall(() =>
      api.setAdminMarketMode(m.code, { mode: draft.mode, reason: draft.reason.trim(), confirm: true }),
    );
    setBusy(null);
    if (res.error) {
      setRowErrors((prev) => ({ ...prev, [m.code]: res.error! }));
      return;
    }
    setInfo(`${t('admin.markets.saved')} — ${m.code}: ${draft.mode}`);
    setDrafts((prev) => ({ ...prev, [m.code]: { ...draft, reason: '', confirm: false } }));
    await load();
  };

  return (
    <AppLayout>
      <SectionHeader title={t('admin.markets')} subtitle={t('admin.markets.subtitle')} />

      <Card className="mb-4">
        <p className="text-sm text-slate-600">{t('admin.markets.intro')}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge color="slate">{t('admin.markets.summaryTotal')}: {summary.total}</Badge>
          <Badge color="green">{t('admin.markets.summaryTrading')}: {summary.trading}</Badge>
          <Badge color="teal">{t('admin.markets.summaryReady')}: {summary.ready}</Badge>
          <Badge color="amber">{t('admin.markets.summaryBlocked')}: {summary.blocked}</Badge>
        </div>
        <p className="mt-3 text-xs text-slate-500">{t('admin.markets.neverAutoOpen')}</p>
        {!isSuperAdmin && (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="markets-superadmin-note">
            {t('admin.markets.superAdminOnly')}
          </p>
        )}
      </Card>

      {info && (
        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status" data-testid="markets-info">
          {info}
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : markets.length === 0 ? (
        <EmptyState title={t('admin.markets.empty')} />
      ) : (
        <div className="space-y-4">
          {markets.map((m) => {
            const draft = draftFor(m);
            const rowError = rowErrors[m.code];
            return (
              <Card key={m.code} testId={`market-row-${m.code}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {m.code} — {m.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {t('admin.markets.meta')}: {m.currencyCode ?? '—'} · {m.defaultLanguage ?? '—'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={m.isActive ? 'green' : 'red'}>
                      {m.isActive ? t('admin.markets.active') : t('admin.markets.inactive')}
                    </Badge>
                    <Badge color={m.tradeEnabled ? 'green' : 'slate'} testId={`market-mode-${m.code}`}>
                      {m.tradeEnabled ? t('admin.markets.trade') : t('admin.markets.browse')}
                    </Badge>
                    <Badge color={m.ready ? 'teal' : 'amber'} testId={`market-ready-${m.code}`}>
                      {m.ready ? t('admin.markets.ready') : t('admin.markets.notReady')}
                    </Badge>
                    {m.isDefault && <Badge color="indigo">{t('admin.markets.default')}</Badge>}
                  </div>
                </div>

                {m.missing.length > 0 && (
                  <div className="mt-3 rounded-md bg-amber-50 px-3 py-2" data-testid={`market-missing-${m.code}`}>
                    <p className="text-xs font-semibold text-amber-900">{t('admin.markets.blockedBy')}</p>
                    <ul className="mt-1 flex flex-wrap gap-1">
                      {m.missing.map((key) => (
                        <li key={key}>
                          <Badge color="amber">{t(`admin.markets.check.${key}`)}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <ul className="mt-3 grid gap-1 sm:grid-cols-2">
                  {m.checks.map((check) => (
                    <li key={check.key} className="flex items-start gap-2 text-xs">
                      <span aria-hidden className={check.passed ? 'text-green-600' : check.mandatory ? 'text-red-600' : 'text-slate-400'}>
                        {check.passed ? '✓' : check.mandatory ? '✕' : '○'}
                      </span>
                      <span className="text-slate-600">
                        <span className="font-medium text-slate-800">{t(`admin.markets.check.${check.key}`)}</span>
                        {check.detail ? ` — ${check.detail}` : ''}
                        {!check.mandatory ? ` (${t('admin.markets.optional')})` : ''}
                      </span>
                    </li>
                  ))}
                </ul>

                {isSuperAdmin && (
                  <div className="mt-4 border-t border-slate-200 pt-3">
                    <p className="text-xs font-semibold text-slate-700">{t('admin.markets.changeMode')}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select
                        className="rounded-md border border-slate-300 px-2 py-1 text-sm"
                        value={draft.mode}
                        onChange={(e) => updateDraft(m.code, { mode: e.target.value as MarketMode }, draft)}
                        data-testid={`market-target-${m.code}`}
                        aria-label={t('admin.markets.newMode')}
                      >
                        <option value="browse">{t('admin.markets.browse')}</option>
                        <option value="trade">{t('admin.markets.trade')}</option>
                      </select>
                      <input
                        type="text"
                        className="min-w-[18rem] flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
                        placeholder={t('admin.markets.reasonHint')}
                        value={draft.reason}
                        onChange={(e) => updateDraft(m.code, { reason: e.target.value }, draft)}
                        data-testid={`market-reason-${m.code}`}
                      />
                      <label className="flex items-center gap-1 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={draft.confirm}
                          onChange={(e) => updateDraft(m.code, { confirm: e.target.checked }, draft)}
                          data-testid={`market-confirm-${m.code}`}
                        />
                        {t('admin.markets.confirm')}
                      </label>
                      <button
                        type="button"
                        className="rounded-md bg-wasit-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
                        disabled={busy === m.code}
                        onClick={() => void submit(m)}
                        data-testid={`market-submit-${m.code}`}
                      >
                        {busy === m.code ? t('admin.markets.saving') : t('admin.markets.submit')}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">{t('admin.markets.auditNote')}</p>
                    {rowError && (
                      <p className="mt-1 text-xs text-red-600" role="alert" data-testid={`market-error-${m.code}`}>
                        {rowError}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}
