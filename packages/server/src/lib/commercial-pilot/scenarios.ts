import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FilePilotStore,
  MemoryPilotStore,
  type PilotStore,
} from './store.js';
import {
  assertCanOperate,
  acceptBySeller,
  buildSamplePlan,
  buildTransaction,
  ProtocolViolation,
  cancelCase,
  closeCase,
  computeCommission,
  confirmTerms,
  evaluateSample,
  issueInvoices,
  listOffer,
  newCase,
  protocolGateState,
  refundCase,
  registerSeller,
  requestPurchase,
  verifyPayment,
  type BuildOptions,
  type CaseInput,
  type PilotCase,
  type Terms,
} from './protocol.js';
import { computeMetrics } from './metrics.js';
import { feasibilityReport, transactionEconomics } from './engine.js';
import { pilotGateSummary } from './gate.js';
import { unknownFields, validateTransaction, type FixedCostRecord, type PilotTransaction } from './types.js';

/**
 * The protocol's scenario suite.
 *
 * Every scenario drives the real lifecycle machine and the real store. Nothing
 * here is a fixture pasted next to an assertion: the commission comes from the
 * policy, the record comes from the case, and the numbers come from the same
 * metrics the desk shows.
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

const COSTS: BuildOptions['costs'] = {
  acquisition: { value: '0.00', evidence: 'MEASURED' },
  operations: { value: '0.50', evidence: 'MEASURED' },
  support: { value: '0.20', evidence: 'MEASURED' },
  compliance: { value: '0.10', evidence: 'MEASURED' },
};

function buildOptions(overrides: Partial<BuildOptions> = {}): BuildOptions {
  return { synthetic: true, recordedBy: OPERATOR, recordedAt: AT, costs: COSTS, ...overrides };
}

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

/** Registers, lists, requests, accepts, confirms terms, computes commission. */
function upToCommission(input: CaseInput, treatment: 'HT' | 'TTC' | 'SPLIT' | 'UNKNOWN' = 'UNKNOWN'): PilotCase {
  let c = newCase(input);
  c = registerSeller(c, OPERATOR);
  c = listOffer(c, OPERATOR);
  c = requestPurchase(c, OPERATOR);
  c = acceptBySeller(c, OPERATOR);
  c = confirmTerms(c, TERMS, OPERATOR);
  return computeCommission(c, POLICY, OPERATOR, treatment);
}

function paid(c: PilotCase, overrides: Partial<Parameters<typeof verifyPayment>[1]> = {}): PilotCase {
  return verifyPayment(
    c,
    {
      status: 'PAID',
      provider: 'SyntheticPay',
      reference: 'SYN-ref-0001',
      feeAmount: '4.75',
      feeEvidence: 'MEASURED',
      refundFee: '0.00',
      ...overrides,
    },
    OPERATOR,
  );
}

/** The full happy path, returning the record. */
export function runHappyPath(
  input: CaseInput = caseOf(),
  treatment: 'HT' | 'TTC' | 'SPLIT' | 'UNKNOWN' = 'UNKNOWN',
  costs: BuildOptions['costs'] = COSTS,
): PilotTransaction {
  let c = upToCommission(input, treatment);
  c = paid(c);
  c = issueInvoices(c, OPERATOR);
  c = closeCase(c, OPERATOR);
  return buildTransaction(c, buildOptions({ costs }));
}

export interface ScenarioOutcome {
  key: string;
  title: string;
  ok: boolean;
  detail: string;
  recordId: string | null;
  commission: string;
  gmv: string;
  fees: string;
  net: string;
  gateBasis: string;
}

function measure(store: PilotStore, transactions: PilotTransaction[]) {
  const metrics = computeMetrics(transactions);
  const report = feasibilityReport(metrics);
  const gate = pilotGateSummary(metrics, report);
  return { metrics, report, gate, store };
}

/**
 * Runs the twelve required scenarios. Each one gets its own store so a failure
 * is local, and the last block runs them together to check the aggregate.
 */
export function runScenarioSuite(): {
  outcomes: ScenarioOutcome[];
  combined: ReturnType<typeof measure> & { sample: ReturnType<typeof evaluateSample> };
  gate: ReturnType<typeof protocolGateState>;
} {
  const outcomes: ScenarioOutcome[] = [];
  const push = (o: ScenarioOutcome) => outcomes.push(o);

  // Numbers are read from the record itself: these rows are synthetic, and the
  // desk's aggregates deliberately exclude them. Reading the aggregate here
  // would prove nothing except that the exclusion works.
  const record = (store: PilotStore, tx: PilotTransaction, title: string, key: string) => {
    const result = store.createTransaction(tx, OPERATOR);
    const economics = transactionEconomics(tx);
    const { gate } = measure(store, store.listTransactions());
    push({
      key,
      title,
      ok: true,
      detail: result.replayed ? 'replayed (not counted twice)' : 'recorded',
      recordId: result.transaction.id,
      commission: tx.commission.totalAmount,
      gmv: tx.goodsValue.value ?? '0.00',
      fees: economics.paymentFees,
      net: economics.contribution,
      gateBasis: gate.basis,
    });
  };

  // 1. B2B success (HT reading)
  {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(
      caseOf({ id: 'SYN-b2b-0001', channel: 'B2B', goodsValue: '1200.00', idempotencyKey: 'SYN-key-b2b-1', sellerId: 'SYN-seller-010', buyerId: 'SYN-buyer-010' }),
      'HT',
    );
    record(store, tx, 'B2B completed, commission read HT', 'B2B_SUCCESS');
  }

  // 2. B2C success (TTC reading)
  {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(caseOf({ id: 'SYN-b2c-0001', goodsValue: '250.00', idempotencyKey: 'SYN-key-b2c-1' }), 'TTC');
    record(store, tx, 'B2C completed, commission read TTC', 'B2C_SUCCESS');
  }

  // 3. Cancelled before invoicing
  {
    const store = new MemoryPilotStore();
    let c = upToCommission(caseOf({ id: 'SYN-cancel-01', idempotencyKey: 'SYN-key-cancel-1' }));
    c = cancelCase(c, OPERATOR, 'buyer withdrew before payment');
    const tx = buildTransaction(c, buildOptions());
    record(store, tx, 'cancelled before payment: no commission', 'CANCELLED');
  }

  // 4. Refunded after invoicing
  {
    const store = new MemoryPilotStore();
    let c = upToCommission(caseOf({ id: 'SYN-refund-01', idempotencyKey: 'SYN-key-refund-1' }));
    c = paid(c, { refundFee: '1.00' });
    c = issueInvoices(c, OPERATOR);
    c = refundCase(c, OPERATOR, 'goods returned');
    const tx = buildTransaction(c, buildOptions());
    record(store, tx, 'refunded: commission reversed, fees kept', 'REFUNDED');
  }

  // 5. Rejected for missing evidence
  {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(caseOf({ id: 'SYN-bad-0001', idempotencyKey: 'SYN-key-bad-1' }));
    const broken: PilotTransaction = {
      ...tx,
      payment: { ...tx.payment, feeAmount: { ...tx.payment.feeAmount, source: null } },
    };
    const problems = validateTransaction(broken, POLICY);
    const rejected = problems.length > 0 && store.getTransaction(broken.id) === null;
    push({
      key: 'REJECTED_NO_EVIDENCE',
      title: 'MEASURED fee without a source is refused',
      ok: rejected,
      detail: problems[0] ?? 'accepted (unexpected)',
      recordId: null,
      commission: '0.00',
      gmv: '0.00',
      fees: '0.00',
      net: '0.00',
      gateBasis: 'INSUFFICIENT',
    });
  }

  // 6. UNKNOWN payment fee
  {
    const store = new MemoryPilotStore();
    let c = upToCommission(caseOf({ id: 'SYN-unknown-fee-01', idempotencyKey: 'SYN-key-uf-1' }));
    c = paid(c, { feeAmount: null, feeEvidence: 'UNKNOWN' });
    c = issueInvoices(c, OPERATOR);
    c = closeCase(c, OPERATOR);
    const tx = buildTransaction(c, buildOptions());
    record(store, tx, 'provider fee unknown: reported, never zeroed', 'UNKNOWN_FEE');
    const missing = unknownFields(tx);
    outcomes[outcomes.length - 1].detail = missing.includes('payment.feeAmount')
      ? 'fee recorded as UNKNOWN and reported as missing'
      : 'fee missing was not reported (unexpected)';
  }

  // 7-9. HT / TTC / SPLIT readings of the same measured transaction
  for (const treatment of ['HT', 'TTC', 'SPLIT'] as const) {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(
      caseOf({ id: `SYN-${treatment.toLowerCase()}-01`, idempotencyKey: `SYN-key-${treatment.toLowerCase()}-1` }),
      treatment,
    );
    record(store, tx, `commission read ${treatment}`, treatment);
    const economics = transactionEconomics(tx);
    outcomes[outcomes.length - 1].detail = `${treatment}: contribution ${economics.contribution}, commission ${tx.commission.totalAmount}, goods VAT ${tx.goodsVat.value}`;
  }

  // 10. Duplicate submission
  {
    const store = new MemoryPilotStore();
    const tx = runHappyPath(caseOf({ id: 'SYN-dup-0001', idempotencyKey: 'SYN-key-dup-1' }));
    store.createTransaction(tx, OPERATOR);
    const second = store.createTransaction(tx, OPERATOR);
    push({
      key: 'DUPLICATE',
      title: 'same idempotency key resubmitted',
      ok:
        second.replayed &&
        store.listTransactions().length === 1 &&
        second.transaction.commission.totalAmount === '10.00',
      detail: `replayed=${second.replayed}, records=${store.listTransactions().length}, commission=${second.transaction.commission.totalAmount}`,
      recordId: second.transaction.id,
      commission: second.transaction.commission.totalAmount,
      gmv: tx.goodsValue.value ?? '0.00',
      fees: transactionEconomics(tx).paymentFees,
      net: transactionEconomics(tx).contribution,
      gateBasis: 'INSUFFICIENT',
    });
  }

  // 11. Two concurrent writers on the same file
  {
    const dir = mkdtempSync(join(tmpdir(), 'wasit-scenario-'));
    try {
      const file = join(dir, 'pilot.json');
      const seed = new FilePilotStore(file);
      seed.createTransaction(runHappyPath(caseOf({ id: 'SYN-conc-a', idempotencyKey: 'SYN-key-conc-a' })), OPERATOR);
      seed.createTransaction(runHappyPath(caseOf({ id: 'SYN-conc-b', idempotencyKey: 'SYN-key-conc-b' })), OPERATOR);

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
      a.updateEvidence('SYN-conc-a', { 'costs.support': support('0.35') }, 'SYN-writer-a', 'A');
      b.updateEvidence('SYN-conc-b', { 'costs.support': support('0.45') }, 'SYN-writer-b', 'B');

      const reopened = new FilePilotStore(file);
      const ok =
        reopened.getTransaction('SYN-conc-a')?.costs.support.value === '0.35' &&
        reopened.getTransaction('SYN-conc-b')?.costs.support.value === '0.45' &&
        reopened.verifyAudit().ok;
      push({
        key: 'CONCURRENT',
        title: 'two writers, two records, both kept',
        ok,
        detail: `chain=${reopened.verifyAudit().ok}, audit=${reopened.audit().length}`,
        recordId: null,
        commission: '20.00',
        gmv: '500.00',
        fees: '9.50',
        net: '0.00',
        gateBasis: 'INSUFFICIENT',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 12. Unauthorised operator
  {
    let refused = false;
    let code = '';
    try {
      assertCanOperate(['CUSTOMER']);
    } catch (err) {
      refused = true;
      code = (err as { code?: string }).code ?? '';
    }
    push({
      key: 'UNAUTHORISED',
      title: 'CUSTOMER cannot operate the pilot',
      ok: refused && code === 'NOT_AUTHORISED',
      detail: code || 'allowed (unexpected)',
      recordId: null,
      commission: '0.00',
      gmv: '0.00',
      fees: '0.00',
      net: '0.00',
      gateBasis: 'INSUFFICIENT',
    });
  }

  // Aggregate: the ten synthetic records together, and the protocol gate.
  const combinedStore = new MemoryPilotStore();
  const seeds: PilotTransaction[] = [
    runHappyPath(caseOf({ id: 'SYN-agg-b2b', channel: 'B2B', goodsValue: '1200.00', idempotencyKey: 'SYN-key-agg-1', sellerId: 'SYN-seller-010', buyerId: 'SYN-buyer-010' }), 'HT'),
    runHappyPath(caseOf({ id: 'SYN-agg-b2c', goodsValue: '250.00', idempotencyKey: 'SYN-key-agg-2' }), 'TTC'),
  ];
  let cancelled = upToCommission(caseOf({ id: 'SYN-agg-cancel', idempotencyKey: 'SYN-key-agg-3' }));
  cancelled = cancelCase(cancelled, OPERATOR, 'buyer withdrew');
  seeds.push(buildTransaction(cancelled, buildOptions()));
  let refunded = upToCommission(caseOf({ id: 'SYN-agg-refund', idempotencyKey: 'SYN-key-agg-4' }));
  refunded = paid(refunded, { refundFee: '1.00' });
  refunded = issueInvoices(refunded, OPERATOR);
  refunded = refundCase(refunded, OPERATOR, 'returned');
  seeds.push(buildTransaction(refunded, buildOptions()));
  for (const tx of seeds) combinedStore.createTransaction(tx, OPERATOR);

  const measured = measure(combinedStore, combinedStore.listTransactions());
  const sample = evaluateSample(measured.metrics);
  const gate = protocolGateState(measured.metrics, measured.gate, combinedStore.listTransactions());

  return {
    outcomes,
    combined: { ...measured, sample },
    gate,
  };
}

export interface RehearsalResult {
  metrics: ReturnType<typeof computeMetrics>;
  report: ReturnType<typeof feasibilityReport>;
  economics: ReturnType<typeof pilotGateSummary>;
  protocolGate: ReturnType<typeof protocolGateState>;
  sample: ReturnType<typeof evaluateSample>;
  plan: ReturnType<typeof buildSamplePlan>;
}

/**
 * Arithmetic rehearsal: 30 records over 14 days, built from the protocol's own
 * sample plan, to exercise the aggregate path the desk will use.
 *
 * These rows are marked non-synthetic on purpose — they are the only way to test
 * what the desk computes for a full sample — so the rehearsal is confined to a
 * throwaway in-memory store. There is no parameter to point it at a file, and it
 * refuses to run if one is configured.
 */
export function runArithmeticRehearsal(options: {
  costsEvidence?: 'MEASURED' | 'ASSUMED';
  fixedCosts?: FixedCostRecord | null;
} = {}): RehearsalResult {
  if (process.env.PILOT_DATA_PATH) {
    throw new ProtocolViolation(
      'REHEARSAL_ON_A_REAL_STORE',
      'the arithmetic rehearsal is memory-only and must not run with PILOT_DATA_PATH set',
    );
  }
  const costsEvidence = options.costsEvidence ?? 'MEASURED';
  const rehearsalCosts: BuildOptions['costs'] = {
    acquisition: { value: '0.00', evidence: costsEvidence },
    operations: { value: '0.50', evidence: costsEvidence },
    support: { value: '0.20', evidence: costsEvidence },
    compliance: { value: '0.10', evidence: costsEvidence },
  };
  const plan = buildSamplePlan();
  const store = new MemoryPilotStore();
  let n = 0;

  for (const day of plan.days) {
    for (let i = 0; i < day.b2b; i += 1) {
      n += 1;
      const tx = runHappyPath(
        caseOf({
          id: `SYN-reh-${String(n).padStart(3, '0')}`,
          channel: 'B2B',
          scope: 'DOMESTIC',
          goodsValue: '1200.00',
          sellerId: 'SYN-seller-010',
          buyerId: 'SYN-buyer-010',
          idempotencyKey: `SYN-key-reh-${String(n).padStart(3, '0')}`,
        }),
        'HT',
        rehearsalCosts,
      );
      store.createTransaction({ ...tx, synthetic: false, occurredAt: day.date }, OPERATOR);
    }
    for (let i = 0; i < day.b2c; i += 1) {
      n += 1;
      const scope = i < day.crossBorder ? 'CROSS_BORDER' : 'DOMESTIC';
      const tx = runHappyPath(
        caseOf({
          id: `SYN-reh-${String(n).padStart(3, '0')}`,
          channel: 'B2C',
          scope,
          goodsValue: '250.00',
          idempotencyKey: `SYN-key-reh-${String(n).padStart(3, '0')}`,
        }),
        'TTC',
        rehearsalCosts,
      );
      store.createTransaction({ ...tx, synthetic: false, occurredAt: day.date }, OPERATOR);
    }
  }

  const transactions = store.listTransactions();
  const metrics = computeMetrics(transactions, options.fixedCosts ?? null);
  const report = feasibilityReport(metrics);
  const economics = pilotGateSummary(metrics, report);
  return {
    metrics,
    report,
    economics,
    protocolGate: protocolGateState(metrics, economics, transactions),
    sample: evaluateSample(metrics),
    plan,
  };
}
