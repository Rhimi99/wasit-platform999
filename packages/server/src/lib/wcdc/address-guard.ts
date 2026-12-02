import { isIP } from 'node:net';
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import { ApiError, PERMISSIONS, ROLE_PERMISSIONS, roleHasPermission, type UserRole } from '@wasit/shared';
import type { DB } from '../../db/client';
import { isConfiguredTrustedProxy } from '../net/client-ip';
import { roles, sessions, userRoles, users } from '../../db/schema/auth';

/**
 * Address protection for containment.
 *
 * An address block is absolute: the guard refuses the request before any route
 * runs, so the person behind that address cannot sign in, cannot read the centre
 * and cannot lift the block. That is correct for an attacker and unacceptable
 * for the one account that can undo it.
 *
 * The rule below is deliberately narrow and derived from RBAC, not from a list
 * of names or addresses: an address that carries an active session of a user who
 * holds security response or management authority may not be blocked or
 * tightened. Nobody is exempt as a person and no address is trusted — a session
 * of a security manager is what protects the address, and only while that
 * session is live.
 *
 * A read-only ADMIN is intentionally *not* protected: giving every administrator
 * an unblockable address would let a compromised administrator account shield
 * the address it attacks from. Read access can be restored in seconds; the
 * ability to contain an attack cannot.
 */

export const SECURITY_MANAGEMENT_PERMISSIONS = [
  PERMISSIONS.SECURITY_RESPOND,
  PERMISSIONS.SECURITY_MANAGE,
] as const;

/** Roles whose holders can apply or lift containment, taken from ROLE_PERMISSIONS. */
export function securityManagementRoles(): UserRole[] {
  return (Object.keys(ROLE_PERMISSIONS) as UserRole[]).filter((role) =>
    SECURITY_MANAGEMENT_PERMISSIONS.some((permission) => roleHasPermission(role, permission)),
  );
}

/**
 * Canonical form used only for comparison. `::1` and `0:0:0:0:0:0:0:1` are the
 * same address and `x-forwarded-for` does not promise a spelling; comparing the
 * raw strings would let an IPv6 manager session slip past the guard.
 */
export function normalizeIp(value: string | null | undefined): string {
  const raw = (value ?? '').trim().toLowerCase();
  if (!raw) return '';
  const version = isIP(raw);
  if (version === 4) return raw;
  if (version !== 6) return raw;
  return expandIpv6(raw) ?? raw;
}

function expandIpv6(input: string): string | null {
  let addr = input.split('%')[0];
  if (addr.includes('.')) {
    const idx = addr.lastIndexOf(':');
    const v4 = addr.slice(idx + 1);
    const parts = v4.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    addr = `${addr.slice(0, idx)}:${(((parts[0] << 8) | parts[1]) >>> 0).toString(16)}:${(((parts[2] << 8) | parts[3]) >>> 0).toString(16)}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const groups =
    halves.length === 2
      ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
      : left;
  if (groups.length !== 8) return null;
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16).toString(16)).join(':');
}

export interface ProtectedSession {
  userId: string;
  email: string;
  ipAddress: string;
  role: string;
}

/**
 * Live sessions of security managers whose sign-in address is `ip`.
 *
 * Every candidate is loaded and compared after normalisation rather than in
 * SQL: the population is "active sessions of the few accounts that can undo a
 * block", which is small and bounded, while a SQL comparison on a varchar
 * address column would miss alternate IPv6 spellings or throw on a malformed
 * value.
 */
export async function securityManagerSessionsOnIp(db: DB, ip: string): Promise<ProtectedSession[]> {
  const target = normalizeIp(ip);
  if (!target) return [];
  const managerRoles = securityManagementRoles();
  if (managerRoles.length === 0) return [];
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      ipAddress: sessions.ipAddress,
      role: roles.name,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(
      and(
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
        eq(users.isActive, true),
        inArray(roles.name, managerRoles),
      ),
    );
  return rows.filter((row) => row.ipAddress && normalizeIp(row.ipAddress) === target) as ProtectedSession[];
}

/**
 * Refuses to block or tighten an address that carries a live security-manager
 * session. Thrown for manual and automatic containment alike, before anything is
 * written, so a lockout cannot be started by a heuristic.
 */
export async function assertAddressCanBeContained(
  db: DB,
  ip: string,
  actingIp?: string | null,
): Promise<void> {
  // A declared proxy is never a containment target: its address stands for every
  // visitor behind it, so a block aimed at "the attacker" would refuse the whole
  // platform. This is the guard against a proxy misconfiguration turning a
  // containment action into an outage.
  if (isConfiguredTrustedProxy(ip)) {
    throw ApiError.conflict(
      'This address is a declared reverse proxy, not a client. Blocking it would refuse every visitor behind it; check TRUSTED_PROXY_HOPS/TRUSTED_PROXY_CIDRS so the client address is resolved before containing.',
    );
  }
  if (actingIp && normalizeIp(actingIp) === normalizeIp(ip)) {
    throw ApiError.conflict(
      'This is the address of the current request. Blocking it would refuse your own session; use another address or ask a second GM.',
    );
  }
  const holders = await securityManagerSessionsOnIp(db, ip);
  if (holders.length === 0) return;
  throw ApiError.conflict(
    `This address carries ${holders.length} active security-manager session(s). Blocking it would lock out the account that can lift the block; use a narrower control or ask the account holder to move networks.`,
  );
}
