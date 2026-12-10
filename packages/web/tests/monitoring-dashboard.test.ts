import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MonitoringView } from '../src/features/monitoring/MonitoringView';
import { deriveDashboardView, formatAgeMs, overallStatus } from '../src/features/monitoring/derive';
import { createPollingSource, createUnavailableSource, MonitoringSourceError } from '../src/features/monitoring/source';
import { LOCALES, translate } from '../src/lib/i18n';
import type {
  FleetStatus,
  MonitoringDeadLetter,
  MonitoringDeliveryJob,
  MonitoringIncident,
  MonitoringInstance,
  MonitoringSnapshot,
  SchedulerHealth,
} from '../src/features/monitoring/types';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function instance(over: Partial<MonitoringInstance> & { instanceId: string }): MonitoringInstance {
  return {
    health: 'HEALTHY',
    ageMs: 1_000,
    lastBeatAt: iso(T0 - 1_000),
    seq: 1,
    generation: 'aaaa1111',
    version: '0.1.0',
    schedulerEnabled: true,
    schedulerAgeMs: 2_000,
    dbUp: true,
    ...over,
  };
}

function incident(over: Partial<MonitoringIncident> & { id: string }): MonitoringIncident {
  return {
    key: `test|FLEET|fleet|${over.rule ?? 'fleet_down'}`,
    rule: 'fleet_down',
    severity: 'CRITICAL',
    scope: 'FLEET',
    target: 'fleet',
    status: 'OPEN',
    openedAt: iso(T0 - 5 * MIN),
    ackedAt: null,
    ackedBy: null,
    resolvedAt: null,
    ...over,
  };
}

function job(over: Partial<MonitoringDeliveryJob> & { incidentId: string }): MonitoringDeliveryJob {
  return {
    deliveryId: `d-${over.transition ?? 'OPENED'}-${over.incidentId}`,
    transition: 'OPENED',
    level: 'L1',
    channel: 'primary',
    status: 'DELIVERED',
    attemptsOnChannel: 1,
    totalAttempts: 1,
    attempts: [{ attempt: 1, at: iso(T0), result: 'delivered', httpStatus: 200 }],
    providerId: 'p1',
    deliveredAt: iso(T0),
    deliveredVia: 'primary',
    deadLetteredAt: null,
    ...over,
  };
}

function deadLetter(over: Partial<MonitoringDeadLetter> = {}): MonitoringDeadLetter {
  return {
    deadLetterId: `dl-${over.channel ?? 'primary'}`,
    incidentId: 'inc-1',
    deliveryId: 'd-OPENED-inc-1',
    providerId: 'p1',
    channel: 'primary',
    attempts: 3,
    lastErrorClass: 'http_error',
    lastAttemptAt: iso(T0),
    deadLetteredAt: iso(T0),
    processingStatus: 'UNPROCESSED',
    ...over,
  };
}

interface SnapshotOptions {
  generatedAt?: number;
  expected?: string[];
  fleetStatus?: FleetStatus;
  instances?: MonitoringInstance[];
  silent?: string[];
  scheduler?: SchedulerHealth;
  schedulerAgeMs?: number | null;
  incidents?: MonitoringIncident[];
  jobs?: MonitoringDeliveryJob[];
  deadLetterItems?: MonitoringDeadLetter[];
  counts?: Partial<MonitoringSnapshot['delivery']['counts']>;
  degraded?: boolean;
  tickAgeMs?: number | null;
  lastEvaluationAt?: string | null;
  supervisorDeployed?: boolean;
}

function snapshot(options: SnapshotOptions = {}): MonitoringSnapshot {
  const expected = options.expected ?? ['api-1', 'api-2'];
  const instances =
    options.instances ??
    expected.map((id) => instance({ instanceId: id, health: (options.silent ?? []).includes(id) ? 'CRITICAL' : 'HEALTHY' }));
  const jobs = options.jobs ?? [];
  const deadLetterItems = options.deadLetterItems ?? [];
  return {
    generatedAt: iso(options.generatedAt ?? T0),
    watchdog: {
      env: 'test',
      expectedInstances: expected,
      schedulerOwner: 'api-1',
      instances,
      fleet: {
        status:
          options.fleetStatus ??
          (expected.length === 0
            ? 'UNCONFIGURED'
            : (options.silent ?? []).length === expected.length
              ? 'CRITICAL'
              : (options.silent ?? []).length > 0
                ? 'WARNING'
                : 'HEALTHY'),
        healthy: expected.filter((id) => !(options.silent ?? []).includes(id)),
        silent: options.silent ?? [],
      },
      scheduler: {
        health: options.scheduler ?? 'RUNNING',
        ageMs: options.schedulerAgeMs === undefined ? 5_000 : options.schedulerAgeMs,
        thresholdMs: 15 * MIN,
      },
      incidents: options.incidents ?? [],
      storage: { store: 'memory', degraded: options.degraded ?? false, failures: 0, lastErrorName: null, corruptedOnLoad: false },
      lastEvaluationAt: options.lastEvaluationAt === undefined ? iso(T0 - 10_000) : options.lastEvaluationAt,
      evaluations: 42,
    },
    delivery: {
      lastTickAt: iso(T0 - 5_000),
      tickAgeMs: options.tickAgeMs === undefined ? 5_000 : options.tickAgeMs,
      ticks: 42,
      counts: {
        pending: 0,
        delivering: 0,
        retrying: 0,
        delivered: jobs.filter((j) => j.status === 'DELIVERED').length,
        deadLetter: jobs.filter((j) => j.status === 'DEAD_LETTER').length,
        cancelled: 0,
        ...options.counts,
      },
      deadLetters: {
        total: deadLetterItems.length,
        unprocessed: deadLetterItems.filter((d) => d.processingStatus === 'UNPROCESSED').length,
        oldestAgeMs: deadLetterItems.length > 0 ? 1_000 : null,
      },
      deliveryFailures: deadLetterItems.length,
      lastDeliveredAt: jobs.some((j) => j.deliveredAt) ? iso(T0) : null,
      escalation: { l2AfterMs: 10 * MIN, l3AfterMs: 30 * MIN },
      storage: { store: 'memory', degraded: false, failures: 0, lastErrorName: null, corruptedOnLoad: false },
      supervisor: { required: true, deployed: options.supervisorDeployed ?? false, maxTickAgeMs: 180_000 },
      jobs,
      deadLetterItems,
    },
  };
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function render(view: ReturnType<typeof deriveDashboardView>, t: (key: string) => string = (key) => key): string {
  return renderToStaticMarkup(createElement(MonitoringView, { view, t, dir: 'rtl', onRefresh: () => undefined }));
}

function viewOf(options: SnapshotOptions = {}, now = T0, staleAfterMs?: number) {
  return deriveDashboardView({ snapshot: snapshot(options), now, staleAfterMs });
}

describe('Monitoring dashboard — data derivation', () => {
  it('shows the overall status with the evidence that produced it', () => {
    const view = viewOf();
    expect(view.overall.status).toBe('HEALTHY');
    expect(view.overall.reasons).toEqual([]);
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-overall-status"');
    expect(html).toContain('monitoring.status.HEALTHY');
  });

  it('lists every expected instance, including one that never reported', () => {
    const view = viewOf({
      expected: ['api-1', 'api-2', 'api-3'],
      fleetStatus: 'WARNING',
      instances: [instance({ instanceId: 'api-1' }), instance({ instanceId: 'api-2' })],
    });
    expect(view.fleet?.instances.map((i) => i.instanceId)).toEqual(['api-1', 'api-2', 'api-3']);
    expect(view.fleet?.instances[2]?.health).toBe('NEVER_SEEN');
    expect(render(view)).toContain('data-testid="monitoring-instance-api-3"');
  });

  it('marks a silent instance and keeps the fleet at WARNING', () => {
    const view = viewOf({ silent: ['api-2'] });
    expect(view.fleet?.status).toBe('WARNING');
    expect(view.fleet?.silent).toBe(1);
    expect(view.overall.status).toBe('WARNING');
    expect(view.overall.reasons).toContain('fleet_warning');
    const html = render(view);
    expect(html).toContain('monitoring.instance.CRITICAL');
    expect(html).toContain('data-testid="monitoring-fleet-silent"');
  });

  it('is CRITICAL when every instance is silent', () => {
    const view = viewOf({ silent: ['api-1', 'api-2'] });
    expect(view.fleet?.status).toBe('CRITICAL');
    expect(view.overall.status).toBe('CRITICAL');
    expect(view.overall.reasons).toContain('fleet_critical');
    expect(render(view)).toContain('monitoring.fleet.status.CRITICAL');
  });

  it('shows an unknown instance from an active drift incident', () => {
    const view = viewOf({
      incidents: [
        incident({ id: 'inc-drift', rule: 'configuration_drift', target: 'api-9', severity: 'WARNING', scope: 'INSTANCE' }),
      ],
    });
    expect(view.fleet?.unknown).toBe(1);
    const row = view.fleet?.instances.find((i) => i.instanceId === 'api-9');
    expect(row?.known).toBe(false);
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-instance-api-9"');
    expect(html).toContain('monitoring.fleet.notInManifest');
  });

  it('reports a stalled scheduler and escalates the overall status', () => {
    const view = viewOf({ scheduler: 'STALLED', schedulerAgeMs: 40 * MIN });
    expect(view.scheduler?.health).toBe('STALLED');
    expect(view.overall.status).toBe('CRITICAL');
    expect(view.overall.reasons).toContain('scheduler_stalled');
    const html = render(view);
    expect(html).toContain('monitoring.scheduler.health.STALLED');
    expect(html).toContain('monitoring.scheduler.evidencePresent');
  });

  it('reports scheduler UNKNOWN as missing evidence, never as healthy', () => {
    const view = viewOf({ scheduler: 'UNKNOWN', schedulerAgeMs: null });
    expect(view.scheduler?.hasEvidence).toBe(false);
    expect(view.overall.status).toBe('WARNING');
    expect(view.overall.reasons).toContain('scheduler_unknown');
    const html = render(view);
    expect(html).toContain('monitoring.scheduler.evidenceMissing');
  });

  it('lists open incidents with severity, times and escalation level', () => {
    const open = incident({ id: 'inc-open' });
    const view = viewOf({ incidents: [open], jobs: [job({ incidentId: 'inc-open' }), job({ incidentId: 'inc-open', transition: 'ESCALATION_L2', level: 'L2' })] });
    expect(view.incidents?.open).toHaveLength(1);
    expect(view.incidents?.rows[0]?.escalation).toBe('L2');
    expect(view.incidents?.rows[0]?.delivery).toBe('DELIVERED');
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-incident-inc-open"');
    expect(html).toContain('monitoring.incidentStatus.OPEN');
    expect(html).toContain('monitoring.severity.CRITICAL');
  });

  it('lists resolved incidents separately and shows the close reason', () => {
    const resolved = incident({ id: 'inc-done', status: 'RESOLVED', resolvedAt: iso(T0 - MIN) });
    const view = viewOf({ incidents: [resolved] });
    expect(view.incidents?.resolved).toHaveLength(1);
    expect(view.incidents?.open).toHaveLength(0);
    const html = render(view);
    expect(html).toContain('monitoring.incidents.recovered');
  });

  it('keeps ACK distinct from recovery', () => {
    const acked = incident({ id: 'inc-ack', status: 'ACK', ackedAt: iso(T0 - MIN), ackedBy: 'operator' });
    const view = viewOf({ incidents: [acked] });
    expect(view.incidents?.acked).toHaveLength(1);
    expect(view.incidents?.resolved).toHaveLength(0);
    expect(view.incidents?.open).toHaveLength(0);
    // An acknowledged but unresolved incident must never yield HEALTHY.
    expect(view.overall.status).not.toBe('HEALTHY');
    const html = render(view);
    expect(html).toContain('monitoring.incidentStatus.ACK');
    expect(html).toContain('monitoring.incidents.stillOpen');
  });

  it('shows notification failures without hiding the incident', () => {
    const open = incident({ id: 'inc-open' });
    const view = viewOf({
      incidents: [open],
      jobs: [job({ incidentId: 'inc-open', status: 'DEAD_LETTER', deliveredAt: null, deliveredVia: null, deadLetteredAt: iso(T0) })],
      deadLetterItems: [deadLetter()],
    });
    expect(view.delivery?.failures).toBe(1);
    expect(view.incidents?.open).toHaveLength(1);
    expect(view.incidents?.rows[0]?.delivery).toBe('DEAD_LETTER');
    const html = render(view);
    expect(html).toContain('monitoring.deliveryState.DEAD_LETTER');
    expect(html).toContain('data-testid="monitoring-delivery-failures"');
  });

  it('shows the dead-letter backlog', () => {
    const view = viewOf({ deadLetterItems: [deadLetter(), deadLetter({ channel: 'backup' })] });
    expect(view.delivery?.deadLetters).toBe(2);
    expect(view.delivery?.unprocessed).toBe(2);
    expect(view.overall.reasons).toContain('delivery_backlog');
    expect(render(view)).toContain('data-testid="monitoring-delivery-deadletters"');
  });

  it('shows provider_unconfigured instead of pretending a channel works', () => {
    const view = viewOf({
      deadLetterItems: [deadLetter({ channel: 'primary', lastErrorClass: 'provider_unconfigured', attempts: 0 })],
    });
    expect(view.delivery?.primary).toBe('unconfigured');
    expect(view.delivery?.unconfigured).toBe(1);
    expect(view.delivery?.backup).toBe('unknown');
    const html = render(view);
    expect(html).toContain('monitoring.provider.unconfigured');
  });

  it('surfaces degraded monitoring storage', () => {
    const view = viewOf({ degraded: true });
    expect(view.health?.degraded).toBe(true);
    expect(view.overall.reasons).toContain('storage_degraded');
    expect(view.overall.status).toBe('WARNING');
    const html = render(view);
    expect(html).toContain('monitoring.health.degraded');
  });

  it('states that the independent supervisor is not deployed', () => {
    const view = viewOf({ supervisorDeployed: false });
    expect(view.health?.supervisorDeployed).toBe(false);
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-health-supervisor"');
    expect(html).toContain('monitoring.health.supervisorNotDeployed');
    expect(html).toContain('monitoring.limits.supervisor');
  });
});

describe('Monitoring dashboard — availability and freshness', () => {
  it('renders an explicit unavailable state when the source is missing', () => {
    const view = deriveDashboardView({ snapshot: null, reason: 'no_source', now: T0 });
    expect(view.availability).toBe('unavailable');
    expect(view.overall.status).toBe('UNKNOWN');
    expect(view.fleet).toBeNull();
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-unavailable"');
    expect(html).toContain('monitoring.reason.no_source');
  });

  it('reports a source outage as unavailable, not as a healthy system', () => {
    const view = deriveDashboardView({ snapshot: null, reason: 'source_error', now: T0 });
    expect(view.availability).toBe('unavailable');
    expect(view.reason).toBe('source_error');
    expect(view.overall.status).toBe('UNKNOWN');
    expect(view.overall.reasons).toContain('source_error');
  });

  it('never reports stale data as live, even when the fleet was healthy', () => {
    const view = viewOf({ generatedAt: T0 - 30 * MIN }, T0, 5 * MIN);
    expect(view.stale).toBe(true);
    expect(view.availability).toBe('cached');
    expect(view.overall.status).toBe('UNKNOWN');
    expect(view.overall.reasons).toContain('stale');
    const html = render(view);
    expect(html).toContain('data-testid="monitoring-stale-banner"');
    expect(html).toContain('monitoring.availability.cached');
  });

  it('treats the freshness boundary exactly', () => {
    expect(viewOf({ generatedAt: T0 - 5 * MIN }, T0, 5 * MIN).stale).toBe(false);
    expect(viewOf({ generatedAt: T0 - 5 * MIN - 1 }, T0, 5 * MIN).stale).toBe(true);
  });

  it('marks the delivery loop as stalled when it stops ticking', () => {
    const view = viewOf({ tickAgeMs: 10 * MIN });
    expect(view.health?.stalled).toBe(true);
    expect(view.overall.reasons).toContain('delivery_stalled');
    expect(render(view)).toContain('monitoring.health.stalledYes');
  });

  it('requires positive evidence for HEALTHY', () => {
    expect(overallStatus({ stale: false, fleet: 'HEALTHY', scheduler: 'RUNNING', open: 0, unprocessed: 0, degraded: false, stalled: false })).toBe('HEALTHY');
    expect(overallStatus({ stale: true, fleet: 'HEALTHY', scheduler: 'RUNNING', open: 0, unprocessed: 0, degraded: false, stalled: false })).toBe('UNKNOWN');
    expect(overallStatus({ stale: false, fleet: 'HEALTHY', scheduler: 'UNKNOWN', open: 0, unprocessed: 0, degraded: false, stalled: false })).toBe('WARNING');
    expect(overallStatus({ stale: false, fleet: 'UNCONFIGURED', scheduler: 'RUNNING', open: 0, unprocessed: 0, degraded: false, stalled: false })).toBe('WARNING');
    expect(overallStatus({ stale: false, fleet: 'HEALTHY', scheduler: 'DISABLED', open: 0, unprocessed: 0, degraded: false, stalled: false })).toBe('HEALTHY');
    expect(overallStatus({ stale: false, fleet: 'HEALTHY', scheduler: 'RUNNING', open: 1, unprocessed: 0, degraded: false, stalled: false })).toBe('WARNING');
  });

  it('formats ages into stable units', () => {
    expect(formatAgeMs(null)).toBeNull();
    expect(formatAgeMs(500)).toEqual({ n: 0, unit: 'now' });
    expect(formatAgeMs(45_000)).toEqual({ n: 45, unit: 'second' });
    expect(formatAgeMs(90_000)).toEqual({ n: 1, unit: 'minute' });
    expect(formatAgeMs(3 * 3_600_000)).toEqual({ n: 3, unit: 'hour' });
    expect(formatAgeMs(2 * 86_400_000)).toEqual({ n: 2, unit: 'day' });
  });
});

describe('Monitoring dashboard — read-only and security', () => {
  const html = render(viewOf({ incidents: [incident({ id: 'inc-open' })], jobs: [job({ incidentId: 'inc-open' })] }));

  it('renders no form, input or control other than the refresh button', () => {
    expect(html).not.toMatch(/<form/i);
    expect(html).not.toMatch(/<input/i);
    expect(html).not.toMatch(/<select/i);
    expect(html).not.toMatch(/<textarea/i);
    const buttons = html.match(/<button/gi) ?? [];
    expect(buttons).toHaveLength(1);
    expect(html).toContain('data-readonly="true"');
    expect(html).toContain('type="button"');
  });

  it('never renders a secret, a token or customer data', () => {
    const withIncident = render(
      viewOf({ incidents: [incident({ id: 'inc-open', target: 'api-1' })], deadLetterItems: [deadLetter()] }),
    );
    expect(withIncident).not.toMatch(/secret|hmac|bearer|jwt|api[_-]?key|password|iban|card_number/i);
    expect(withIncident).not.toMatch(/@[a-z0-9.-]+\.(com|tn|net)/i);
  });

  it('is RTL by default and responsive', () => {
    expect(html).toContain('dir="rtl"');
    expect(html).toMatch(/grid-cols-1/);
    expect(html).toMatch(/sm:grid-cols-4|md:grid-cols-2|sm:grid-cols-2/);
    expect(html).toContain('overflow-x-auto');
    expect(html).toContain('min-w-');
  });

  it('renders Arabic labels through the real dictionary', () => {
    const arabic = render(viewOf(), (key) => translate('ar', key));
    expect(arabic).toContain('لوحة مراقبة المنصة');
    expect(arabic).toContain('الحالة العامة');
    expect(arabic).toContain('مركز الحوادث');
    expect(arabic).not.toContain('monitoring.title');
  });

  it('has a translation for every key it renders, in all four locales', () => {
    const keys = [
      'monitoring.title',
      'monitoring.subtitle',
      'monitoring.refresh',
      'monitoring.lastUpdate',
      'monitoring.loading',
      'monitoring.never',
      'monitoring.staleNotice',
      'monitoring.unavailable.title',
      'monitoring.availability.live',
      'monitoring.availability.cached',
      'monitoring.availability.unavailable',
      'monitoring.reason.no_source',
      'monitoring.reason.source_error',
      'monitoring.reason.never_loaded',
      'monitoring.reason.stale',
      'monitoring.reason.no_evidence',
      'monitoring.reason.fleet_unconfigured',
      'monitoring.reason.fleet_critical',
      'monitoring.reason.fleet_warning',
      'monitoring.reason.scheduler_stalled',
      'monitoring.reason.scheduler_unknown',
      'monitoring.reason.incidents_active',
      'monitoring.reason.delivery_backlog',
      'monitoring.reason.storage_degraded',
      'monitoring.reason.delivery_stalled',
      'monitoring.status.HEALTHY',
      'monitoring.status.WARNING',
      'monitoring.status.CRITICAL',
      'monitoring.status.UNKNOWN',
      'monitoring.overall.title',
      'monitoring.overall.subtitle',
      'monitoring.overall.evidence',
      'monitoring.overall.noIssues',
      'monitoring.fleet.title',
      'monitoring.fleet.expected',
      'monitoring.fleet.healthy',
      'monitoring.fleet.silent',
      'monitoring.fleet.unknown',
      'monitoring.fleet.duplicates',
      'monitoring.fleet.instance',
      'monitoring.fleet.health',
      'monitoring.fleet.lastBeat',
      'monitoring.fleet.age',
      'monitoring.fleet.notInManifest',
      'monitoring.fleet.duplicate',
      'monitoring.fleet.empty',
      'monitoring.fleet.status.HEALTHY',
      'monitoring.fleet.status.WARNING',
      'monitoring.fleet.status.CRITICAL',
      'monitoring.fleet.status.UNCONFIGURED',
      'monitoring.instance.HEALTHY',
      'monitoring.instance.WARNING',
      'monitoring.instance.CRITICAL',
      'monitoring.instance.NEVER_SEEN',
      'monitoring.scheduler.title',
      'monitoring.scheduler.age',
      'monitoring.scheduler.threshold',
      'monitoring.scheduler.evidence',
      'monitoring.scheduler.evidencePresent',
      'monitoring.scheduler.evidenceMissing',
      'monitoring.scheduler.health.RUNNING',
      'monitoring.scheduler.health.STALLED',
      'monitoring.scheduler.health.DISABLED',
      'monitoring.scheduler.health.UNKNOWN',
      'monitoring.incidents.title',
      'monitoring.incidents.subtitle',
      'monitoring.incidents.open',
      'monitoring.incidents.acked',
      'monitoring.incidents.resolved',
      'monitoring.incidents.empty',
      'monitoring.incidents.escalation',
      'monitoring.incidents.openedAt',
      'monitoring.incidents.updatedAt',
      'monitoring.incidents.ackedAt',
      'monitoring.incidents.notAcked',
      'monitoring.incidents.closedReason',
      'monitoring.incidents.recovered',
      'monitoring.incidents.stillOpen',
      'monitoring.incidentStatus.OPEN',
      'monitoring.incidentStatus.ACK',
      'monitoring.incidentStatus.RESOLVED',
      'monitoring.severity.WARNING',
      'monitoring.severity.CRITICAL',
      'monitoring.delivery.title',
      'monitoring.delivery.subtitle',
      'monitoring.delivery.attempts',
      'monitoring.delivery.delivered',
      'monitoring.delivery.retrying',
      'monitoring.delivery.deadLetters',
      'monitoring.delivery.primary',
      'monitoring.delivery.backup',
      'monitoring.delivery.unconfigured',
      'monitoring.delivery.failures',
      'monitoring.delivery.unprocessed',
      'monitoring.delivery.lastDelivered',
      'monitoring.delivery.state',
      'monitoring.deliveryState.DELIVERED',
      'monitoring.deliveryState.PENDING',
      'monitoring.deliveryState.RETRYING',
      'monitoring.deliveryState.DEAD_LETTER',
      'monitoring.deliveryState.NONE',
      'monitoring.provider.ok',
      'monitoring.provider.failing',
      'monitoring.provider.unconfigured',
      'monitoring.provider.unknown',
      'monitoring.health.title',
      'monitoring.health.subtitle',
      'monitoring.health.lastEvaluation',
      'monitoring.health.evaluationAge',
      'monitoring.health.tickAge',
      'monitoring.health.stalled',
      'monitoring.health.stalledYes',
      'monitoring.health.stalledNo',
      'monitoring.health.storage',
      'monitoring.health.degraded',
      'monitoring.health.healthyStorage',
      'monitoring.health.supervisor',
      'monitoring.health.supervisorDeployed',
      'monitoring.health.supervisorNotDeployed',
      'monitoring.limits.title',
      'monitoring.limits.subtitle',
      'monitoring.limits.readOnly',
      'monitoring.limits.noSource',
      'monitoring.limits.supervisor',
      'monitoring.limits.storage',
      'monitoring.unit.now',
      'monitoring.unit.second',
      'monitoring.unit.minute',
      'monitoring.unit.hour',
      'monitoring.unit.day',
      'monitoring.error.title',
      'admin.monitoring',
    ];
    for (const locale of LOCALES) {
      for (const key of keys) {
        expect(translate(locale.code, key), `${locale.code}:${key}`).not.toBe(key);
      }
    }
  });
});

describe('Monitoring dashboard — sources and wiring', () => {
  it('the default source reports that no secure interface exists', async () => {
    const source = createUnavailableSource('no_source');
    expect(source.pollable).toBe(false);
    await expect(source.load()).rejects.toBeInstanceOf(MonitoringSourceError);
    await expect(source.load()).rejects.toMatchObject({ reason: 'no_source' });
  });

  it('polls only a source that declares itself pollable', async () => {
    const source = createPollingSource(async () => snapshot(), { id: 'test' });
    expect(source.pollable).toBe(true);
    await expect(source.load()).resolves.toMatchObject({ generatedAt: iso(T0) });
  });

  it('never targets the unauthenticated /state endpoint', () => {
    const files = [
      '../src/features/monitoring/source.ts',
      '../src/features/monitoring/derive.ts',
      '../src/features/monitoring/types.ts',
      '../src/features/monitoring/MonitoringView.tsx',
      '../src/pages/AdminMonitoringPage.tsx',
    ];
    for (const relative of files) {
      const text = readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
      expect(stripComments(text), relative).not.toMatch(/(['"\u0060])\/state\b/);
      expect(text, relative).not.toMatch(/https?:\/\//);
      expect(text, relative).not.toMatch(/\bfetch\s*\(/);
      expect(text, relative).not.toMatch(/process\.env/);
    }
  });

  it('performs no write, no operational and no financial call', () => {
    const files = [
      '../src/features/monitoring/source.ts',
      '../src/features/monitoring/MonitoringView.tsx',
      '../src/pages/AdminMonitoringPage.tsx',
    ];
    for (const relative of files) {
      const text = readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
      expect(text, relative).not.toMatch(/from '@\/lib\/api'/);
      expect(text, relative).not.toMatch(/\b(apiCall|api\.\w+)\s*\(/);
      expect(text, relative).not.toMatch(/method:\s*'(POST|PUT|PATCH|DELETE)'/);
      expect(stripComments(text), relative).not.toMatch(/\b(restart|shutdown|deleteAll|resend)\b|\.ack\(/i);
    }
  });

  it('is reachable only behind the admin guard', () => {
    const app = readFileSync(fileURLToPath(new URL('../src/App.tsx', import.meta.url)), 'utf8');
    const route = app.split('\n').find((line) => line.includes('path="/admin/monitoring"'));
    expect(route).toBeDefined();
    expect(route).toContain('<RequireAuth>');
    expect(route).toContain('<AdminOnly>');
  });
});
