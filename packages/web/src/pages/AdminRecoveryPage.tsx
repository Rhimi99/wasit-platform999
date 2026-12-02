import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, api, apiErrorMessage } from '@/lib/api';
import type { SecurityRecoveryBlock, SecurityRecoveryResult, SecurityRecoveryState } from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

/**
 * WCDC-P1-F08 — the emergency recovery desk.
 *
 * An address block is enforced before authentication, so a GM caught by one
 * cannot read anything: `/api/me` is refused like every other route. This screen
 * therefore talks only to the two calls the block lets through — the preview and
 * the recovery itself — and it never decides authorization on its own. It shows
 * `canRespond` because the server computed it; when that is unknown (blocked
 * mode) the button is offered and the server still refuses with 403 if the
 * caller does not hold `SECURITY_RESPOND`.
 *
 * Nothing here can name an address: the request carries no target, so the only
 * address that can be released is the one the call arrives from.
 */

type Mode = 'loading' | 'ready' | 'blocked' | 'unauthorized' | 'forbidden' | 'error';

type Outcome =
  | { kind: 'preview'; active: SecurityRecoveryBlock[] }
  | { kind: 'lifted'; lifted: SecurityRecoveryResult['lifted'] }
  | { kind: 'none' }
  | { kind: 'error'; message: string };

function shortDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(locale === 'ar' ? 'ar-TN' : 'fr-TN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function outcomeColor(outcome: string): 'green' | 'red' | 'amber' | 'teal' | 'slate' {
  if (outcome === 'lifted') return 'green';
  if (outcome === 'rate_limited' || outcome === 'forbidden' || outcome === 'failed') return 'red';
  if (outcome === 'store_unavailable' || outcome === 'none') return 'amber';
  if (outcome === 'preview') return 'teal';
  return 'slate';
}

export function AdminRecoveryPage() {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<Mode>('loading');
  const [state, setState] = useState<SecurityRecoveryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'execute' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [blockedView, setBlockedView] = useState<SecurityRecoveryBlock[] | null>(null);

  const load = useCallback(async () => {
    setMode('loading');
    setError(null);
    try {
      const data = await api.adminSecurityRecovery();
      setState(data);
      setMode('ready');
    } catch (e) {
      setState(null);
      if (e instanceof ApiClientError && e.code === 'SECURITY_BLOCKED') {
        // Every read is refused while the address is blocked. That is the state
        // this screen exists for, not an error to hide.
        setMode('blocked');
        return;
      }
      if (e instanceof ApiClientError && e.statusCode === 401) {
        setMode('unauthorized');
        return;
      }
      if (e instanceof ApiClientError && e.statusCode === 403) {
        setMode('forbidden');
        setError(e.message);
        return;
      }
      setMode('error');
      setError(apiErrorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const preview = async () => {
    setBusy('preview');
    setOutcome(null);
    try {
      const data = await api.adminSecurityRecoveryPreview();
      const active = data.active ?? [];
      setBlockedView(active);
      setOutcome({ kind: 'preview', active });
    } catch (e) {
      setOutcome({ kind: 'error', message: apiErrorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const execute = async () => {
    if (!confirmed) return;
    setBusy('execute');
    setOutcome(null);
    try {
      const data = await api.adminSecurityEmergencyUnblock();
      const lifted = data.lifted ?? [];
      setOutcome(lifted.length > 0 ? { kind: 'lifted', lifted } : { kind: 'none' });
      setConfirmed(false);
      await load();
    } catch (e) {
      setOutcome({ kind: 'error', message: apiErrorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const blocks = state?.addressBlocks ?? blockedView ?? [];
  const blockedNow = mode === 'blocked' || blocks.length > 0;
  const canRespond = state?.canRespond ?? null;

  const statusBadge = () => {
    if (mode === 'blocked') return <Badge color="red" testId="recovery-status">{t('wcdc.recovery.statusBlocked')}</Badge>;
    if (mode === 'ready') {
      return blockedNow ? (
        <Badge color="red" testId="recovery-status">{t('wcdc.recovery.statusBlocked')}</Badge>
      ) : (
        <Badge color="green" testId="recovery-status">{t('wcdc.recovery.statusClear')}</Badge>
      );
    }
    return <Badge color="slate" testId="recovery-status">{t('wcdc.recovery.statusUnknown')}</Badge>;
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <SectionHeader
          title={t('wcdc.recovery.title')}
          subtitle={t('wcdc.recovery.subtitle')}
          action={
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              data-testid="recovery-refresh"
            >
              {t('wcdc.recovery.refresh')}
            </button>
          }
        />

        {/* The warning stands before the action, always, and is announced. */}
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
          data-testid="recovery-warning"
        >
          <p className="font-semibold">{t('wcdc.recovery.warningTitle')}</p>
          <p className="mt-1 leading-relaxed">{t('wcdc.recovery.warningBody')}</p>
        </div>

        <Card className="p-4" testId="recovery-state">
          <div className="flex flex-wrap items-center gap-3">
            {statusBadge()}
            {mode === 'loading' ? <Spinner /> : null}
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">{t('wcdc.recovery.address')}</dt>
              <dd className="mt-0.5 font-mono text-slate-900" data-testid="recovery-address">
                {state?.currentAddress ?? (mode === 'ready' ? t('wcdc.recovery.addressUnknown') : '—')}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">{t('wcdc.recovery.limit')}</dt>
              <dd className="mt-0.5 text-slate-900" data-testid="recovery-limit">
                {state ? t('wcdc.recovery.limitValue')
                  .replace('{max}', String(state.limit.max))
                  .replace('{window}', String(state.limit.windowSeconds)) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">{t('wcdc.recovery.store')}</dt>
              <dd className="mt-0.5 text-slate-900" data-testid="recovery-store">
                {state?.store
                  ? `${state.store.durable ? t('wcdc.recovery.storeDurable') : t('wcdc.recovery.storeMemory')}${
                      state.store.required ? ` · ${t('wcdc.recovery.storeRequired')}` : ''
                    }`
                  : t('wcdc.recovery.storeUnknown')}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">{t('wcdc.recovery.permission')}</dt>
              <dd className="mt-0.5 text-slate-900" data-testid="recovery-permission">
                {canRespond === null
                  ? t('wcdc.recovery.permissionUnknown')
                  : canRespond
                    ? t('wcdc.recovery.permissionYes')
                    : t('wcdc.recovery.permissionNo')}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-xs text-slate-500">{t('wcdc.recovery.sessionNote')}</p>
        </Card>

        {mode === 'blocked' ? (
          <Card className="border-red-200 bg-red-50 p-4" testId="recovery-blocked-panel">
            <p className="text-sm font-semibold text-red-800">{t('wcdc.recovery.blockedTitle')}</p>
            <p className="mt-1 text-sm text-red-700">{t('wcdc.recovery.blockedBody')}</p>
          </Card>
        ) : null}

        {mode === 'unauthorized' ? (
          <Card className="p-4" testId="recovery-unauthorized">
            <p className="text-sm text-slate-700">{t('wcdc.recovery.unauthorized')}</p>
          </Card>
        ) : null}

        {mode === 'forbidden' ? (
          <div data-testid="recovery-forbidden">
            <ErrorState message={error ?? t('wcdc.recovery.forbidden')} onRetry={() => void load()} />
          </div>
        ) : null}

        {mode === 'error' ? <ErrorState message={error ?? t('wcdc.recovery.loadFailed')} onRetry={() => void load()} /> : null}

        <Card className="p-4" testId="recovery-blocks">
          <h3 className="text-sm font-semibold text-slate-900">{t('wcdc.recovery.blocksTitle')}</h3>
          {blocks.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500" data-testid="recovery-no-blocks">
              {t('wcdc.recovery.noBlocks')}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.reason')}</th>
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.rule')}</th>
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.createdAt')}</th>
                    <th className="py-2 text-start font-medium">{t('wcdc.recovery.expiresAt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((block) => (
                    <tr key={block.id} className="border-t border-slate-100" data-testid={`recovery-block-${block.id}`}>
                      <td className="py-2 pe-3 text-slate-800">{block.reason ?? '—'}</td>
                      <td className="py-2 pe-3">
                        <span className="font-mono text-xs text-slate-700">{block.ruleId ?? t('wcdc.recovery.ruleNone')}</span>
                        {block.severity ? (
                          <span className="ms-2">
                            <Badge color={block.severity === 'CRITICAL' || block.severity === 'HIGH' ? 'red' : 'amber'}>
                              {block.severity}
                            </Badge>
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pe-3 text-slate-600">{shortDate(block.createdAt, locale)}</td>
                      <td className="py-2 text-slate-600">{shortDate(block.expiresAt, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-4" testId="recovery-actions">
          <h3 className="text-sm font-semibold text-slate-900">{t('wcdc.recovery.actionsTitle')}</h3>
          <p className="mt-1 text-sm text-slate-600">{t('wcdc.recovery.actionsBody')}</p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void preview()}
              disabled={busy !== null}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              data-testid="recovery-preview-btn"
            >
              {busy === 'preview' ? t('wcdc.recovery.busy') : t('wcdc.recovery.preview')}
            </button>
          </div>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label htmlFor="recovery-confirm" className="flex items-start gap-2 text-sm text-slate-800">
              <input
                id="recovery-confirm"
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4"
                aria-describedby="recovery-warning"
                data-testid="recovery-confirm"
              />
              <span>{t('wcdc.recovery.confirmLabel')}</span>
            </label>

            <button
              type="button"
              onClick={() => void execute()}
              disabled={!confirmed || busy !== null || canRespond === false}
              className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-40"
              data-testid="recovery-execute-btn"
            >
              {busy === 'execute' ? t('wcdc.recovery.busy') : t('wcdc.recovery.execute')}
            </button>

            {canRespond === false ? (
              <p className="mt-2 text-xs text-red-700" data-testid="recovery-no-permission">
                {t('wcdc.recovery.noPermission')}
              </p>
            ) : null}
          </div>

          <div aria-live="polite" className="mt-4" data-testid="recovery-result">
            {outcome === null ? null : outcome.kind === 'error' ? (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {t('wcdc.recovery.resultError')}: {outcome.message}
              </p>
            ) : outcome.kind === 'preview' ? (
              <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800">
                {t('wcdc.recovery.resultPreview').replace('{count}', String(outcome.active.length))}
              </p>
            ) : outcome.kind === 'lifted' ? (
              <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
                <p className="font-semibold">
                  {t('wcdc.recovery.resultLifted').replace('{count}', String(outcome.lifted?.length ?? 0))}
                </p>
                <p className="mt-1 text-xs">{t('wcdc.recovery.afterNote')}</p>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p>{t('wcdc.recovery.resultNone')}</p>
              </div>
            )}
          </div>
        </Card>

        <Card className="p-4" testId="recovery-attempts">
          <h3 className="text-sm font-semibold text-slate-900">{t('wcdc.recovery.attemptsTitle')}</h3>
          <p className="mt-1 text-xs text-slate-500">{t('wcdc.recovery.attemptsBody')}</p>
          {state === null || state.attempts.length === 0 ? (
            <div className="mt-3">
              {state === null ? (
                <p className="text-sm text-slate-500">{t('wcdc.recovery.attemptsUnavailable')}</p>
              ) : (
                <EmptyState title={t('wcdc.recovery.attemptsEmpty')} />
              )}
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.when')}</th>
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.outcome')}</th>
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.actor')}</th>
                    <th className="py-2 pe-3 text-start font-medium">{t('wcdc.recovery.address')}</th>
                    <th className="py-2 text-start font-medium">{t('wcdc.recovery.liftedCount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {state.attempts.map((attempt) => (
                    <tr key={attempt.id} className="border-t border-slate-100" data-testid={`recovery-attempt-${attempt.id}`}>
                      <td className="py-2 pe-3 text-slate-600">{shortDate(attempt.at, locale)}</td>
                      <td className="py-2 pe-3">
                        <Badge color={outcomeColor(attempt.outcome)}>
                          {t(`wcdc.recovery.outcome.${attempt.outcome}`)}
                        </Badge>
                      </td>
                      <td className="py-2 pe-3 font-mono text-xs text-slate-600">{attempt.actorId ?? '—'}</td>
                      <td className="py-2 pe-3 font-mono text-xs text-slate-600">{attempt.ip ?? '—'}</td>
                      <td className="py-2 text-slate-700">{attempt.lifted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppLayout>
  );
}
