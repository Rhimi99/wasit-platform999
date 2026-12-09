import { Hono } from 'hono';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  MemoryPilotStore,
  computeMetrics,
  evidenceSufficiency,
  feasibilityReport,
  isOpaqueId,
  pilotGateInput,
  pilotGateSummary,
  setPilotStore,
  transactionEconomics,
  unknownFields,
  validateFixedCosts,
  validateTransaction,
  type EvidencedValue,
  type PilotTransaction,
} from '../src/lib/commercial-pilot/index.js';
import { setContext, setDb } from '../src/lib/request-context.js';
import { pilotRoutes } from '../src/modules/admin/pilot-routes.js';
import { evaluateOne } from '../src/lib/market-entry/index.js';

/**
 * The pilot instrument is only worth having if it refuses bad data. These tests
 * are mostly about refusal.
 */

const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE' };
const ACTOR = 'staff-1';

function ev<T>(value: T | null, evidence: EvidencedValue<T>['evidence'], extra: Partial<EvidencedValue<T>> = {}): EvidencedValue<T> {
  return {
    value,
    evidence,
    source: evidence === 'MEASURED' || evidence === 'VERIFIED' ? 'Paymee statement 2026-11' : null,
    measuredAt: evidence === 'MEASURED' || evidence === 'VERIFIED' ? '2026-11-15' : null,
    currency: 'TND',
    unit: null,
    enteredBy: ACTOR,
    note: evidence === 'ASSUMED' || evidence === 'ESTIMATED' ? 'derivation recorded' : null,
    ...extra,
  };
}

function makeTx(overrides: Partial<PilotTransaction> = {}): PilotTransaction {
  const goods = '250.00';
  return {
    id: 'tn-0001-ab',
    occurredAt: '2026-11-10',
    market: 'TN',
    channel: 'B2C',
    scope: 'DOMESTIC',
    goodsValue: ev(goods, 'MEASURED'),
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
      provider: ev('Paymee', 'MEASURED', { unit: 'text' }),
      feeAmount: ev('4.75', 'MEASURED'),
      refundFee: ev('0', 'MEASURED'),
      settlementFee: ev('0', 'MEASURED'),
      status: 'PAID',
      reference: 'pm-ref-1',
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

describe('the instrument refuses measurements without evidence', () => {
  it('accepts a fully evidenced record', () => {
    expect(validateTransaction(makeTx(), POLICY)).toEqual([]);
  });

  it('rejects MEASURED with no source', () => {
    const tx = makeTx({ goodsValue: ev('250.00', 'MEASURED', { source: null }) });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/goodsValue: MEASURED requires a source/);
  });

  it('rejects MEASURED with no measurement date', () => {
    const tx = makeTx({ goodsValue: ev('250.00', 'MEASURED', { measuredAt: null }) });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/requires measuredAt/);
  });

  it('rejects an anonymous record: every value needs an author', () => {
    const tx = makeTx({ goodsValue: ev('250.00', 'MEASURED', { enteredBy: '' }) });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/enteredBy is required/);
  });

  it('rejects an assumption with no explanation', () => {
    const tx = makeTx({ costs: { ...makeTx().costs, support: ev('0.20', 'ASSUMED', { note: null }) } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/ASSUMED requires a note/);
  });

  it('rejects an estimate with neither source nor derivation', () => {
    const tx = makeTx({ costs: { ...makeTx().costs, support: ev('0.20', 'ESTIMATED', { note: null, source: null }) } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/ESTIMATED requires a source or a derivation note/);
  });
});

describe('UNKNOWN never becomes zero', () => {
  it('rejects an UNKNOWN that carries a value', () => {
    const tx = makeTx({ payment: { ...makeTx().payment, feeAmount: ev('0', 'UNKNOWN') } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/UNKNOWN must carry null/);
  });

  it('does not let an UNKNOWN fee enter the totals as zero', () => {
    const tx = makeTx({ payment: { ...makeTx().payment, feeAmount: ev<string>(null, 'UNKNOWN') } });
    const metrics = computeMetrics([tx]);
    expect(metrics.payment.fees).toBe('0.00');
    expect(metrics.payment.hasUnknownFees).toBe(true);
    expect(metrics.missing.some((m) => m.field === 'payment.feeAmount')).toBe(true);
  });

  it('downgrades confidence when a fee is missing', () => {
    const rows = Array.from({ length: 40 }, (_, i) =>
      makeTx({
        id: `tn-${String(i).padStart(4, '0')}-x`,
        occurredAt: `2026-11-${String((i % 20) + 1).padStart(2, '0')}`,
        payment: { ...makeTx().payment, feeAmount: i === 0 ? ev<string>(null, 'UNKNOWN') : ev('4.75', 'MEASURED') },
      }),
    );
    const metrics = computeMetrics(rows);
    expect(metrics.confidence).not.toBe('HIGH');
    expect(metrics.confidenceReasons.join(' ')).toMatch(/no measured payment fee/);
  });
});

describe('assumptions are never mixed into measurements', () => {
  it('keeps an ASSUMED cost visible instead of passing it off as measured', () => {
    const tx = makeTx({ costs: { ...makeTx().costs, support: ev('0.20', 'ASSUMED') } });
    const metrics = computeMetrics([tx]);
    // One record is never a sample: the assumption does not raise confidence.
    expect(metrics.confidence).toBe('NONE');
    expect(metrics.confidenceReasons.join(' ')).toMatch(/Only 1 completed transactions/);
    // And it is not reported as missing either — it is a value, just a weak one.
    expect(metrics.missing.map((m) => m.field)).not.toContain('costs.support');
  });

  it('keeps a record with UNKNOWN fields out of the "complete" claim', () => {
    const tx = makeTx({ commission: { ...makeTx().commission, taxRate: ev<string>(null, 'UNKNOWN') } });
    expect(unknownFields(tx)).toContain('commission.taxRate');
    const metrics = computeMetrics([tx]);
    expect(metrics.missing.map((m) => m.field)).toContain('commission.taxRate');
  });
});

describe('2% + 2%, and only 2% + 2%', () => {
  it('accepts the policy rates', () => {
    expect(validateTransaction(makeTx(), POLICY)).toEqual([]);
  });

  it('rejects a record that invented its own rates', () => {
    const tx = makeTx({
      commission: { ...makeTx().commission, sellerRate: '0.03', sellerAmount: '7.50', totalAmount: '12.50' },
    });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/policy says 0.02\/0.02/);
  });

  it('rejects amounts that do not match the rates', () => {
    const tx = makeTx({ commission: { ...makeTx().commission, sellerAmount: '6.00', totalAmount: '11.00' } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/sellerAmount/);
  });

  it('computes 5.00 + 5.00 on a 250 basket', () => {
    const metrics = computeMetrics([makeTx()]);
    expect(metrics.commission.seller).toBe('5.00');
    expect(metrics.commission.buyer).toBe('5.00');
    expect(metrics.commission.total).toBe('10.00');
    expect(metrics.commission.integrityOk).toBe(true);
  });

  it('refuses commission on a cancelled transaction', () => {
    const tx = makeTx({ status: 'CANCELLED' });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/CANCELLED transaction cannot carry commission/);
  });
});

describe('goods VAT and commission VAT stay apart', () => {
  it('reports goods VAT beside the profit, never inside it', () => {
    const metrics = computeMetrics([makeTx()]);
    expect(metrics.goodsVatPassThrough).toBe('47.50');
    // commission 10 − payment 4.75 − costs 0.80 = 4.45; goods VAT never enters.
    expect(metrics.netContribution).toBe('4.45');
  });

  it('does not let a chosen treatment exist without an evidenced rate', () => {
    const tx = makeTx({ commission: { ...makeTx().commission, taxTreatment: 'TTC' } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/needs an evidenced rate/);
  });
});

describe('HT, TTC and SPLIT side by side', () => {
  const report = feasibilityReport(computeMetrics([makeTx()]));

  it('prices all three without choosing', () => {
    expect(report.conventions.map((c) => c.convention)).toEqual(['HT', 'TTC', 'SPLIT']);
  });

  it('leaves HT and SPLIT at the measured contribution', () => {
    const ht = report.conventions.find((c) => c.convention === 'HT')!;
    expect(ht.contribution).toBe('4.45');
  });

  it('deducts 19/119 from the all-in reading', () => {
    const ttc = report.conventions.find((c) => c.convention === 'TTC')!;
    expect(Number(ttc.contribution)).toBeCloseTo(4.45 - 10 * (19 / 119), 2);
    expect(Number(ttc.contribution)).toBeLessThan(4.45);
  });

  it('labels the projection as a projection', () => {
    expect(report.projection.basis).toBe('MEASURED_AVERAGE');
    expect(report.projection.caveat).toMatch(/Projection/);
  });
});

describe('payment, refund and settlement fees', () => {
  it('subtracts all three from the contribution', () => {
    const tx = makeTx({
      payment: { ...makeTx().payment, refundFee: ev('1.00', 'MEASURED'), settlementFee: ev('0.50', 'MEASURED') },
    });
    const row = transactionEconomics(tx);
    expect(row.paymentFees).toBe('6.25');
    expect(row.contribution).toBe('2.95');
  });

  it('demands the refund fee when a transaction was refunded', () => {
    const tx = makeTx({ status: 'REFUNDED', payment: { ...makeTx().payment, refundFee: ev<string>(null, 'UNKNOWN') } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/REFUNDED transaction must record the refund fee/);
  });
});

describe('the gate cannot be bought with a dashboard', () => {
  const healthy = Array.from({ length: 40 }, (_, i) =>
    makeTx({
      id: `tn-${String(i).padStart(4, '0')}-ok`,
      occurredAt: `2026-11-${String((i % 20) + 1).padStart(2, '0')}`,
      goodsValue: ev('250.00', 'MEASURED'),
      commission: { ...makeTx().commission },
      payment: { ...makeTx().payment, feeAmount: ev('4.75', 'MEASURED') },
    }),
  );

  it('treats a 40-transaction sample as sufficient', () => {
    const sufficiency = evidenceSufficiency(computeMetrics(healthy));
    expect(sufficiency.sufficient).toBe(true);
  });

  it('still refuses GO while the tax, provider and compliance gaps are open', () => {
    const metrics = computeMetrics(healthy);
    const evaluation = evaluateOne('TN', {
      at: '2026-11-20',
      commissionPolicy: POLICY,
      economics: pilotGateSummary(metrics, feasibilityReport(metrics)),
      input: pilotGateInput(metrics) as never,
    });
    expect(evaluation.decision).toBe('REVIEW');
    expect(evaluation.blockers.map((b) => b.code)).toEqual(
      expect.arrayContaining(['TAX_COMMISSION_TREATMENT_UNRESOLVED', 'PAYMENT_PROVIDERS_UNKNOWN', 'COMPLIANCE_PROGRAMS_UNKNOWN']),
    );
    expect(evaluation.blockers.some((b) => b.code === 'ECONOMICS_ILLUSTRATIVE_ONLY')).toBe(false);
  });

  it('keeps ECONOMICS_ILLUSTRATIVE_ONLY while the sample is too small', () => {
    const metrics = computeMetrics([makeTx()]);
    const evaluation = evaluateOne('TN', {
      at: '2026-11-20',
      commissionPolicy: POLICY,
      economics: pilotGateSummary(metrics, feasibilityReport(metrics)),
      input: pilotGateInput(metrics) as never,
    });
    expect(evaluation.decision).toBe('REVIEW');
    expect(evaluation.blockers.some((b) => b.code === 'ECONOMICS_ILLUSTRATIVE_ONLY')).toBe(true);
  });

  it('says so in the summary caveats', () => {
    const summary = pilotGateSummary(computeMetrics([makeTx()]), feasibilityReport(computeMetrics([makeTx()])));
    expect(summary.basis).toBe('HYPOTHESIS');
    expect(summary.caveats.join(' ')).toMatch(/cannot carry an economic verdict/);
  });
});

describe('the audit trail', () => {
  let store: MemoryPilotStore;

  beforeEach(() => {
    store = new MemoryPilotStore({ now: () => '2026-11-20T10:00:00Z' });
  });

  it('records creation with the actor', () => {
    store.createTransaction(makeTx(), 'staff-1');
    const [entry] = store.audit();
    expect(entry.action).toBe('CREATED');
    expect(entry.actor).toBe('staff-1');
  });

  it('records what changed, from what, to what, and why', () => {
    store.createTransaction(makeTx(), 'staff-1');
    store.updateEvidence('tn-0001-ab', { 'payment.feeAmount': ev('4.75', 'MEASURED') }, 'staff-2', 'provider statement received');
    const entry = store.audit().at(-1)!;
    expect(entry.action).toBe('EVIDENCE_UPDATED');
    expect(entry.actor).toBe('staff-2');
    expect(entry.reason).toBe('provider statement received');
    expect(entry.field).toBe('payment.feeAmount');
    expect(entry.before).toEqual({ 'payment.feeAmount': makeTx().payment.feeAmount });
  });

  it('refuses a duplicate identifier', () => {
    store.createTransaction(makeTx(), 'staff-1');
    expect(() => store.createTransaction(makeTx(), 'staff-1')).toThrow(/already recorded/);
  });

  it('refuses to edit a record that does not exist', () => {
    expect(() => store.updateEvidence('missing', {}, 'staff-1', null)).toThrow(/not found/);
  });
});

describe('identifiers and fixed costs', () => {
  it('rejects an identifier that could carry an email or a long digit run', () => {
    expect(isOpaqueId('customer@example.com')).toBe(false);
    expect(isOpaqueId('TN20261120123456789')).toBe(false);
    expect(isOpaqueId('tn-0001-ab')).toBe(true);
  });

  it('requires evidence on fixed costs too', () => {
    const problems = validateFixedCosts({
      operationsMonthly: ev<string>(null, 'UNKNOWN'),
      complianceMonthly: ev('300', 'ASSUMED', { note: 'internal' }),
      otherMonthly: ev('0', 'MEASURED'),
      period: '2026-11',
    });
    expect(problems).toEqual([]);
  });
});

describe('access to the pilot desk', () => {
  function harness() {
    const app = new Hono();
    app.use('*', async (c, next) => {
      setDb(c, {} as never);
      setContext(c, { db: {} as never, user: null, traceId: 'test', ipAddress: null, userAgent: null });
      await next();
    });
    app.route('/pilot', pilotRoutes);
    // Mirrors app.onError: an ApiError carries its own status.
    app.onError((err, c) => c.json({ success: false, error: { message: err.message } }, (err as { statusCode?: 401 }).statusCode ?? 500));
    return app;
  }

  it('refuses an unauthenticated read', async () => {
    const response = await harness().fetch(new Request('http://localhost/pilot/summary'));
    expect([401, 403]).toContain(response.status);
  });

  it('refuses an unauthenticated write', async () => {
    const response = await harness().fetch(
      new Request('http://localhost/pilot/transactions', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }),
    );
    expect([401, 403]).toContain(response.status);
  });

  it('never exposes an endpoint that activates a market', () => {
    const paths = pilotRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(paths.some((p) => /activat|launch|enable|charge|pay\b/i.test(p))).toBe(false);
  });
});

describe('the store seam', () => {
  it('can be replaced without touching the environment', () => {
    const store = new MemoryPilotStore();
    setPilotStore(store);
    expect(store.listTransactions()).toEqual([]);
    setPilotStore(null);
  });
});
