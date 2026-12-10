import { randomUUID } from 'node:crypto';
import type { Finding, Incident, IncidentScope } from './types.js';

/**
 * Incident bookkeeping (AD-P2-06).
 *
 * - One open incident per (env, scope, target, rule): repeated evaluations do
 *   not create duplicates.
 * - `ACK` records that a human saw the alert. It does not resolve anything.
 * - An incident resolves only after the condition has been absent for N
 *   consecutive evaluations — a single heartbeat never closes it.
 */

export function incidentKey(env: string, scope: IncidentScope, target: string, rule: string): string {
  return `${env}|${scope}|${target}|${rule}`;
}

export class IncidentBook {
  constructor(
    private readonly incidents: Incident[],
    private readonly env: string,
    private readonly resolveAfterHealthyEvaluations: number,
  ) {}

  list(): Incident[] {
    return this.incidents;
  }

  findOpen(key: string): Incident | undefined {
    return this.incidents.find((i) => i.key === key && i.status !== 'RESOLVED');
  }

  open(finding: Finding, nowIso: string): { incident: Incident; created: boolean } {
    const key = incidentKey(this.env, finding.scope, finding.target, finding.rule);
    const existing = this.findOpen(key);
    if (existing) {
      existing.healthyEvaluations = 0;
      existing.severity = finding.severity;
      existing.evidence = finding.evidence;
      return { incident: existing, created: false };
    }
    const incident: Incident = {
      id: randomUUID(),
      key,
      rule: finding.rule,
      severity: finding.severity,
      scope: finding.scope,
      target: finding.target,
      status: 'OPEN',
      openedAt: nowIso,
      ackedAt: null,
      ackedBy: null,
      resolvedAt: null,
      healthyEvaluations: 0,
      evidence: finding.evidence,
      delivery: { attempts: 0, lastResult: 'pending', lastAttemptAt: null },
    };
    this.incidents.push(incident);
    return { incident, created: true };
  }

  ack(incidentId: string, actor: string, nowIso: string): Incident | null {
    const incident = this.incidents.find((i) => i.id === incidentId);
    if (!incident || incident.status === 'RESOLVED') return null;
    if (incident.status === 'OPEN') {
      incident.status = 'ACK';
      incident.ackedAt = nowIso;
      incident.ackedBy = actor;
    }
    return incident;
  }

  /** Manual close. Recorded as an operator action, never as a recovery. */
  close(incidentId: string, actor: string, nowIso: string): Incident | null {
    const incident = this.incidents.find((i) => i.id === incidentId);
    if (!incident || incident.status === 'RESOLVED') return null;
    incident.status = 'RESOLVED';
    incident.resolvedAt = nowIso;
    incident.ackedBy = incident.ackedBy ?? actor;
    incident.evidence = { ...incident.evidence, closedBy: actor };
    return incident;
  }

  /**
   * Applies one evaluation pass: opens/refreshes what is present, and counts a
   * healthy pass for what is absent. Resolution needs N consecutive absences.
   */
  reconcile(findings: Finding[], nowIso: string): { opened: string[]; resolved: string[] } {
    const activeKeys = new Set<string>();
    const opened: string[] = [];
    const resolved: string[] = [];

    for (const finding of findings) {
      const key = incidentKey(this.env, finding.scope, finding.target, finding.rule);
      activeKeys.add(key);
      const { incident, created } = this.open(finding, nowIso);
      if (created) opened.push(incident.id);
    }

    for (const incident of this.incidents) {
      if (incident.status === 'RESOLVED') continue;
      if (activeKeys.has(incident.key)) continue;
      incident.healthyEvaluations += 1;
      if (incident.healthyEvaluations >= this.resolveAfterHealthyEvaluations) {
        incident.status = 'RESOLVED';
        incident.resolvedAt = nowIso;
        resolved.push(incident.id);
      }
    }

    return { opened, resolved };
  }

  openIncidents(): Incident[] {
    return this.incidents.filter((i) => i.status !== 'RESOLVED');
  }
}
