/**
 * WCDC — WASIT Cyber Defence Center (WCDC-01).
 *
 * Vocabulary shared by the collector, the detector, the response layer and the
 * GM screen. Everything here is descriptive data: no rule executes anything on
 * its own, and no severity grants access.
 */

export type SecuritySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export const SEVERITY_ORDER: readonly SecuritySeverity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

/** Base weight used by the risk score; a severity is not a decision by itself. */
export const SEVERITY_WEIGHT: Record<SecuritySeverity, number> = {
  LOW: 10,
  MEDIUM: 30,
  HIGH: 60,
  CRITICAL: 90,
};

export type SecurityCategory =
  | 'DDOS'
  | 'INJECTION'
  | 'XSS'
  | 'CSRF'
  | 'AUTH'
  | 'SESSION'
  | 'RBAC'
  | 'TENANT'
  | 'UPLOAD'
  | 'MEDIA'
  | 'AGENT'
  | 'AUDIT'
  | 'INTEGRITY';

export type SecuritySource = 'HTTP' | 'AUTH' | 'AI' | 'MEDIA' | 'ADMIN' | 'SYSTEM';

/** Rules produced by the payload scanner (see `signatures.ts`). */
export type PayloadRule = 'SQL_INJECTION' | 'XSS' | 'PATH_TRAVERSAL';

export type IncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'CONTAINED' | 'RESOLVED' | 'CLOSED';

export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'OPEN',
  'ACKNOWLEDGED',
  'CONTAINED',
  'RESOLVED',
  'CLOSED',
];

export type ResponseActionType =
  | 'RATE_LIMIT_TIGHTEN'
  | 'BLOCK_IP'
  | 'UNBLOCK_IP'
  | 'REVOKE_SESSION'
  | 'QUARANTINE_ASSET'
  | 'ESCALATE'
  | 'NOTIFY_GM'
  | 'AI_KILL_SWITCH';

export const RESPONSE_ACTION_TYPES: readonly ResponseActionType[] = [
  'RATE_LIMIT_TIGHTEN',
  'BLOCK_IP',
  'UNBLOCK_IP',
  'REVOKE_SESSION',
  'QUARANTINE_ASSET',
  'ESCALATE',
  'NOTIFY_GM',
  'AI_KILL_SWITCH',
];

/**
 * Operations WCDC is never allowed to perform, whatever the incident says.
 *
 * They are named here — rather than simply left out of the action enum — so a
 * request for one is refused explicitly and audited, instead of failing as an
 * "unknown action" that looks like a typo. Nothing in this module can grant a
 * permission, touch RBAC/MFA, delete data or audit rows, run a migration, stop a
 * service, change payment configuration or move money.
 */
export const FORBIDDEN_ACTIONS = [
  'GRANT_PERMISSION',
  'MODIFY_RBAC',
  'DISABLE_MFA',
  'DELETE_DATA',
  'DELETE_AUDIT',
  'RUN_MIGRATION',
  'DISABLE_SERVICE',
  'CHANGE_PAYMENT_CONFIG',
  'MOVE_MONEY',
] as const;

export type ForbiddenAction = (typeof FORBIDDEN_ACTIONS)[number];

export function isForbiddenAction(value: string): value is ForbiddenAction {
  return (FORBIDDEN_ACTIONS as readonly string[]).includes(value);
}

export function isResponseActionType(value: string): value is ResponseActionType {
  return (RESPONSE_ACTION_TYPES as readonly string[]).includes(value);
}

export interface DetectionRule {
  id: string;
  category: SecurityCategory;
  /** Stable English title; the UI translates by `id` and falls back to this. */
  title: string;
  severity: SecuritySeverity;
  /** How many matching signals inside the window make an incident. */
  threshold: number;
  windowSeconds: number;
  /**
   * Derived from `AUTO_CONTAINABLE_RULES` — never written by hand, so what
   * `/rules` advertises and what `maybeAutoContain` will run cannot drift apart.
   */
  autoEligible: boolean;
  /** Why the rule is or is not auto-containable, shown next to the flag. */
  autoNote: string;
}

/**
 * The complete list of rules the engine will ever contain on its own.
 *
 * This is the single source of truth: `autoEligible` on every rule is computed
 * from it, `/rules` reports it, and `maybeAutoContain` refuses anything else.
 * Rules that need an operator are deliberately absent — an account-level
 * heuristic (brute force, credential stuffing) must be recommended, never
 * applied, because locking a real customer out is a business decision.
 */
export const AUTO_CONTAINABLE_RULES = ['RATE_BURST', 'RATE_LIMIT_ABUSE'] as const;

export type AutoContainableRule = (typeof AUTO_CONTAINABLE_RULES)[number];

export function isAutoContainable(ruleId: string): ruleId is AutoContainableRule {
  return (AUTO_CONTAINABLE_RULES as readonly string[]).includes(ruleId);
}

/**
 * The rule catalogue. Thresholds are deliberately conservative: one 403 is a
 * mistake, a pattern of them is an attempt. They are defaults, not policy — a
 * `SECURITY`/`WCDC_RESPONSE` policy row can tighten them at runtime.
 */
const RULE_DEFINITIONS: Record<string, Omit<DetectionRule, 'autoEligible' | 'autoNote'>> = {
  RATE_BURST: {
    id: 'RATE_BURST',
    category: 'DDOS',
    title: 'Request flood from one source',
    severity: 'HIGH',
    // 120 requests in 10s is above what a busy shared NAT produces and well
    // below a flood, so a whole office does not open an incident.
    threshold: 120,
    windowSeconds: 10,
  },
  RATE_LIMIT_ABUSE: {
    id: 'RATE_LIMIT_ABUSE',
    category: 'DDOS',
    title: 'Repeated rate-limit rejections',
    severity: 'MEDIUM',
    threshold: 10,
    windowSeconds: 60,
  },
  SQL_INJECTION: {
    id: 'SQL_INJECTION',
    category: 'INJECTION',
    title: 'SQL injection payload',
    severity: 'CRITICAL',
    threshold: 1,
    windowSeconds: 300,
  },
  XSS: {
    id: 'XSS',
    category: 'XSS',
    title: 'Cross-site scripting payload',
    severity: 'HIGH',
    threshold: 1,
    windowSeconds: 300,
  },
  PATH_TRAVERSAL: {
    id: 'PATH_TRAVERSAL',
    category: 'INJECTION',
    title: 'Path traversal or command injection',
    severity: 'HIGH',
    threshold: 1,
    windowSeconds: 300,
  },
  AUTH_BRUTEFORCE: {
    id: 'AUTH_BRUTEFORCE',
    category: 'AUTH',
    title: 'Repeated sign-in failures',
    severity: 'HIGH',
    threshold: 5,
    windowSeconds: 300,
  },
  CREDENTIAL_STUFFING: {
    id: 'CREDENTIAL_STUFFING',
    category: 'AUTH',
    title: 'Many accounts tried from one source',
    severity: 'CRITICAL',
    threshold: 6,
    windowSeconds: 600,
  },
  PRIVILEGE_PROBE: {
    id: 'PRIVILEGE_PROBE',
    category: 'RBAC',
    title: 'Privilege probing on staff routes',
    severity: 'HIGH',
    threshold: 3,
    windowSeconds: 300,
  },
  RBAC_TAMPER_ATTEMPT: {
    id: 'RBAC_TAMPER_ATTEMPT',
    category: 'RBAC',
    title: 'Attempt to change roles or permissions',
    severity: 'CRITICAL',
    threshold: 1,
    windowSeconds: 600,
  },
  CROSS_TENANT_PROBE: {
    id: 'CROSS_TENANT_PROBE',
    category: 'TENANT',
    title: 'Access to another tenant’s records',
    severity: 'HIGH',
    threshold: 2,
    windowSeconds: 600,
  },
  SESSION_ANOMALY: {
    id: 'SESSION_ANOMALY',
    category: 'SESSION',
    title: 'Staff session used from a new address',
    severity: 'HIGH',
    threshold: 1,
    windowSeconds: 900,
  },
  CSRF_VIOLATION: {
    id: 'CSRF_VIOLATION',
    category: 'CSRF',
    title: 'Cross-site request forgery attempt',
    severity: 'MEDIUM',
    threshold: 1,
    windowSeconds: 600,
  },
  UPLOAD_REJECTED: {
    id: 'UPLOAD_REJECTED',
    category: 'UPLOAD',
    title: 'Rejected file upload',
    severity: 'MEDIUM',
    threshold: 3,
    windowSeconds: 600,
  },
  MEDIA_LINK_TAMPER: {
    id: 'MEDIA_LINK_TAMPER',
    category: 'MEDIA',
    title: 'Invalid or forged media link',
    severity: 'MEDIUM',
    threshold: 3,
    windowSeconds: 600,
  },
  AGENT_SCOPE_VIOLATION: {
    id: 'AGENT_SCOPE_VIOLATION',
    category: 'AGENT',
    title: 'Agent attempted an out-of-scope action',
    severity: 'HIGH',
    threshold: 1,
    windowSeconds: 900,
  },
  AUDIT_TAMPER_ATTEMPT: {
    id: 'AUDIT_TAMPER_ATTEMPT',
    category: 'AUDIT',
    title: 'Attempt to modify or erase the audit trail',
    severity: 'CRITICAL',
    threshold: 1,
    windowSeconds: 600,
  },
  INTEGRITY_FAILURE: {
    id: 'INTEGRITY_FAILURE',
    category: 'INTEGRITY',
    title: 'Integrity check failed',
    severity: 'HIGH',
    threshold: 1,
    windowSeconds: 900,
  },
  /**
   * WCDC-HARDEN-01 — metering of the one route an address block lets through.
   *
   * Every call is recorded with its outcome (lifted / nothing to lift /
   * rate-limited / unauthenticated / counter unavailable), so a stolen session
   * looping the recovery path produces an incident instead of silence. It is
   * deliberately absent from `AUTO_CONTAINABLE_RULES`: a signal about the
   * recovery path may inform a GM, never tighten or block anything by itself —
   * an automatic control on this path would be the lockout it exists to undo.
   */
  EMERGENCY_RECOVERY: {
    id: 'EMERGENCY_RECOVERY',
    category: 'AUTH',
    title: 'Emergency security recovery attempts',
    severity: 'MEDIUM',
    threshold: 3,
    windowSeconds: 600,
  },
};

/**
 * The catalogue with the auto-containment flag computed from the single
 * allow-list. Nothing here is hand-maintained, so a rule cannot claim to be
 * auto-eligible while the engine refuses to run it (or the reverse).
 */
export const SECURITY_RULES: Record<string, DetectionRule> = Object.fromEntries(
  Object.entries(RULE_DEFINITIONS).map(([id, rule]) => [
    id,
    {
      ...rule,
      autoEligible: isAutoContainable(id),
      autoNote: isAutoContainable(id)
        ? 'Automatic containment may apply, and only when the security policy sets autoContainment=limited.'
        : 'Recommended only: an operator decides; nothing is applied automatically.',
    },
  ]),
);

export function ruleById(id: string): DetectionRule | null {
  return SECURITY_RULES[id] ?? null;
}

/**
 * Risk score for one incident (0–100).
 *
 * Severity sets the floor, repetition adds weight with diminishing returns, and
 * an incident that keeps firing while still open is pushed up — an attempt that
 * ignores a warning is worse than the same attempt once.
 */
export function riskScore(input: {
  severity: SecuritySeverity;
  eventCount: number;
  status: IncidentStatus;
}): number {
  const base = SEVERITY_WEIGHT[input.severity];
  const repetition = Math.min(25, Math.round(Math.log2(Math.max(1, input.eventCount)) * 8));
  const persistence = input.status === 'OPEN' ? 5 : 0;
  return Math.max(0, Math.min(100, base + repetition + persistence));
}

export type PostureLevel = 'CALM' | 'ELEVATED' | 'HIGH' | 'CRITICAL';

export function postureLevel(score: number): PostureLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 55) return 'HIGH';
  if (score >= 25) return 'ELEVATED';
  return 'CALM';
}

/** Stable, non-reversible fingerprint used to group identical observations. */
export function fingerprintOf(parts: ReadonlyArray<string | null | undefined>): string {
  const joined = parts.map((p) => p ?? '').join('|');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < joined.length; i += 1) {
    const code = joined.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
