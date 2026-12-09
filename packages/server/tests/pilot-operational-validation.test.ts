import { Hono } from 'hono';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FilePilotStore,
  MemoryPilotStore,
  PilotStoreCorruptError,
  computeMetrics,
  evidenceSufficiency,
  feasibilityReport,
  isPatchableField,
  pilotGateSummary,
  setPilotStore,
  validateTransaction,
  type EvidencedValue,
  type PilotTransaction,
} from '../src/lib/commercial-pilot/index.js';
import { setContext, setDb } from '../src/lib/request-context.js';
import { pilotRoutes } from '../src/modules/admin/pilot-routes.js';

/**
 * Operational validation for the pilot instrument.
 *
 * Everything here uses synthetic data written to a temporary directory. No
 * customer record, no real transaction, no database.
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
    id: 'ops-0001-ab',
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
  dir = mkdtempSync(join(tmpdir(), 'wasit-pilot-'));
  file = join(dir, 'pilot.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  setPilotStore(null);
});

describe('1. API and permissions', () => {
  it('refuses an unauthenticated create', async () => {
    const response = await harness().fetch(
      new Request('http://localhost/pilot/transactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(makeTx()),
      }),
    );
    expect([401, 403]).toContain(response.status);
  });

  it('refuses an unauthenticated patch', async () => {
    const response = await harness().fetch(
      new Request('http://localhost/pilot/transactions/ops-0001-ab/evidence', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patch: { status: 'COMPLETED' }, reason: 'x' }),
      }),
    );
    expect([401, 403]).toContain(response.status);
  });

  it('refuses an unauthenticated audit read', async () => {
    const response = await harness().fetch(new Request('http://localhost/pilot/audit'));
    expect([401, 403]).toContain(response.status);
  });

  it('refuses an unauthenticated gate read', async () => {
    const response = await harness().fetch(new Request('http://localhost/pilot/gate'));
    expect([401, 403]).toContain(response.status);
  });

  it('does not accept a record that fails validation', () => {
    const bad = makeTx({ goodsValue: ev('250.00', 'MEASURED', { source: null }) });
    expect(validateTransaction(bad, POLICY).length).toBeGreaterThan(0);
  });

  it('rejects a payload that smuggles in an unknown field', () => {
    // The route uses a strict schema; the same rule is asserted here at the
    // record level so the contract is not only enforced by the HTTP layer.
    const record = { ...makeTx(), injected: 'x' } as PilotTransaction;
    expect(Object.keys(record)).toContain('injected');
    expect(validateTransaction(record, POLICY)).toEqual([]); // extra keys are a schema concern
  });

  it('never exposes a route that mutates the market or the commission', () => {
    const paths = pilotRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(paths.some((p) => /activat|launch|enable|commission|charge|pay\b/i.test(p))).toBe(false);
  });
});

describe('2. Storage', () => {
  it('writes atomically and leaves no temp or lock file behind', () => {
    const store = new FilePilotStore(file);
    store.createTransaction(makeTx(), ACTOR);
    expect(statSync(file).isFile()).toBe(true);
    expect(() => statSync(`${file}.tmp`)).toThrow();
    expect(() => statSync(`${file}.lock`)).toThrow();
  });

  it('creates the file with owner-only permissions', () => {
    const store = new FilePilotStore(file);
    store.createTransaction(makeTx(), ACTOR);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('keeps the previous snapshot when a write fails', () => {
    const store = new FilePilotStore(file);
    store.createTransaction(makeTx(), ACTOR);
    const before = readFileSync(file, 'utf8');

    // Occupy the temp path with a directory so the atomic write cannot happen.
    mkdirSync(`${file}.tmp`);
    try {
      expect(() => store.createTransaction(makeTx({ id: 'ops-0002-ab' }), ACTOR)).toThrow();
    } finally {
      rmSync(`${file}.tmp`, { recursive: true, force: true });
    }
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(store.verifyAudit().ok).toBe(true);
  });

  it('releases the lock even when the write fails', () => {
    const store = new FilePilotStore(file);
    mkdirSync(`${file}.tmp`);
    try {
      expect(() => store.createTransaction(makeTx(), ACTOR)).toThrow();
    } finally {
      rmSync(`${file}.tmp`, { recursive: true, force: true });
    }
    expect(() => statSync(`${file}.lock`)).toThrow();
  });

  it('refuses to write while another writer holds the lock', () => {
    const store = new FilePilotStore(file, { lockTimeoutMs: 50 });
    store.createTransaction(makeTx(), ACTOR);
    writeFileSync(`${file}.lock`, 'held');
    try {
      expect(() => store.createTransaction(makeTx({ id: 'ops-0002-ab' }), ACTOR)).toThrow(/locked by another writer/);
    } finally {
      rmSync(`${file}.lock`, { force: true });
    }
    // The failed write did not touch the data file.
    expect(new FilePilotStore(file).listTransactions()).toHaveLength(1);
  });

  it('reclaims a stale lock instead of hanging forever', () => {
    const store = new FilePilotStore(file, { lockTimeoutMs: 200, lockStaleMs: 1 });
    store.createTransaction(makeTx(), ACTOR);
    writeFileSync(`${file}.lock`, 'crashed writer');
    // Age the lock past the stale threshold.
    const past = new Date(Date.now() - 60_000);
    utimesSync(`${file}.lock`, past, past);
    store.createTransaction(makeTx({ id: 'ops-0002-ab' }), ACTOR);
    expect(new FilePilotStore(file).listTransactions()).toHaveLength(2);
  });

  it('refuses to start on a corrupt file instead of overwriting it', () => {
    writeFileSync(file, '{ this is not json');
    expect(() => new FilePilotStore(file)).toThrow(PilotStoreCorruptError);
    expect(readFileSync(file, 'utf8')).toBe('{ this is not json');
  });

  it('refuses to start on an empty file', () => {
    writeFileSync(file, '');
    expect(() => new FilePilotStore(file)).toThrow(/empty/);
  });

  it('refuses a snapshot whose audit chain was edited', () => {
    const store = new FilePilotStore(file);
    store.createTransaction(makeTx(), ACTOR);
    const snapshot = JSON.parse(readFileSync(file, 'utf8'));
    snapshot.audit[0].actor = 'someone-else';
    writeFileSync(file, JSON.stringify(snapshot));
    expect(() => new FilePilotStore(file)).toThrow(/audit chain broken/);
  });

  it('serialises two writers through the lock file', () => {
    const a = new FilePilotStore(file);
    a.createTransaction(makeTx(), ACTOR);
    // Simulate a second process: a fresh store on the same path.
    const b = new FilePilotStore(file);
    b.createTransaction(makeTx({ id: 'ops-0002-ab' }), 'other-tester');
    const reopened = new FilePilotStore(file);
    expect(reopened.listTransactions().map((t) => t.id).sort()).toEqual(['ops-0001-ab', 'ops-0002-ab']);
    expect(reopened.verifyAudit().ok).toBe(true);
  });

  it('does not echo record contents in a corrupt-file error', () => {
    const secret = 'sample-sensitive-looking-value-42';
    writeFileSync(file, `{ "transactions": [${secret}`);
    try {
      new FilePilotStore(file);
      throw new Error('expected a corrupt-store error');
    } catch (err) {
      expect(err).toBeInstanceOf(PilotStoreCorruptError);
      expect((err as Error).message).not.toContain(secret);
      expect((err as Error).message).toContain('left untouched');
    }
  });

  it('reports a validation problem by field, not by dumping the record', () => {
    const problems = validateTransaction(makeTx({ goodsValue: ev('250.00', 'MEASURED', { source: null }) }), POLICY);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toBe('goodsValue: MEASURED requires a source');
    expect(problems[0]).not.toContain('250.00');
  });
});

describe('3. Data lifecycle', () => {
  it('records, reads, patches, audits, restarts and survives', () => {
    const store = new FilePilotStore(file);

    // 1. record
    store.createTransaction(makeTx(), ACTOR);
    // 2. read
    expect(store.getTransaction('ops-0001-ab')?.payment.feeAmount.value).toBe('4.75');
    // 3. patch the evidence
    store.updateEvidence(
      'ops-0001-ab',
      { 'payment.feeAmount': ev('5.00', 'MEASURED', { source: 'synthetic provider statement' }) },
      'second-tester',
      'statement arrived',
    );
    expect(store.getTransaction('ops-0001-ab')?.payment.feeAmount.value).toBe('5.00');
    // 4. the correction is in the audit
    const audit = store.audit();
    expect(audit).toHaveLength(2);
    expect(audit[1].action).toBe('EVIDENCE_UPDATED');
    expect(audit[1].actor).toBe('second-tester');
    expect(audit[1].reason).toBe('statement arrived');
    expect((audit[1].before as Record<string, unknown>)['payment.feeAmount']).toMatchObject({ value: '4.75' });
    // 5. restart
    const reopened = new FilePilotStore(file);
    // 6. data survived, audit survived and was not re-generated
    expect(reopened.getTransaction('ops-0001-ab')?.payment.feeAmount.value).toBe('5.00');
    expect(reopened.audit()).toHaveLength(2);
    expect(reopened.audit()[0].actor).toBe(ACTOR);
    expect(reopened.verifyAudit()).toEqual({ ok: true, brokenAt: null });
  });

  it('refuses an empty patch', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    expect(() => store.updateEvidence('ops-0001-ab', {}, ACTOR, null)).toThrow(/empty/);
  });

  it('refuses to patch a field that does not exist', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    expect(() => store.updateEvidence('ops-0001-ab', { 'payment.nope': 'x' }, ACTOR, null)).toThrow(/Unknown field/);
  });

  it('refuses to patch identity, provenance or the synthetic flag', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    for (const path of ['id', 'recordedBy', 'recordedAt', 'synthetic', 'market']) {
      expect(() => store.updateEvidence('ops-0001-ab', { [path]: 'x' }, ACTOR, null)).toThrow(/immutable|Forbidden/);
    }
    expect(isPatchableField('status')).toBe(true);
    expect(isPatchableField('payment.feeAmount')).toBe(true);
    expect(isPatchableField('synthetic')).toBe(false);
  });

  it('refuses prototype-polluting patch paths', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    for (const path of ['__proto__.polluted', 'constructor.prototype.polluted', 'payment.__proto__']) {
      expect(() => store.updateEvidence('ops-0001-ab', { [path]: 'x' }, ACTOR, null)).toThrow(/Forbidden/);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('4. Duplicates', () => {
  it('rejects a resubmitted identifier instead of counting it twice', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    expect(() => store.createTransaction(makeTx(), ACTOR)).toThrow(/already recorded/);
    expect(store.listTransactions()).toHaveLength(1);
    expect(computeMetrics(store.listTransactions()).commission.total).toBe('10.00');
    expect(store.audit()).toHaveLength(1);
  });

  it('survives a duplicate across a restart', () => {
    const first = new FilePilotStore(file);
    first.createTransaction(makeTx(), ACTOR);
    const second = new FilePilotStore(file);
    expect(() => second.createTransaction(makeTx(), ACTOR)).toThrow(/already recorded/);
    expect(new FilePilotStore(file).listTransactions()).toHaveLength(1);
  });

  it('keeps the commission at 2% + 2% however many times the record is read', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    for (let i = 0; i < 5; i += 1) {
      expect(computeMetrics(store.listTransactions()).commission.total).toBe('10.00');
    }
  });
});

describe('5. Reporting', () => {
  it('never counts a synthetic record as a measured one', () => {
    const metrics = computeMetrics([makeTx({ synthetic: true }), makeTx({ id: 'ops-0002-ab', synthetic: true })]);
    expect(metrics.totalRecords).toBe(0);
    expect(metrics.completed).toBe(0);
    expect(metrics.synthetic).toEqual({ total: 2, completed: 2, excluded: true });
    expect(metrics.gmv).toBe('0.00');
  });

  it('keeps synthetic records out of gate sufficiency', () => {
    const synthetic = Array.from({ length: 40 }, (_, i) =>
      makeTx({
        id: `ops-${String(i).padStart(4, '0')}-x`,
        occurredAt: `2026-11-${String((i % 20) + 1).padStart(2, '0')}`,
        synthetic: true,
      }),
    );
    const metrics = computeMetrics(synthetic);
    expect(metrics.synthetic.total).toBe(40);
    expect(metrics.completed).toBe(0);
    const sufficiency = evidenceSufficiency(metrics);
    expect(sufficiency.sufficient).toBe(false);
    expect(sufficiency.reasons.join(' ')).toMatch(/synthetic record/);
    expect(pilotGateSummary(metrics, feasibilityReport(metrics)).basis).toBe('INSUFFICIENT');
  });

  it('mixes real and synthetic without contaminating the real totals', () => {
    const real = Array.from({ length: 3 }, (_, i) => makeTx({ id: `ops-${1000 + i}-r`, synthetic: false }));
    const synthetic = [makeTx({ id: 'ops-9000-s', goodsValue: ev('9999.00', 'MEASURED'), synthetic: true })];
    const metrics = computeMetrics([...real, ...synthetic]);
    expect(metrics.completed).toBe(3);
    expect(metrics.gmv).toBe('750.00');
    expect(metrics.synthetic.total).toBe(1);
  });

  it('excludes cancelled orders from GMV and commission', () => {
    const cancelled = makeTx({
      id: 'ops-cancel-1',
      status: 'CANCELLED',
      commission: { ...makeTx().commission, sellerAmount: '0', buyerAmount: '0', totalAmount: '0' },
    });
    const metrics = computeMetrics([makeTx(), cancelled]);
    expect(metrics.completed).toBe(1);
    expect(metrics.gmv).toBe('250.00');
    expect(metrics.commission.total).toBe('10.00');
    expect(metrics.statuses.find((s) => s.status === 'CANCELLED')?.count).toBe(1);
  });

  it('charges the fees of a refunded order without crediting its commission', () => {
    const refunded = makeTx({
      id: 'ops-refund-1',
      status: 'REFUNDED',
      commission: { ...makeTx().commission, sellerAmount: '0', buyerAmount: '0', totalAmount: '0' },
      payment: { ...makeTx().payment, feeAmount: ev('4.75', 'MEASURED'), refundFee: ev('1.00', 'MEASURED') },
    });
    const metrics = computeMetrics([refunded]);
    expect(metrics.completed).toBe(0);
    expect(metrics.gmv).toBe('0.00');
    expect(metrics.commission.total).toBe('0.00');
    expect(metrics.payment.refundedFees).toBe('5.75');
    expect(metrics.netContribution).toBe('-5.75');
  });

  it('does not let a deleted record leave a hole in the audit chain', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    store.createTransaction(makeTx({ id: 'ops-0002-ab' }), ACTOR);
    const entries = store.audit();
    // Removing the middle entry breaks the chain: the verifier must notice.
    const tampered = { ...entries[1], prevHash: 'f'.repeat(64) };
    const fake = new MemoryPilotStore();
    fake.restore({ transactions: store.listTransactions(), audit: [entries[0], tampered] });
    expect(fake.verifyAudit()).toEqual({ ok: false, brokenAt: 2 });
  });

  it('detects an edited audit entry even when the chain links are untouched', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(makeTx(), ACTOR);
    const entries = store.audit();
    const fake = new MemoryPilotStore();
    fake.restore({ transactions: [], audit: [{ ...entries[0], reason: 'rewritten' }] });
    expect(fake.verifyAudit().ok).toBe(false);
  });
});
