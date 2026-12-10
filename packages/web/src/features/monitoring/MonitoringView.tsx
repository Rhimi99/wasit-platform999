import type { ReactNode } from 'react';
import { Badge, Card, EmptyState, SectionHeader } from '@/components/ui';
import { formatAgeMs } from './derive';
import type {
  DashboardView,
  DeliveryState,
  IncidentStatus,
  InstanceHealth,
  OverallStatus,
  ProviderState,
  SchedulerHealth,
  FleetStatus,
} from './types';

type Tone = 'slate' | 'green' | 'red' | 'amber' | 'teal' | 'indigo';
type TFn = (key: string) => string;

const STATUS_TONE: Record<OverallStatus, Tone> = {
  HEALTHY: 'green',
  WARNING: 'amber',
  CRITICAL: 'red',
  UNKNOWN: 'slate',
};

const FLEET_TONE: Record<FleetStatus, Tone> = {
  HEALTHY: 'green',
  WARNING: 'amber',
  CRITICAL: 'red',
  UNCONFIGURED: 'slate',
};

const INSTANCE_TONE: Record<InstanceHealth, Tone> = {
  HEALTHY: 'green',
  WARNING: 'amber',
  CRITICAL: 'red',
  NEVER_SEEN: 'slate',
};

const SCHEDULER_TONE: Record<SchedulerHealth, Tone> = {
  RUNNING: 'green',
  STALLED: 'red',
  DISABLED: 'slate',
  UNKNOWN: 'amber',
};

const INCIDENT_TONE: Record<IncidentStatus, Tone> = {
  OPEN: 'red',
  ACK: 'amber',
  RESOLVED: 'green',
};

const DELIVERY_TONE: Record<DeliveryState, Tone> = {
  DELIVERED: 'green',
  RETRYING: 'amber',
  PENDING: 'amber',
  DEAD_LETTER: 'red',
  NONE: 'slate',
};

const PROVIDER_TONE: Record<ProviderState, Tone> = {
  ok: 'green',
  failing: 'amber',
  unconfigured: 'red',
  unknown: 'slate',
};

function ageText(ms: number | null, t: TFn): string {
  const age = formatAgeMs(ms);
  if (!age) return t('monitoring.never');
  if (age.unit === 'now') return t('monitoring.unit.now');
  return `${age.n} ${t(`monitoring.unit.${age.unit}`)}`;
}

function timeText(iso: string | null): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return `${iso.slice(0, 19).replace('T', ' ')}Z`;
}

function Stat({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3" data-testid={testId}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-semibold text-slate-800">{value}</div>
    </div>
  );
}

function Row({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-0" data-testid={testId}>
      <span className="text-sm text-slate-500">{label}</span>
      <span className="text-sm font-medium text-slate-800">{value}</span>
    </div>
  );
}

export interface MonitoringViewProps {
  view: DashboardView;
  t: TFn;
  dir?: 'rtl' | 'ltr';
  onRefresh?: () => void;
  refreshing?: boolean;
}

/**
 * Read-only presentation. It renders exactly what `deriveDashboardView` computed:
 * no fetch, no mutation, no control surface beyond a refresh of the same data.
 */
export function MonitoringView({ view, t, dir = 'rtl', onRefresh, refreshing = false }: MonitoringViewProps) {
  return (
    <div dir={dir} data-testid="monitoring-root" data-readonly="true" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{t('monitoring.title')}</h1>
          <p className="mt-1 text-sm text-slate-500">{t('monitoring.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge color={view.availability === 'live' ? 'green' : view.availability === 'cached' ? 'amber' : 'slate'} testId="monitoring-availability">
            {t(`monitoring.availability.${view.availability}`)}
          </Badge>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              data-testid="monitoring-refresh"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {t('monitoring.refresh')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="text-xs text-slate-500" data-testid="monitoring-last-update">
        {t('monitoring.lastUpdate')}: {timeText(view.generatedAt)}
        {view.ageMs !== null ? ` · ${ageText(view.ageMs, t)}` : ''}
      </div>

      {view.stale ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" data-testid="monitoring-stale-banner">
          {t('monitoring.staleNotice')}
        </div>
      ) : null}

      {view.availability === 'unavailable' ? (
        <Card testId="monitoring-unavailable">
          <EmptyState
            title={t('monitoring.unavailable.title')}
            hint={t(`monitoring.reason.${view.reason ?? 'never_loaded'}`)}
          />
        </Card>
      ) : (
        <>
          {/* A — overall */}
          <Card testId="monitoring-overall">
            <SectionHeader title={t('monitoring.overall.title')} subtitle={t('monitoring.overall.subtitle')} />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Badge color={STATUS_TONE[view.overall.status]} testId="monitoring-overall-status">
                {t(`monitoring.status.${view.overall.status}`)}
              </Badge>
              <span className="text-sm text-slate-600">{t('monitoring.overall.evidence')}</span>
            </div>
            <ul className="mt-3 space-y-1 text-sm text-slate-600" data-testid="monitoring-overall-reasons">
              {view.overall.reasons.length === 0 ? (
                <li>{t('monitoring.overall.noIssues')}</li>
              ) : (
                view.overall.reasons.map((reason) => <li key={reason}>• {t(`monitoring.reason.${reason}`)}</li>)
              )}
            </ul>
          </Card>

          {/* B — fleet */}
          {view.fleet ? (
            <Card testId="monitoring-fleet">
              <SectionHeader
                title={t('monitoring.fleet.title')}
                subtitle={`${t('monitoring.fleet.expected')}: ${view.fleet.expected.length}`}
                action={<Badge color={FLEET_TONE[view.fleet.status]} testId="monitoring-fleet-status">{t(`monitoring.fleet.status.${view.fleet.status}`)}</Badge>}
              />
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label={t('monitoring.fleet.healthy')} value={view.fleet.healthy} testId="monitoring-fleet-healthy" />
                <Stat label={t('monitoring.fleet.silent')} value={view.fleet.silent} testId="monitoring-fleet-silent" />
                <Stat label={t('monitoring.fleet.unknown')} value={view.fleet.unknown} testId="monitoring-fleet-unknown" />
                <Stat label={t('monitoring.fleet.duplicates')} value={view.fleet.duplicates} testId="monitoring-fleet-duplicates" />
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[36rem] text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="p-2 text-start">{t('monitoring.fleet.instance')}</th>
                      <th className="p-2 text-start">{t('monitoring.fleet.health')}</th>
                      <th className="p-2 text-start">{t('monitoring.fleet.lastBeat')}</th>
                      <th className="p-2 text-start">{t('monitoring.fleet.age')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.fleet.instances.map((instance) => (
                      <tr key={instance.instanceId} className="border-t border-slate-100" data-testid={`monitoring-instance-${instance.instanceId}`}>
                        <td className="p-2 font-mono text-xs text-slate-700">
                          {instance.instanceId}
                          {instance.known ? null : <span className="ms-2 text-[10px] text-amber-700">{t('monitoring.fleet.notInManifest')}</span>}
                          {instance.duplicate ? <span className="ms-2 text-[10px] text-red-700">{t('monitoring.fleet.duplicate')}</span> : null}
                        </td>
                        <td className="p-2">
                          <Badge color={INSTANCE_TONE[instance.health]}>{t(`monitoring.instance.${instance.health}`)}</Badge>
                        </td>
                        <td className="p-2 text-xs text-slate-500">{timeText(instance.lastBeatAt)}</td>
                        <td className="p-2 text-xs text-slate-500">{ageText(instance.ageMs, t)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {view.fleet.instances.length === 0 ? <p className="mt-3 text-sm text-slate-500">{t('monitoring.fleet.empty')}</p> : null}
              </div>
            </Card>
          ) : null}

          {/* C — scheduler */}
          {view.scheduler ? (
            <Card testId="monitoring-scheduler">
              <SectionHeader
                title={t('monitoring.scheduler.title')}
                action={<Badge color={SCHEDULER_TONE[view.scheduler.health]} testId="monitoring-scheduler-status">{t(`monitoring.scheduler.health.${view.scheduler.health}`)}</Badge>}
              />
              <div className="mt-3">
                <Row label={t('monitoring.scheduler.age')} value={ageText(view.scheduler.ageMs, t)} />
                <Row label={t('monitoring.scheduler.threshold')} value={ageText(view.scheduler.thresholdMs, t)} />
                <Row
                  label={t('monitoring.scheduler.evidence')}
                  value={t(view.scheduler.hasEvidence ? 'monitoring.scheduler.evidencePresent' : 'monitoring.scheduler.evidenceMissing')}
                />
              </div>
            </Card>
          ) : null}

          {/* D — incidents */}
          {view.incidents ? (
            <Card testId="monitoring-incidents">
              <SectionHeader
                title={t('monitoring.incidents.title')}
                subtitle={t('monitoring.incidents.subtitle')}
                action={
                  <div className="flex gap-2">
                    <Badge color="red" testId="monitoring-incidents-open">{`${t('monitoring.incidents.open')}: ${view.incidents.open.length}`}</Badge>
                    <Badge color="amber" testId="monitoring-incidents-acked">{`${t('monitoring.incidents.acked')}: ${view.incidents.acked.length}`}</Badge>
                    <Badge color="green" testId="monitoring-incidents-resolved">{`${t('monitoring.incidents.resolved')}: ${view.incidents.resolved.length}`}</Badge>
                  </div>
                }
              />
              {view.incidents.rows.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">{t('monitoring.incidents.empty')}</p>
              ) : (
                <div className="mt-4 space-y-2">
                  {view.incidents.rows.map((incident) => (
                    <div key={incident.id} className="rounded-lg border border-slate-200 p-3" data-testid={`monitoring-incident-${incident.id}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge color={INCIDENT_TONE[incident.status]}>{t(`monitoring.incidentStatus.${incident.status}`)}</Badge>
                        <Badge color={incident.severity === 'CRITICAL' ? 'red' : 'amber'}>{t(`monitoring.severity.${incident.severity}`)}</Badge>
                        <span className="font-mono text-xs text-slate-700">{incident.rule}</span>
                        <span className="font-mono text-xs text-slate-500">{incident.target}</span>
                        <span className="ms-auto text-xs text-slate-500">{`${t('monitoring.incidents.escalation')}: ${incident.escalation}`}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-slate-500 sm:grid-cols-2">
                        <span>{`${t('monitoring.incidents.openedAt')}: ${timeText(incident.openedAt)}`}</span>
                        <span>{`${t('monitoring.incidents.updatedAt')}: ${timeText(incident.updatedAt)}`}</span>
                        <span>{`${t('monitoring.incidents.ackedAt')}: ${incident.ackedAt ? timeText(incident.ackedAt) : t('monitoring.incidents.notAcked')}`}</span>
                        <span>{`${t('monitoring.incidents.closedReason')}: ${incident.resolvedAt ? t('monitoring.incidents.recovered') : t('monitoring.incidents.stillOpen')}`}</span>
                        <span>{`${t('monitoring.delivery.state')}: ${t(`monitoring.deliveryState.${incident.delivery}`)}`}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : null}

          {/* E — delivery */}
          {view.delivery ? (
            <Card testId="monitoring-delivery">
              <SectionHeader title={t('monitoring.delivery.title')} subtitle={t('monitoring.delivery.subtitle')} />
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label={t('monitoring.delivery.attempts')} value={view.delivery.attempts} testId="monitoring-delivery-attempts" />
                <Stat label={t('monitoring.delivery.delivered')} value={view.delivery.counts.delivered} testId="monitoring-delivery-delivered" />
                <Stat label={t('monitoring.delivery.retrying')} value={view.delivery.counts.retrying} testId="monitoring-delivery-retrying" />
                <Stat label={t('monitoring.delivery.deadLetters')} value={view.delivery.deadLetters} testId="monitoring-delivery-deadletters" />
              </div>
              <div className="mt-4">
                <Row label={t('monitoring.delivery.primary')} value={<Badge color={PROVIDER_TONE[view.delivery.primary]}>{t(`monitoring.provider.${view.delivery.primary}`)}</Badge>} />
                <Row label={t('monitoring.delivery.backup')} value={<Badge color={PROVIDER_TONE[view.delivery.backup]}>{t(`monitoring.provider.${view.delivery.backup}`)}</Badge>} />
                <Row label={t('monitoring.delivery.unconfigured')} value={view.delivery.unconfigured} />
                <Row label={t('monitoring.delivery.failures')} value={view.delivery.failures} testId="monitoring-delivery-failures" />
                <Row label={t('monitoring.delivery.unprocessed')} value={view.delivery.unprocessed} testId="monitoring-delivery-unprocessed" />
                <Row label={t('monitoring.delivery.lastDelivered')} value={timeText(view.delivery.lastDeliveredAt)} />
              </div>
            </Card>
          ) : null}

          {/* F — monitoring health */}
          {view.health ? (
            <Card testId="monitoring-health">
              <SectionHeader title={t('monitoring.health.title')} subtitle={t('monitoring.health.subtitle')} />
              <div className="mt-3">
                <Row label={t('monitoring.health.lastEvaluation')} value={timeText(view.health.lastEvaluationAt)} />
                <Row label={t('monitoring.health.evaluationAge')} value={ageText(view.health.evaluationAgeMs, t)} />
                <Row label={t('monitoring.health.tickAge')} value={ageText(view.health.tickAgeMs, t)} />
                <Row
                  label={t('monitoring.health.stalled')}
                  value={<Badge color={view.health.stalled ? 'red' : 'green'}>{t(view.health.stalled ? 'monitoring.health.stalledYes' : 'monitoring.health.stalledNo')}</Badge>}
                />
                <Row
                  label={t('monitoring.health.storage')}
                  value={<Badge color={view.health.degraded ? 'amber' : 'green'} testId="monitoring-health-storage">{t(view.health.degraded ? 'monitoring.health.degraded' : 'monitoring.health.healthyStorage')}</Badge>}
                />
                <Row
                  label={t('monitoring.health.supervisor')}
                  value={<Badge color={view.health.supervisorDeployed ? 'green' : 'slate'} testId="monitoring-health-supervisor">{t(view.health.supervisorDeployed ? 'monitoring.health.supervisorDeployed' : 'monitoring.health.supervisorNotDeployed')}</Badge>}
                />
              </div>
            </Card>
          ) : null}
        </>
      )}

      <Card testId="monitoring-limits">
        <SectionHeader title={t('monitoring.limits.title')} subtitle={t('monitoring.limits.subtitle')} />
        <ul className="mt-2 space-y-1 text-sm text-slate-600">
          <li>• {t('monitoring.limits.readOnly')}</li>
          <li>• {t('monitoring.limits.noSource')}</li>
          <li>• {t('monitoring.limits.supervisor')}</li>
          <li>• {t('monitoring.limits.storage')}</li>
        </ul>
      </Card>
    </div>
  );
}
