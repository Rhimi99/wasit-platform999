import { createHash, randomUUID } from 'node:crypto';
import { sendWithDeadline } from './providers.js';
import { emptyDeliveryState, type DeliveryStore } from './store.js';
import type {
  AlertMessage,
  DeliveryConfig,
  DeliveryRecord,
  DeliveryState,
  DeliveryTransition,
  EscalationLevel,
  EscalationPolicy,
  FailureKind,
  ProviderResult,
} from './types.js';
import type { WatchdogSnapshot } from '../watchdog.js';

/**
 * Alert Delivery Engine (AD-P2-06).
 *
 * It consumes watchdog incidents and owns *delivery* only. Incident state stays
 * with the watchdog: a failed notification never closes, downgrades or hides an
 * incident, and a successful one never claims a recovery.
 *
 * Guarantee: at-least-once. A crash between the send and the state write causes
 * a repeat, which is why every message carries a stable `deliveryId` that the
 * receiver must dedupe on. Exactly-once is not claimed and cannot be proven
 * without an atomic outbox on the receiver side.
 */

const DEFAULTS = {
  maxAttemptsPerChannel: 3,
  retryDelaysMs: [30_000, 120_000],
  attemptTimeoutMs: 5_000,
  l2AfterMs: 10 * 60_000,
  l3AfterMs: 30 * 60_000,
};

export interface TickResult {
  processed: number;
  delivered: number;
  retrying: number;
  deadLettered: number;
  switchedToBackup: number;
}

export interface MonitorState {
  lastTickAt: string | null;
  tickAgeMs: number | null;
  ticks: number;
  counts: Record<'pending' | 'delivering' | 'retrying' | 'delivered' | 'deadLetter' | 'cancelled', number>;
  deadLetters: { total: number; unprocessed: number; oldestAgeMs: number | null };
  deliveryFailures: number;
  lastDeliveredAt: string | null;
  escalation: EscalationPolicy;
  storage: { store: string; degraded: boolean; failures: number; lastErrorName: string | null; corruptedOnLoad: boolean };
  /** AD-P2-07: the watchdog cannot be its own supervisor. Not deployed here. */
  supervisor: { required: true; deployed: false; maxTickAgeMs: number };
}

export interface DeliverySnapshot {
  jobs: DeliveryRecord[];
  deadLetters: DeliveryState['deadLetters'];
  monitor: MonitorState;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

export function deliveryIdFor(incidentId: string, transition: DeliveryTransition): string {
  return createHash('sha256').update(`${incidentId}|${transition}`).digest('hex').slice(0, 32);
}

export class DeliveryEngine {
  private readonly state: DeliveryState;
  private readonly clock: () => number;
  private readonly maxAttempts: number;
  private readonly retryDelays: number[];
  private readonly attemptTimeoutMs: number;
  private readonly escalation: EscalationPolicy;
  private readonly storage = { degraded: false, failures: 0, lastErrorName: null as string | null, corruptedOnLoad: false };

  constructor(
    private readonly config: DeliveryConfig,
    private readonly store: DeliveryStore,
  ) {
    const loaded = store.load();
    this.state = loaded.state ?? emptyDeliveryState();
    this.storage.corruptedOnLoad = loaded.corrupted;
    this.clock = config.clock ?? (() => Date.now());
    this.maxAttempts = config.maxAttemptsPerChannel ?? DEFAULTS.maxAttemptsPerChannel;
    this.retryDelays = config.retryDelaysMs ?? DEFAULTS.retryDelaysMs;
    this.attemptTimeoutMs = config.attemptTimeoutMs ?? DEFAULTS.attemptTimeoutMs;
    this.escalation = {
      l2AfterMs: config.escalation?.l2AfterMs ?? DEFAULTS.l2AfterMs,
      l3AfterMs: config.escalation?.l3AfterMs ?? DEFAULTS.l3AfterMs,
    };
    this.recoverInterrupted();
  }

  /** A job caught mid-send by a restart is re-queued, never dropped. */
  private recoverInterrupted(): void {
    for (const job of this.state.jobs) {
      if (job.status === 'DELIVERING') {
        job.status = 'RETRY_PENDING';
        job.nextAttemptAt = this.clock();
        job.updatedAt = iso(this.clock());
      }
    }
  }

  // ------------------------------------------------------------------ sync --

  /**
   * Creates the deliveries implied by the current incident state. Idempotent:
   * a delivery id is derived from (incidentId, transition), so repeated calls
   * and restarts cannot duplicate an alert.
   */
  sync(snapshot: WatchdogSnapshot, nowMs?: number): { created: string[]; cancelled: string[] } {
    const now = nowMs ?? this.clock();
    const created: string[] = [];
    const cancelled: string[] = [];

    for (const incident of snapshot.incidents) {
      const openedMs = Date.parse(incident.openedAt);
      this.ensure(incident, 'OPENED', 'L1', openedMs, created);

      if (incident.status === 'RESOLVED') {
        const resolvedMs = Date.parse(incident.resolvedAt ?? incident.openedAt);
        this.ensure(incident, 'RESOLVED', 'NONE', resolvedMs, created);
        this.cancelEscalations(incident.id, now, cancelled);
        continue;
      }

      if (incident.status === 'ACK' && incident.ackedAt) {
        this.ensure(incident, 'ACKED', 'NONE', Date.parse(incident.ackedAt), created);
      }

      // ACK stops further escalation levels: a human has seen it. The incident
      // itself stays open and is still evaluated until it actually recovers.
      if (!incident.ackedAt) {
        if (now - openedMs >= this.escalation.l2AfterMs) {
          this.ensure(incident, 'ESCALATION_L2', 'L2', openedMs + this.escalation.l2AfterMs, created);
        }
        if (now - openedMs >= this.escalation.l3AfterMs) {
          this.ensure(incident, 'ESCALATION_L3', 'L3', openedMs + this.escalation.l3AfterMs, created);
        }
      }
    }

    if (created.length > 0 || cancelled.length > 0) this.persist(now);
    return { created, cancelled };
  }

  private ensure(
    incident: WatchdogSnapshot['incidents'][number],
    transition: DeliveryTransition,
    level: EscalationLevel,
    scheduledAtMs: number,
    created: string[],
  ): void {
    const deliveryId = deliveryIdFor(incident.id, transition);
    if (this.state.jobs.some((job) => job.deliveryId === deliveryId)) return;
    this.state.jobs.push({
      deliveryId,
      incidentId: incident.id,
      incidentKey: incident.key,
      transition,
      level,
      rule: incident.rule,
      severity: incident.severity,
      scope: incident.scope,
      target: incident.target,
      channel: 'primary',
      status: 'PENDING',
      attemptsOnChannel: 0,
      totalAttempts: 0,
      attempts: [],
      providerId: this.config.primary?.id ?? null,
      openedAt: incident.openedAt,
      createdAt: iso(scheduledAtMs),
      updatedAt: iso(scheduledAtMs),
      nextAttemptAt: scheduledAtMs,
      deliveredAt: null,
      deliveredVia: null,
      deadLetteredAt: null,
      cancelReason: null,
    });
    created.push(deliveryId);
  }

  private cancelEscalations(incidentId: string, now: number, cancelled: string[]): void {
    for (const job of this.state.jobs) {
      if (job.incidentId !== incidentId) continue;
      if (job.transition !== 'ESCALATION_L2' && job.transition !== 'ESCALATION_L3') continue;
      if (job.status !== 'PENDING' && job.status !== 'RETRY_PENDING') continue;
      job.status = 'CANCELLED';
      job.cancelReason = 'incident_resolved';
      job.nextAttemptAt = null;
      job.updatedAt = iso(now);
      cancelled.push(job.deliveryId);
    }
  }

  // ------------------------------------------------------------------ tick --

  async tick(nowMs?: number): Promise<TickResult> {
    const now = nowMs ?? this.clock();
    const result: TickResult = { processed: 0, delivered: 0, retrying: 0, deadLettered: 0, switchedToBackup: 0 };

    const due = this.state.jobs
      .filter(
        (job) =>
          (job.status === 'PENDING' || job.status === 'RETRY_PENDING') &&
          job.nextAttemptAt !== null &&
          job.nextAttemptAt <= now,
      )
      .sort((a, b) => (a.nextAttemptAt ?? 0) - (b.nextAttemptAt ?? 0));

    for (const job of due) {
      const outcome = await this.attempt(job, now);
      result.processed += 1;
      if (outcome === 'delivered') result.delivered += 1;
      else if (outcome === 'retrying') result.retrying += 1;
      else if (outcome === 'backup') result.switchedToBackup += 1;
      else result.deadLettered += 1;
      this.persist(now);
    }

    this.state.ticks += 1;
    this.state.lastTickAt = now;
    this.persist(now);
    return result;
  }

  private async attempt(job: DeliveryRecord, now: number): Promise<'delivered' | 'retrying' | 'backup' | 'dead'> {
    const provider = job.channel === 'primary' ? this.config.primary : this.config.backup;
    job.status = 'DELIVERING';
    job.updatedAt = iso(now);

    if (!provider) {
      job.attempts.push({ attempt: job.attemptsOnChannel, at: iso(now), result: 'provider_unconfigured' });
      return this.exhaustChannel(job, now, 'provider_unconfigured', undefined);
    }

    job.providerId = provider.id;
    job.attemptsOnChannel += 1;
    job.totalAttempts += 1;

    const result = await sendWithDeadline(provider, this.message(job), this.attemptTimeoutMs);
    job.attempts.push({
      attempt: job.attemptsOnChannel,
      at: iso(now),
      result: result.ok ? 'delivered' : result.kind,
      ...(result.ok ? { httpStatus: result.status } : { httpStatus: result.status, errorName: result.errorName }),
    });
    job.updatedAt = iso(now);

    if (result.ok) {
      job.status = 'DELIVERED';
      job.deliveredAt = iso(now);
      job.deliveredVia = job.channel;
      job.nextAttemptAt = null;
      return 'delivered';
    }

    if (job.attemptsOnChannel < this.maxAttempts) {
      job.status = 'RETRY_PENDING';
      job.nextAttemptAt = now + (this.retryDelays[job.attemptsOnChannel - 1] ?? this.retryDelays[this.retryDelays.length - 1] ?? 60_000);
      return 'retrying';
    }

    return this.exhaustChannel(job, now, result.kind, result.status);
  }

  /**
   * Three attempts on one channel are the ceiling (AD-P2-06). The path goes to
   * the dead-letter log and, for the primary path, the backup channel takes over
   * with its own budget of three. There is no further fallback, so no loop.
   */
  private exhaustChannel(
    job: DeliveryRecord,
    now: number,
    kind: FailureKind,
    httpStatus: number | undefined,
  ): 'backup' | 'dead' {
    const lastAttemptAt = job.attempts[job.attempts.length - 1]?.at ?? iso(now);
    this.state.deadLetters.push({
      deadLetterId: randomUUID(),
      incidentId: job.incidentId,
      deliveryId: job.deliveryId,
      providerId: job.providerId,
      channel: job.channel,
      attempts: job.attemptsOnChannel,
      lastErrorClass: kind,
      ...(httpStatus !== undefined ? { lastHttpStatus: httpStatus } : {}),
      lastAttemptAt,
      deadLetteredAt: iso(now),
      processingStatus: 'UNPROCESSED',
    });

    if (job.channel === 'primary' && this.config.backup) {
      job.channel = 'backup';
      job.attemptsOnChannel = 0;
      job.status = 'RETRY_PENDING';
      job.nextAttemptAt = now;
      job.providerId = this.config.backup.id;
      job.updatedAt = iso(now);
      return 'backup';
    }

    job.status = 'DEAD_LETTER';
    job.deadLetteredAt = iso(now);
    job.nextAttemptAt = null;
    job.updatedAt = iso(now);
    this.state.deliveryFailures += 1;
    return 'dead';
  }

  private message(job: DeliveryRecord): AlertMessage {
    return {
      deliveryId: job.deliveryId,
      incidentId: job.incidentId,
      incidentKey: job.incidentKey,
      rule: job.rule,
      severity: job.severity,
      scope: job.scope,
      target: job.target,
      transition: job.transition,
      level: job.level,
      channel: job.channel,
      attempt: job.attemptsOnChannel,
      openedAt: job.openedAt,
      at: iso(this.clock()),
      idempotencyKey: job.deliveryId,
    };
  }

  // -------------------------------------------------------------- reporting --

  monitorState(nowMs?: number): MonitorState {
    const now = nowMs ?? this.clock();
    const counts = { pending: 0, delivering: 0, retrying: 0, delivered: 0, deadLetter: 0, cancelled: 0 };
    for (const job of this.state.jobs) {
      if (job.status === 'PENDING') counts.pending += 1;
      else if (job.status === 'DELIVERING') counts.delivering += 1;
      else if (job.status === 'RETRY_PENDING') counts.retrying += 1;
      else if (job.status === 'DELIVERED') counts.delivered += 1;
      else if (job.status === 'DEAD_LETTER') counts.deadLetter += 1;
      else counts.cancelled += 1;
    }

    const unprocessed = this.state.deadLetters.filter((d) => d.processingStatus === 'UNPROCESSED');
    const oldest = unprocessed
      .map((d) => Date.parse(d.deadLetteredAt))
      .reduce<number | null>((min, at) => (min === null || at < min ? at : min), null);

    const delivered = this.state.jobs
      .filter((job) => job.deliveredAt !== null)
      .map((job) => Date.parse(job.deliveredAt!))
      .reduce<number | null>((max, at) => (max === null || at > max ? at : max), null);

    return {
      lastTickAt: this.state.lastTickAt === null ? null : iso(this.state.lastTickAt),
      tickAgeMs: this.state.lastTickAt === null ? null : now - this.state.lastTickAt,
      ticks: this.state.ticks,
      counts,
      deadLetters: {
        total: this.state.deadLetters.length,
        unprocessed: unprocessed.length,
        oldestAgeMs: oldest === null ? null : now - oldest,
      },
      deliveryFailures: this.state.deliveryFailures,
      lastDeliveredAt: delivered === null ? null : iso(delivered),
      escalation: { ...this.escalation },
      storage: {
        store: this.store.describe(),
        degraded: this.storage.degraded,
        failures: this.storage.failures,
        lastErrorName: this.storage.lastErrorName,
        corruptedOnLoad: this.storage.corruptedOnLoad,
      },
      supervisor: { required: true, deployed: false, maxTickAgeMs: this.maxAttempts * 60_000 },
    };
  }

  /**
   * AD-P2-07: a stalled delivery loop and a growing dead-letter backlog are the
   * two signals the independent supervisor must see. This only reports; it does
   * not claim that a supervisor exists.
   */
  needsAttention(nowMs?: number): { stalled: boolean; backlog: boolean } {
    const monitor = this.monitorState(nowMs);
    const stalled = monitor.tickAgeMs === null || monitor.tickAgeMs > monitor.supervisor.maxTickAgeMs;
    return { stalled, backlog: monitor.deadLetters.unprocessed > 0 };
  }

  deadLetters(): DeliveryState['deadLetters'] {
    return this.state.deadLetters;
  }

  snapshot(nowMs?: number): DeliverySnapshot {
    return {
      jobs: this.state.jobs,
      deadLetters: this.state.deadLetters,
      monitor: this.monitorState(nowMs),
    };
  }

  // ---------------------------------------------------------------- storage --

  private persist(now: number): void {
    this.state.persistedAt = iso(now);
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
