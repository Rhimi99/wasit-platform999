import { createHmac, timingSafeEqual } from 'node:crypto';
import type { HeartbeatEnvelope, RejectReason } from './types.js';

/**
 * Ingest contract for P2-1 envelopes, implemented independently of the
 * application code. The algorithm is fixed by AD-P2-03:
 *
 *   signature = HMAC-SHA256(secret, `${timestamp}.${rawBody}`)
 *   headers   = x-wasit-signature: v1=<hex>, x-wasit-timestamp: <unix s>, x-wasit-key-id
 *
 * The signature covers the raw body, so any change to any field invalidates it.
 */

export const HEARTBEAT_MAX_SKEW_MS = 5 * 60_000;
export const INSTANCE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const GENERATION_PATTERN = /^[0-9a-f]{8,32}$/;
export const MAX_BODY_BYTES = 2048;
export const MAX_SEQ = Number.MAX_SAFE_INTEGER;

export function signHeartbeat(secret: string, timestamp: string, rawBody: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export type Parsed = { ok: true; envelope: HeartbeatEnvelope } | { ok: false; reason: RejectReason };

export function parseHeartbeat(rawBody: string, maxBytes = MAX_BODY_BYTES): Parsed {
  if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
    return { ok: false, reason: 'too_large' };
  }
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'malformed' };
  }
  const v = value as Record<string, unknown>;

  const instanceId = v.instanceId;
  const generation = v.generation;
  const seq = v.seq;
  const env = v.env;

  if (typeof instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(instanceId)) {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof generation !== 'string' || !GENERATION_PATTERN.test(generation)) {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 1 || seq > MAX_SEQ) {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof env !== 'string' || env.length === 0 || env.length > 32) {
    return { ok: false, reason: 'malformed' };
  }
  if (v.v !== 1) return { ok: false, reason: 'malformed' };
  if (typeof v.schedulerEnabled !== 'boolean') return { ok: false, reason: 'malformed' };
  if (typeof v.dbUp !== 'boolean') return { ok: false, reason: 'malformed' };
  if (v.alertLoopAgeMs !== null && (typeof v.alertLoopAgeMs !== 'number' || !Number.isFinite(v.alertLoopAgeMs) || v.alertLoopAgeMs < 0)) {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof v.sentAt !== 'string' || Number.isNaN(Date.parse(v.sentAt))) {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof v.startedAt !== 'string' || Number.isNaN(Date.parse(v.startedAt))) {
    return { ok: false, reason: 'malformed' };
  }

  // Only known fields are carried forward; anything else in the body is dropped.
  return {
    ok: true,
    envelope: {
      v: 1,
      env,
      instanceId,
      seq,
      generation,
      sentAt: v.sentAt,
      startedAt: v.startedAt,
      version: typeof v.version === 'string' ? v.version.slice(0, 32) : 'unknown',
      role: typeof v.role === 'string' ? v.role.slice(0, 16) : 'api',
      schedulerEnabled: v.schedulerEnabled,
      alertLoopAgeMs: v.alertLoopAgeMs === null ? null : v.alertLoopAgeMs,
      dbUp: v.dbUp,
    },
  };
}

export function verifySignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('v1=')) return false;
  const provided = signatureHeader.slice(3);
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;
  const expected = signHeartbeat(secret, timestamp, rawBody);
  const a = Buffer.from(provided, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export type ClockCheck = { ok: true; tsMs: number } | { ok: false; reason: RejectReason };

export function checkTimestamp(
  timestamp: string | undefined,
  nowMs: number,
  windowMs = HEARTBEAT_MAX_SKEW_MS,
): ClockCheck {
  if (!timestamp || !/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: 'malformed' };
  const tsMs = Number(timestamp) * 1000;
  if (!Number.isFinite(tsMs)) return { ok: false, reason: 'malformed' };
  if (nowMs - tsMs > windowMs) return { ok: false, reason: 'timestamp_expired' };
  if (tsMs - nowMs > windowMs) return { ok: false, reason: 'timestamp_future' };
  return { ok: true, tsMs };
}
