import type { Context, Next } from 'hono';
import { ApiError, PERMISSIONS, userHasAnyRole } from '@wasit/shared';
import { getContext, getDb } from '../../lib/request-context.js';
import { writeAudit, type AuditContext } from '../../lib/audit.js';
import {
  SENSITIVE_SECURITY_SCOPES,
  findActiveSecurityReadGrant,
  type SecurityReadScope,
} from './delegations.js';

export function auditContext(c: Context): AuditContext {
  const ctx = getContext(c);
  return {
    actorId: ctx?.user?.id ?? null,
    ipAddress: ctx?.ipAddress ?? null,
    userAgent: ctx?.userAgent ?? null,
  };
}

/**
 * One refusal row per actor and refusal code per window.
 *
 * The screen reads six to eight surfaces on load, so an actor who lacks the
 * grant would otherwise write eight rows per visit and bury the rest of the
 * trail. The first refusal of a window names the surface that was probed; the
 * repeats that follow are counted, not dropped, and the next row for the same
 * actor and code carries `collapsedSincePreviousRow`, so the record still says
 * how many attempts happened. Nothing is deleted and no row is rewritten. The
 * counter is per process, like the blocked-address records in `lib/wcdc`; with
 * several instances the worst case is one row per instance per window.
 */
export const REFUSAL_AUDIT_WINDOW_SECONDS = 60;
const MAX_REFUSAL_WINDOWS = 5000;
const refusalWindows = new Map<string, { windowStart: number; collapsed: number }>();

function pruneRefusalWindows(now: number): void {
  if (refusalWindows.size < MAX_REFUSAL_WINDOWS) return;
  const cutoff = now - REFUSAL_AUDIT_WINDOW_SECONDS * 1000;
  for (const [key, entry] of refusalWindows) {
    if (entry.windowStart < cutoff) refusalWindows.delete(key);
  }
  while (refusalWindows.size > MAX_REFUSAL_WINDOWS) {
    const first = refusalWindows.keys().next();
    if (first.done) break;
    refusalWindows.delete(first.value);
  }
}

/** Test seam: forget every open window. */
export function resetRefusalAuditWindows(): void {
  refusalWindows.clear();
}

export function refusalAuditGate(key: string, now = Date.now()): { write: boolean; collapsed: number } {
  pruneRefusalWindows(now);
  const windowMs = REFUSAL_AUDIT_WINDOW_SECONDS * 1000;
  const existing = refusalWindows.get(key);
  if (!existing) {
    refusalWindows.set(key, { windowStart: now, collapsed: 0 });
    return { write: true, collapsed: 0 };
  }
  if (now - existing.windowStart >= windowMs) {
    const collapsed = existing.collapsed;
    refusalWindows.set(key, { windowStart: now, collapsed: 0 });
    return { write: true, collapsed };
  }
  existing.collapsed += 1;
  return { write: false, collapsed: 0 };
}

/**
 * Read gate for the security centre (WCDC-02).
 *
 * Two ways in, and only two:
 *  - the account's roles carry `SECURITY_READ` (today: `SUPER_ADMIN`), or
 *  - the account holds `ADMIN` **and** a live grant from a `SUPER_ADMIN` that
 *    covers this exact scope.
 *
 * Everything is resolved from the database on this request. The grant is not a
 * claim inside the session, so revoking it stops the next call, and removing the
 * ADMIN role stops it too.
 */
export function requireSecurityRead(scope: SecurityReadScope) {
  return async (c: Context, next: Next): Promise<Response | void> => {
    const ctx = getContext(c);
    const user = ctx?.user;
    if (!user) throw ApiError.unauthorized('Authentication required');

    if (userHasAnyRole(user.roles, PERMISSIONS.SECURITY_READ)) {
      return next();
    }

    const db = getDb(c);
    const audit = auditContext(c);

    const writeRefusal = async (code: 'NOT_ADMIN' | 'NO_ACTIVE_GRANT'): Promise<void> => {
      const gate = refusalAuditGate(`${code}:${user.id}`);
      if (!gate.write) return;
      await writeAudit(db, audit, {
        action: 'SECURITY.READ_REFUSED',
        entityType: 'security_read_grant',
        entityId: null,
        after: {
          scope,
          path: c.req.path,
          code,
          auditWindowSeconds: REFUSAL_AUDIT_WINDOW_SECONDS,
          collapsedSincePreviousRow: gate.collapsed,
        },
        metadata: { roles: user.roles },
      });
    };

    // An ADMIN whose role was removed must not keep reading through an old grant.
    if (!user.roles.includes('ADMIN')) {
      await writeRefusal('NOT_ADMIN');
      throw ApiError.forbidden('The security centre is not delegated to this account');
    }

    const grant = await findActiveSecurityReadGrant(db, user.id);
    if (!grant) {
      await writeRefusal('NO_ACTIVE_GRANT');
      throw ApiError.forbidden('No active delegation permits reading the security centre');
    }

    if (!grant.scopes.includes(scope)) {
      const gate = refusalAuditGate(`scope-refused:${user.id}`);
      if (gate.write) {
        await writeAudit(db, audit, {
          action: 'SECURITY.READ_SCOPE_REFUSED',
          entityType: 'security_read_grant',
          entityId: grant.id,
          after: {
            scope,
            path: c.req.path,
            delegatedScopes: grant.scopes,
            auditWindowSeconds: REFUSAL_AUDIT_WINDOW_SECONDS,
            collapsedSincePreviousRow: gate.collapsed,
          },
        });
      }
      throw ApiError.forbidden(`The delegation does not cover "${scope}"`);
    }

    if (SENSITIVE_SECURITY_SCOPES.includes(scope)) {
      await writeAudit(db, audit, {
        action: 'SECURITY.DELEGATED_READ',
        entityType: 'security_read_grant',
        entityId: grant.id,
        after: { scope, path: c.req.path, expiresAt: grant.expiresAt },
      });
    }

    return next();
  };
}
