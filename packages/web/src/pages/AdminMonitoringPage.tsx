import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Card, Spinner } from '@/components/ui';
import { useI18n } from '@/lib/i18n-context';
import { MonitoringView } from '@/features/monitoring/MonitoringView';
import { deriveDashboardView } from '@/features/monitoring/derive';
import {
  MonitoringSourceError,
  createUnavailableSource,
  type MonitoringSource,
} from '@/features/monitoring/source';
import type { MonitoringSnapshot, UnavailableReason } from '@/features/monitoring/types';

/**
 * Read-only monitoring dashboard (AD-P2-08).
 *
 * There is no authenticated read API for watchdog state yet, so the default
 * source is "unavailable": the page states that plainly instead of consuming
 * the unauthenticated `/state` endpoint. A real source is injected here at
 * deployment time; nothing in this page can mutate WASIT.
 */

const DEFAULT_SOURCE = createUnavailableSource('no_source');
const POLL_INTERVAL_MS = 60_000;
const AGE_TICK_MS = 30_000;

export function AdminMonitoringPage({ source = DEFAULT_SOURCE }: { source?: MonitoringSource } = {}) {
  const { t, dir } = useI18n();
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [reason, setReason] = useState<UnavailableReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const next = await source.load();
      setSnapshot(next);
      setReason(null);
      setError(null);
    } catch (err) {
      if (err instanceof MonitoringSourceError) {
        setReason(err.reason);
        setError(null);
      } else {
        // A refresh failure keeps the last snapshot; its age makes it `cached`.
        setError(err instanceof Error ? err.message : 'unknown_error');
      }
    } finally {
      setNow(Date.now());
      setLoading(false);
      setRefreshing(false);
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!source.pollable) return;
    const timer = setInterval(() => void load(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [source.pollable, load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), AGE_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const view = useMemo(() => deriveDashboardView({ snapshot, reason, now }), [snapshot, reason, now]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  return (
    <AppLayout>
      {loading && !snapshot ? (
        <Card>
          <div className="flex items-center gap-3 py-6 text-sm text-slate-500" data-testid="monitoring-loading">
            <Spinner /> {t('monitoring.loading')}
          </div>
        </Card>
      ) : (
        <>
          {error ? (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="monitoring-error">
              {t('monitoring.error.title')}
            </div>
          ) : null}
          <MonitoringView view={view} t={t} dir={dir} onRefresh={refresh} refreshing={refreshing} />
        </>
      )}
    </AppLayout>
  );
}
