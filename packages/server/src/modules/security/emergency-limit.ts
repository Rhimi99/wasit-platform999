import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { ApiError } from '@wasit/shared';
import type { DB } from '../../db/client.js';
import { env } from '../../lib/env.js';
import { getContext, getDb } from '../../lib/request-context.js';
import { writeAudit } from '../../lib/audit.js';
import { resolveClientIp, UNKNOWN_CLIENT_KEY } from '../../lib/net/client-ip.js';
import { hashToken } from '../../lib/security.js';
import { logger } from '../../lib/observability/logger.js';
import { metrics } from '../../lib/observability/metrics.js';
import { resolveRateLimitStore, rateLimitStoreRequired } from '../../lib/rate-limit/resolve.js';
import { hitCounter, recordSecurityEvent } from '../../lib/wcdc/collector.js';
import { notifySuperAdmins } from '../../lib/wcdc/response.js';
import { loadAuthUser, SESSION_COOKIE } from '../../middleware/auth.js';
import { auditContext } from './guard.js';

/**
 * Metering for the one route an address block lets through (WCDC-HARDEN-01).
 *
 * `POST /api/admin/security/emergency-unblock` is exempt from WCDC's blocking
 * guard on purpose — an address block is enforced before authentication, so the
 * account that can lift the block may be the one behind it. The exemption was
 * total: those requests were not counted anywhere, so a stolen session could
 * loop the call without producing a signal.
 *
 * This module closes that gap without touching the exemption:
 *
 *  - a dedicated counter keyed on the **authenticated user**, so rotating the
 *    source address cannot buy a fresh bucket;
 *  - the counter lives in the shared store (Postgres in a deployed tier), so N
 *    instances share one budget and the count survives a restart;
 *  - a store that cannot answer refuses the call (503) instead of granting it;
 *  - every outcome — lifted, nothing to lift, rate-limited, store down, RBAC
 *    denial — is audited and, where it matters, raised as a WCDC event.
 *
 * Nothing here can grant a permission, widen a scope or lift a block on an
 * address other than the caller's own; the route's guards still decide that.
 */

export const EMERGENCY_UNBLOCK_PATH = '/api/admin/security/emergency-unblock';
export const EMERGENCY_UNBLOCK_ACTION = 'SECURITY.EMERGENCY_UNBLOCK';

export const DEFAULT_EMERGENCY_UNBLOCK_MAX = 5;
export const DEFAULT_EMERGENCY_UNBLOCK_WINDOW_SECONDS = 60;

/**
 * Compiled-in ceilings. `SECURITY_EMERGENCY_UNBLOCK_MAX`/`…WINDOW_SECONDS` may
 * lower the operational limit, never raise it: the recovery path stays metered
 * whatever the environment says.
 */
export const ABSOLUTE_MAX_EMERGENCY_UNBLOCK_MAX = 20;
export const ABSOLUTE_MAX_EMERGENCY_UNBLOCK_WINDOW_SECONDS = 300;

const LIMIT_KEY_PREFIX = 'security-emergency-unblock';

function positiveInt(configured: unknown): number | null {
  const value = typeof configured === 'number' ? configured : Number(configured);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) return null;
  return value;
}

/** Calls per window for one user, clamped by the compiled-in ceiling. */
export function effectiveEmergencyUnblockMax(configured: unknown): number {
  const value = positiveInt(configured);
  if (value === null) return DEFAULT_EMERGENCY_UNBLOCK_MAX;
  return Math.min(value, ABSOLUTE_MAX_EMERGENCY_UNBLOCK_MAX);
}

/** Window length in seconds, clamped by the compiled-in ceiling. */
export function effectiveEmergencyUnblockWindowSeconds(configured: unknown): number {
  const value = positiveInt(configured);
  if (value === null) return DEFAULT_EMERGENCY_UNBLOCK_WINDOW_SECONDS;
  return Math.min(value, ABSOLUTE_MAX_EMERGENCY_UNBLOCK_WINDOW_SECONDS);
}

/** The limit this process is actually enforcing, read at call time. */
export function emergencyUnblockLimitNow(): { max: number; windowSeconds: number } {
  return {
    max: effectiveEmergencyUnblockMax(env.SECURITY_EMERGENCY_UNBLOCK_MAX),
    windowSeconds: effectiveEmergencyUnblockWindowSeconds(env.SECURITY_EMERGENCY_UNBLOCK_WINDOW_SECONDS),
  };
}

function eventFields(c: Context, actorId: string | null, actorRoles: string[] | null) {
  const ctx = getContext(c);
  const ip = resolveClientIp(c);
  const token = getCookie(c, SESSION_COOKIE);
  return {
    actorId,
    actorRoles,
    ipAddress: ip && ip !== UNKNOWN_CLIENT_KEY ? ip : null,
    userAgent: c.req.header('user-agent') ?? null,
    method: c.req.method.toUpperCase(),
    route: c.req.path,
    // The session is identified by the same irreversible hash WCDC already uses,
    // never by the cookie itself.
    sessionHash: token ? hashToken(token) : null,
    traceId: ctx?.traceId ?? null,
  };
}

async function noteEvent(
  c: Context,
  outcome: 'rate_limited' | 'unauthenticated' | 'store_unavailable' | 'lifted' | 'none' | 'preview',
  severity: 'LOW' | 'MEDIUM' | 'HIGH',
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const db = getDb(c);
  const ctx = getContext(c);
  const user = ctx?.user ?? null;
  await recordSecurityEvent(db, {
    ...eventFields(c, user?.id ?? null, user?.roles ?? null),
    ruleId: 'EMERGENCY_RECOVERY',
    source: 'ADMIN',
    severity,
    metadata: { outcome, ...metadata },
    fingerprintParts: ['EMERGENCY_RECOVERY', user?.id ?? 'anonymous'],
  });
}

function auditAttempt(
  c: Context,
  outcome: 'rate_limited' | 'store_unavailable' | 'forbidden' | 'failed',
  extra: Record<string, unknown> = {},
): Promise<void> {
  return writeAudit(getDb(c), auditContext(c), {
    action: EMERGENCY_UNBLOCK_ACTION,
    entityType: 'security_block',
    entityId: null,
    metadata: { outcome, route: EMERGENCY_UNBLOCK_PATH, ...extra },
  });
}

/**
 * Refuses when the caller's own budget for this window is spent.
 *
 * Runs before the route's RBAC guard so a rate-limited call is refused before
 * any work, but resolves the session itself: the bucket key is the account, and
 * an anonymous request gets no bucket at all (it is refused, not counted).
 */
export function emergencyUnblockLimit(): MiddlewareHandler {
  return async (c: Context, next: Next): Promise<Response | void> => {
    const db = getDb(c);
    await loadAuthUser(c);
    const user = getContext(c)?.user ?? null;

    // No identity, no recovery. Refusing here keeps the bucket keyed on an
    // account and means an anonymous flood cannot consume a manager's budget.
    if (!user) {
      metrics.incCounter('wasit_wcdc_emergency_recovery_total', { outcome: 'unauthenticated' });
      const ip = resolveClientIp(c) ?? UNKNOWN_CLIENT_KEY;
      if (hitCounter(`emergency-anon:${ip}`, 60).hits === 1) {
        await noteEvent(c, 'unauthenticated', 'MEDIUM', { windowSeconds: 60 });
      }
      throw ApiError.unauthorized();
    }

    const { max, windowSeconds } = emergencyUnblockLimitNow();
    const key = `${LIMIT_KEY_PREFIX}:user:${user.id}`;

    let count: number;
    try {
      const store = resolveRateLimitStore(db);
      if (rateLimitStoreRequired() && store.id === 'memory') {
        throw new Error('the counter store is not shared between instances');
      }
      count = await store.increment(key, windowSeconds);
    } catch (error) {
      logger.error('emergency-unblock counter unavailable', {
        store: 'unresolved',
        error: error instanceof Error ? error.message : String(error),
      });
      metrics.incCounter('wasit_wcdc_emergency_recovery_total', { outcome: 'store_unavailable' });
      await auditAttempt(c, 'store_unavailable');
      await noteEvent(c, 'store_unavailable', 'HIGH');
      throw ApiError.serviceUnavailable('Emergency recovery is temporarily unavailable');
    }

    if (count > max) {
      metrics.incCounter('wasit_wcdc_emergency_recovery_total', { outcome: 'rate_limited' });
      metrics.incCounter('wasit_wcdc_emergency_limit_exceeded_total', {});
      c.header('Retry-After', String(windowSeconds));
      // Audit and event come first: an alert that cannot be delivered must never
      // cost the record of what happened.
      await auditAttempt(c, 'rate_limited', { limit: max, windowSeconds, attempts: count });
      await noteEvent(c, 'rate_limited', 'HIGH', { limit: max, windowSeconds, attempts: count });
      await alertOncePerWindow(db, c, { id: user.id, email: user.email }, max, windowSeconds, count);
      throw ApiError.tooManyRequests();
    }

    return next();
  };
}

/** Injectable delivery, so a test can prove a failed alert changes nothing else. */
let deliverAlert: typeof notifySuperAdmins = notifySuperAdmins;

/** Test seam only: restores the real SUPER_ADMIN notifier when passed `null`. */
export function setEmergencyAlertSender(sender: typeof notifySuperAdmins | null): void {
  deliverAlert = sender ?? notifySuperAdmins;
}

/**
 * Alerts every SUPER_ADMIN once per account per window.
 *
 * The "once" is decided by the **shared** store, not an in-process map: a
 * counter keyed `…:alert:user:<id>` is incremented atomically, and only the call
 * that gets 1 notifies. Two instances racing on the same account therefore
 * produce one notification, not one each. If that counter cannot be read (the
 * store answered the limit a moment ago, so this is transient), the in-process
 * counter takes over — at most one alert per process per window, never one per
 * request.
 *
 * Delivery failures are logged and counted, never rethrown: the caller must
 * still answer 429, keep the audit row, and keep enforcing the limit.
 */
async function alertOncePerWindow(
  db: DB,
  c: Context,
  user: { id: string; email: string },
  limit: number,
  windowSeconds: number,
  attempts: number,
): Promise<void> {
  const first = await claimAlertSlot(db, user.id, windowSeconds);
  if (!first) return;
  try {
    const delivered = await deliverAlert(
      db,
      'Emergency recovery limit exceeded',
      `${user.email} exceeded the emergency-unblock limit (${limit} per ${windowSeconds}s).`,
      {
        userId: user.id,
        route: EMERGENCY_UNBLOCK_PATH,
        limit,
        windowSeconds,
        attempts,
        traceId: getContext(c)?.traceId ?? null,
      },
    );
    metrics.incCounter('wasit_wcdc_emergency_alerts_total', { result: delivered > 0 ? 'delivered' : 'no_recipient' });
  } catch (error) {
    logger.error('emergency-unblock alert could not be delivered', {
      error: error instanceof Error ? error.message : String(error),
    });
    metrics.incCounter('wasit_wcdc_emergency_alerts_total', { result: 'failed' });
  }
}

async function claimAlertSlot(db: DB, userId: string, windowSeconds: number): Promise<boolean> {
  try {
    const store = resolveRateLimitStore(db);
    return (await store.increment(`${LIMIT_KEY_PREFIX}:alert:user:${userId}`, windowSeconds)) === 1;
  } catch {
    return hitCounter(`emergency-alert:${userId}`, windowSeconds).hits === 1;
  }
}

/**
 * Audits the outcomes the limiter does not own.
 *
 * The limiter writes its own rows (rate-limited, store down), and the handler
 * writes one per call it completes, including "nothing to lift". What is left is
 * a refusal *after* metering — an RBAC denial or an unexpected failure — and
 * that is exactly what this wrapper records, so every attempt that reaches the
 * platform has a row.
 */
export function emergencyAttemptAudit(): MiddlewareHandler {
  return async (c: Context, next: Next): Promise<Response | void> => {
    let status: number;
    try {
      await next();
      // Hono converts a thrown `ApiError` into a response before it reaches an
      // outer middleware (and `next()` resolves to the Context, not a Response),
      // so the refusal is read from the finalized response. 401/429/503 belong
      // to the limiter and are already audited there; 200 and 404 are audited by
      // the handler.
      status = typeof c.res?.status === 'number' ? c.res.status : 200;
    } catch (error) {
      const thrown = error instanceof ApiError ? error.statusCode : 500;
      if (thrown === 403) await auditAttempt(c, 'forbidden', { status: thrown });
      else if (thrown >= 500) await auditAttempt(c, 'failed', { status: thrown });
      throw error;
    }
    if (status === 403) await auditAttempt(c, 'forbidden', { status });
    else if (status >= 500) await auditAttempt(c, 'failed', { status });
    return;
  };
}

/** Outcome of a completed recovery, for the handler's audit row and WCDC event. */
export async function recordEmergencyOutcome(
  c: Context,
  outcome: 'lifted' | 'none' | 'preview',
  details: Record<string, unknown>,
): Promise<void> {
  metrics.incCounter('wasit_wcdc_emergency_recovery_total', { outcome });
  // A preview changes nothing, so it is recorded at the lowest severity: it is
  // still an attempt on the recovery path and must be visible in the trail.
  await noteEvent(c, outcome, outcome === 'none' ? 'MEDIUM' : 'LOW', details);
}
