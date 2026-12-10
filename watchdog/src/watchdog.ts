import { MAX_BODY_BYTES, checkTimestamp, parseHeartbeat, verifySignature } from './contract.js';
import { evaluateFleet, evaluateScheduler, instanceHealth, thresholdsFor } from './fleet.js';
import { IncidentBook } from './incidents.js';
import { emptyState, type StateStore } from './store.js';
import type {
  EvaluationReport,
  Finding,
  Incident,
  IngestResult,
  InstanceState,
  RejectReason,
  Thresholds,
  WatchdogState,
} from './types.js';

/**
 * The watchdog itself: ingest, evaluate, book-keep.
 *
 * Independence is structural, not a matter of discipline:
 * - no import from the application package,
 * - no outbound call of any kind (delivery is P2-3),
 * - no credential for WASIT,
 * - the only input is a signed heartbeat, and every field is re-validated.
 */

export interface WatchdogConfig {
  env: string;
  /** Explicit, operator-owned manifest. Never inferred from received beats. */
  expectedInstances: string[];
  schedulerOwner?: string | null;
  intervalMs?: number;
  warnAfterMs?: number;
  criticalAfterMs?: number;
  schedulerThresholdMs?: number;
  /** keyId -> HMAC secret. Synthetic values in tests; never committed for real. */
  keys: Record<string, string>;
  /** Optional pinning: instanceId -> the only keyId allowed to speak for it. */
  instanceKeys?: Record<string, string>;
  duplicateWindowMs?: number;
  resolveAfterHealthyEvaluations?: number;
  maxRequestsPerMinute?: number;
  maxBodyBytes?: number;
  clock?: () => number;
}

export interface WatchdogSnapshot {
  env: string;
  expectedInstances: string[];
  schedulerOwner: string | null;
  instances: Array<{
    instanceId: string;
    health: string;
    ageMs: number | null;
    lastBeatAt: string | null;
    seq: number;
    generation: string;
    version: string;
    schedulerEnabled: boolean;
    schedulerAgeMs: number | null;
    dbUp: boolean;
  }>;
  fleet: { status: string; healthy: string[]; silent: string[] };
  scheduler: { health: string; ageMs: number | null; thresholdMs: number };
  incidents: Incident[];
  storage: { store: string; degraded: boolean; failures: number; lastErrorName: string | null; corruptedOnLoad: boolean };
  lastEvaluationAt: string | null;
  evaluations: number;
}

export class Watchdog {
  readonly state: WatchdogState;
  private readonly book: IncidentBook;
  private readonly thresholds: Thresholds;
  private readonly clock: () => number;
  private readonly rate = new Map<string, number[]>();
  private readonly storage: { degraded: boolean; failures: number; lastErrorName: string | null; corruptedOnLoad: boolean };

  constructor(
    private readonly config: WatchdogConfig,
    private readonly store: StateStore,
  ) {
    const loaded = store.load();
    this.state = loaded.state ?? emptyState(config.env);
    this.state.env = config.env;
    this.storage = { degraded: false, failures: 0, lastErrorName: null, corruptedOnLoad: loaded.corrupted };
    this.book = new IncidentBook(
      this.state.incidents,
      config.env,
      config.resolveAfterHealthyEvaluations ?? 2,
    );
    this.clock = config.clock ?? (() => Date.now());
    const base = thresholdsFor(config.intervalMs ?? 30_000);
    this.thresholds = {
      ...base,
      warnAfterMs: config.warnAfterMs ?? base.warnAfterMs,
      criticalAfterMs: config.criticalAfterMs ?? base.criticalAfterMs,
      schedulerThresholdMs: config.schedulerThresholdMs ?? base.schedulerThresholdMs,
    };
  }

  // ---------------------------------------------------------------- ingest --

  ingest(input: { headers: Record<string, string | undefined>; body: string; nowMs?: number }): IngestResult {
    const now = input.nowMs ?? this.clock();
    const parsed = parseHeartbeat(input.body, this.config.maxBodyBytes ?? MAX_BODY_BYTES);
    if (!parsed.ok) return this.reject(parsed.reason, undefined, now);
    const beat = parsed.envelope;

    if (beat.env !== this.config.env) return this.reject('env_mismatch', undefined, now);

    if (!this.allow(beat.instanceId, now)) {
      return { status: 429, body: { ok: false, reason: 'rate_limited', retryAfterSeconds: 60 } };
    }

    const keyId = input.headers['x-wasit-key-id'] ?? '';
    const secret = this.config.keys[keyId];
    // An unknown key id is indistinguishable from a bad signature on purpose.
    if (!secret) return this.reject('bad_signature', beat.instanceId, now);

    const pinned = this.config.instanceKeys?.[beat.instanceId];
    if (pinned && pinned !== keyId) return this.reject('wrong_key_for_instance', beat.instanceId, now);

    const timestamp = input.headers['x-wasit-timestamp'];
    if (!verifySignature(secret, timestamp ?? '', input.body, input.headers['x-wasit-signature'])) {
      return this.reject('bad_signature', beat.instanceId, now);
    }
    const clock = checkTimestamp(timestamp, now);
    if (!clock.ok) return this.reject(clock.reason, beat.instanceId, now);

    if (!this.config.expectedInstances.includes(beat.instanceId)) {
      this.recordDrift(beat.instanceId, now);
      this.persist(now);
      return this.reject('unknown_instance', beat.instanceId, now);
    }

    const previous = this.state.instances[beat.instanceId];
    if (previous) {
      const rejection = this.checkSequence(previous, beat.generation, beat.startedAt, beat.seq, now);
      if (rejection) {
        if (rejection === 'duplicate_instance') {
          previous.staleHits += 1;
          previous.lastStaleAt = now;
        }
        this.persist(now);
        return this.reject(rejection, beat.instanceId, now);
      }
    }

    this.state.instances[beat.instanceId] = {
      instanceId: beat.instanceId,
      generation: beat.generation,
      startedAt: beat.startedAt,
      lastSeq: beat.seq,
      lastBeatAt: now,
      lastSentAt: beat.sentAt,
      version: beat.version,
      env: beat.env,
      schedulerEnabled: beat.schedulerEnabled,
      alertLoopAgeMs: beat.alertLoopAgeMs,
      dbUp: beat.dbUp,
      generations: { ...(previous?.generations ?? {}), [beat.generation]: now },
      invalidCount: previous?.invalidCount ?? 0,
      lastInvalidAt: previous?.lastInvalidAt ?? null,
      staleHits: previous?.staleHits ?? 0,
      lastStaleAt: previous?.lastStaleAt ?? null,
    };
    this.persist(now);
    return { status: 202, body: { ok: true } };
  }

  private checkSequence(
    previous: InstanceState,
    generation: string,
    startedAt: string,
    seq: number,
    now: number,
  ): RejectReason | null {
    if (generation === previous.generation) {
      // A generation is one process start; the same id cannot have two starts.
      if (startedAt !== previous.startedAt) return 'invalid_generation';
      return seq <= previous.lastSeq ? 'replay' : null;
    }

    const duplicateWindow = this.config.duplicateWindowMs ?? this.thresholds.intervalMs * 2;
    const seenAt = previous.generations[generation];
    if (seenAt !== undefined && now - seenAt <= duplicateWindow) {
      // A superseded generation is still speaking: two live processes share an id.
      return 'duplicate_instance';
    }
    if (Date.parse(startedAt) <= Date.parse(previous.startedAt)) {
      // A different generation with an older (or equal) start is not a restart.
      return 'invalid_generation';
    }
    return null;
  }

  private allow(instanceId: string, now: number): boolean {
    const limit = this.config.maxRequestsPerMinute ?? 20;
    const windowStart = now - 60_000;
    const hits = (this.rate.get(instanceId) ?? []).filter((at) => at > windowStart);
    if (hits.length >= limit) {
      this.rate.set(instanceId, hits);
      return false;
    }
    hits.push(now);
    this.rate.set(instanceId, hits);
    return true;
  }

  private reject(reason: RejectReason, instanceId: string | undefined, now: number): IngestResult {
    if (instanceId && this.state.instances[instanceId]) {
      const state = this.state.instances[instanceId]!;
      state.invalidCount += 1;
      state.lastInvalidAt = now;
    }
    const status: IngestResult['status'] =
      reason === 'too_large'
        ? 413
        : reason === 'malformed' || reason === 'env_mismatch'
          ? 400
          : reason === 'unknown_instance' || reason === 'wrong_key_for_instance'
            ? 403
            : reason === 'replay' || reason === 'invalid_generation' || reason === 'duplicate_instance'
              ? 409
              : 401;
    return { status, body: { ok: false, reason } };
  }

  private recordDrift(instanceId: string, now: number): void {
    const existing = this.state.drift[instanceId];
    this.state.drift[instanceId] = existing
      ? { ...existing, lastSeenAt: now, attempts: existing.attempts + 1 }
      : { instanceId, firstSeenAt: now, lastSeenAt: now, attempts: 1 };
  }

  // -------------------------------------------------------------- evaluate --

  evaluate(nowMs?: number): EvaluationReport {
    const now = nowMs ?? this.clock();
    const nowIso = new Date(now).toISOString();
    const fleet = evaluateFleet(this.config.expectedInstances, this.state.instances, now, this.thresholds);
    const scheduler = evaluateScheduler(
      this.config.schedulerOwner ?? null,
      this.state.instances,
      now,
      this.thresholds,
    );

    const findings: Finding[] = [];

    if (fleet.status === 'UNCONFIGURED') {
      findings.push({
        rule: 'fleet_unconfigured',
        severity: 'WARNING',
        scope: 'FLEET',
        target: 'fleet',
        evidence: { expectedInstances: 0 },
      });
    }
    if (fleet.status === 'CRITICAL') {
      findings.push({
        rule: 'fleet_down',
        severity: 'CRITICAL',
        scope: 'FLEET',
        target: 'fleet',
        evidence: { silent: fleet.silent, expected: this.config.expectedInstances },
      });
    }
    for (const id of fleet.silent) {
      findings.push({
        rule: 'instance_silent',
        severity: 'WARNING',
        scope: 'INSTANCE',
        target: id,
        evidence: { health: fleet.instances[id]?.health, ageMs: fleet.instances[id]?.ageMs },
      });
    }

    if (scheduler.health === 'STALLED') {
      findings.push({
        rule: 'scheduler_stalled',
        severity: 'CRITICAL',
        scope: 'SCHEDULER',
        target: scheduler.owner ?? 'fleet',
        evidence: { ageMs: scheduler.ageMs, thresholdMs: this.thresholds.schedulerThresholdMs },
      });
    } else if (scheduler.health === 'UNKNOWN') {
      findings.push({
        rule: 'scheduler_unknown',
        severity: 'WARNING',
        scope: 'SCHEDULER',
        target: scheduler.owner ?? 'fleet',
        evidence: { reason: 'no reliable evidence of a successful pass' },
      });
    }

    for (const drift of Object.values(this.state.drift)) {
      if (now - drift.lastSeenAt <= this.thresholds.criticalAfterMs) {
        findings.push({
          rule: 'configuration_drift',
          severity: 'WARNING',
          scope: 'INSTANCE',
          target: drift.instanceId,
          evidence: { attempts: drift.attempts },
        });
      }
    }

    for (const state of Object.values(this.state.instances)) {
      if (state.staleHits >= 2 && state.lastStaleAt !== null && now - state.lastStaleAt <= this.thresholds.criticalAfterMs) {
        findings.push({
          rule: 'duplicate_instance',
          severity: 'CRITICAL',
          scope: 'INSTANCE',
          target: state.instanceId,
          evidence: { staleHits: state.staleHits, lastStaleAt: new Date(state.lastStaleAt).toISOString() },
        });
      }
      if (state.invalidCount >= 3 && state.lastInvalidAt !== null && now - state.lastInvalidAt <= this.thresholds.warnAfterMs) {
        findings.push({
          rule: 'invalid_heartbeat',
          severity: 'WARNING',
          scope: 'INSTANCE',
          target: state.instanceId,
          evidence: { invalidCount: state.invalidCount },
        });
      }
    }

    const { opened, resolved } = this.book.reconcile(findings, nowIso);
    this.state.lastEvaluationAt = now;
    this.state.evaluations += 1;
    this.persist(now);

    return {
      at: nowIso,
      fleet: {
        status: fleet.status,
        expected: this.config.expectedInstances,
        healthy: fleet.healthy,
        silent: fleet.silent,
        instances: fleet.instances,
      },
      scheduler: {
        owner: scheduler.owner,
        health: scheduler.health,
        ageMs: scheduler.ageMs,
        thresholdMs: this.thresholds.schedulerThresholdMs,
      },
      drift: Object.keys(this.state.drift).filter(
        (id) => now - this.state.drift[id]!.lastSeenAt <= this.thresholds.criticalAfterMs,
      ),
      duplicates: Object.values(this.state.instances)
        .filter((s) => s.staleHits >= 2 && s.lastStaleAt !== null && now - s.lastStaleAt <= this.thresholds.criticalAfterMs)
        .map((s) => s.instanceId),
      invalid: Object.values(this.state.instances)
        .filter((s) => s.invalidCount >= 3 && s.lastInvalidAt !== null && now - s.lastInvalidAt <= this.thresholds.warnAfterMs)
        .map((s) => s.instanceId),
      findings,
      incidents: { opened, resolved },
    };
  }

  // --------------------------------------------------------------- actions --

  ack(incidentId: string, actor: string, nowMs?: number): Incident | null {
    const now = nowMs ?? this.clock();
    const result = this.book.ack(incidentId, actor, new Date(now).toISOString());
    if (result) this.persist(now);
    return result;
  }

  close(incidentId: string, actor: string, nowMs?: number): Incident | null {
    const now = nowMs ?? this.clock();
    const result = this.book.close(incidentId, actor, new Date(now).toISOString());
    if (result) this.persist(now);
    return result;
  }

  snapshot(nowMs?: number): WatchdogSnapshot {
    const now = nowMs ?? this.clock();
    const fleet = evaluateFleet(this.config.expectedInstances, this.state.instances, now, this.thresholds);
    const scheduler = evaluateScheduler(
      this.config.schedulerOwner ?? null,
      this.state.instances,
      now,
      this.thresholds,
    );
    return {
      env: this.config.env,
      expectedInstances: this.config.expectedInstances,
      schedulerOwner: this.config.schedulerOwner ?? null,
      instances: Object.values(this.state.instances).map((state) => ({
        instanceId: state.instanceId,
        health: instanceHealth(state, now, this.thresholds),
        ageMs: now - state.lastBeatAt,
        lastBeatAt: new Date(state.lastBeatAt).toISOString(),
        seq: state.lastSeq,
        generation: state.generation,
        version: state.version,
        schedulerEnabled: state.schedulerEnabled,
        schedulerAgeMs: state.alertLoopAgeMs === null ? null : state.alertLoopAgeMs + (now - state.lastBeatAt),
        dbUp: state.dbUp,
      })),
      fleet: { status: fleet.status, healthy: fleet.healthy, silent: fleet.silent },
      scheduler: {
        health: scheduler.health,
        ageMs: scheduler.ageMs,
        thresholdMs: this.thresholds.schedulerThresholdMs,
      },
      incidents: this.book.list(),
      storage: {
        store: this.store.describe(),
        degraded: this.storage.degraded,
        failures: this.storage.failures,
        lastErrorName: this.storage.lastErrorName,
        corruptedOnLoad: this.storage.corruptedOnLoad,
      },
      lastEvaluationAt: this.state.lastEvaluationAt === null ? null : new Date(this.state.lastEvaluationAt).toISOString(),
      evaluations: this.state.evaluations,
    };
  }

  // --------------------------------------------------------------- storage --

  /**
   * Never throws. A failed write degrades durability, not monitoring: the
   * in-memory state stays authoritative for this process and the failure is
   * reported in `snapshot().storage`.
   */
  private persist(now: number): void {
    this.state.persistedAt = new Date(now).toISOString();
    try {
      this.store.save(this.state);
      this.storage.degraded = false;
    } catch (err) {
      this.storage.degraded = true;
      this.storage.failures += 1;
      this.storage.lastErrorName = (err as Error).name;
    }
  }
}
