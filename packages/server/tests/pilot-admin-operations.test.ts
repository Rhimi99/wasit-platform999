import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pilotRoutes } from '../src/modules/admin/pilot-routes.js';
import { setAuthUser, setContext, setDb } from '../src/lib/request-context.js';
import {
  MemoryPilotStore,
  PILOT_PROTOCOL,
  derivePilotStatus,
  emptyCondition,
  setPilotStore,
  type PilotConditionRecord,
} from '../src/lib/commercial-pilot/index.js';

/**
 * The admin operations centre, exercised over HTTP.
 *
 * The harness puts an identity on the request context and lets the real
 * requireAuth/requireRole middleware decide; the pilot store is a memory
 * instance, so nothing here touches a database or a real dataset.
 */

const OPERATOR = 'user-admin-1';

type Role = 'ADMIN' | 'SUPER_ADMIN' | 'CUSTOMER' | 'SUPPLIER' | 'MERCHANT' | 'COMPANY' | 'SUPPORT';

function appFor(role: Role | null) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    setDb(c, {} as never);
    setContext(c, {
      db: {} as never,
      user: role ? ({ id: OPERATOR, roles: [role], permissions: [] } as never) : null,
      traceId: 'test',
      ipAddress: '127.0.0.1',
      userAgent: 'vitest',
    });
    if (role) setAuthUser(c, { id: OPERATOR, roles: [role], permissions: [] } as never);
    await next();
  });
  app.route('/api/admin/pilot', pilotRoutes);
  app.onError((err, c) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return c.json({ success: false, error: { message: err.message } }, status as never);
  });
  return app;
}

const post = (app: Hono, path: string, body: unknown) =>
  app.fetch(
    new Request(`http://localhost/api/admin/pilot${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

const get = (app: Hono, path: string) => app.fetch(new Request(`http://localhost/api/admin/pilot${path}`));

const HASH = 'a'.repeat(64);

const TERMS = {
  deliveryBy: 'SELLER',
  custodianOfFunds: 'SELLER',
  paymentRoute: 'DIRECT_SELLER',
  offPlatform: false,
  deliveryFeeBy: 'BUYER',
};

const COSTS = {
  acquisition: { value: '0.00', evidence: 'MEASURED' },
  operations: { value: '0.50', evidence: 'MEASURED' },
  support: { value: '0.20', evidence: 'MEASURED' },
  compliance: { value: '0.10', evidence: 'MEASURED' },
};

function operation(id = 'SYN-op-0001', overrides: Record<string, unknown> = {}) {
  return {
    id,
    channel: 'B2C',
    scope: 'DOMESTIC',
    category: 'office-supplies',
    goodsValue: '250.00',
    sellerId: 'SYN-seller-001',
    buyerId: 'SYN-buyer-001',
    idempotencyKey: `SYN-key-${id}`,
    ...overrides,
  };
}

const PAYMENT = {
  status: 'PAID',
  provider: 'SyntheticPay',
  reference: 'SYN-ref-0001',
  feeAmount: '4.75',
  feeEvidence: 'MEASURED',
  refundFee: '0.00',
};

beforeEach(() => {
  setPilotStore(new MemoryPilotStore({ now: () => '2026-12-01T09:00:00.000Z' }));
});

afterEach(() => {
  setPilotStore(null);
});

describe('access — every role, every route', () => {
  const paths = [
    '/operations/dashboard',
    '/operations',
    '/conditions',
    '/parties',
    '/evidence',
    '/economics',
    '/events',
  ];

  it('refuses CUSTOMER, SUPPLIER, MERCHANT, COMPANY and SUPPORT on every read', async () => {
    for (const role of ['CUSTOMER', 'SUPPLIER', 'MERCHANT', 'COMPANY', 'SUPPORT'] as const) {
      const app = appFor(role);
      for (const path of paths) {
        const response = await get(app, path);
        expect(response.status, `${role} ${path}`).toBe(403);
      }
    }
  });

  it('refuses an unauthenticated caller with 401', async () => {
    const app = appFor(null);
    for (const path of paths) expect((await get(app, path)).status).toBe(401);
  });

  it('refuses the same roles on writes', async () => {
    for (const role of ['CUSTOMER', 'SUPPLIER', 'MERCHANT', 'COMPANY', 'SUPPORT'] as const) {
      const app = appFor(role);
      expect((await post(app, '/operations', operation())).status).toBe(403);
      expect((await post(app, '/parties', { id: 'SYN-x-0001', kind: 'B2C', role: 'BUYER', channel: 'B2C' })).status).toBe(403);
      expect(
        (await post(app, '/conditions/PAYMENT_PROVIDERS_UNKNOWN/close', { reason: 'a long enough reason here' })).status,
      ).toBe(403);
    }
  });

  it('lets ADMIN and SUPER_ADMIN read the centre', async () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN'] as const) {
      const app = appFor(role);
      for (const path of paths) expect((await get(app, path)).status, `${role} ${path}`).toBe(200);
    }
  });
});

describe('dashboard', () => {
  it('starts at NOT_STARTED with nothing recorded', async () => {
    const response = await get(appFor('SUPER_ADMIN'), '/operations/dashboard');
    const body = (await response.json()) as { data: { status: string; counts: { real: number; synthetic: number } } };
    expect(body.data.status).toBe('NOT_STARTED');
    expect(body.data.counts.real).toBe(0);
    expect(body.data.counts.synthetic).toBe(0);
  });

  it('reports the sample target and the five conditions', async () => {
    const response = await get(appFor('ADMIN'), '/operations/dashboard');
    const body = (await response.json()) as {
      data: {
        sample: { targetOrders: number; targetDays: number; percent: number; complete: boolean };
        conditions: { code: string; status: string }[];
        capabilities: Record<string, boolean>;
        gate: { decision: string; activation: string; reasons: string[]; reasonCodes: string[] };
      };
    };
    expect(body.data.sample.targetOrders).toBe(30);
    expect(body.data.sample.targetDays).toBe(14);
    expect(body.data.conditions).toHaveLength(5);
    expect(body.data.conditions.every((c) => c.status === 'OPEN')).toBe(true);
    expect(body.data.capabilities.canActivateMarket).toBe(false);
    expect(body.data.capabilities.canRecordRealTransaction).toBe(false);
    expect(body.data.gate.decision).toBe('REVIEW');
    expect(body.data.gate.activation).toBe('BLOCKED');
  });

  it('sends a translatable code beside every gate reason, in the same order', async () => {
    const body = (await (await get(appFor('ADMIN'), '/operations/dashboard')).json()) as {
      data: { gate: { reasons: string[]; reasonCodes: string[] }; conditions: { status: string }[] };
    };
    const { reasons, reasonCodes } = body.data.gate;
    expect(reasonCodes).toHaveLength(reasons.length);
    // Five conditions open, so the first reason is the one that names them.
    expect(reasonCodes[0]).toBe('CONDITIONS_OPEN');
    expect(body.data.conditions.filter((c) => c.status === 'OPEN')).toHaveLength(5);
    // Codes are stable identifiers, never prose: the interface translates them.
    expect(reasonCodes.every((c) => /^[A-Z_]+$/.test(c))).toBe(true);
  });

  it('separates synthetic from real in the counts', async () => {
    const app = appFor('SUPER_ADMIN');
    await post(app, '/operations', operation('SYN-op-syn1'));
    await advanceToRecord(app, 'SYN-op-syn1', true);
    await post(app, '/operations', operation('SYN-op-real', { idempotencyKey: 'SYN-key-real-0001' }));
    await advanceToRecord(app, 'SYN-op-real', false);

    const body = (await (await get(app, '/operations/dashboard')).json()) as {
      data: { counts: { real: number; synthetic: number; completed: number }; sample: { completed: number } };
    };
    expect(body.data.counts.real).toBe(1);
    expect(body.data.counts.synthetic).toBe(1);
    expect(body.data.counts.completed).toBe(1);
    expect(body.data.sample.completed).toBe(1);
  });
});

async function advanceToRecord(app: Hono, id: string, synthetic: boolean) {
  const steps: { step: string; [k: string]: unknown }[] = [
    { step: 'register_seller' },
    { step: 'list_offer' },
    { step: 'request_purchase' },
    { step: 'accept' },
    { step: 'confirm_terms', terms: TERMS },
    { step: 'compute_commission', policy: { sellerRate: '0.02', buyerRate: '0.02' }, treatment: 'HT' },
    { step: 'verify_payment', payment: PAYMENT },
    { step: 'issue_invoices' },
    { step: 'close' },
    { step: 'record', record: { synthetic, recordedBy: OPERATOR, recordedAt: '2026-12-01T09:00:00.000Z', costs: COSTS } },
  ];
  for (const body of steps) {
    const response = await post(app, `/operations/${id}/advance`, body);
    expect(response.status, `${id} ${body.step}: ${await response.clone().text()}`).toBe(200);
  }
}

describe('operations — the protocol is the only path', () => {
  it('opens an operation at NEW and lists the ten steps', async () => {
    const app = appFor('ADMIN');
    const created = await post(app, '/operations', operation());
    expect(created.status).toBe(201);

    const body = (await (await get(app, '/operations')).json()) as {
      data: { operations: { id: string; stage: string; steps: { stage: string; reached: boolean }[] }[] };
    };
    expect(body.data.operations).toHaveLength(1);
    expect(body.data.operations[0].stage).toBe('NEW');
    expect(body.data.operations[0].steps).toHaveLength(10);
    expect(body.data.operations[0].steps.filter((s) => s.reached)).toHaveLength(1);
  });

  it('refuses a step out of order with 409', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation());
    const response = await post(app, '/operations/SYN-op-0001/advance', { step: 'list_offer' });
    expect(response.status).toBe(409);
    expect(await response.text()).toMatch(/OUT_OF_ORDER/);
  });

  it('refuses a non-synthetic operation id at the schema', async () => {
    const app = appFor('ADMIN');
    const response = await post(app, '/operations', operation('op-0001', { sellerId: 'acme-sarl' }));
    expect(response.status).toBe(422);
  });

  it('refuses to record before the case is closed', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation());
    const response = await post(app, '/operations/SYN-op-0001/advance', {
      step: 'record',
      record: { synthetic: true, recordedBy: OPERATOR, recordedAt: '2026-12-01', costs: COSTS },
    });
    expect(response.status).toBe(409);
  });

  it('computes 2% + 2% and refuses a drifted policy', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation());
    for (const step of [
      { step: 'register_seller' },
      { step: 'list_offer' },
      { step: 'request_purchase' },
      { step: 'accept' },
      { step: 'confirm_terms', terms: TERMS },
    ]) {
      expect((await post(app, '/operations/SYN-op-0001/advance', step)).status).toBe(200);
    }
    const drifted = await post(app, '/operations/SYN-op-0001/advance', {
      step: 'compute_commission',
      policy: { sellerRate: '0.03', buyerRate: '0.02' },
    });
    expect(drifted.status).toBe(409);

    const ok = await post(app, '/operations/SYN-op-0001/advance', {
      step: 'compute_commission',
      policy: { sellerRate: '0.02', buyerRate: '0.02' },
    });
    const body = (await ok.json()) as { data: { commission: { sellerAmount: string; buyerAmount: string; totalAmount: string } } };
    expect(body.data.commission).toMatchObject({ sellerAmount: '5.00', buyerAmount: '5.00', totalAmount: '10.00' });
  });

  it('refuses off-platform terms and WASIT custody', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation());
    for (const step of [{ step: 'register_seller' }, { step: 'list_offer' }, { step: 'request_purchase' }, { step: 'accept' }]) {
      await post(app, '/operations/SYN-op-0001/advance', step);
    }
    const offPlatform = await post(app, '/operations/SYN-op-0001/advance', {
      step: 'confirm_terms',
      terms: { ...TERMS, offPlatform: true },
    });
    expect(offPlatform.status).toBe(409);

    const custody = await post(app, '/operations/SYN-op-0001/advance', {
      step: 'confirm_terms',
      terms: { ...TERMS, custodianOfFunds: 'WASIT' },
    });
    // WASIT is not a member of the enum, so the schema refuses it before the
    // protocol does. Either way it cannot be recorded.
    expect([409, 422]).toContain(custody.status);
  });

  it('records a completed operation and exposes its commission', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation());
    await advanceToRecord(app, 'SYN-op-0001', false);

    const body = (await (await get(app, '/operations')).json()) as {
      data: { operations: { stage: string; status: string; commission: string; evidence: { recorded: boolean } }[] };
    };
    expect(body.data.operations[0].stage).toBe('RECORDED');
    expect(body.data.operations[0].status).toBe('COMPLETED');
    expect(body.data.operations[0].commission).toBe('10.00');
    expect(body.data.operations[0].evidence.recorded).toBe(true);
  });

  it('reports a recorded operation at the last step, not at step zero', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation('SYN-op-index'));
    await advanceToRecord(app, 'SYN-op-index', false);

    const body = (await (await get(app, '/operations')).json()) as {
      data: { operations: { stage: string; stageIndex: number; steps: { reached: boolean }[] }[] };
    };
    const op = body.data.operations[0];
    expect(op.stage).toBe('RECORDED');
    expect(op.stageIndex).toBe(9);
    expect(op.steps.every((step) => step.reached)).toBe(true);
  });

  it('cancels an operation without producing commission', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation('SYN-op-cancel'));
    for (const step of [{ step: 'register_seller' }, { step: 'list_offer' }, { step: 'request_purchase' }, { step: 'accept' }]) {
      await post(app, '/operations/SYN-op-cancel/advance', step);
    }
    const cancelled = await post(app, '/operations/SYN-op-cancel/advance', { step: 'cancel', reason: 'buyer withdrew' });
    expect(cancelled.status).toBe(200);
    const body = (await cancelled.json()) as { data: { closedAs: string } };
    expect(body.data.closedAs).toBe('CANCELLED');
  });
});

describe('conditions — no closing without a document', () => {
  it('refuses to close an open condition with no evidence', async () => {
    const response = await post(appFor('ADMIN'), '/conditions/PAYMENT_PROVIDERS_UNKNOWN/close', {
      reason: 'we have a provider offer on file',
    });
    expect(response.status).toBe(409);
    expect(await response.text()).toMatch(/no evidence attached/);
  });

  it('refuses a placeholder hash', async () => {
    const response = await post(appFor('ADMIN'), '/conditions/PAYMENT_PROVIDERS_UNKNOWN/evidence', {
      reference: 'offer-2026-11',
      documentHash: 'not-a-hash',
      issuedAt: '2026-11-30',
    });
    expect(response.status).toBe(422);
  });

  it('attaches evidence, closes, and reopens with a reason', async () => {
    const app = appFor('SUPER_ADMIN');
    const attached = await post(app, '/conditions/PAYMENT_PROVIDERS_UNKNOWN/evidence', {
      reference: 'provider-offer-2026-11.pdf',
      documentHash: HASH,
      issuedAt: '2026-11-30',
      note: 'synthetic fixture, not a real offer',
    });
    expect(attached.status).toBe(201);

    const closed = await post(app, '/conditions/PAYMENT_PROVIDERS_UNKNOWN/close', {
      reason: 'the offer states fees and settlement terms',
    });
    expect(closed.status).toBe(200);
    expect(((await closed.json()) as { data: { status: string } }).data.status).toBe('CLOSED');

    const reopened = await post(app, '/conditions/PAYMENT_PROVIDERS_UNKNOWN/reopen', {
      reason: 'the provider changed its fee schedule',
    });
    expect(reopened.status).toBe(200);
    expect(((await reopened.json()) as { data: { status: string } }).data.status).toBe('OPEN');
  });

  it('records every condition change in the audit chain', async () => {
    const app = appFor('ADMIN');
    await post(app, '/conditions/COMPLIANCE_PROGRAMS_UNKNOWN/evidence', {
      reference: 'compliance-program-v1.pdf',
      documentHash: HASH,
      issuedAt: '2026-11-30',
    });
    await post(app, '/conditions/COMPLIANCE_PROGRAMS_UNKNOWN/close', { reason: 'the programme covers KYC and disputes' });

    const events = (await (await get(app, '/events')).json()) as {
      data: { entries: { action: string; recordId: string }[]; integrity: { ok: boolean } };
    };
    expect(events.data.integrity.ok).toBe(true);
    expect(events.data.entries.filter((e) => e.action === 'CONDITION_UPDATED')).toHaveLength(2);
  });

  it('keeps the pilot BLOCKED while any condition is open', async () => {
    const app = appFor('SUPER_ADMIN');
    const dashboard = (await (await get(app, '/operations/dashboard')).json()) as { data: { status: string } };
    expect(['PREPARATION', 'NOT_STARTED', 'BLOCKED']).toContain(dashboard.data.status);
    expect(dashboard.data.status).not.toBe('READY_FOR_APPROVAL');
  });

  it('derives READY_FOR_APPROVAL only when the four technical conditions are closed', () => {
    const closed = (code: string): PilotConditionRecord => ({
      ...emptyCondition(code as never, '2026-12-01'),
      status: 'CLOSED',
      evidence: [
        {
          id: 'EV-1',
          kind: 'LEGAL_REVIEW',
          reference: 'doc-ref-0001',
          documentHash: HASH,
          issuedAt: '2026-11-30',
          attachedAt: '2026-12-01',
          attachedBy: 'SYN-user',
          note: null,
        },
      ],
      reason: 'settled by the attached document',
    });
    const open = (code: string) => emptyCondition(code as never, '2026-12-01');
    const codes = [
      'TAX_COMMISSION_TREATMENT_UNRESOLVED',
      'PAYMENT_PROVIDERS_UNKNOWN',
      'COMPLIANCE_PROGRAMS_UNKNOWN',
      'LEGAL_CONTRACT_REVIEW_PENDING',
      'PLATFORM_OWNER_APPROVAL_MISSING',
    ];

    expect(
      derivePilotStatus({ hasData: true, sampleComplete: true, conditions: codes.map(closed) }),
    ).toBe('READY_FOR_APPROVAL');
    expect(
      derivePilotStatus({
        hasData: true,
        sampleComplete: true,
        conditions: [...codes.slice(0, 4).map(closed), open(codes[4])],
      }),
    ).toBe('READY_FOR_APPROVAL');
    expect(
      derivePilotStatus({ hasData: true, sampleComplete: true, conditions: codes.map(open) }),
    ).toBe('BLOCKED');
    expect(
      derivePilotStatus({ hasData: true, sampleComplete: false, conditions: codes.map(open) }),
    ).toBe('PREPARATION');
    expect(
      derivePilotStatus({ hasData: false, sampleComplete: false, conditions: codes.map(open) }),
    ).toBe('NOT_STARTED');
  });
});

describe('parties', () => {
  it('registers a synthetic party and refuses a duplicate', async () => {
    const app = appFor('ADMIN');
    const created = await post(app, '/parties', { id: 'SYN-seller-900', kind: 'B2B', role: 'SELLER', channel: 'B2B' });
    expect(created.status).toBe(201);
    const body = (await created.json()) as { data: { synthetic: boolean; eligible: boolean; verification: string } };
    expect(body.data.synthetic).toBe(true);
    expect(body.data.eligible).toBe(false);
    expect(body.data.verification).toBe('SYNTHETIC_UNVERIFIED');

    expect((await post(app, '/parties', { id: 'SYN-seller-900', kind: 'B2B', role: 'SELLER', channel: 'B2B' })).status).toBe(409);
  });

  it('refuses a real-looking identity and personal data', async () => {
    const app = appFor('ADMIN');
    expect((await post(app, '/parties', { id: 'seller@example.tn', kind: 'B2C', role: 'BUYER', channel: 'B2C' })).status).toBe(422);
    expect((await post(app, '/parties', { id: 'SYN-buyer-900', kind: 'B2C', role: 'BUYER', channel: 'B2C' })).status).toBe(201);
  });

  it('changes eligibility only with a reason', async () => {
    const app = appFor('ADMIN');
    await post(app, '/parties', { id: 'SYN-buyer-901', kind: 'B2C', role: 'BUYER', channel: 'B2C' });
    expect((await post(app, '/parties/SYN-buyer-901/eligibility', { eligible: true, reason: 'short' })).status).toBe(422);
    const ok = await post(app, '/parties/SYN-buyer-901/eligibility', {
      eligible: true,
      reason: 'synthetic party, ready for the rehearsal',
    });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { data: { eligible: boolean } }).data.eligible).toBe(true);
  });
});

describe('evidence and economics', () => {
  it('reports the five evidence classes and the four warnings', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation('SYN-op-ev'));
    await advanceToRecord(app, 'SYN-op-ev', false);

    const body = (await (await get(app, '/evidence')).json()) as {
      data: {
        classes: { evidence: string; fields: number }[];
        warnings: { code: string; count: number }[];
        rows: { field: string; evidence: string; source: string | null }[];
      };
    };
    expect(body.data.classes.map((c) => c.evidence)).toEqual(['MEASURED', 'VERIFIED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN']);
    expect(body.data.warnings.map((w) => w.code)).toEqual([
      'MEASURED_WITHOUT_SOURCE',
      'UNKNOWN_IS_NOT_ZERO',
      'ASSUMED_NOT_IN_RESULTS',
      'SYNTHETIC_NOT_IN_SAMPLE',
    ]);
    expect(body.data.warnings.find((w) => w.code === 'MEASURED_WITHOUT_SOURCE')?.count).toBe(0);
    expect(body.data.rows.every((r) => r.evidence !== 'MEASURED' || r.source !== null)).toBe(true);
    // The commission VAT rate is estimated, never verified.
    const vat = body.data.rows.find((r) => r.field === 'commission.taxRate');
    expect(vat?.evidence).toBe('ESTIMATED');
  });

  it('separates actual from synthetic in the economics panel', async () => {
    const app = appFor('ADMIN');
    await post(app, '/operations', operation('SYN-op-a'));
    await advanceToRecord(app, 'SYN-op-a', true);

    const body = (await (await get(app, '/economics')).json()) as {
      data: {
        actual: { metrics: { gmv: string; completed: number } };
        synthetic: { metrics: { gmv: string }; illustrativeOnly: boolean };
        conventions: { convention: string }[];
      };
    };
    expect(body.data.actual.metrics.gmv).toBe('0.00');
    expect(body.data.actual.metrics.completed).toBe(0);
    expect(body.data.synthetic.metrics.gmv).toBe('250.00');
    expect(body.data.synthetic.illustrativeOnly).toBe(true);
    expect(body.data.conventions.map((c) => c.convention)).toEqual(['HT', 'TTC', 'SPLIT']);
  });

  it('counts the fixed cost once in the projection', async () => {
    const app = appFor('SUPER_ADMIN');
    const evidence = (value: string) => ({
      value,
      evidence: 'MEASURED',
      source: 'synthetic fixture',
      measuredAt: '2026-12-01',
      currency: 'TND',
      unit: null,
      enteredBy: OPERATOR,
      note: null,
    });
    const put = await app.fetch(
      new Request('http://localhost/api/admin/pilot/fixed-costs', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          operationsMonthly: evidence('120'),
          complianceMonthly: evidence('80'),
          otherMonthly: evidence('20'),
          period: '2026-12',
        }),
      }),
    );
    expect(put.status).toBe(200);

    const body = (await (await get(app, '/economics')).json()) as {
      data: { actual: { report: { projection: { fixedMonthly: string } } }; fixedCosts: { period: string } };
    };
    expect(body.data.actual.report.projection.fixedMonthly).toBe('220.00');
    expect(body.data.fixedCosts.period).toBe('2026-12');
  });

  it('keeps the commission VAT at 19% ESTIMATED', () => {
    expect(PILOT_PROTOCOL.commissionVat.rate).toBe('0.19');
    expect(PILOT_PROTOCOL.commissionVat.evidence).toBe('ESTIMATED');
    expect(PILOT_PROTOCOL.commissionVat.settled).toBe(false);
  });
});

describe('event log', () => {
  it('records case, party and condition events with a valid chain', async () => {
    const app = appFor('ADMIN');
    await post(app, '/parties', { id: 'SYN-party-950', kind: 'B2C', role: 'BUYER', channel: 'B2C' });
    await post(app, '/operations', operation('SYN-op-log'));
    await post(app, '/operations/SYN-op-log/advance', { step: 'register_seller' });

    const body = (await (await get(app, '/events')).json()) as {
      data: {
        entries: { action: string }[];
        integrity: { ok: boolean; brokenAt: number | null };
        gateBlockers: string[];
        gateBlockerCodes: string[];
      };
    };
    expect(body.data.integrity).toEqual({ ok: true, brokenAt: null });
    expect(body.data.gateBlockerCodes).toHaveLength(body.data.gateBlockers.length);
    const actions = body.data.entries.map((e) => e.action);
    expect(actions).toContain('PARTY_REGISTERED');
    expect(actions).toContain('CASE_UPDATED');
    expect(body.data.gateBlockers.join(' ')).toMatch(/transition condition/);
  });

  it('exposes the gate blockers that keep the pilot at REVIEW', async () => {
    const body = (await (await get(appFor('ADMIN'), '/events')).json()) as { data: { gateBlockers: string[] } };
    expect(body.data.gateBlockers.length).toBeGreaterThan(0);
  });
});

describe('i18n', () => {
  it('has every new admin-centre key in ar, fr and en', () => {
    const file = readFileSync(join(process.cwd(), '..', 'web', 'src', 'lib', 'i18n.ts'), 'utf8');
    const keys = [
      'admin.pilotCenter.title',
      'admin.pilotCenter.status.NOT_STARTED',
      'admin.pilotCenter.status.PREPARATION',
      'admin.pilotCenter.status.BLOCKED',
      'admin.pilotCenter.status.READY_FOR_APPROVAL',
      'admin.pilotCenter.tabs.status',
      'admin.pilotCenter.tabs.conditions',
      'admin.pilotCenter.tabs.parties',
      'admin.pilotCenter.tabs.operations',
      'admin.pilotCenter.tabs.evidence',
      'admin.pilotCenter.tabs.economics',
      'admin.pilotCenter.tabs.events',
      'admin.pilotCenter.condition.close',
      'admin.pilotCenter.condition.attachEvidence',
      'admin.pilotCenter.condition.evidenceRequired',
      'admin.pilotCenter.evidence.warning.MEASURED_WITHOUT_SOURCE',
      'admin.pilotCenter.evidence.warning.UNKNOWN_IS_NOT_ZERO',
      'admin.pilotCenter.evidence.warning.ASSUMED_NOT_IN_RESULTS',
      'admin.pilotCenter.evidence.warning.SYNTHETIC_NOT_IN_SAMPLE',
      'admin.pilotCenter.activationBlocked',
      'admin.pilotCenter.notAnAuthorisation',
    ];
    for (const key of keys) {
      const occurrences = file.split(`'${key}'`).length - 1;
      expect(occurrences, `${key} must exist in at least 3 locales`).toBeGreaterThanOrEqual(3);
    }
  });
});
