/** Shared types for the standalone watchdog. No import from the application. */

export interface HeartbeatEnvelope {
  v: number;
  env: string;
  instanceId: string;
  seq: number;
  generation: string;
  sentAt: string;
  startedAt: string;
  version: string;
  role: string;
  schedulerEnabled: boolean;
  alertLoopAgeMs: number | null;
  dbUp: boolean;
}

export type RejectReason =
  | 'too_large'
  | 'malformed'
  | 'env_mismatch'
  | 'wrong_key_for_instance'
  | 'bad_signature'
  | 'timestamp_expired'
  | 'timestamp_future'
  | 'unknown_instance'
  | 'replay'
  | 'invalid_generation'
  | 'duplicate_instance'
  | 'rate_limited';

export type IngestStatus = 202 | 400 | 401 | 403 | 409 | 413 | 429;

export interface IngestResult {
  status: IngestStatus;
  body: { ok: boolean; reason?: RejectReason; retryAfterSeconds?: number };
}

export interface InstanceState {
  instanceId: string;
  generation: string;
  startedAt: string;
  lastSeq: number;
  /** Watchdog clock, ms. Never the application clock. */
  lastBeatAt: number;
  lastSentAt: string;
  version: string;
  env: string;
  schedulerEnabled: boolean;
  alertLoopAgeMs: number | null;
  dbUp: boolean;
  /** generation -> last time the watchdog saw it (watchdog clock). */
  generations: Record<string, number>;
  invalidCount: number;
  lastInvalidAt: number | null;
  /** Beats rejected from a superseded generation (duplicate-id evidence). */
  staleHits: number;
  lastStaleAt: number | null;
}

export interface DriftRecord {
  instanceId: string;
  firstSeenAt: number;
  lastSeenAt: number;
  attempts: number;
}

export type IncidentRule =
  | 'fleet_unconfigured'
  | 'fleet_down'
  | 'instance_silent'
  | 'scheduler_stalled'
  | 'scheduler_unknown'
  | 'configuration_drift'
  | 'duplicate_instance'
  | 'invalid_heartbeat';

export type IncidentSeverity = 'WARNING' | 'CRITICAL';
export type IncidentScope = 'FLEET' | 'INSTANCE' | 'SCHEDULER';
export type IncidentStatus = 'OPEN' | 'ACK' | 'RESOLVED';

export interface Incident {
  id: string;
  key: string;
  rule: IncidentRule;
  severity: IncidentSeverity;
  scope: IncidentScope;
  target: string;
  status: IncidentStatus;
  openedAt: string;
  ackedAt: string | null;
  ackedBy: string | null;
  resolvedAt: string | null;
  /** Consecutive evaluations in which the condition was absent. */
  healthyEvaluations: number;
  evidence: Record<string, unknown>;
  delivery: { attempts: number; lastResult: 'pending' | 'sent' | 'failed'; lastAttemptAt: string | null };
}

export interface WatchdogState {
  version: 1;
  env: string;
  instances: Record<string, InstanceState>;
  drift: Record<string, DriftRecord>;
  incidents: Incident[];
  lastEvaluationAt: number | null;
  evaluations: number;
  persistedAt: string | null;
}

export type InstanceHealth = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NEVER_SEEN';
export type FleetStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'UNCONFIGURED';
export type SchedulerHealth = 'RUNNING' | 'STALLED' | 'DISABLED' | 'UNKNOWN';

export interface Finding {
  rule: IncidentRule;
  severity: IncidentSeverity;
  scope: IncidentScope;
  target: string;
  evidence: Record<string, unknown>;
}

export interface EvaluationReport {
  at: string;
  fleet: {
    status: FleetStatus;
    expected: string[];
    healthy: string[];
    silent: string[];
    instances: Record<string, { health: InstanceHealth; ageMs: number | null; lastBeatAt: string | null }>;
  };
  scheduler: {
    owner: string | null;
    health: SchedulerHealth;
    ageMs: number | null;
    thresholdMs: number;
  };
  drift: string[];
  duplicates: string[];
  invalid: string[];
  findings: Finding[];
  incidents: { opened: string[]; resolved: string[] };
}

export interface Thresholds {
  /** Expected beat interval. */
  intervalMs: number;
  warnAfterMs: number;
  criticalAfterMs: number;
  schedulerThresholdMs: number;
}
