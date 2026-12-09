import type {
  DashboardView,
  DeliveryState,
  IncidentRow,
  InstanceRow,
  MonitoringDeliveryJob,
  MonitoringIncident,
  MonitoringSnapshot,
  OverallStatus,
  ProviderState,
  UnavailableReason,
} from './types';

/**
 * Pure projection of a monitoring snapshot into what the page renders.
 *
 * Rules that the UI must never break:
 * - HEALTHY requires positive evidence (a healthy fleet *and* a live evaluation
 *   *and* a non-stale snapshot). Missing evidence is UNKNOWN, never HEALTHY.
 * - ACK is not recovery: an acknowledged incident stays in the open set.
 * - A delivered alert proves nothing about the incident: incident rows come
 *   only from the watchdog, never from delivery state.
 * - Stale data is labelled `cached` and can never produce HEALTHY.
 */

export const DEFAULT_STALE_AFTER_MS = 5 * 60_000;

export interface DeriveInput {
  snapshot: MonitoringSnapshot | null;
  reason?: UnavailableReason | null;
  now: number;
  staleAfterMs?: number;
}

export function deriveDashboardView(input: DeriveInput): DashboardView {
  const { snapshot, now } = input;
  const staleAfterMs = input.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;

  if (!snapshot) {
    return unavailableView(input.reason ?? 'never_loaded');
  }

  const generatedMs = Date.parse(snapshot.generatedAt);
  const ageMs = Number.isFinite(generatedMs) ? Math.max(0, now - generatedMs) : null;
  const stale = ageMs === null || ageMs > staleAfterMs;

  const incidents = buildIncidentRows(snapshot);
  const instances = buildInstanceRows(snapshot, incidents);

  const open = incidents.filter((i) => i.status === 'OPEN');
  const acked = incidents.filter((i) => i.status === 'ACK');
  const resolved = incidents.filter((i) => i.status === 'RESOLVED');

  const jobs = snapshot.delivery.jobs;
  const deadLetterItems = snapshot.delivery.deadLetterItems;

  const fleet = {
    status: snapshot.watchdog.fleet.status,
    expected: [...snapshot.watchdog.expectedInstances],
    healthy: instances.filter((i) => i.known && i.health === 'HEALTHY').length,
    silent: instances.filter((i) => i.known && i.silent).length,
    unknown: instances.filter((i) => !i.known).length,
    duplicates: instances.filter((i) => i.duplicate).length,
    instances,
  };

  const scheduler = {
    health: snapshot.watchdog.scheduler.health,
    ageMs: snapshot.watchdog.scheduler.ageMs,
    thresholdMs: snapshot.watchdog.scheduler.thresholdMs,
    hasEvidence: snapshot.watchdog.scheduler.health === 'RUNNING' || snapshot.watchdog.scheduler.health === 'STALLED',
  };

  const delivery = {
    attempts: jobs.reduce((sum, job) => sum + job.totalAttempts, 0),
    counts: snapshot.delivery.counts,
    deadLetters: snapshot.delivery.deadLetters.total,
    unprocessed: snapshot.delivery.deadLetters.unprocessed,
    unconfigured: deadLetterItems.filter((d) => d.lastErrorClass === 'provider_unconfigured').length,
    failures: snapshot.delivery.deliveryFailures,
    primary: providerState(jobs, deadLetterItems, 'primary'),
    backup: providerState(jobs, deadLetterItems, 'backup'),
    lastDeliveredAt: snapshot.delivery.lastDeliveredAt,
  };

  const evaluationMs = snapshot.watchdog.lastEvaluationAt ? Date.parse(snapshot.watchdog.lastEvaluationAt) : null;
  const health = {
    lastEvaluationAt: snapshot.watchdog.lastEvaluationAt,
    evaluationAgeMs: evaluationMs !== null && Number.isFinite(evaluationMs) ? Math.max(0, now - evaluationMs) : null,
    tickAgeMs: snapshot.delivery.tickAgeMs,
    stalled:
      snapshot.delivery.tickAgeMs === null ||
      snapshot.delivery.tickAgeMs > snapshot.delivery.supervisor.maxTickAgeMs,
    degraded:
      snapshot.watchdog.storage.degraded ||
      snapshot.delivery.storage.degraded ||
      snapshot.watchdog.storage.corruptedOnLoad ||
      snapshot.delivery.storage.corruptedOnLoad,
    supervisorDeployed: snapshot.delivery.supervisor.deployed,
  };

  const reasons: string[] = [];
  if (stale) reasons.push('stale');
  if (fleet.status === 'UNCONFIGURED') reasons.push('fleet_unconfigured');
  if (fleet.status === 'CRITICAL') reasons.push('fleet_critical');
  if (fleet.status === 'WARNING') reasons.push('fleet_warning');
  if (scheduler.health === 'STALLED') reasons.push('scheduler_stalled');
  if (scheduler.health === 'UNKNOWN') reasons.push('scheduler_unknown');
  if (open.length > 0 || acked.length > 0) reasons.push('incidents_active');
  if (delivery.unprocessed > 0) reasons.push('delivery_backlog');
  if (health.degraded) reasons.push('storage_degraded');
  if (health.stalled) reasons.push('delivery_stalled');

  return {
    availability: stale ? 'cached' : 'live',
    reason: null,
    generatedAt: snapshot.generatedAt,
    ageMs,
    stale,
    overall: { status: overallStatus({ stale, fleet: fleet.status, scheduler: scheduler.health, open: open.length + acked.length, unprocessed: delivery.unprocessed, degraded: health.degraded, stalled: health.stalled }), reasons },
    fleet,
    scheduler,
    incidents: { open, acked, resolved, rows: incidents },
    delivery,
    health,
  };
}

export function overallStatus(input: {
  stale: boolean;
  fleet: string;
  scheduler: string;
  open: number;
  unprocessed: number;
  degraded: boolean;
  stalled: boolean;
}): OverallStatus {
  if (input.stale) return 'UNKNOWN';
  if (input.fleet === 'CRITICAL' || input.scheduler === 'STALLED') return 'CRITICAL';
  if (
    input.fleet === 'WARNING' ||
    input.fleet === 'UNCONFIGURED' ||
    input.scheduler === 'UNKNOWN' ||
    input.open > 0 ||
    input.unprocessed > 0 ||
    input.degraded ||
    input.stalled
  ) {
    return 'WARNING';
  }
  // Positive evidence only: a healthy fleet, a live scheduler verdict and no
  // active incident. A DISABLED scheduler is a configuration, not a failure.
  if (input.fleet === 'HEALTHY' && (input.scheduler === 'RUNNING' || input.scheduler === 'DISABLED')) return 'HEALTHY';
  return 'UNKNOWN';
}

function unavailableView(reason: UnavailableReason): DashboardView {
  return {
    availability: 'unavailable',
    reason,
    generatedAt: null,
    ageMs: null,
    stale: false,
    overall: { status: 'UNKNOWN', reasons: [reason === 'source_error' ? 'source_error' : 'no_evidence'] },
    fleet: null,
    scheduler: null,
    incidents: null,
    delivery: null,
    health: null,
  };
}

function buildIncidentRows(snapshot: MonitoringSnapshot): IncidentRow[] {
  const jobs = snapshot.delivery.jobs;
  return snapshot.watchdog.incidents.map((incident: MonitoringIncident) => {
    const incidentJobs = jobs.filter((job) => job.incidentId === incident.id);
    return {
      id: incident.id,
      rule: incident.rule,
      severity: incident.severity,
      scope: incident.scope,
      target: incident.target,
      status: incident.status,
      openedAt: incident.openedAt,
      updatedAt: incident.ackedAt ?? incident.resolvedAt ?? incident.openedAt,
      ackedAt: incident.ackedAt,
      ackedBy: incident.ackedBy,
      resolvedAt: incident.resolvedAt,
      escalation: highestLevel(incidentJobs),
      delivery: aggregateDelivery(incidentJobs),
    };
  });
}

function highestLevel(jobs: MonitoringDeliveryJob[]): 'L1' | 'L2' | 'L3' {
  if (jobs.some((job) => job.transition === 'ESCALATION_L3')) return 'L3';
  if (jobs.some((job) => job.transition === 'ESCALATION_L2')) return 'L2';
  return 'L1';
}

function aggregateDelivery(jobs: MonitoringDeliveryJob[]): DeliveryState {
  if (jobs.length === 0) return 'NONE';
  if (jobs.some((job) => job.status === 'DEAD_LETTER')) return 'DEAD_LETTER';
  if (jobs.some((job) => job.status === 'RETRY_PENDING')) return 'RETRYING';
  if (jobs.some((job) => job.status === 'PENDING' || job.status === 'DELIVERING')) return 'PENDING';
  if (jobs.some((job) => job.status === 'DELIVERED')) return 'DELIVERED';
  return 'NONE';
}

function providerState(
  jobs: MonitoringDeliveryJob[],
  deadLetters: MonitoringSnapshot['delivery']['deadLetterItems'],
  channel: 'primary' | 'backup',
): ProviderState {
  if (jobs.some((job) => job.deliveredVia === channel)) return 'ok';
  const failures = deadLetters.filter((d) => d.channel === channel);
  if (failures.some((d) => d.lastErrorClass === 'provider_unconfigured')) return 'unconfigured';
  if (failures.length > 0) return 'failing';
  return 'unknown';
}

function buildInstanceRows(snapshot: MonitoringSnapshot, incidents: IncidentRow[]): InstanceRow[] {
  const byId = new Map(snapshot.watchdog.instances.map((instance) => [instance.instanceId, instance]));
  const silent = new Set(snapshot.watchdog.fleet.silent);
  const duplicateTargets = new Set(
    incidents.filter((i) => i.rule === 'duplicate_instance' && i.status !== 'RESOLVED').map((i) => i.target),
  );

  // Manifest order is the operator's order: it is stable and predictable.
  const known: InstanceRow[] = snapshot.watchdog.expectedInstances.map((id) => {
    const instance = byId.get(id);
    return {
      instanceId: id,
      health: instance?.health ?? 'NEVER_SEEN',
      ageMs: instance?.ageMs ?? null,
      lastBeatAt: instance?.lastBeatAt ?? null,
      known: true,
      duplicate: duplicateTargets.has(id),
      silent: silent.has(id) || instance === undefined,
    };
  });

  // Unknown instances come from active drift incidents — the only place the
  // watchdog reports them. Nothing is inferred beyond that.
  const unknown: InstanceRow[] = incidents
    .filter((i) => i.rule === 'configuration_drift' && i.status !== 'RESOLVED')
    .filter((i) => !snapshot.watchdog.expectedInstances.includes(i.target))
    .map((i) => ({
      instanceId: i.target,
      health: 'NEVER_SEEN',
      ageMs: null,
      lastBeatAt: null,
      known: false,
      duplicate: false,
      silent: false,
    }));

  return [...known, ...unknown];
}

/** Compact age for display; the view maps `unit` to a translated label. */
export function formatAgeMs(ms: number | null): { n: number; unit: 'now' | 'second' | 'minute' | 'hour' | 'day' } | null {
  if (ms === null || !Number.isFinite(ms)) return null;
  if (ms < 1_000) return { n: 0, unit: 'now' };
  const seconds = Math.floor(ms / 1_000);
  if (seconds < 60) return { n: seconds, unit: 'second' };
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return { n: minutes, unit: 'minute' };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { n: hours, unit: 'hour' };
  return { n: Math.floor(hours / 24), unit: 'day' };
}
