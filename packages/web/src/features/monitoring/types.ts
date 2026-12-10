/**
 * Dashboard data contract (P2-4).
 *
 * These shapes are a *read-only projection* of what the external monitoring
 * stack already exposes:
 *   - `watchdog` mirrors `Watchdog.snapshot()`   (P2-2)
 *   - `delivery` mirrors `DeliveryEngine.snapshot()` + `monitorState()` (P2-3)
 *
 * The web bundle never imports the watchdog package (Node-only code). The
 * contract is duplicated structurally and pinned by `tests/monitoring-dashboard.test.ts`.
 * Nothing here is invented: every field is produced by P2-2 or P2-3 today.
 */

export type FleetStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'UNCONFIGURED';
export type InstanceHealth = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NEVER_SEEN';
export type SchedulerHealth = 'RUNNING' | 'STALLED' | 'DISABLED' | 'UNKNOWN';
export type IncidentStatus = 'OPEN' | 'ACK' | 'RESOLVED';
export type DeliveryStatus = 'PENDING' | 'DELIVERING' | 'DELIVERED' | 'RETRY_PENDING' | 'DEAD_LETTER' | 'CANCELLED';

export interface MonitoringInstance {
  instanceId: string;
  health: InstanceHealth;
  ageMs: number | null;
  lastBeatAt: string | null;
  seq: number;
  generation: string;
  version: string;
  schedulerEnabled: boolean;
  schedulerAgeMs: number | null;
  dbUp: boolean;
}

export interface MonitoringIncident {
  id: string;
  key: string;
  rule: string;
  severity: 'WARNING' | 'CRITICAL';
  scope: string;
  target: string;
  status: IncidentStatus;
  openedAt: string;
  ackedAt: string | null;
  ackedBy: string | null;
  resolvedAt: string | null;
}

export interface MonitoringDeliveryAttempt {
  attempt: number;
  at: string;
  result: string;
  httpStatus?: number;
}

export interface MonitoringDeliveryJob {
  deliveryId: string;
  incidentId: string;
  transition: string;
  level: 'L1' | 'L2' | 'L3' | 'NONE';
  channel: 'primary' | 'backup';
  status: DeliveryStatus;
  attemptsOnChannel: number;
  totalAttempts: number;
  attempts: MonitoringDeliveryAttempt[];
  providerId: string | null;
  deliveredAt: string | null;
  deliveredVia: 'primary' | 'backup' | null;
  deadLetteredAt: string | null;
}

export interface MonitoringDeadLetter {
  deadLetterId: string;
  incidentId: string;
  deliveryId: string;
  providerId: string | null;
  channel: 'primary' | 'backup';
  attempts: number;
  lastErrorClass: string;
  lastAttemptAt: string;
  deadLetteredAt: string;
  processingStatus: 'UNPROCESSED' | 'REPLAYED' | 'DISCARDED';
}

export interface MonitoringStorage {
  store: string;
  degraded: boolean;
  failures: number;
  lastErrorName: string | null;
  corruptedOnLoad: boolean;
}

export interface MonitoringSnapshot {
  /** When the snapshot was produced by the monitoring side (not when it was read). */
  generatedAt: string;
  watchdog: {
    env: string;
    expectedInstances: string[];
    schedulerOwner: string | null;
    instances: MonitoringInstance[];
    fleet: { status: FleetStatus; healthy: string[]; silent: string[] };
    scheduler: { health: SchedulerHealth; ageMs: number | null; thresholdMs: number };
    incidents: MonitoringIncident[];
    storage: MonitoringStorage;
    lastEvaluationAt: string | null;
    evaluations: number;
  };
  delivery: {
    lastTickAt: string | null;
    tickAgeMs: number | null;
    ticks: number;
    counts: {
      pending: number;
      delivering: number;
      retrying: number;
      delivered: number;
      deadLetter: number;
      cancelled: number;
    };
    deadLetters: { total: number; unprocessed: number; oldestAgeMs: number | null };
    deliveryFailures: number;
    lastDeliveredAt: string | null;
    escalation: { l2AfterMs: number; l3AfterMs: number };
    storage: MonitoringStorage;
    supervisor: { required: boolean; deployed: boolean; maxTickAgeMs: number };
    jobs: MonitoringDeliveryJob[];
    deadLetterItems: MonitoringDeadLetter[];
  };
}

// ------------------------------------------------------------------ view ----

export type Availability = 'live' | 'cached' | 'unavailable';
export type UnavailableReason = 'no_source' | 'source_error' | 'never_loaded';
export type OverallStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';

export type ProviderState = 'ok' | 'failing' | 'unconfigured' | 'unknown';
export type DeliveryState = 'DELIVERED' | 'PENDING' | 'RETRYING' | 'DEAD_LETTER' | 'NONE';

export interface InstanceRow {
  instanceId: string;
  health: InstanceHealth;
  ageMs: number | null;
  lastBeatAt: string | null;
  known: boolean;
  duplicate: boolean;
  silent: boolean;
}

export interface IncidentRow {
  id: string;
  rule: string;
  severity: 'WARNING' | 'CRITICAL';
  scope: string;
  target: string;
  status: IncidentStatus;
  openedAt: string;
  updatedAt: string;
  ackedAt: string | null;
  ackedBy: string | null;
  resolvedAt: string | null;
  /** Highest escalation level for which a delivery exists. Never inferred beyond that. */
  escalation: 'L1' | 'L2' | 'L3';
  delivery: DeliveryState;
}

export interface DashboardView {
  availability: Availability;
  reason: UnavailableReason | null;
  generatedAt: string | null;
  ageMs: number | null;
  stale: boolean;
  overall: { status: OverallStatus; reasons: string[] };
  fleet: {
    status: FleetStatus;
    expected: string[];
    healthy: number;
    silent: number;
    unknown: number;
    duplicates: number;
    instances: InstanceRow[];
  } | null;
  scheduler: {
    health: SchedulerHealth;
    ageMs: number | null;
    thresholdMs: number;
    hasEvidence: boolean;
  } | null;
  incidents: {
    open: IncidentRow[];
    acked: IncidentRow[];
    resolved: IncidentRow[];
    rows: IncidentRow[];
  } | null;
  delivery: {
    attempts: number;
    counts: MonitoringSnapshot['delivery']['counts'];
    deadLetters: number;
    unprocessed: number;
    unconfigured: number;
    failures: number;
    primary: ProviderState;
    backup: ProviderState;
    lastDeliveredAt: string | null;
  } | null;
  health: {
    lastEvaluationAt: string | null;
    evaluationAgeMs: number | null;
    tickAgeMs: number | null;
    stalled: boolean;
    degraded: boolean;
    supervisorDeployed: boolean;
  } | null;
}
