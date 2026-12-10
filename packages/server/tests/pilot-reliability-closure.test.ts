import { Hono } from 'hono';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FilePilotStore,
  IdempotencyConflictError,
  MemoryPilotStore,
  computeMetrics,
  feasibilityReport,
  pilotGateInput,
  pilotGateSummary,
  setPilotStore,
  transactionFingerprint,
  type EvidencedValue,
  type FixedCostRecord,
  type PilotTransaction,
} from '../src/lib/commercial-pilot/index.js';
import { setAuthUser, setContext, setDb } from '../src/lib/request-context.js';
import { pilotRoutes } from '../src/modules/admin/pilot-routes.js';

/**
 * R1–R4 closure: idempotency, concurrent writers, role enforcement, and the
 * fixed-cost arithmetic. Synthetic data only; no database, no network.
 */

const POLICY = { sellerRate: '0.02', buyerRate: '0.02' };
const ACTOR = 'ops-tester';

function ev<T>(value: T | null, evidence: EvidencedValue<T>['evidence'], extra: Partial<EvidencedValue<T>> = {}): EvidencedValue<T> {
  return {
    value,
    evidence,
    source: evidence === 'MEASURED' || evidence === 'VERIFIED' ? 'synthetic fixture' : null,
    measuredAt: evidence === 'MEASURED' || evidence === 'VERIFIED' ? '2026-11-15' : null,
    currency: 'TND',
    unit: null,
    enteredBy: ACTOR,
    note: evidence === 'ASSUMED' || evidence === 'ESTIMATED' ? 'synthetic derivation' : null,
    ...extra,
  };
}

function makeTx(overrides: Partial<PilotTransaction> = {}): PilotTransaction {
  return {
    id: 'rel-0001-ab',
    occurredAt: '2026-11-10',
    market: 'TN',
    channel: 'B2C',
    scope: 'DOMESTIC',
    goodsValue: ev('250.00', 'MEASURED'),
    currency: 'TND',
    status: 'COMPLETED',
    commission: {
      sellerRate: '0.02',
      buyerRate: '0.02',
      sellerAmount: '5.00',
      buyerAmount: '5.00',
      totalAmount: '10.00',
      taxTreatment: 'UNKNOWN',
      taxRate: ev<string>(null, 'UNKNOWN'),
    },
    payment: {
      provider: ev('SyntheticPay', 'MEASURED', { unit: 'text' }),
      feeAmount: ev('4.75', 'MEASURED'),
      refundFee: ev('0', 'MEASURED'),
      settlementFee: ev('0', 'MEASURED'),
      status: 'PAID',
      reference: 'synthetic-ref',
    },
    costs: {
      acquisition: ev('0', 'MEASURED'),
      operations: ev('0.50', 'MEASURED'),
      support: ev('0.20', 'MEASURED'),
      compliance: ev('0.10', 'MEASURED'),
    },
    goodsVat: ev('47.50', 'MEASURED'),
    recordedAt: '2026-11-10T09:00:00Z',
    recordedBy: ACTOR,
    idempotencyKey: null,
    synthetic: false,
    ...overrides,
  };
}

function fixedCosts(overrides: Partial<FixedCostRecord> = {}): FixedCostRecord {
  return {
    period: '2026-11',
    operationsMonthly: ev('120.00', 'MEASURED'),
    complianceMonthly: ev('80.00', 'MEASURED'),
    otherMonthly: ev('20.00', 'MEASURED'),
    ...overrides,
  } as FixedCostRecord;
}

function harness() {
  const app = new Hono();
  app.use('*', async (c, next) => {
    setDb(c, {} as never);
    setContext(c, { db: {} as never, user: null, traceId: 'test', ipAddress: null, userAgent: null });
    await next();
  });
  app.route('/pilot', pilotRoutes);
  app.onError((err, c) =>
    c.json({ success: false, error: { message: err.message } }, (err as { statusCode?: 401 }).statusCode ?? 500),
  );
  return app;
}

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wasit-rel-'));
  file = join(dir, 'pilot.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  setPilotStore(null);
});

describe('R1 — idempotency', () => {
  it('counts a replayed key once and reports the replay', () => {
    const store = new MemoryPilotStore();
    const first = store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);
    expect(first.replayed).toBe(false);

    const second = store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);
    expect(second.replayed).toBe(true);
    expect(second.transaction.id).toBe('rel-0001-ab');

    expect(store.listTransactions()).toHaveLength(1);
    expect(store.audit()).toHaveLength(1);
    const metrics = computeMetrics(store.listTransactions());
    expect(metrics.commission.total).toBe('10.00');
    expect(metrics.gmv).toBe('250.00');
  });

  it('keeps the commission at 2% + 2% after ten replays', () => {
    const store = new MemoryPilotStore();
    for (let i = 0; i < 10; i += 1) {
      store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);
    }
    expect(computeMetrics(store.listTransactions()).commission.total).toBe('10.00');
  });

  it('refuses the same key with a different payload and audits the conflict', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);

    expect(() =>
      store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001', goodsValue: ev('300.00', 'MEASURED') }), ACTOR),
    ).toThrow(IdempotencyConflictError);

    // The conflict is recorded before the caller handles it, by the route.
    const conflicting = makeTx({ idempotencyKey: 'order-2026-0001', goodsValue: ev('300.00', 'MEASURED') });
    store.recordConflict({
      recordId: conflicting.id,
      actor: ACTOR,
      key: 'order-2026-0001',
      existingId: 'rel-0001-ab',
      incomingFingerprint: transactionFingerprint(conflicting),
      existingFingerprint: transactionFingerprint(makeTx()),
    });

    const entries = store.audit();
    expect(entries).toHaveLength(2);
    expect(entries[1].action).toBe('IDEMPOTENCY_CONFLICT');
    expect(entries[1].field).toBe('idempotencyKey');
    expect(entries[1].before).toMatchObject({ key: 'order-2026-0001', existingId: 'rel-0001-ab' });
    expect(store.listTransactions()).toHaveLength(1);
    expect(computeMetrics(store.listTransactions()).gmv).toBe('250.00');
    expect(store.verifyAudit().ok).toBe(true);
  });

  it('never merges two legitimate transactions that merely look alike', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);
    // Same date, same amount, same provider — a different act, different key.
    store.createTransaction(makeTx({ id: 'rel-0002-ab', idempotencyKey: 'order-2026-0002' }), ACTOR);

    expect(store.listTransactions()).toHaveLength(2);
    expect(computeMetrics(store.listTransactions()).gmv).toBe('500.00');
    expect(computeMetrics(store.listTransactions()).commission.total).toBe('20.00');
  });

  it('does not deduplicate records submitted without a key', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    store.createTransaction(makeTx({ id: 'rel-0002-ab' }), ACTOR);
    expect(store.listTransactions()).toHaveLength(2);
  });

  it('rejects a malformed idempotency key', () => {
    const store = new MemoryPilotStore();
    expect(() => store.createTransaction(makeTx({ idempotencyKey: 'short' }), ACTOR)).toThrow(/idempotencyKey/);
  });

  it('survives a replay across a reload', () => {
    const first = new FilePilotStore(file);
    first.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);

    const second = new FilePilotStore(file);
    const replay = second.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);
    expect(replay.replayed).toBe(true);
    expect(new FilePilotStore(file).listTransactions()).toHaveLength(1);
  });

  it('detects a conflicting replay across a reload', () => {
    const first = new FilePilotStore(file);
    first.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001' }), ACTOR);

    const second = new FilePilotStore(file);
    expect(() =>
      second.createTransaction(makeTx({ idempotencyKey: 'order-2026-0001', channel: 'B2B' }), ACTOR),
    ).toThrow(IdempotencyConflictError);
  });
});

describe('R2 — concurrent writers', () => {
  it('keeps both edits when two writers change different records', () => {
    const seed = new FilePilotStore(file);
    seed.createTransaction(makeTx({ id: 'rel-a', idempotencyKey: 'key-a-0001' }), ACTOR);
    seed.createTransaction(makeTx({ id: 'rel-b', idempotencyKey: 'key-b-0001' }), ACTOR);

    // Two independent store instances = two processes with their own memory.
    const writerA = new FilePilotStore(file);
    const writerB = new FilePilotStore(file);

    writerA.updateEvidence('rel-a', { 'payment.feeAmount': ev('5.00', 'MEASURED') }, 'writer-a', 'A correction');
    writerB.updateEvidence('rel-b', { 'payment.feeAmount': ev('6.00', 'MEASURED') }, 'writer-b', 'B correction');

    const reopened = new FilePilotStore(file);
    expect(reopened.getTransaction('rel-a')?.payment.feeAmount.value).toBe('5.00');
    expect(reopened.getTransaction('rel-b')?.payment.feeAmount.value).toBe('6.00');
    expect(reopened.verifyAudit()).toEqual({ ok: true, brokenAt: null });
    expect(reopened.audit().filter((e) => e.action === 'EVIDENCE_UPDATED')).toHaveLength(2);
  });

  it('does not lose a record written by a writer that loaded earlier', () => {
    const stale = new FilePilotStore(file);
    stale.createTransaction(makeTx({ id: 'rel-a', idempotencyKey: 'key-a-0001' }), ACTOR);

    const fresh = new FilePilotStore(file);
    fresh.createTransaction(makeTx({ id: 'rel-b', idempotencyKey: 'key-b-0001' }), ACTOR);

    // The stale writer had never seen rel-b; its next mutation must not drop it.
    stale.updateEvidence('rel-a', { status: 'PENDING' }, ACTOR, 'stale writer');

    const reopened = new FilePilotStore(file);
    expect(reopened.listTransactions().map((t) => t.id).sort()).toEqual(['rel-a', 'rel-b']);
    expect(reopened.verifyAudit().ok).toBe(true);
  });

  it('serialises ten interleaved writers without corruption', () => {
    const seed = new FilePilotStore(file);
    seed.createTransaction(makeTx({ id: 'rel-a', idempotencyKey: 'key-a-0001' }), ACTOR);
    seed.createTransaction(makeTx({ id: 'rel-b', idempotencyKey: 'key-b-0001' }), ACTOR);

    const writers = Array.from({ length: 10 }, () => new FilePilotStore(file));
    writers.forEach((writer, i) => {
      const target = i % 2 === 0 ? 'rel-a' : 'rel-b';
      writer.updateEvidence(target, { 'costs.operations': ev(`${1 + i}.00`, 'MEASURED') }, `w${i}`, `round ${i}`);
    });

    const reopened = new FilePilotStore(file);
    expect(reopened.audit().filter((e) => e.action === 'EVIDENCE_UPDATED')).toHaveLength(10);
    expect(reopened.verifyAudit()).toEqual({ ok: true, brokenAt: null });
    // Every write is present in the chain, in order.
    expect(reopened.audit().map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('keeps the hash chain valid after every concurrent write', () => {
    const seed = new FilePilotStore(file);
    seed.createTransaction(makeTx({ id: 'rel-a', idempotencyKey: 'key-a-0001' }), ACTOR);

    for (let i = 0; i < 5; i += 1) {
      const writer = new FilePilotStore(file);
      writer.updateEvidence('rel-a', { 'costs.support': ev(`${i}.50`, 'MEASURED') }, `w${i}`, null);
      expect(writer.verifyAudit().ok).toBe(true);
    }
    expect(new FilePilotStore(file).verifyAudit().ok).toBe(true);
  });

  it('counts a write that actually happened, and not a replay', () => {
    const store = new FilePilotStore(file);
    store.createTransaction(makeTx({ idempotencyKey: 'key-a-0001' }), ACTOR);
    const afterCreate = store.revision();
    store.createTransaction(makeTx({ idempotencyKey: 'key-a-0001' }), ACTOR);
    expect(store.revision()).toBe(afterCreate);
    expect(JSON.parse(readFileSync(file, 'utf8')).revision).toBe(afterCreate);
  });
});

describe('R3 — permissions', () => {
  function appWith(user: { id: string; roles: string[] } | null) {
    const app = new Hono();
    app.use('*', async (c, next) => {
      setDb(c, {} as never);
      setContext(c, {
        db: {} as never,
        user: user ? ({ id: user.id, roles: user.roles, permissions: [] } as never) : null,
        traceId: 'test',
        ipAddress: null,
        userAgent: null,
      });
      // A synthetic identity placed on the context. loadAuthUser() returns early
      // when no cookie is present, so the real requireAuth/requireRole middleware
      // makes the decision on these roles — the guard itself is not mocked.
      if (user) setAuthUser(c, { id: user.id, roles: user.roles, permissions: [] } as never);
      await next();
    });
    app.route('/pilot', pilotRoutes);
    app.onError((err, c) =>
      c.json({ success: false, error: { message: err.message } }, (err as { statusCode?: 401 }).statusCode ?? 500),
    );
    return app;
  }

  const post = (app: Hono) =>
    app.fetch(
      new Request('http://localhost/pilot/transactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(makeTx()),
      }),
    );

  const patch = (app: Hono) =>
    app.fetch(
      new Request('http://localhost/pilot/transactions/rel-0001-ab/evidence', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patch: { status: 'PENDING' }, reason: 'x' }),
      }),
    );

  it('refuses POST for CUSTOMER with 403', async () => {
    const response = await post(appWith({ id: 'u-customer', roles: ['CUSTOMER'] }));
    expect(response.status).toBe(403);
  });

  it('refuses PATCH for CUSTOMER with 403', async () => {
    const response = await patch(appWith({ id: 'u-customer', roles: ['CUSTOMER'] }));
    expect(response.status).toBe(403);
  });

  it('refuses every read for CUSTOMER', async () => {
    const app = appWith({ id: 'u-customer', roles: ['CUSTOMER'] });
    for (const path of ['/pilot/summary', '/pilot/transactions', '/pilot/audit', '/pilot/gate']) {
      const response = await app.fetch(new Request(`http://localhost${path}`));
      expect(response.status).toBe(403);
    }
  });

  it('refuses a supplier, a merchant and support', async () => {
    for (const role of ['SUPPLIER', 'MERCHANT', 'COMPANY', 'SUPPORT']) {
      const app = appWith({ id: `u-${role}`, roles: [role] });
      expect((await post(app)).status).toBe(403);
      expect((await patch(app)).status).toBe(403);
    }
  });

  it('refuses an unauthenticated caller with 401', async () => {
    const app = appWith(null);
    expect((await post(app)).status).toBe(401);
    expect((await patch(app)).status).toBe(401);
  });

  it('lets ADMIN read the desk', async () => {
    setPilotStore(new MemoryPilotStore());
    const app = appWith({ id: 'u-admin', roles: ['ADMIN'] });
    // /gate reads the commission policy from the database, which this harness
    // does not have; it is asserted on the write path below instead.
    for (const path of ['/pilot/summary', '/pilot/transactions', '/pilot/audit']) {
      expect((await app.fetch(new Request(`http://localhost${path}`))).status).toBe(200);
    }
  });

  it('lets SUPER_ADMIN read the desk', async () => {
    setPilotStore(new MemoryPilotStore());
    const app = appWith({ id: 'u-super', roles: ['SUPER_ADMIN'] });
    expect((await app.fetch(new Request('http://localhost/pilot/summary'))).status).toBe(200);
  });

  it('lets staff past the guard on write paths', async () => {
    setPilotStore(new MemoryPilotStore());
    const app = appWith({ id: 'u-admin', roles: ['ADMIN'] });
    // The handler needs the commission policy from the database, which this
    // harness does not have. Reaching that point — rather than 401/403 — is
    // what the guard decides, and that is what is asserted.
    for (const response of [await post(app), await patch(app)]) {
      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(403);
    }
  });
});

describe('R4 — costs counted once', () => {
  it('maps the operating fixed cost to exactly one gate field', () => {
    const metrics = computeMetrics([makeTx({ id: 'rel-a' })], fixedCosts());
    const input = pilotGateInput(metrics);

    expect(metrics.fixedCosts?.operations).toBe('120.00');
    expect(metrics.fixedCosts?.compliance).toBe('80.00');
    expect(metrics.fixedCosts?.other).toBe('20.00');
    expect(metrics.fixedCosts?.monthly).toBe('220.00');

    expect(input.operatingCostMonthly.value).toBe('140.00'); // 120 + 20, once
    expect(input.complianceCostMonthly.value).toBe('80.00');
    // The old bug sent 220 to both fields, counting 440 for 220 of costs.
    expect(Number(input.operatingCostMonthly.value) + Number(input.complianceCostMonthly.value)).toBe(220);
  });

  it('does not count the compliance fixed cost twice', () => {
    const onlyCompliance = computeMetrics([makeTx()], fixedCosts({ operationsMonthly: ev('0', 'MEASURED'), otherMonthly: ev('0', 'MEASURED') }));
    const input = pilotGateInput(onlyCompliance);
    expect(input.complianceCostMonthly.value).toBe('80.00');
    expect(input.operatingCostMonthly.value).toBe('0.00');
  });

  it('scales variable costs with the number of orders', () => {
    const one = computeMetrics([makeTx({ id: 'rel-a' })]);
    const three = computeMetrics([
      makeTx({ id: 'rel-a' }),
      makeTx({ id: 'rel-b' }),
      makeTx({ id: 'rel-c' }),
    ]);

    expect(one.costs.total).toBe('0.80');
    expect(three.costs.total).toBe('2.40');
    expect(one.contributionPerOrder).toBe(three.contributionPerOrder);
    expect(Number(three.netContribution)).toBeCloseTo(Number(one.netContribution) * 3, 2);
  });

  it('computes net profit and break-even once per fixed cost', () => {
    const metrics = computeMetrics(
      Array.from({ length: 10 }, (_, i) => makeTx({ id: `rel-${i}` })),
      fixedCosts(),
    );
    const report = feasibilityReport(metrics);
    const monthlyContribution = Number(report.projection.monthly.contribution);

    // 10 orders over 1 day → 300/month at 4.45 each = 1335.00
    expect(report.projection.ordersPerMonth).toBe(300);
    expect(monthlyContribution).toBeCloseTo(1335, 2);
    expect(report.projection.fixedMonthly).toBe('220.00');
    expect(Number(report.projection.monthlyAfterFixed)).toBeCloseTo(1335 - 220, 2);
    expect(report.projection.breakEvenOrders).toBe(Math.ceil(220 / 4.45));
  });

  it('keeps the gate verdict unchanged by the fix', () => {
    const metrics = computeMetrics([makeTx()], fixedCosts());
    const summary = pilotGateSummary(metrics, feasibilityReport(metrics));
    expect(summary.basis).not.toBe('EVIDENCE');
    expect(summary.caveats.length).toBeGreaterThan(0);
  });
});
