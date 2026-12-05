import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PILOT_PROTOCOL,
  ProtocolViolation,
  acceptBySeller,
  assertCanOperate,
  assertCrossBorderIsScenarioOnly,
  assertIntermediaryOnly,
  assertSyntheticIdentity,
  buildSamplePlan,
  buildTransaction,
  cancelCase,
  closeCase,
  computeCommission,
  computeMetrics,
  confirmTerms,
  costEvidenceFloor,
  evaluateSample,
  feasibilityReport,
  issueInvoices,
  listOffer,
  newCase,
  pilotGateSummary,
  protocolGateState,
  refundCase,
  registerSeller,
  requestPurchase,
  runArithmeticRehearsal,
  runHappyPath,
  runScenarioSuite,
  setPilotStore,
  transactionEconomics,
  unknownFields,
  validateTransaction,
  verifyPayment,
  FilePilotStore,
  MemoryPilotStore,
  type CaseInput,
  type PilotCase,
  type PilotTransaction,
  type Terms,
} from '../src/lib/commercial-pilot/index.js';

/**
 * The protocol, exercised end to end with synthetic identities.
 *
 * Every assertion runs the real lifecycle machine, the real validation and the
 * real store. No market is activated, no payment is made, no database is used.
 */

const POLICY = { sellerRate: '0.02', buyerRate: '0.02' };
const OPERATOR = 'SYN-operator-01';
const AT = '2026-12-01T09:00:00.000Z';

const TERMS: Terms = {
  deliveryBy: 'SELLER',
  custodianOfFunds: 'SELLER',
  paymentRoute: 'DIRECT_SELLER',
  offPlatform: false,
  deliveryFeeBy: 'BUYER',
};

function caseOf(overrides: Partial<CaseInput> = {}): CaseInput {
  return {
    id: 'SYN-case-0001',
    channel: 'B2C',
    scope: 'DOMESTIC',
    category: 'office-supplies',
    goodsValue: '250.00',
    sellerId: 'SYN-seller-001',
    buyerId: 'SYN-buyer-001',
    idempotencyKey: 'SYN-key-0001',
    ...overrides,
  };
}

function upToCommission(input = caseOf(), treatment: 'HT' | 'TTC' | 'SPLIT' | 'UNKNOWN' = 'UNKNOWN'): PilotCase {
  let c = newCase(input);
  c = registerSeller(c, OPERATOR);
  c = listOffer(c, OPERATOR);
  c = requestPurchase(c, OPERATOR);
  c = acceptBySeller(c, OPERATOR);
  c = confirmTerms(c, TERMS, OPERATOR);
  return computeCommission(c, POLICY, OPERATOR, treatment);
}

function invoiced(input = caseOf()): PilotCase {
  let c = upToCommission(input);
  c = verifyPayment(
    c,
    {
      status: 'PAID',
      provider: 'SyntheticPay',
      reference: 'SYN-ref-0001',
      feeAmount: '4.75',
      feeEvidence: 'MEASURED',
      refundFee: '0.00',
    },
    OPERATOR,
  );
  return issueInvoices(c, OPERATOR);
}

function record(c: PilotCase, overrides: Partial<Parameters<typeof buildTransaction>[1]> = {}): PilotTransaction {
  return buildTransaction(c, {
    synthetic: true,
    recordedBy: OPERATOR,
    recordedAt: AT,
    costs: {
      acquisition: { value: '0.00', evidence: 'MEASURED' },
      operations: { value: '0.50', evidence: 'MEASURED' },
      support: { value: '0.20', evidence: 'MEASURED' },
      compliance: { value: '0.10', evidence: 'MEASURED' },
    },
    ...overrides,
  });
}

afterEach(() => {
  setPilotStore(null);
  delete process.env.PILOT_DATA_PATH;
});

describe('lifecycle — the ten steps', () => {
  it('runs registration → listing → request → acceptance → terms → commission → payment → invoices → close', () => {
    let c = newCase(caseOf());
    expect(c.stage).toBe('NEW');

    c = registerSeller(c, OPERATOR);
    expect(c.stage).toBe('SELLER_REGISTERED');
    c = listOffer(c, OPERATOR);
    expect(c.stage).toBe('LISTED');
    c = requestPurchase(c, OPERATOR);
    expect(c.stage).toBe('REQUESTED');
    c = acceptBySeller(c, OPERATOR);
    expect(c.stage).toBe('ACCEPTED');
    c = confirmTerms(c, TERMS, OPERATOR);
    expect(c.stage).toBe('TERMS_CONFIRMED');
    c = computeCommission(c, POLICY, OPERATOR);
    expect(c.stage).toBe('COMMISSION_COMPUTED');
    c = verifyPayment(
      c,
      { status: 'PAID', provider: 'SyntheticPay', reference: 'SYN-ref-1', feeAmount: '4.75', feeEvidence: 'MEASURED', refundFee: '0' },
      OPERATOR,
    );
    expect(c.stage).toBe('PAYMENT_VERIFIED');
    c = issueInvoices(c, OPERATOR);
    expect(c.stage).toBe('INVOICED');
    expect(c.invoices).toHaveLength(3);
    c = closeCase(c, OPERATOR);
    expect(c.stage).toBe('CLOSED');

    const tx = record(c);
    expect(validateTransaction(tx, POLICY)).toEqual([]);
    expect(tx.status).toBe('COMPLETED');
    expect(c.history.map((h) => h.stage)).toEqual([
      'NEW',
      'SELLER_REGISTERED',
      'LISTED',
      'REQUESTED',
      'ACCEPTED',
      'TERMS_CONFIRMED',
      'COMMISSION_COMPUTED',
      'PAYMENT_VERIFIED',
      'INVOICED',
      'CLOSED',
    ]);
  });

  it('refuses steps out of order', () => {
    const c = newCase(caseOf());
    expect(() => listOffer(c, OPERATOR)).toThrow(/OUT_OF_ORDER/);
    expect(() => requestPurchase(c, OPERATOR)).toThrow(/OUT_OF_ORDER/);
    expect(() => closeCase(c, OPERATOR)).toThrow(/OUT_OF_ORDER/);
  });

  it('refuses a non-synthetic identity and a real-looking id', () => {
    expect(() => assertSyntheticIdentity('seller-001')).toThrow(ProtocolViolation);
    expect(() => assertSyntheticIdentity('SYN-seller-001')).not.toThrow();
    expect(() => newCase(caseOf({ sellerId: 'acme-sarl' }))).toThrow(/IDENTITY_NOT_SYNTHETIC/);
  });

  it('refuses a category outside the pilot scope', () => {
    expect(() => newCase(caseOf({ category: 'pharmaceuticals' }))).toThrow(/CATEGORY_NOT_IN_SCOPE/);
  });
});

describe('commission — 2% + 2%', () => {
  it('derives 10.00 on a 250.00 order, never typed', () => {
    const c = upToCommission();
    expect(c.commission?.sellerAmount).toBe('5.00');
    expect(c.commission?.buyerAmount).toBe('5.00');
    expect(c.commission?.totalAmount).toBe('10.00');
  });

  it('refuses a policy that drifted from 2% + 2%', () => {
    const c = confirmTerms(acceptBySeller(requestPurchase(listOffer(registerSeller(newCase(caseOf()), OPERATOR), OPERATOR), OPERATOR), OPERATOR), TERMS, OPERATOR);
    expect(() => computeCommission(c, { sellerRate: '0.03', buyerRate: '0.02' }, OPERATOR)).toThrow(/COMMISSION_POLICY_DRIFT/);
    expect(() => computeCommission(c, { sellerRate: '0.02', buyerRate: '0.04' }, OPERATOR)).toThrow(/COMMISSION_POLICY_DRIFT/);
  });

  it('rejects a record whose commission does not match the goods value', () => {
    const tx = record(closeCase(invoiced(), OPERATOR));
    const tampered: PilotTransaction = {
      ...tx,
      commission: { ...tx.commission, sellerAmount: '9.00', totalAmount: '14.00' },
    };
    expect(validateTransaction(tampered, POLICY).join(' ')).toMatch(/commission\.sellerAmount/);
  });
});

describe('tax separation — goods VAT vs commission VAT', () => {
  it('keeps the goods VAT out of the contribution', () => {
    const tx = record(closeCase(invoiced(), OPERATOR));
    const economics = transactionEconomics(tx);

    expect(tx.goodsVat.value).toBe('47.50');
    expect(economics.goodsVatPassThrough).toBe('47.50');
    // 10.00 commission − 4.75 fee − 0.80 costs = 4.45; the 47.50 never appears.
    expect(economics.contribution).toBe('4.45');
    expect(economics.taxPositionOpen).toBe(true);
  });

  it('records the commission VAT as ESTIMATED 19% and never as settled', () => {
    const tx = record(closeCase(invoiced(), OPERATOR));
    expect(tx.commission.taxRate.value).toBe('0.19');
    expect(tx.commission.taxRate.evidence).toBe('ESTIMATED');
    expect(PILOT_PROTOCOL.commissionVat.settled).toBe(false);
    expect(PILOT_PROTOCOL.commissionVat.evidence).toBe('ESTIMATED');
  });

  it('does not let a chosen treatment pass without an evidenced rate', () => {
    const tx = record(closeCase(invoiced(), OPERATOR));
    const broken: PilotTransaction = {
      ...tx,
      commission: { ...tx.commission, taxTreatment: 'HT', taxRate: { ...tx.commission.taxRate, value: null, evidence: 'UNKNOWN' } },
    };
    expect(validateTransaction(broken, POLICY).join(' ')).toMatch(/taxTreatment/);
  });
});

describe('HT / TTC / SPLIT', () => {
  it('prices the same measured transaction three ways without choosing', () => {
    const byConvention = new Map<string, string>();
    for (const treatment of ['HT', 'TTC', 'SPLIT'] as const) {
      const tx = runHappyPath(caseOf({ id: `SYN-${treatment}`, idempotencyKey: `SYN-key-${treatment}` }), treatment);
      const metrics = computeMetrics([{ ...tx, synthetic: false }]);
      const report = feasibilityReport(metrics);
      byConvention.set(treatment, report.conventions.find((c) => c.convention === treatment)!.contribution);
    }
    expect([...byConvention.keys()]).toEqual(['HT', 'TTC', 'SPLIT']);
    // HT and SPLIT bear the same contribution; TTC is lower by the commission VAT.
    expect(byConvention.get('HT')).toBe('4.45');
    expect(byConvention.get('SPLIT')).toBe('4.45');
    expect(Number(byConvention.get('TTC'))).toBeLessThan(4.45);
  });
});

describe('cancellation and refund', () => {
  it('cancels before payment: no commission, payment NOT_ATTEMPTED', () => {
    const c = cancelCase(upToCommission(), OPERATOR, 'buyer withdrew');
    const tx = record(c);
    expect(tx.status).toBe('CANCELLED');
    expect(tx.commission.totalAmount).toBe('0.00');
    expect(tx.payment.status).toBe('NOT_ATTEMPTED');
    expect(validateTransaction(tx, POLICY)).toEqual([]);
  });

  it('refunds after invoicing: commission reversed, fees kept', () => {
    let c = upToCommission();
    c = verifyPayment(
      c,
      { status: 'PAID', provider: 'SyntheticPay', reference: 'SYN-ref-1', feeAmount: '4.75', feeEvidence: 'MEASURED', refundFee: '1.00' },
      OPERATOR,
    );
    c = issueInvoices(c, OPERATOR);
    c = refundCase(c, OPERATOR, 'goods returned');
    const tx = record(c);
    expect(tx.status).toBe('REFUNDED');
    expect(tx.commission.totalAmount).toBe('0.00');
    expect(tx.payment.refundFee.value).toBe('1.00');
  });

  it('refuses a refund without a refund fee', () => {
    let c = invoiced();
    c = refundCase(c, OPERATOR, 'goods returned');
    const tx = record({ ...c, payment: { ...c.payment!, refundFee: null } });
    expect(validateTransaction(tx, POLICY).join(' ')).toMatch(/refundFee/);
  });
});

describe('unknown payment fee', () => {
  it('keeps it UNKNOWN, reports it, and never turns it into zero', () => {
    let c = upToCommission();
    c = verifyPayment(
      c,
      { status: 'PAID', provider: 'SyntheticPay', reference: 'SYN-ref-1', feeAmount: null, feeEvidence: 'UNKNOWN', refundFee: '0.00' },
      OPERATOR,
    );
    c = issueInvoices(c, OPERATOR);
    const tx = record(closeCase(c, OPERATOR));

    expect(tx.payment.feeAmount.value).toBeNull();
    expect(tx.payment.feeAmount.evidence).toBe('UNKNOWN');
    expect(unknownFields(tx)).toContain('payment.feeAmount');
    expect(validateTransaction(tx, POLICY)).toEqual([]);
  });

  it('caps confidence when a completed transaction has an unknown fee', () => {
    const withFee = { ...runHappyPath(caseOf({ id: 'SYN-fee-1' })), synthetic: false };
    const unknown = {
      ...runHappyPath(caseOf({ id: 'SYN-fee-2', idempotencyKey: 'SYN-key-fee-2' })),
      synthetic: false,
      payment: {
        ...runHappyPath(caseOf({ id: 'SYN-fee-2', idempotencyKey: 'SYN-key-fee-2' })).payment,
        feeAmount: { ...runHappyPath(caseOf({ id: 'SYN-fee-2', idempotencyKey: 'SYN-key-fee-2' })).payment.feeAmount, value: null, evidence: 'UNKNOWN' as const },
      },
    };
    const metrics = computeMetrics([withFee, unknown]);
    expect(metrics.payment.hasUnknownFees).toBe(true);
    expect(['LOW', 'NONE']).toContain(metrics.confidence);
  });
});

describe('duplicate submissions', () => {
  it('records the same idempotency key once', () => {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(caseOf({ id: 'SYN-dup-1', idempotencyKey: 'SYN-key-dup-1' }));
    store.createTransaction(tx, OPERATOR);
    const second = store.createTransaction(tx, OPERATOR);
    expect(second.replayed).toBe(true);
    expect(store.listTransactions()).toHaveLength(1);
    expect(second.transaction.commission.totalAmount).toBe('10.00');
  });
});

describe('concurrency', () => {
  it('keeps both writers and a valid chain', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wasit-protocol-'));
    try {
      const file = join(dir, 'pilot.json');
      const seed = new FilePilotStore(file);
      seed.createTransaction(runHappyPath(caseOf({ id: 'SYN-c-a', idempotencyKey: 'SYN-key-c-a' })), OPERATOR);
      seed.createTransaction(runHappyPath(caseOf({ id: 'SYN-c-b', idempotencyKey: 'SYN-key-c-b' })), OPERATOR);

      const a = new FilePilotStore(file);
      const b = new FilePilotStore(file);
      const support = (value: string) => ({
        value,
        evidence: 'MEASURED' as const,
        source: 'synthetic support log',
        measuredAt: '2026-12-01',
        currency: 'TND',
        unit: null,
        enteredBy: 'SYN-writer',
        note: null,
      });
      a.updateEvidence('SYN-c-a', { 'costs.support': support('0.35') }, 'SYN-writer-a', 'A');
      b.updateEvidence('SYN-c-b', { 'costs.support': support('0.45') }, 'SYN-writer-b', 'B');

      const reopened = new FilePilotStore(file);
      expect(reopened.getTransaction('SYN-c-a')?.costs.support.value).toBe('0.35');
      expect(reopened.getTransaction('SYN-c-b')?.costs.support.value).toBe('0.45');
      expect(reopened.verifyAudit()).toEqual({ ok: true, brokenAt: null });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('permissions and audit', () => {
  it('refuses every role except ADMIN and SUPER_ADMIN', () => {
    for (const role of ['CUSTOMER', 'SUPPLIER', 'MERCHANT', 'COMPANY', 'SUPPORT']) {
      expect(() => assertCanOperate([role])).toThrow(/NOT_AUTHORISED/);
    }
    expect(() => assertCanOperate(['ADMIN'])).not.toThrow();
    expect(() => assertCanOperate(['SUPER_ADMIN'])).not.toThrow();
  });

  it('writes an auditable entry for every lifecycle record', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(runHappyPath(caseOf({ id: 'SYN-audit-1' })), OPERATOR);
    store.updateEvidence('SYN-audit-1', { status: 'PENDING' }, 'SYN-reviewer', 'correction');
    const entries = store.audit();
    expect(entries.map((e) => e.action)).toEqual(['CREATED', 'EVIDENCE_UPDATED']);
    expect(entries[1].reason).toBe('correction');
    expect(store.verifyAudit()).toEqual({ ok: true, brokenAt: null });
  });
});

describe('synthetic exclusion', () => {
  it('keeps synthetic records out of every measured figure', () => {
    const store = new MemoryPilotStore();
    store.createTransaction(runHappyPath(caseOf({ id: 'SYN-syn-1' })), OPERATOR);
    const metrics = computeMetrics(store.listTransactions());
    expect(metrics.completed).toBe(0);
    expect(metrics.gmv).toBe('0.00');
    expect(metrics.synthetic).toEqual({ total: 1, completed: 1, excluded: true });
  });

  it('reports the scenario suite with synthetic rows excluded', () => {
    const suite = runScenarioSuite();
    expect(suite.outcomes.every((o) => o.ok)).toBe(true);
    expect(suite.combined.metrics.completed).toBe(0);
    expect(suite.combined.sample.complete).toBe(false);
    expect(suite.gate.decision).toBe('REVIEW');
    expect(suite.gate.activation).toBe('BLOCKED');
  });
});

describe('sample plan', () => {
  it('reaches 30 orders over 14 days with both channels and both scopes', () => {
    const plan = buildSamplePlan();
    expect(plan.totals).toMatchObject({ orders: 30, b2b: 12, b2c: 18, domestic: 26, crossBorder: 4, days: 14 });
    expect(plan.days.every((d) => d.b2b + d.b2c > 0)).toBe(true);
  });

  it('judges a full sample complete and a short one incomplete', () => {
    const full = runArithmeticRehearsal();
    expect(full.metrics.completed).toBe(30);
    expect(full.metrics.days).toBeGreaterThanOrEqual(14);
    expect(full.sample.complete).toBe(true);
    expect(full.sample.checks.every((c) => c.ok)).toBe(true);

    const short = computeMetrics([runHappyPath(caseOf({ id: 'SYN-one-1' }))]);
    expect(evaluateSample(short).complete).toBe(false);
  });

  it('confines the rehearsal to memory', () => {
    process.env.PILOT_DATA_PATH = '/tmp/should-not-be-used.json';
    expect(() => runArithmeticRehearsal()).toThrow(/REHEARSAL_ON_A_REAL_STORE/);
  });
});

describe('gate — no GO from assumptions', () => {
  it('stays REVIEW with a complete measured sample', () => {
    const r = runArithmeticRehearsal();
    expect(r.economics.basis).toBe('EVIDENCE');
    expect(r.protocolGate.decision).toBe('REVIEW');
    expect(r.protocolGate.activation).toBe('BLOCKED');
    expect(r.protocolGate.conditions).toHaveLength(5);
    expect(r.protocolGate.conditions.every((c) => c.status === 'OPEN')).toBe(true);
    expect(r.protocolGate.reasons.join(' ')).toMatch(/transition condition/);
  });

  it('stays REVIEW when the costs are assumptions', () => {
    const r = runArithmeticRehearsal({ costsEvidence: 'ASSUMED' });
    expect(r.protocolGate.costEvidence).toBe('ASSUMED');
    expect(r.protocolGate.decision).toBe('REVIEW');
    expect(r.protocolGate.reasons.join(' ')).toMatch(/assumptions cannot carry a verdict/);
  });

  it('computes the cost evidence floor from the weakest input', () => {
    const measured = { ...runHappyPath(caseOf({ id: 'SYN-floor-1' })), synthetic: false };
    expect(costEvidenceFloor([measured])).toBe('MEASURED');
    const assumed: PilotTransaction = {
      ...measured,
      costs: { ...measured.costs, support: { ...measured.costs.support, evidence: 'ASSUMED', source: null, measuredAt: null } },
    };
    expect(costEvidenceFloor([assumed])).toBe('ASSUMED');
  });

  it('never returns GO even if every measurable condition is satisfied', () => {
    const r = runArithmeticRehearsal();
    const summary = pilotGateSummary(r.metrics, r.report);
    const state = protocolGateState(r.metrics, summary, []);
    expect(state.decision).toBe('REVIEW');
    expect(state.activation).toBe('BLOCKED');
  });
});

describe('intermediary-only invariants', () => {
  it('refuses WASIT as seller or buyer', () => {
    expect(() => newCase(caseOf({ sellerId: 'WASIT-platform' }))).toThrow(/IDENTITY_NOT_SYNTHETIC/);
    const c = newCase(caseOf());
    expect(() => assertIntermediaryOnly({ ...c, sellerId: 'WASIT-platform' })).toThrow(/WASIT_IS_A_PARTY/);
  });

  it('refuses off-platform completion and WASIT custody', () => {
    const c = acceptBySeller(requestPurchase(listOffer(registerSeller(newCase(caseOf()), OPERATOR), OPERATOR), OPERATOR), OPERATOR);
    expect(() => confirmTerms(c, { ...TERMS, offPlatform: true }, OPERATOR)).toThrow(/OFF_PLATFORM/);
    expect(() => confirmTerms(c, { ...TERMS, custodianOfFunds: 'WASIT' as never }, OPERATOR)).toThrow(/WASIT_HOLDS_FUNDS/);
    expect(() => confirmTerms(c, { ...TERMS, paymentRoute: 'VIA_WASIT' as never }, OPERATOR)).toThrow(/PAYMENT_ROUTE/);
  });

  it('never issues a goods invoice from WASIT', () => {
    const c = invoiced();
    const tampered = { ...c, invoices: c.invoices.map((i) => (i.kind === 'GOODS' ? { ...i, issuer: 'WASIT' } : i)) };
    expect(() => assertIntermediaryOnly(tampered)).toThrow(/WASIT_SELLS_GOODS/);
  });

  it('keeps cross-border as a scenario only', () => {
    expect(() => assertCrossBorderIsScenarioOnly()).not.toThrow();
    const cross = PILOT_PROTOCOL.scopes.find((s) => s.scope === 'CROSS_BORDER');
    expect(cross?.live).toBe(false);
  });

  it('declares no wallet, no custody and no delivery role', () => {
    expect(PILOT_PROTOCOL.prohibitedRoles.join(' ')).toMatch(/holding customer funds/);
    expect(PILOT_PROTOCOL.prohibitedRoles.join(' ')).toMatch(/wallet/);
    expect(PILOT_PROTOCOL.prohibitedRoles.join(' ')).toMatch(/carrier/);
  });
});
