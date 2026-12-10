import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../env';
import { ALERT_LOOP_HEARTBEAT, heartbeatSnapshot } from './heartbeat';
import { logger } from './logger';
import { metrics } from './metrics';

/**
 * Outbound liveness signal for the external watchdog (P2-1).
 *
 * This module only ever *sends*. It holds no WASIT credential, exposes no route,
 * and never reads a response for anything but a status code — the monitor cannot
 * influence the platform through it. Everything here is best-effort: a failing
 * or unreachable monitor must never delay, block or crash a business request.
 */

export const EXTERNAL_HEARTBEAT_VERSION = 1;
/** Clock skew accepted on both sides of "now" (AD-P2-03). */
export const HEARTBEAT_MAX_SKEW_MS = 5 * 60_000;
export const INSTANCE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const MIN_HEARTBEAT_SECRET_LENGTH = 32;

export interface ExternalHeartbeatConfig {
  url: string;
  secret: string;
  keyId: string;
  instanceId: string;
  intervalMs: number;
  timeoutMs: number;
  env: string;
  version: string;
  schedulerEnabled: boolean;
}

export type ConfigDisabledReason =
  | 'not_configured'
  | 'incomplete_configuration'
  | 'insecure_url'
  | 'missing_instance_id'
  | 'invalid_instance_id'
  | 'weak_secret';

export type ConfigResolution =
  | { enabled: true; config: ExternalHeartbeatConfig }
  | { enabled: false; reason: ConfigDisabledReason; missing?: string[] };

export interface ExternalHeartbeatSource {
  url?: string;
  secret?: string;
  keyId?: string;
  instanceId?: string;
  intervalSeconds?: number | string;
  timeoutMs?: number | string;
  env: string;
  version?: string;
  schedulerEnabled?: boolean;
}

/**
 * Validates configuration without touching the network.
 *
 * Deliberately strict: a partially configured emitter is *off*, never running
 * with an invented identity or an empty key. `instanceId` has no default —
 * a shared fallback would make two replicas indistinguishable (AD-P2-02).
 */
export function resolveExternalHeartbeatConfig(source: ExternalHeartbeatSource): ConfigResolution {
  const url = (source.url ?? '').trim();
  const secret = (source.secret ?? '').trim();
  const instanceId = (source.instanceId ?? '').trim();
  const keyId = (source.keyId ?? '').trim() || 'k1';

  if (!url && !secret && !instanceId) {
    return { enabled: false, reason: 'not_configured' };
  }

  const missing: string[] = [];
  if (!url) missing.push('EXTERNAL_HEARTBEAT_URL');
  if (!secret) missing.push('EXTERNAL_HEARTBEAT_SECRET');
  if (!instanceId) missing.push('INSTANCE_ID');
  if (missing.length > 0) {
    return {
      enabled: false,
      reason: instanceId ? 'incomplete_configuration' : 'missing_instance_id',
      missing,
    };
  }

  if (!url.startsWith('https://')) {
    return { enabled: false, reason: 'insecure_url' };
  }
  if (!INSTANCE_ID_PATTERN.test(instanceId)) {
    return { enabled: false, reason: 'invalid_instance_id' };
  }
  if (secret.length < MIN_HEARTBEAT_SECRET_LENGTH) {
    return { enabled: false, reason: 'weak_secret' };
  }

  const intervalSeconds = Number(source.intervalSeconds ?? 30);
  const timeoutMs = Number(source.timeoutMs ?? 3000);

  return {
    enabled: true,
    config: {
      url,
      secret,
      keyId,
      instanceId,
      intervalMs: (Number.isFinite(intervalSeconds) && intervalSeconds > 0 ? intervalSeconds : 30) * 1000,
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 3000,
      env: source.env,
      version: source.version ?? '0.1.0',
      schedulerEnabled: source.schedulerEnabled ?? false,
    },
  };
}

export interface HeartbeatPayload {
  v: number;
  env: string;
  instanceId: string;
  seq: number;
  generation: string;
  sentAt: string;
  startedAt: string;
  version: string;
  role: 'api';
  schedulerEnabled: boolean;
  /** Age of the last successful alert pass, or null when the scheduler is off. */
  alertLoopAgeMs: number | null;
  dbUp: boolean;
}

/** HMAC-SHA256 over `${timestamp}.${rawBody}` (AD-P2-03 §2.2). */
export function signHeartbeat(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export interface EmitterDependencies {
  fetchImpl?: typeof fetch;
  now?: () => number;
  ping?: () => Promise<boolean>;
  snapshot?: (nowMs: number) => { ageMs: number };
  generation?: string;
}

export type SendResult =
  | { ok: true; status: number; seq: number }
  | { ok: false; reason: 'timeout' | 'network' | 'http_error' | 'duplicate_instance' | 'in_flight' | 'stopped'; status?: number; seq: number };

const activeInstanceIds = new Set<string>();

export class ExternalHeartbeatEmitter {
  private readonly deps: Required<Omit<EmitterDependencies, 'generation'>> & { generation: string };
  private readonly startedAt: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight = false;
  private seq = 0;
  private lastAttemptAt: string | null = null;
  private lastSuccessAt: string | null = null;
  private lastResult: string = 'never';
  private consecutiveFailures = 0;
  private stopped = false;

  constructor(
    private readonly config: ExternalHeartbeatConfig,
    deps: EmitterDependencies = {},
  ) {
    this.deps = {
      fetchImpl: deps.fetchImpl ?? fetch,
      now: deps.now ?? (() => Date.now()),
      ping: deps.ping ?? (async () => true),
      snapshot: deps.snapshot ?? ((nowMs: number) => heartbeatSnapshot(ALERT_LOOP_HEARTBEAT, nowMs)),
      generation: deps.generation ?? randomBytes(4).toString('hex'),
    };
    this.startedAt = new Date(this.deps.now()).toISOString();
  }

  start(): { started: boolean; reason?: string } {
    if (this.timer) return { started: true };
    if (activeInstanceIds.has(this.config.instanceId)) {
      logger.error('external heartbeat: instance id already active in this process', {
        instanceId: this.config.instanceId,
      });
      return { started: false, reason: 'duplicate_instance_in_process' };
    }
    activeInstanceIds.add(this.config.instanceId);
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.sendOnce();
    }, this.config.intervalMs);
    this.timer.unref();
    void this.sendOnce();
    return { started: true };
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    activeInstanceIds.delete(this.config.instanceId);
  }

  status(): {
    enabled: boolean;
    instanceId: string;
    seq: number;
    lastAttemptAt: string | null;
    lastSuccessAt: string | null;
    lastResult: string;
    consecutiveFailures: number;
  } {
    return {
      enabled: !this.stopped,
      instanceId: this.config.instanceId,
      seq: this.seq,
      lastAttemptAt: this.lastAttemptAt,
      lastSuccessAt: this.lastSuccessAt,
      lastResult: this.lastResult,
      consecutiveFailures: this.consecutiveFailures,
    };
  }

  /**
   * One attempt. Never throws: a failure is a counted, logged result. The next
   * tick is the only retry — no unbounded loop, no queue.
   */
  async sendOnce(): Promise<SendResult> {
    if (this.stopped) return { ok: false, reason: 'stopped', seq: this.seq };
    if (this.inFlight) return { ok: false, reason: 'in_flight', seq: this.seq };
    this.inFlight = true;
    const seq = ++this.seq;
    this.lastAttemptAt = new Date(this.deps.now()).toISOString();

    try {
      const nowMs = this.deps.now();
      const dbUp = await this.safePing();
      const payload: HeartbeatPayload = {
        v: EXTERNAL_HEARTBEAT_VERSION,
        env: this.config.env,
        instanceId: this.config.instanceId,
        seq,
        generation: this.deps.generation,
        sentAt: new Date(nowMs).toISOString(),
        startedAt: this.startedAt,
        version: this.config.version,
        role: 'api',
        schedulerEnabled: this.config.schedulerEnabled,
        alertLoopAgeMs: this.config.schedulerEnabled ? this.deps.snapshot(nowMs).ageMs : null,
        dbUp,
      };
      const body = JSON.stringify(payload);
      const timestamp = String(Math.floor(nowMs / 1000));
      const signature = signHeartbeat(this.config.secret, timestamp, body);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
      let status: number;
      try {
        const response = await this.deps.fetchImpl(this.config.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-wasit-signature': `v1=${signature}`,
            'x-wasit-timestamp': timestamp,
            'x-wasit-key-id': this.config.keyId,
          },
          body,
          signal: controller.signal,
        });
        status = response.status;
      } finally {
        clearTimeout(timer);
      }

      if (status === 409) {
        this.record('duplicate_instance', seq);
        logger.error('external heartbeat: monitor reports a duplicate instance id', {
          instanceId: this.config.instanceId,
        });
        this.stop();
        return { ok: false, reason: 'duplicate_instance', status, seq };
      }
      if (status < 200 || status >= 300) {
        this.record('http_error', seq, status);
        return { ok: false, reason: 'http_error', status, seq };
      }

      this.lastSuccessAt = this.lastAttemptAt;
      this.record('sent', seq, status);
      return { ok: true, status, seq };
    } catch (err) {
      const reason = (err as Error).name === 'AbortError' ? 'timeout' : 'network';
      this.record(reason, seq);
      // Only the error class is logged: messages can embed the endpoint URL.
      logger.warn('external heartbeat: send failed', {
        instanceId: this.config.instanceId,
        reason,
        errorName: (err as Error).name,
      });
      return { ok: false, reason, seq };
    } finally {
      this.inFlight = false;
    }
  }

  private async safePing(): Promise<boolean> {
    try {
      return await this.deps.ping();
    } catch {
      return false;
    }
  }

  private record(result: string, seq: number, status?: number): void {
    this.lastResult = result;
    if (result === 'sent') {
      this.consecutiveFailures = 0;
      metrics.incCounter('wasit_external_heartbeat_total', { result });
      metrics.setGauge('wasit_external_heartbeat_last_success_seconds', Math.floor(this.deps.now() / 1000));
    } else {
      this.consecutiveFailures += 1;
      metrics.incCounter('wasit_external_heartbeat_total', { result });
    }
    metrics.setGauge('wasit_external_heartbeat_seq', seq);
    if (status !== undefined) {
      metrics.setGauge('wasit_external_heartbeat_last_status', status);
    }
  }
}

// ---------------------------------------------------------------------------
// Ingest contract (implemented by the external watchdog in P2-2, used here to
// prove that a correctly signed envelope is accepted and everything else is
// rejected — including a valid signature with an unusable timestamp or seq).
// ---------------------------------------------------------------------------

export type VerifyFailureReason =
  | 'malformed'
  | 'bad_signature'
  | 'timestamp_expired'
  | 'timestamp_future'
  | 'replay';

export type VerifyResult =
  | { ok: true; instanceId: string; seq: number; env: string }
  | { ok: false; reason: VerifyFailureReason };

export interface VerifyInput {
  secret: string;
  timestamp: string;
  signature: string;
  body: string;
  nowMs: number;
  /** Highest sequence already accepted for this instance. */
  lastSeq?: number | null;
  windowMs?: number;
}

export function verifyHeartbeatEnvelope(input: VerifyInput): VerifyResult {
  const windowMs = input.windowMs ?? HEARTBEAT_MAX_SKEW_MS;

  let parsed: Partial<HeartbeatPayload>;
  try {
    parsed = JSON.parse(input.body) as Partial<HeartbeatPayload>;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (
    typeof parsed.instanceId !== 'string' ||
    typeof parsed.seq !== 'number' ||
    typeof parsed.env !== 'string'
  ) {
    return { ok: false, reason: 'malformed' };
  }

  const provided = input.signature.startsWith('v1=') ? input.signature.slice(3) : input.signature;
  const expected = signHeartbeat(input.secret, input.timestamp, input.body);
  const a = Buffer.from(provided, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'bad_signature' };
  }

  const tsMs = Number(input.timestamp) * 1000;
  if (!Number.isFinite(tsMs)) return { ok: false, reason: 'malformed' };
  if (input.nowMs - tsMs > windowMs) return { ok: false, reason: 'timestamp_expired' };
  if (tsMs - input.nowMs > windowMs) return { ok: false, reason: 'timestamp_future' };

  const lastSeq = input.lastSeq ?? 0;
  if (parsed.seq <= lastSeq) return { ok: false, reason: 'replay' };

  return { ok: true, instanceId: parsed.instanceId, seq: parsed.seq, env: parsed.env };
}

// ---------------------------------------------------------------------------
// Process wiring
// ---------------------------------------------------------------------------

let active: ExternalHeartbeatEmitter | null = null;

/**
 * Starts the emitter from the environment. Never throws and never blocks boot:
 * an unusable configuration leaves the platform running exactly as before.
 */
export function startExternalHeartbeatFromEnv(): ExternalHeartbeatEmitter | null {
  try {
    const resolved = resolveExternalHeartbeatConfig({
      url: env.EXTERNAL_HEARTBEAT_URL,
      secret: env.EXTERNAL_HEARTBEAT_SECRET,
      keyId: env.EXTERNAL_HEARTBEAT_KEY_ID,
      instanceId: env.INSTANCE_ID,
      intervalSeconds: env.EXTERNAL_HEARTBEAT_INTERVAL_SECONDS,
      timeoutMs: env.EXTERNAL_HEARTBEAT_TIMEOUT_MS,
      env: env.NODE_ENV,
      version: '0.1.0',
      schedulerEnabled: env.SCHEDULER_ENABLED,
    });
    if (!resolved.enabled) {
      if (resolved.reason !== 'not_configured') {
        logger.warn('external heartbeat: disabled', {
          reason: resolved.reason,
          missing: resolved.missing ?? [],
        });
      }
      return null;
    }
    if (active) return active;
    const emitter = new ExternalHeartbeatEmitter(resolved.config);
    const started = emitter.start();
    if (!started.started) return null;
    active = emitter;
    logger.info('external heartbeat: started', { instanceId: resolved.config.instanceId });
    return emitter;
  } catch (err) {
    logger.error('external heartbeat: failed to start', { errorName: (err as Error).name });
    return null;
  }
}

export function stopExternalHeartbeat(): void {
  active?.stop();
  active = null;
}

export function externalHeartbeatStatus(): {
  enabled: boolean;
  instanceId: string | null;
  lastResult: string | null;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
} {
  if (!active) {
    return {
      enabled: false,
      instanceId: null,
      lastResult: null,
      lastSuccessAt: null,
      consecutiveFailures: 0,
    };
  }
  const status = active.status();
  return {
    enabled: status.enabled,
    instanceId: status.instanceId,
    lastResult: status.lastResult,
    lastSuccessAt: status.lastSuccessAt,
    consecutiveFailures: status.consecutiveFailures,
  };
}
