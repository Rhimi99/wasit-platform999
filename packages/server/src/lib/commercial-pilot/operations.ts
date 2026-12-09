import type { PilotStore } from './store.js';
import type { EconomicSummary } from '../market-entry/index.js';
import {
  CONDITION_EVIDENCE_KIND,
  PILOT_PROTOCOL,
  ProtocolViolation,
  assertIntermediaryOnly,
  attachConditionEvidence,
  buildTransaction,
  cancelCase,
  closeCase,
  closeCondition,
  computeCommission,
  confirmTerms,
  createParty,
  emptyCondition,
  issueInvoices,
  listOffer,
  markPartyEligible,
  newCase,
  protocolGateState,
  refundCase,
  registerSeller,
  reopenCondition,
  requestPurchase,
  acceptBySeller,
  verifyPayment,
  type BuildOptions,
  type CaseInput,
  type ConditionCode,
  type PilotCase,
  type PilotConditionRecord,
  type PilotParty,
  type Stage,
  type Terms,
} from './protocol.js';
import { computeMetrics, type PilotMetrics } from './metrics.js';
import { feasibilityReport } from './engine.js';
import { pilotGateSummary } from './gate.js';
import type { EvidenceClass, PilotTransaction } from './types.js';

/**
 * The admin operations centre.
 *
 * One function assembles everything a SUPER_ADMIN needs to run the pilot —
 * status, gate, conditions, parties, operations, evidence, economics and the
 * event log — from the engines that already exist. Nothing here computes a new
 * commission, a new tax rule or a new gate: it reads protocol.ts, metrics.ts,
 * engine.ts and gate.ts.
 *
 * The one thing it can never do is activate the market. `capabilities` says so
 * explicitly, and no function in this file flips a flag.
 */

export type PilotStatus = 'NOT_STARTED' | 'PREPARATION' | 'BLOCKED' | 'READY_FOR_APPROVAL';

export const PILOT_STEPS: Stage[] = [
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
];

const CONDITION_ORDER: ConditionCode[] = [
  'TAX_COMMISSION_TREATMENT_UNRESOLVED',
  'PAYMENT_PROVIDERS_UNKNOWN',
  'COMPLIANCE_PROGRAMS_UNKNOWN',
  'LEGAL_CONTRACT_REVIEW_PENDING',
  'PLATFORM_OWNER_APPROVAL_MISSING',
];

function conditionsOf(store: PilotStore, at: string): PilotConditionRecord[] {
  const stored = new Map(store.listConditions().map((c) => [c.code, c]));
  return CONDITION_ORDER.map((code) => stored.get(code) ?? emptyCondition(code, at));
}

/**
 * Status is derived, never set. READY_FOR_APPROVAL means the technical
 * preparation is complete and a human decision is the only thing left — it is
 * not a permission, and the gate stays REVIEW in that state too.
 */
export function derivePilotStatus(input: {
  hasData: boolean;
  sampleComplete: boolean;
  conditions: PilotConditionRecord[];
}): PilotStatus {
  const ownerApproval = input.conditions.find((c) => c.code === 'PLATFORM_OWNER_APPROVAL_MISSING');
  const others = input.conditions.filter((c) => c.code !== 'PLATFORM_OWNER_APPROVAL_MISSING');
  const othersClosed = others.every((c) => c.status === 'CLOSED');

  if (!input.hasData) return 'NOT_STARTED';
  if (!input.sampleComplete) return 'PREPARATION';
  if (othersClosed && ownerApproval?.status !== 'CLOSED') return 'READY_FOR_APPROVAL';
  if (!othersClosed) return 'BLOCKED';
  // Everything closed, including the owner's approval: still not an activation,
  // and this module will not pretend otherwise.
  return 'READY_FOR_APPROVAL';
}

export interface OperationsDashboard {
  status: PilotStatus;
  statusNote: string;
  gate: ReturnType<typeof protocolGateState>;
  counts: {
    real: number;
    synthetic: number;
    completed: number;
    cancelled: number;
    refunded: number;
    pending: number;
    rejected: number;
    inProgress: number;
    b2b: number;
    b2c: number;
    domestic: number;
    crossBorder: number;
  };
  sample: {
    targetOrders: number;
    targetDays: number;
    completed: number;
    days: number;
    percent: number;
    complete: boolean;
    checks: { code: string; ok: boolean; detail: string }[];
    split: { b2b: number; b2c: number; domestic: number; crossBorder: number };
  };
  parties: {
    total: number;
    sellers: number;
    buyers: number;
    b2b: number;
    b2c: number;
    eligible: number;
    items: PilotParty[];
  };
  conditions: {
    code: string;
    status: 'OPEN' | 'CLOSED';
    requirement: string;
    owner: string;
    reason: string;
    evidenceKind: string;
    evidenceCount: number;
    lastUpdatedAt: string;
    updatedBy: string;
    evidence: PilotConditionRecord['evidence'];
  }[];
  capabilities: {
    canActivateMarket: false;
    canRecordRealTransaction: false;
    canCloseConditionWithoutEvidence: false;
    requiresOwnerApproval: true;
  };
}

export function operationsDashboard(store: PilotStore, at: string): OperationsDashboard {
  const transactions = store.listTransactions();
  const real = transactions.filter((t) => !t.synthetic);
  const synthetic = transactions.filter((t) => t.synthetic);
  const metrics = computeMetrics(transactions, store.getFixedCosts());
  const report = feasibilityReport(metrics);
  const gate = protocolGateState(metrics, pilotGateSummary(metrics, report), transactions);
  const conditions = conditionsOf(store, at);
  const parties = store.listParties();
  const cases = store.listCases();

  const count = (status: PilotTransaction['status'], rows: PilotTransaction[]) =>
    rows.filter((t) => t.status === status).length;

  const sampleComplete = gate.sample.complete;
  const status = derivePilotStatus({
    hasData: transactions.length > 0 || cases.length > 0 || parties.length > 0,
    sampleComplete,
    conditions,
  });

  const notes: Record<PilotStatus, string> = {
    NOT_STARTED: 'No pilot data yet. Nothing has been measured and no party is registered.',
    PREPARATION: 'Data collection is under way. The sample is not complete, so the gate cannot be assessed.',
    BLOCKED: 'The sample is complete, but at least one transition condition is still open.',
    READY_FOR_APPROVAL:
      'Technical preparation is complete. This is not an authorisation: the platform owner must approve in writing before any real transaction.',
  };

  return {
    status,
    statusNote: notes[status],
    gate,
    counts: {
      real: real.length,
      synthetic: synthetic.length,
      completed: count('COMPLETED', real),
      cancelled: count('CANCELLED', real),
      refunded: count('REFUNDED', real),
      pending: count('PENDING', real),
      rejected: 0,
      inProgress: cases.filter((c) => c.closedAs === null).length,
      b2b: metrics.channels.find((c) => c.channel === 'B2B')?.count ?? 0,
      b2c: metrics.channels.find((c) => c.channel === 'B2C')?.count ?? 0,
      domestic: metrics.scopes.find((s) => s.scope === 'DOMESTIC')?.count ?? 0,
      crossBorder: metrics.scopes.find((s) => s.scope === 'CROSS_BORDER')?.count ?? 0,
    },
    sample: {
      targetOrders: PILOT_PROTOCOL.sample.minCompleted,
      targetDays: PILOT_PROTOCOL.sample.minDays,
      completed: metrics.completed,
      days: metrics.days,
      percent: Math.min(100, Math.round((metrics.completed / PILOT_PROTOCOL.sample.minCompleted) * 100)),
      complete: sampleComplete,
      checks: gate.sample.checks,
      split: {
        b2b: metrics.channels.find((c) => c.channel === 'B2B')?.count ?? 0,
        b2c: metrics.channels.find((c) => c.channel === 'B2C')?.count ?? 0,
        domestic: metrics.scopes.find((s) => s.scope === 'DOMESTIC')?.count ?? 0,
        crossBorder: metrics.scopes.find((s) => s.scope === 'CROSS_BORDER')?.count ?? 0,
      },
    },
    parties: {
      total: parties.length,
      sellers: parties.filter((p) => p.role === 'SELLER').length,
      buyers: parties.filter((p) => p.role === 'BUYER').length,
      b2b: parties.filter((p) => p.kind === 'B2B').length,
      b2c: parties.filter((p) => p.kind === 'B2C').length,
      eligible: parties.filter((p) => p.eligible).length,
      items: parties,
    },
    conditions: conditions.map((c) => {
      const spec = (PILOT_PROTOCOL.transitionConditions as readonly { code: string; requirement: string; owner: string }[]).find(
        (x) => x.code === c.code,
      );
      return {
        code: c.code,
        status: c.status,
        requirement: spec?.requirement ?? '',
        owner: spec?.owner ?? 'WASIT',
        reason: c.reason,
        evidenceKind: CONDITION_EVIDENCE_KIND[c.code],
        evidenceCount: c.evidence.length,
        lastUpdatedAt: c.lastUpdatedAt,
        updatedBy: c.updatedBy,
        evidence: c.evidence,
      };
    }),
    capabilities: {
      canActivateMarket: false,
      canRecordRealTransaction: false,
      canCloseConditionWithoutEvidence: false,
      requiresOwnerApproval: true,
    },
  };
}

/* ------------------------------------------------------------------------- *
 * Operations (cases) — every transition goes through protocol.ts.
 * ------------------------------------------------------------------------- */

export interface OperationView {
  id: string;
  channel: string;
  scope: string;
  category: string;
  goodsValue: string;
  sellerId: string;
  buyerId: string;
  stage: Stage;
  stageIndex: number;
  steps: { stage: Stage; reached: boolean; at: string | null; actor: string | null }[];
  status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED';
  lastUpdated: string;
  commission: string;
  evidence: { unknowns: number; measured: number; recorded: boolean };
  blockers: string[];
  /** Same order as `blockers`; the interface translates these. */
  blockerCodes: ('PAYMENT_NOT_VERIFIED' | 'COMMISSION_NOT_COMPUTED')[];
  history: PilotCase['history'];
}

export function operationView(c: PilotCase, transaction: PilotTransaction | null): OperationView {
  const reached = new Map(c.history.map((h) => [h.stage, h]));
  const status: OperationView['status'] =
    c.closedAs === 'COMPLETED' || c.closedAs === 'CANCELLED' || c.closedAs === 'REFUNDED'
      ? c.closedAs
      : 'IN_PROGRESS';
  // RECORDED, CANCELLED and REFUNDED are terminal and outside PILOT_STEPS; a
  // completed case must not report stage 0 to a consumer that trusts the index.
  const stageIndex =
    c.stage === 'RECORDED'
      ? PILOT_STEPS.length - 1
      : Math.max(0, PILOT_STEPS.indexOf(c.stage));
  const unknowns = transaction ? Object.values(flattenEvidence(transaction)).filter((e) => e.evidence === 'UNKNOWN').length : 0;
  const measured = transaction
    ? Object.values(flattenEvidence(transaction)).filter((e) => e.evidence === 'MEASURED' || e.evidence === 'VERIFIED').length
    : 0;

  const blockers: string[] = [];
  const blockerCodes: OperationView['blockerCodes'] = [];
  if (!c.payment && c.closedAs === null) {
    blockers.push('payment not verified yet');
    blockerCodes.push('PAYMENT_NOT_VERIFIED');
  }
  if (c.stage === 'TERMS_CONFIRMED') {
    blockers.push('commission not computed yet');
    blockerCodes.push('COMMISSION_NOT_COMPUTED');
  }

  return {
    id: c.id,
    channel: c.channel,
    scope: c.scope,
    category: c.category,
    goodsValue: c.goodsValue,
    sellerId: c.sellerId,
    buyerId: c.buyerId,
    stage: c.stage,
    stageIndex,
    steps: PILOT_STEPS.map((stage, index) => ({
      stage,
      reached: index <= stageIndex || reached.has(stage),
      at: reached.get(stage)?.at ?? null,
      actor: reached.get(stage)?.actor ?? null,
    })),
    status,
    lastUpdated: c.history[c.history.length - 1]?.at ?? '',
    commission: c.commission?.totalAmount ?? '0.00',
    evidence: { unknowns, measured, recorded: transaction !== null },
    blockers,
    blockerCodes,
    history: c.history,
  };
}

function flattenEvidence(tx: PilotTransaction): Record<string, { evidence: EvidenceClass; value: unknown }> {
  return {
    goodsValue: tx.goodsValue,
    goodsVat: tx.goodsVat,
    'commission.taxRate': tx.commission.taxRate,
    'payment.provider': tx.payment.provider,
    'payment.feeAmount': tx.payment.feeAmount,
    'payment.refundFee': tx.payment.refundFee,
    'payment.settlementFee': tx.payment.settlementFee,
    'costs.acquisition': tx.costs.acquisition,
    'costs.operations': tx.costs.operations,
    'costs.support': tx.costs.support,
    'costs.compliance': tx.costs.compliance,
  } as Record<string, { evidence: EvidenceClass; value: unknown }>;
}

export interface AdvanceInput {
  id: string;
  step:
    | 'register_seller'
    | 'list_offer'
    | 'request_purchase'
    | 'accept'
    | 'confirm_terms'
    | 'compute_commission'
    | 'verify_payment'
    | 'issue_invoices'
    | 'close'
    | 'cancel'
    | 'refund'
    | 'record';
  actor: string;
  at: string;
  terms?: Terms;
  treatment?: 'HT' | 'TTC' | 'SPLIT' | 'UNKNOWN';
  policy?: { sellerRate: string; buyerRate: string };
  payment?: Parameters<typeof verifyPayment>[1];
  reason?: string;
  record?: BuildOptions;
}

/**
 * Advances a case by exactly one protocol step. The guards live in protocol.ts:
 * this function only chooses which one to call, and refuses to record a case
 * that the machine has not closed.
 */
export function advanceCase(store: PilotStore, input: AdvanceInput): PilotCase {
  const current = store.getCase(input.id);
  if (!current) throw new ProtocolViolation('CASE_NOT_FOUND', `operation ${input.id} does not exist`);
  assertIntermediaryOnly(current);

  const clock = () => input.at;
  let next: PilotCase;
  switch (input.step) {
    case 'register_seller':
      next = registerSeller(current, input.actor, clock);
      break;
    case 'list_offer':
      next = listOffer(current, input.actor, clock);
      break;
    case 'request_purchase':
      next = requestPurchase(current, input.actor, clock);
      break;
    case 'accept':
      next = acceptBySeller(current, input.actor, clock);
      break;
    case 'confirm_terms':
      if (!input.terms) throw new ProtocolViolation('TERMS_REQUIRED', 'confirm_terms needs the terms');
      next = confirmTerms(current, input.terms, input.actor, clock);
      break;
    case 'compute_commission':
      if (!input.policy) throw new ProtocolViolation('POLICY_REQUIRED', 'compute_commission needs the policy');
      next = computeCommission(current, input.policy, input.actor, input.treatment ?? 'UNKNOWN', clock);
      break;
    case 'verify_payment':
      if (!input.payment) throw new ProtocolViolation('PAYMENT_REQUIRED', 'verify_payment needs the verification');
      next = verifyPayment(current, input.payment, input.actor, clock);
      break;
    case 'issue_invoices':
      next = issueInvoices(current, input.actor, clock);
      break;
    case 'close':
      next = closeCase(current, input.actor, clock);
      break;
    case 'cancel':
      next = cancelCase(current, input.actor, input.reason ?? 'cancelled by the desk', clock);
      break;
    case 'refund':
      next = refundCase(current, input.actor, input.reason ?? 'refunded by the desk', clock);
      break;
    case 'record': {
      if (!input.record) throw new ProtocolViolation('RECORD_OPTIONS_REQUIRED', 'record needs the evidence options');
      const tx = buildTransaction(current, input.record);
      store.createTransaction(tx, input.actor);
      next = { ...current, stage: 'RECORDED' };
      break;
    }
    default:
      throw new ProtocolViolation('UNKNOWN_STEP', `step "${(input as { step: string }).step}" is not part of the protocol`);
  }

  store.saveCase(next, current, input.actor);
  return next;
}

export function openCase(store: PilotStore, input: CaseInput, actor: string, at: string): PilotCase {
  if (store.getCase(input.id)) throw new ProtocolViolation('CASE_EXISTS', `operation ${input.id} already exists`);
  const created = newCase(input, () => at);
  store.saveCase(created, null, actor);
  return created;
}

export function listOperations(store: PilotStore): OperationView[] {
  return store.listCases().map((c) => operationView(c, store.getTransaction(c.id)));
}

/* ------------------------------------------------------------------------- *
 * Conditions — evidence is a document, not a checkbox.
 * ------------------------------------------------------------------------- */

export function attachEvidence(
  store: PilotStore,
  input: {
    code: ConditionCode;
    reference: string;
    documentHash: string;
    issuedAt: string;
    note?: string | null;
    actor: string;
    at: string;
  },
): PilotConditionRecord {
  const current = conditionsOf(store, input.at).find((c) => c.code === input.code);
  if (!current) throw new ProtocolViolation('CONDITION_NOT_FOUND', `condition ${input.code} is not part of the protocol`);
  const next = attachConditionEvidence(current, {
    id: `EV-${input.code.slice(0, 12)}-${current.evidence.length + 1}`,
    reference: input.reference,
    documentHash: input.documentHash,
    issuedAt: input.issuedAt,
    attachedBy: input.actor,
    note: input.note ?? null,
    at: input.at,
  });
  return store.saveCondition(next, current, input.actor);
}

export function closeConditionWithEvidence(
  store: PilotStore,
  input: { code: ConditionCode; reason: string; actor: string; at: string },
): PilotConditionRecord {
  const current = conditionsOf(store, input.at).find((c) => c.code === input.code);
  if (!current) throw new ProtocolViolation('CONDITION_NOT_FOUND', `condition ${input.code} is not part of the protocol`);
  const next = closeCondition(current, { reason: input.reason, actor: input.actor, at: input.at });
  return store.saveCondition(next, current, input.actor);
}

export function reopenConditionRecord(
  store: PilotStore,
  input: { code: ConditionCode; reason: string; actor: string; at: string },
): PilotConditionRecord {
  const current = conditionsOf(store, input.at).find((c) => c.code === input.code);
  if (!current) throw new ProtocolViolation('CONDITION_NOT_FOUND', `condition ${input.code} is not part of the protocol`);
  const next = reopenCondition(current, { reason: input.reason, actor: input.actor, at: input.at });
  return store.saveCondition(next, current, input.actor);
}

/* ------------------------------------------------------------------------- *
 * Parties — synthetic only, eligibility by decision.
 * ------------------------------------------------------------------------- */

export function registerParty(
  store: PilotStore,
  input: { id: string; kind: 'B2B' | 'B2C'; role: 'SELLER' | 'BUYER'; channel: 'B2B' | 'B2C'; actor: string; at: string },
): PilotParty {
  if (store.listParties().some((p) => p.id === input.id)) {
    throw new ProtocolViolation('PARTY_EXISTS', `party ${input.id} is already registered`);
  }
  const party = createParty({ id: input.id, kind: input.kind, role: input.role, channel: input.channel, at: input.at });
  return store.addParty(party, input.actor);
}

export function setPartyEligibility(
  store: PilotStore,
  input: { id: string; eligible: boolean; reason: string; actor: string; at: string },
): PilotParty {
  const current = store.listParties().find((p) => p.id === input.id);
  if (!current) throw new ProtocolViolation('PARTY_NOT_FOUND', `party ${input.id} is not registered`);
  const next = markPartyEligible(current, { eligible: input.eligible, actor: input.actor, reason: input.reason });
  return store.addParty(next, input.actor);
}

/* ------------------------------------------------------------------------- *
 * Evidence, economics and the event log.
 * ------------------------------------------------------------------------- */

const CLASSES: EvidenceClass[] = ['MEASURED', 'VERIFIED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN'];

export interface EvidenceReview {
  classes: { evidence: EvidenceClass; fields: number; records: number }[];
  warnings: { code: string; severity: 'ERROR' | 'WARNING'; detail: string; count: number }[];
  rows: {
    recordId: string;
    synthetic: boolean;
    field: string;
    evidence: EvidenceClass;
    value: string | null;
    source: string | null;
    measuredAt: string | null;
    enteredBy: string;
  }[];
}

export function reviewEvidence(store: PilotStore): EvidenceReview {
  const transactions = store.listTransactions();
  const rows: EvidenceReview['rows'] = [];
  for (const tx of transactions) {
    for (const [field, value] of Object.entries(flattenEvidence(tx))) {
      const v = value as { evidence: EvidenceClass; value: unknown; source: string | null; measuredAt: string | null; enteredBy: string };
      rows.push({
        recordId: tx.id,
        synthetic: tx.synthetic,
        field,
        evidence: v.evidence,
        value: v.value === null || v.value === undefined ? null : String(v.value),
        source: v.source ?? null,
        measuredAt: v.measuredAt ?? null,
        enteredBy: v.enteredBy ?? 'unknown',
      });
    }
  }

  const classes = CLASSES.map((evidence) => ({
    evidence,
    fields: rows.filter((r) => r.evidence === evidence).length,
    records: new Set(rows.filter((r) => r.evidence === evidence).map((r) => r.recordId)).size,
  }));

  const measuredWithoutSource = rows.filter((r) => (r.evidence === 'MEASURED' || r.evidence === 'VERIFIED') && !r.source).length;
  const unknowns = rows.filter((r) => r.evidence === 'UNKNOWN').length;
  const assumedInReal = rows.filter((r) => r.evidence === 'ASSUMED' && !r.synthetic).length;
  const syntheticInReal = transactions.filter((t) => t.synthetic).length;

  return {
    classes,
    warnings: [
      {
        code: 'MEASURED_WITHOUT_SOURCE',
        severity: 'ERROR',
        detail: 'A MEASURED value without a source is refused by validation.',
        count: measuredWithoutSource,
      },
      {
        code: 'UNKNOWN_IS_NOT_ZERO',
        severity: 'WARNING',
        detail: 'UNKNOWN stays null and is reported as missing; it is never folded into a total.',
        count: unknowns,
      },
      {
        code: 'ASSUMED_NOT_IN_RESULTS',
        severity: 'WARNING',
        detail: 'ASSUMED costs never enter the measured results.',
        count: assumedInReal,
      },
      {
        code: 'SYNTHETIC_NOT_IN_SAMPLE',
        severity: 'WARNING',
        detail: 'Synthetic records are stored and audited but excluded from the sample.',
        count: syntheticInReal,
      },
    ],
    rows,
  };
}

export interface EconomicsPanel {
  actual: {
    metrics: PilotMetrics;
    report: ReturnType<typeof feasibilityReport>;
    summary: EconomicSummary;
    label: string;
  };
  synthetic: {
    metrics: PilotMetrics;
    report: ReturnType<typeof feasibilityReport>;
    illustrativeOnly: true;
    label: string;
  };
  conventions: { convention: string; revenue: string; contribution: string; note: string }[];
  fixedCosts: ReturnType<PilotStore['getFixedCosts']>;
}

export function economicsPanel(store: PilotStore): EconomicsPanel {
  const transactions = store.listTransactions();
  const fixed = store.getFixedCosts();
  const actual = computeMetrics(transactions, fixed);
  const report = feasibilityReport(actual);

  // Synthetic rows are priced the same way, but only to show what they would
  // mean — they are never reported as results.
  const syntheticRows = transactions.filter((t) => t.synthetic).map((t) => ({ ...t, synthetic: false }));
  const syntheticMetrics = computeMetrics(syntheticRows, fixed);
  const syntheticReport = feasibilityReport(syntheticMetrics);

  return {
    actual: {
      metrics: actual,
      report,
      summary: pilotGateSummary(actual, report),
      label: 'Measured results: real records only. Synthetic rows are excluded.',
    },
    synthetic: {
      metrics: syntheticMetrics,
      report: syntheticReport,
      illustrativeOnly: true,
      label: 'Illustrative only: what the synthetic records would look like if they were real. Never a result.',
    },
    conventions: report.conventions.map((c) => ({
      convention: c.convention,
      revenue: c.vatRemitted,
      contribution: c.contribution,
      note: 'A reading, not a choice. The treatment stays unresolved until the tax position is documented.',
    })),
    fixedCosts: fixed,
  };
}

export interface EventLog {
  integrity: { ok: boolean; brokenAt: number | null };
  entries: {
    seq: number;
    at: string;
    actor: string;
    action: string;
    recordId: string;
    field: string | null;
    reason: string | null;
  }[];
  gateBlockers: string[];
  /** Same order as `gateBlockers`; the interface translates these. */
  gateBlockerCodes: string[];
}

export function eventLog(store: PilotStore): EventLog {
  const metrics = computeMetrics(store.listTransactions(), store.getFixedCosts());
  const report = feasibilityReport(metrics);
  const gate = protocolGateState(metrics, pilotGateSummary(metrics, report), store.listTransactions());
  return {
    integrity: store.verifyAudit(),
    entries: store.audit().map((e) => ({
      seq: e.seq,
      at: e.at,
      actor: e.actor,
      action: e.action,
      recordId: e.recordId,
      field: e.field,
      reason: e.reason,
    })),
    gateBlockers: gate.reasons,
    gateBlockerCodes: gate.reasonCodes,
  };
}
