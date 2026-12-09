/**
 * The record shape for a real Tunisian commercial pilot.
 *
 * This is a measurement instrument, not a model. It stores what happened, who
 * recorded it and on what basis, so that later the economic engine can compute
 * from measurements instead of from WASIT's own assumptions.
 *
 * The rule that gives the instrument its value: a number is only MEASURED when
 * it carries a source, a measurement date and a named person. Everything else
 * degrades to ESTIMATED, ASSUMED or UNKNOWN — and UNKNOWN is `null`, never 0.
 */

import { createHash } from 'node:crypto';

export type EvidenceClass = 'MEASURED' | 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';
export type Channel = 'B2B' | 'B2C';
export type Scope = 'DOMESTIC' | 'CROSS_BORDER';
export type TransactionStatus = 'COMPLETED' | 'CANCELLED' | 'REFUNDED' | 'PENDING';
export type PaymentStatus = 'PAID' | 'FAILED' | 'PENDING' | 'REFUNDED' | 'NOT_ATTEMPTED';
export type CommissionTreatment = 'UNKNOWN' | 'HT' | 'TTC' | 'SPLIT';

export interface EvidencedValue<T> {
  value: T | null;
  evidence: EvidenceClass;
  /** Where the number comes from: invoice, provider statement, system export… */
  source: string | null;
  /** When it was measured (ISO date). */
  measuredAt: string | null;
  currency: string | null;
  unit: string | null;
  /** Who entered it. Never a system name pretending to be a person. */
  enteredBy: string;
  note: string | null;
}

export interface CommissionRecord {
  sellerRate: string;
  buyerRate: string;
  sellerAmount: string;
  buyerAmount: string;
  totalAmount: string;
  /** UNKNOWN until the legal position is settled. The pilot does not choose. */
  taxTreatment: CommissionTreatment;
  /** The rate that would apply, and its evidence. Kept separate from revenue. */
  taxRate: EvidencedValue<string>;
}

export interface PaymentRecord {
  provider: EvidencedValue<string>;
  /** What the provider actually charged for this transaction. */
  feeAmount: EvidencedValue<string>;
  refundFee: EvidencedValue<string>;
  settlementFee: EvidencedValue<string>;
  status: PaymentStatus;
  /** Provider-side reference. Must not contain personal data. */
  reference: string | null;
}

export interface CostRecord {
  acquisition: EvidencedValue<string>;
  operations: EvidencedValue<string>;
  support: EvidencedValue<string>;
  compliance: EvidencedValue<string>;
}

export interface PilotTransaction {
  /** Opaque identifier. Never a name, email, phone or card fragment. */
  id: string;
  occurredAt: string;
  market: 'TN';
  channel: Channel;
  scope: Scope;
  goodsValue: EvidencedValue<string>;
  currency: string;
  status: TransactionStatus;
  commission: CommissionRecord;
  payment: PaymentRecord;
  costs: CostRecord;
  /** VAT on the goods. The buyer pays it; it is never platform revenue. */
  goodsVat: EvidencedValue<string>;
  /**
   * Caller-supplied idempotency key. Two submissions with the same key are the
   * same act; two legitimate transactions that merely look alike are not.
   */
  idempotencyKey: string | null;
  recordedAt: string;
  recordedBy: string;
  /**
   * True for a record created to exercise the instrument. Synthetic records are
   * stored and audited like any other, but they never count towards the measured
   * totals and never count towards gate sufficiency.
   */
  synthetic: boolean;
}

export interface FixedCostRecord {
  operationsMonthly: EvidencedValue<string>;
  complianceMonthly: EvidencedValue<string>;
  otherMonthly: EvidencedValue<string>;
  period: string;
}

export interface EvidenceAuditEntry {
  /** Monotonic position in the chain, starting at 1. */
  seq: number;
  at: string;
  actor: string;
  action:
    | 'CREATED'
    | 'EVIDENCE_UPDATED'
    | 'FIXED_COSTS_UPDATED'
    | 'IDEMPOTENCY_CONFLICT'
    | 'CASE_UPDATED'
    | 'CONDITION_UPDATED'
    | 'PARTY_REGISTERED';
  recordId: string;
  field: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  /** Hash of the previous entry (64 zeros for the first one). */
  prevHash: string;
  /** SHA-256 over the entry's own fields plus prevHash. */
  hash: string;
}

/** Keys a patch may never touch: identity and provenance are not editable. */
export const IMMUTABLE_FIELDS = ['id', 'market', 'recordedAt', 'recordedBy', 'synthetic'] as const;

/** Prototype-polluting path segments. */
export const FORBIDDEN_SEGMENTS = ['__proto__', 'constructor', 'prototype'] as const;

export function assertSafePatchPath(path: string): void {
  const segments = path.split('.');
  for (const segment of segments) {
    if ((FORBIDDEN_SEGMENTS as readonly string[]).includes(segment)) {
      throw new Error(`Forbidden field in patch: ${path}`);
    }
  }
  if ((IMMUTABLE_FIELDS as readonly string[]).includes(segments[0])) {
    throw new Error(`Field is immutable: ${path}`);
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}/;
const IDEMPOTENCY = /^[A-Za-z0-9_.:-]{8,128}$/;
const DECIMAL = /^-?\d+(\.\d{1,6})?$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{6,64}$/;

/** Identifiers must not leak identity: no '@', no spaces, no long digit runs. */
export function isOpaqueId(id: string): boolean {
  if (!OPAQUE_ID.test(id)) return false;
  if (id.includes('@')) return false;
  return !/\d{9,}/.test(id);
}

export function evidenced<T>(
  value: T,
  evidence: EvidenceClass,
  opts: { source?: string; measuredAt?: string; currency?: string; unit?: string; enteredBy: string; note?: string },
): EvidencedValue<T> {
  return {
    value,
    evidence,
    source: opts.source ?? null,
    measuredAt: opts.measuredAt ?? null,
    currency: opts.currency ?? null,
    unit: opts.unit ?? null,
    enteredBy: opts.enteredBy,
    note: opts.note ?? null,
  };
}

export function unknown<T>(enteredBy: string, note: string): EvidencedValue<T> {
  return { value: null, evidence: 'UNKNOWN', source: null, measuredAt: null, currency: null, unit: null, enteredBy, note };
}

function checkValue(label: string, v: EvidencedValue<unknown>, problems: string[]): void {
  if (!v.enteredBy) problems.push(`${label}: enteredBy is required`);

  if (v.evidence === 'UNKNOWN') {
    if (v.value !== null) problems.push(`${label}: UNKNOWN must carry null, not a value`);
    return;
  }
  if (v.value === null) {
    problems.push(`${label}: ${v.evidence} must carry a value`);
    return;
  }
  if (v.evidence === 'MEASURED' || v.evidence === 'VERIFIED') {
    if (!v.source) problems.push(`${label}: ${v.evidence} requires a source`);
    if (!v.measuredAt) problems.push(`${label}: ${v.evidence} requires measuredAt`);
    if (v.measuredAt && !DATE.test(v.measuredAt)) problems.push(`${label}: measuredAt must be an ISO date`);
  }
  if (v.evidence === 'ESTIMATED' && !v.note && !v.source) {
    problems.push(`${label}: ESTIMATED requires a source or a derivation note`);
  }
  if (v.evidence === 'ASSUMED' && !v.note) {
    problems.push(`${label}: ASSUMED requires a note explaining the assumption`);
  }
  if (typeof v.value === 'string' && v.unit !== 'text' && !DECIMAL.test(v.value)) {
    problems.push(`${label}: numeric value "${v.value}" is not a decimal string`);
  }
}

/**
 * Validates one transaction. Returns human-readable problems; empty means the
 * record is admissible. This is the only gate between a spreadsheet and the model.
 */
export function validateTransaction(tx: PilotTransaction, options: { sellerRate: string; buyerRate: string }): string[] {
  const problems: string[] = [];

  if (!isOpaqueId(tx.id)) problems.push('id: must be opaque (6-64 chars, no @, no long digit runs)');
  if (!DATE.test(tx.occurredAt)) problems.push('occurredAt: must be an ISO date');
  if (tx.market !== 'TN') problems.push('market: the pilot records TN only');
  if (!/^[A-Z]{3}$/.test(tx.currency)) problems.push('currency: must be a 3-letter code');
  if (typeof tx.synthetic !== 'boolean') problems.push('synthetic: must be true or false');
  if (tx.idempotencyKey !== null && !IDEMPOTENCY.test(tx.idempotencyKey)) {
    problems.push('idempotencyKey: must be 8-128 chars of [A-Za-z0-9_.:-] or null');
  }

  checkValue('goodsValue', tx.goodsValue, problems);
  checkValue('goodsVat', tx.goodsVat, problems);
  checkValue('commission.taxRate', tx.commission.taxRate, problems);
  checkValue('payment.provider', tx.payment.provider, problems);
  checkValue('payment.feeAmount', tx.payment.feeAmount, problems);
  checkValue('payment.refundFee', tx.payment.refundFee, problems);
  checkValue('payment.settlementFee', tx.payment.settlementFee, problems);
  checkValue('costs.acquisition', tx.costs.acquisition, problems);
  checkValue('costs.operations', tx.costs.operations, problems);
  checkValue('costs.support', tx.costs.support, problems);
  checkValue('costs.compliance', tx.costs.compliance, problems);

  // The commission is not an input: it is 2% + 2% of what the goods were worth.
  if (tx.commission.sellerRate !== options.sellerRate || tx.commission.buyerRate !== options.buyerRate) {
    problems.push(
      `commission rates: record says ${tx.commission.sellerRate}/${tx.commission.buyerRate}, policy says ${options.sellerRate}/${options.buyerRate}`,
    );
  }

  const goods = tx.goodsValue.value;
  // The total must always add up, whatever the status.
  const total = Number(tx.commission.sellerAmount) + Number(tx.commission.buyerAmount);
  if (Math.abs(Number(tx.commission.totalAmount) - total) > 0.01) {
    problems.push(`commission.totalAmount: ${tx.commission.totalAmount} != ${total.toFixed(2)}`);
  }
  // The 2% + 2% derivation only applies to a transaction that still stands.
  // A cancelled or refunded order keeps its goods value for the record but has
  // had its commission reversed, so demanding the derived amounts would force
  // the recorder to hide what the order was worth.
  const commissionStands = tx.status === 'COMPLETED' || tx.status === 'PENDING';
  if (goods !== null && commissionStands) {
    const expectedSeller = Number(goods) * Number(options.sellerRate);
    const expectedBuyer = Number(goods) * Number(options.buyerRate);
    if (Math.abs(Number(tx.commission.sellerAmount) - expectedSeller) > 0.01) {
      problems.push(`commission.sellerAmount: ${tx.commission.sellerAmount} != ${expectedSeller.toFixed(2)}`);
    }
    if (Math.abs(Number(tx.commission.buyerAmount) - expectedBuyer) > 0.01) {
      problems.push(`commission.buyerAmount: ${tx.commission.buyerAmount} != ${expectedBuyer.toFixed(2)}`);
    }
  }

  // A cancelled transaction must not have produced a commission.
  if (tx.status === 'CANCELLED' && Number(tx.commission.totalAmount) > 0) {
    problems.push('status: a CANCELLED transaction cannot carry commission');
  }
  // A refunded transaction must record the refund fee, even if it is zero.
  if (tx.status === 'REFUNDED' && tx.payment.refundFee.evidence === 'UNKNOWN') {
    problems.push('payment.refundFee: a REFUNDED transaction must record the refund fee or explain why it is zero');
  }
  if (tx.commission.taxTreatment !== 'UNKNOWN' && tx.commission.taxRate.evidence === 'UNKNOWN') {
    problems.push('commission.taxTreatment: a chosen treatment needs an evidenced rate');
  }

  return problems;
}

export function validateFixedCosts(costs: FixedCostRecord): string[] {
  const problems: string[] = [];
  checkValue('fixed.operationsMonthly', costs.operationsMonthly, problems);
  checkValue('fixed.complianceMonthly', costs.complianceMonthly, problems);
  checkValue('fixed.otherMonthly', costs.otherMonthly, problems);
  if (!costs.period) problems.push('fixed.period: required (e.g. 2026-11)');
  return problems;
}

/** Fields a PATCH is allowed to change: evidence and status, nothing else. */
export function isPatchableField(path: string): boolean {
  const root = path.split('.')[0];
  if ((IMMUTABLE_FIELDS as readonly string[]).includes(root)) return false;
  return ['goodsValue', 'goodsVat', 'commission', 'payment', 'costs', 'status'].includes(root);
}

/** Every field that is still UNKNOWN, with the label a reviewer needs. */
export function unknownFields(tx: PilotTransaction): string[] {
  const fields: [string, EvidencedValue<unknown>][] = [
    ['goodsValue', tx.goodsValue],
    ['goodsVat', tx.goodsVat],
    ['commission.taxRate', tx.commission.taxRate],
    ['payment.provider', tx.payment.provider],
    ['payment.feeAmount', tx.payment.feeAmount],
    ['payment.refundFee', tx.payment.refundFee],
    ['payment.settlementFee', tx.payment.settlementFee],
    ['costs.acquisition', tx.costs.acquisition],
    ['costs.operations', tx.costs.operations],
    ['costs.support', tx.costs.support],
    ['costs.compliance', tx.costs.compliance],
  ];
  return fields.filter(([, v]) => v.evidence === 'UNKNOWN').map(([k]) => k);
}

/**
 * The identity of a submission, independent of its storage id and of who typed
 * it. Two records with the same fingerprint are the same act; two records with
 * different fingerprints are different acts even if every amount matches.
 *
 * Provenance (source, measuredAt, enteredBy, note) is deliberately excluded:
 * re-entering the same fact with a better source is a correction, not a new
 * transaction — and corrections go through PATCH, not POST.
 */
export function transactionFingerprint(tx: PilotTransaction): string {
  const payload = {
    occurredAt: tx.occurredAt,
    market: tx.market,
    channel: tx.channel,
    scope: tx.scope,
    currency: tx.currency,
    status: tx.status,
    goodsValue: tx.goodsValue.value,
    goodsVat: tx.goodsVat.value,
    commission: {
      sellerRate: tx.commission.sellerRate,
      buyerRate: tx.commission.buyerRate,
      sellerAmount: tx.commission.sellerAmount,
      buyerAmount: tx.commission.buyerAmount,
      totalAmount: tx.commission.totalAmount,
      taxTreatment: tx.commission.taxTreatment,
    },
    payment: {
      provider: tx.payment.provider.value,
      feeAmount: tx.payment.feeAmount.value,
      refundFee: tx.payment.refundFee.value,
      settlementFee: tx.payment.settlementFee.value,
      status: tx.payment.status,
      reference: tx.payment.reference,
    },
    costs: {
      acquisition: tx.costs.acquisition.value,
      operations: tx.costs.operations.value,
      support: tx.costs.support.value,
      compliance: tx.costs.compliance.value,
    },
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
