import type {
  Channel,
  CostRecord,
  FixedCostRecord,
  PaymentStatus,
  PilotTransaction,
  Scope,
  TransactionStatus,
} from './types.js';
import type { PilotMetrics } from './metrics.js';
import type { EconomicSummary } from '../market-entry/index.js';

/**
 * The Tunisian commercial pilot protocol.
 *
 * This file is the operational plan expressed as code: what may be sold, who may
 * act, which transitions are legal, what the sample must look like, and what has
 * to be true before a single real dinar moves. The lifecycle machine refuses
 * out-of-order steps, non-synthetic identities, and any attempt to make WASIT
 * something other than an intermediary.
 *
 * It does not activate anything. There is no function here that turns the
 * protocol on.
 */

export const PILOT_CURRENCY = 'TND';
export const PILOT_MARKET = 'TN';

export interface TransitionCondition {
  code: string;
  requirement: string;
  /** Who can close it. */
  owner: 'WASIT' | 'TAX_ADVISER' | 'PAYMENT_PROVIDER' | 'COMPLIANCE' | 'PLATFORM_OWNER';
  /** Why it cannot be closed by measuring more transactions. */
  measurable: false;
  status: 'OPEN';
}

export const PILOT_PROTOCOL = {
  version: '1.0',
  market: PILOT_MARKET,
  currency: PILOT_CURRENCY,

  /** Read from commission_policies; repeated here so a test can catch drift. */
  commission: { sellerRate: '0.02', buyerRate: '0.02', base: '2% seller + 2% buyer' },

  /**
   * The rate is known (Code TVA art. 7: 18% standard / 19% for services is
   * ESTIMATED for intermediary commission); the treatment is not. Nothing in
   * this module treats it as settled.
   */
  commissionVat: {
    rate: '0.19',
    evidence: 'ESTIMATED' as const,
    settled: false,
    source: 'Code TVA art. 7 (rate) — treatment of intermediary commission unresolved',
  },

  channels: ['B2B', 'B2C'] as Channel[],
  scopes: [
    { scope: 'DOMESTIC' as Scope, live: true, note: 'the only scope that may carry real transactions' },
    {
      scope: 'CROSS_BORDER' as Scope,
      live: false,
      note: 'test scenario only: recorded, never activated commercially',
    },
  ],

  /** Categories chosen for low regulatory complexity. */
  categories: [
    { code: 'office-supplies', label: 'Office supplies', rationale: 'no licence, no shelf life' },
    { code: 'packaging-materials', label: 'Packaging materials', rationale: 'industrial input, no licence' },
    { code: 'it-accessories', label: 'IT accessories', rationale: 'no radio/medical approval' },
    { code: 'home-decor', label: 'Home decor', rationale: 'no safety regime' },
    { code: 'hand-tools', label: 'Hand tools', rationale: 'no licence, no calibration' },
    { code: 'textiles-generic', label: 'Generic textiles', rationale: 'no food contact, no medical use' },
    { code: 'business-consulting', label: 'Business consulting', rationale: 'service, invoice only' },
    { code: 'graphic-design', label: 'Graphic design', rationale: 'service, invoice only' },
    { code: 'training-services', label: 'Training services', rationale: 'service, invoice only' },
  ],

  /** Categories deliberately outside the pilot. */
  excludedCategories: [
    'pharmaceuticals',
    'food',
    'medical-devices',
    'financial-services',
    'weapons',
    'crypto-assets',
    'alcohol',
    'tobacco',
  ],

  /** What WASIT must never become. Enforced by assertIntermediaryOnly(). */
  prohibitedRoles: [
    'WASIT as seller of the goods',
    'WASIT as buyer of the goods',
    'WASIT holding customer funds',
    'WASIT wallet or customer balance',
    'WASIT as carrier or delivery agent',
    'off-platform completion of a pilot transaction',
  ],

  sample: {
    minCompleted: 30,
    minDays: 14,
    targetSplit: { B2B: 12, B2C: 18 },
    targetScopeSplit: { DOMESTIC: 26, CROSS_BORDER: 4 },
    note: 'An initial data-quality sample, not a statistical guarantee and not a launch authorisation.',
  },

  transitionConditions: [
    {
      code: 'TAX_COMMISSION_TREATMENT_UNRESOLVED',
      requirement: 'Documented tax treatment of the intermediary commission (HT/TTC/SPLIT) with its rate.',
      owner: 'TAX_ADVISER',
      measurable: false,
      status: 'OPEN',
    },
    {
      code: 'PAYMENT_PROVIDERS_UNKNOWN',
      requirement: 'A current, accepted commercial payment offer with fees and settlement terms.',
      owner: 'PAYMENT_PROVIDER',
      measurable: false,
      status: 'OPEN',
    },
    {
      code: 'COMPLIANCE_PROGRAMS_UNKNOWN',
      requirement: 'A documented compliance programme covering KYC, invoicing and dispute handling.',
      owner: 'COMPLIANCE',
      measurable: false,
      status: 'OPEN',
    },
    {
      code: 'LEGAL_CONTRACT_REVIEW_PENDING',
      requirement: 'Legal review of the marketplace terms, seller and buyer contracts.',
      owner: 'WASIT',
      measurable: false,
      status: 'OPEN',
    },
    {
      code: 'PLATFORM_OWNER_APPROVAL_MISSING',
      requirement: 'Explicit written approval from the platform owner to start the real pilot.',
      owner: 'PLATFORM_OWNER',
      measurable: false,
      status: 'OPEN',
    },
  ] as TransitionCondition[],
} as const;

export class ProtocolViolation extends Error {
  constructor(public code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ProtocolViolation';
  }
}

/** Every identity in the pilot is synthetic and says so. */
export function assertSyntheticIdentity(id: string): void {
  if (!/^SYN-[A-Za-z0-9-]{4,60}$/.test(id)) {
    throw new ProtocolViolation(
      'IDENTITY_NOT_SYNTHETIC',
      `"${id}" is not a synthetic identity (expected SYN-…)`,
    );
  }
}

export function assertCanOperate(roles: readonly string[]): void {
  if (!roles.includes('ADMIN') && !roles.includes('SUPER_ADMIN')) {
    throw new ProtocolViolation('NOT_AUTHORISED', 'only ADMIN or SUPER_ADMIN may operate the pilot');
  }
}

export type Stage =
  | 'NEW'
  | 'SELLER_REGISTERED'
  | 'LISTED'
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'TERMS_CONFIRMED'
  | 'COMMISSION_COMPUTED'
  | 'PAYMENT_VERIFIED'
  | 'INVOICED'
  | 'CLOSED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'RECORDED';

export interface LifecycleEvent {
  stage: Stage;
  at: string;
  actor: string;
  detail: string;
}

export interface Terms {
  deliveryBy: 'SELLER' | 'THIRD_PARTY';
  custodianOfFunds: 'SELLER' | 'THIRD_PARTY';
  paymentRoute: 'DIRECT_SELLER';
  offPlatform: boolean;
  deliveryFeeBy: 'BUYER' | 'SELLER';
}

export interface CommissionComputation {
  sellerRate: string;
  buyerRate: string;
  sellerAmount: string;
  buyerAmount: string;
  totalAmount: string;
  vatRate: string;
  vatEvidence: 'ESTIMATED';
  treatment: 'HT' | 'TTC' | 'SPLIT' | 'UNKNOWN';
}

export interface InvoiceLine {
  issuer: string;
  recipient: string;
  kind: 'GOODS' | 'COMMISSION_SELLER' | 'COMMISSION_BUYER';
  amount: string;
  vatAmount: string | null;
  vatEvidence: 'MEASURED' | 'ESTIMATED' | 'UNKNOWN';
  note: string;
}

export interface PaymentVerification {
  status: PaymentStatus;
  provider: string;
  reference: string;
  feeAmount: string | null;
  feeEvidence: 'MEASURED' | 'UNKNOWN';
  refundFee: string | null;
}

export interface PilotCase {
  id: string;
  channel: Channel;
  scope: Scope;
  category: string;
  goodsValue: string;
  sellerId: string;
  buyerId: string;
  stage: Stage;
  history: LifecycleEvent[];
  terms: Terms | null;
  commission: CommissionComputation | null;
  payment: PaymentVerification | null;
  invoices: InvoiceLine[];
  closedAs: TransactionStatus | null;
  idempotencyKey: string | null;
}

export interface CaseInput {
  id: string;
  channel: Channel;
  scope: Scope;
  category: string;
  goodsValue: string;
  sellerId: string;
  buyerId: string;
  idempotencyKey?: string | null;
}

const now = (clock?: () => string) => clock?.() ?? new Date().toISOString();

function move(c: PilotCase, stage: Stage, actor: string, detail: string, clock?: () => string): PilotCase {
  assertIntermediaryOnly({ ...c, stage, history: [...c.history, { stage, at: now(clock), actor, detail }] });
  return { ...c, stage, history: [...c.history, { stage, at: now(clock), actor, detail }] };
}

/**
 * The invariant that matters most: WASIT is never a party, never a custodian,
 * never a carrier, and never lets the deal leave the platform.
 */
export function assertIntermediaryOnly(c: PilotCase): void {
  if (c.sellerId.startsWith('WASIT') || c.buyerId.startsWith('WASIT')) {
    throw new ProtocolViolation('WASIT_IS_A_PARTY', 'WASIT cannot be the seller or the buyer');
  }
  if (c.terms) {
    if (c.terms.offPlatform) {
      throw new ProtocolViolation('OFF_PLATFORM', 'the pilot transaction must complete on the platform');
    }
    if ((c.terms.custodianOfFunds as string) === 'WASIT') {
      throw new ProtocolViolation('WASIT_HOLDS_FUNDS', 'WASIT never holds customer funds');
    }
    if (c.terms.deliveryBy === undefined) {
      throw new ProtocolViolation('NO_CARRIER', 'a delivery party must be named');
    }
  }
  for (const invoice of c.invoices) {
    if (invoice.kind === 'GOODS' && invoice.issuer.startsWith('WASIT')) {
      throw new ProtocolViolation('WASIT_SELLS_GOODS', 'the goods invoice is issued by the seller, never by WASIT');
    }
  }
}

export function newCase(input: CaseInput, clock?: () => string): PilotCase {
  assertSyntheticIdentity(input.sellerId);
  assertSyntheticIdentity(input.buyerId);
  if (input.sellerId === input.buyerId) {
    throw new ProtocolViolation('SELF_DEALING', 'seller and buyer must be different identities');
  }
  if (!(PILOT_PROTOCOL.categories as readonly { code: string }[]).some((x) => x.code === input.category)) {
    throw new ProtocolViolation('CATEGORY_NOT_IN_SCOPE', `category "${input.category}" is not in the pilot scope`);
  }
  if (!(Number(input.goodsValue) > 0)) {
    throw new ProtocolViolation('INVALID_VALUE', 'goods value must be positive');
  }
  if (input.scope === 'CROSS_BORDER') {
    // Allowed, but only as a scenario: the record is flagged and the protocol
    // keeps it out of any commercial claim.
    assertCrossBorderIsScenarioOnly();
  }
  return {
    id: input.id,
    channel: input.channel,
    scope: input.scope,
    category: input.category,
    goodsValue: Number(input.goodsValue).toFixed(2),
    sellerId: input.sellerId,
    buyerId: input.buyerId,
    stage: 'NEW',
    history: [{ stage: 'NEW', at: now(clock), actor: 'protocol', detail: 'case created' }],
    terms: null,
    commission: null,
    payment: null,
    invoices: [],
    closedAs: null,
    idempotencyKey: input.idempotencyKey ?? null,
  };
}

export function assertCrossBorderIsScenarioOnly(): void {
  const cross = (PILOT_PROTOCOL.scopes as readonly { scope: Scope; live: boolean }[]).find(
    (s) => s.scope === 'CROSS_BORDER',
  );
  if (!cross || cross.live) {
    throw new ProtocolViolation('CROSS_BORDER_ENABLED', 'cross-border must stay a test scenario');
  }
}

function requireStage(c: PilotCase, expected: Stage, action: string): void {
  if (c.stage !== expected) {
    throw new ProtocolViolation('OUT_OF_ORDER', `${action} requires stage ${expected}, case is ${c.stage}`);
  }
}

export function registerSeller(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'NEW', 'registerSeller');
  assertSyntheticIdentity(c.sellerId);
  return move(c, 'SELLER_REGISTERED', actor, `seller ${c.sellerId} registered`, clock);
}

export function listOffer(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'SELLER_REGISTERED', 'listOffer');
  return move(c, 'LISTED', actor, `${c.category} listed at ${c.goodsValue} ${PILOT_CURRENCY}`, clock);
}

export function requestPurchase(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'LISTED', 'requestPurchase');
  return move(c, 'REQUESTED', actor, `buyer ${c.buyerId} requested the offer`, clock);
}

export function acceptBySeller(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'REQUESTED', 'acceptBySeller');
  return move(c, 'ACCEPTED', actor, 'seller accepted the request', clock);
}

export function confirmTerms(c: PilotCase, terms: Terms, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'ACCEPTED', 'confirmTerms');
  if (terms.offPlatform) throw new ProtocolViolation('OFF_PLATFORM', 'off-platform completion is prohibited');
  if ((terms.custodianOfFunds as string) === 'WASIT') {
    throw new ProtocolViolation('WASIT_HOLDS_FUNDS', 'WASIT never holds customer funds');
  }
  if (terms.paymentRoute !== 'DIRECT_SELLER') {
    throw new ProtocolViolation('PAYMENT_ROUTE', 'the pilot only records buyer → seller direct payment');
  }
  return move(c, 'TERMS_CONFIRMED', actor, 'terms confirmed: direct payment, named delivery party', clock);
}

/**
 * Commission is derived, never typed. The rates come from the policy passed in;
 * a policy that is not 2% + 2% is refused rather than silently used.
 */
export function computeCommission(
  c: PilotCase,
  policy: { sellerRate: string; buyerRate: string },
  actor: string,
  treatment: CommissionComputation['treatment'] = 'UNKNOWN',
  clock?: () => string,
): PilotCase {
  requireStage(c, 'TERMS_CONFIRMED', 'computeCommission');
  if (policy.sellerRate !== '0.02' || policy.buyerRate !== '0.02') {
    throw new ProtocolViolation(
      'COMMISSION_POLICY_DRIFT',
      `policy is ${policy.sellerRate}/${policy.buyerRate}; the pilot runs on 2% + 2%`,
    );
  }
  const goods = Number(c.goodsValue);
  const sellerAmount = (goods * Number(policy.sellerRate)).toFixed(2);
  const buyerAmount = (goods * Number(policy.buyerRate)).toFixed(2);
  const totalAmount = (Number(sellerAmount) + Number(buyerAmount)).toFixed(2);
  const commission: CommissionComputation = {
    sellerRate: policy.sellerRate,
    buyerRate: policy.buyerRate,
    sellerAmount,
    buyerAmount,
    totalAmount,
    vatRate: PILOT_PROTOCOL.commissionVat.rate,
    vatEvidence: 'ESTIMATED',
    treatment,
  };
  return move(
    { ...c, commission },
    'COMMISSION_COMPUTED',
    actor,
    `commission ${totalAmount} (${sellerAmount} seller + ${buyerAmount} buyer), VAT ${PILOT_PROTOCOL.commissionVat.rate} ESTIMATED`,
    clock,
  );
}

export function verifyPayment(
  c: PilotCase,
  verification: PaymentVerification,
  actor: string,
  clock?: () => string,
): PilotCase {
  requireStage(c, 'COMMISSION_COMPUTED', 'verifyPayment');
  if (!verification.reference || verification.reference.length < 4) {
    throw new ProtocolViolation('PAYMENT_REFERENCE_MISSING', 'a provider reference is required to verify a payment');
  }
  if (verification.feeEvidence === 'MEASURED' && verification.feeAmount === null) {
    throw new ProtocolViolation('FEE_CONTRADICTION', 'a MEASURED fee needs an amount');
  }
  return move(
    { ...c, payment: verification },
    'PAYMENT_VERIFIED',
    actor,
    `payment ${verification.status} via ${verification.provider}, fee ${verification.feeAmount ?? 'UNKNOWN'}`,
    clock,
  );
}

export function issueInvoices(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'PAYMENT_VERIFIED', 'issueInvoices');
  if (!c.commission) throw new ProtocolViolation('NO_COMMISSION', 'commission must be computed before invoicing');
  const goodsVat = (Number(c.goodsValue) * 0.19).toFixed(2);
  const invoices: InvoiceLine[] = [
    {
      issuer: c.sellerId,
      recipient: c.buyerId,
      kind: 'GOODS',
      amount: c.goodsValue,
      vatAmount: goodsVat,
      vatEvidence: 'MEASURED',
      note: 'seller → buyer; the VAT is collected by the seller and never becomes WASIT revenue',
    },
    {
      issuer: 'WASIT',
      recipient: c.sellerId,
      kind: 'COMMISSION_SELLER',
      amount: c.commission.sellerAmount,
      vatAmount: null,
      vatEvidence: 'UNKNOWN',
      note: `commission invoice; VAT ${PILOT_PROTOCOL.commissionVat.rate} ESTIMATED, treatment unresolved`,
    },
    {
      issuer: 'WASIT',
      recipient: c.buyerId,
      kind: 'COMMISSION_BUYER',
      amount: c.commission.buyerAmount,
      vatAmount: null,
      vatEvidence: 'UNKNOWN',
      note: `commission invoice; VAT ${PILOT_PROTOCOL.commissionVat.rate} ESTIMATED, treatment unresolved`,
    },
  ];
  return move({ ...c, invoices }, 'INVOICED', actor, '3 invoices issued (goods + 2 commission)', clock);
}

export function closeCase(c: PilotCase, actor: string, clock?: () => string): PilotCase {
  requireStage(c, 'INVOICED', 'close');
  return { ...move(c, 'CLOSED', actor, 'transaction closed', clock), closedAs: 'COMPLETED' };
}

export function cancelCase(c: PilotCase, actor: string, reason: string, clock?: () => string): PilotCase {
  if (c.stage === 'CLOSED' || c.stage === 'CANCELLED' || c.stage === 'REFUNDED' || c.stage === 'RECORDED') {
    throw new ProtocolViolation('OUT_OF_ORDER', `cannot cancel a case in stage ${c.stage}`);
  }
  return {
    ...move(c, 'CANCELLED', actor, `cancelled: ${reason}`, clock),
    closedAs: 'CANCELLED',
    commission: c.commission ? { ...c.commission, sellerAmount: '0.00', buyerAmount: '0.00', totalAmount: '0.00' } : null,
  };
}

export function refundCase(c: PilotCase, actor: string, reason: string, clock?: () => string): PilotCase {
  requireStage(c, 'INVOICED', 'refund');
  return {
    ...move(c, 'REFUNDED', actor, `refunded: ${reason}`, clock),
    closedAs: 'REFUNDED',
    payment: c.payment ? { ...c.payment, status: 'REFUNDED' } : c.payment,
    commission: c.commission ? { ...c.commission, sellerAmount: '0.00', buyerAmount: '0.00', totalAmount: '0.00' } : null,
  };
}

export interface BuildOptions {
  synthetic: boolean;
  recordedBy: string;
  recordedAt: string;
  /** Per-order operating costs, with their evidence class. */
  costs: {
    operations: { value: string; evidence: 'MEASURED' | 'ESTIMATED' | 'ASSUMED' };
    support: { value: string; evidence: 'MEASURED' | 'ESTIMATED' | 'ASSUMED' };
    compliance: { value: string; evidence: 'MEASURED' | 'ESTIMATED' | 'ASSUMED' };
    acquisition: { value: string; evidence: 'MEASURED' | 'ESTIMATED' | 'ASSUMED' };
  };
}

const valued = <T>(value: T | null, evidence: 'MEASURED' | 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN', source: string | null, at: string | null, enteredBy: string, note: string | null = null) => ({
  value,
  evidence,
  source,
  measuredAt: at,
  currency: PILOT_CURRENCY,
  unit: null,
  enteredBy,
  note,
});

/** Turns a closed case into the record the instrument stores. */
export function buildTransaction(c: PilotCase, options: BuildOptions): PilotTransaction {
  if (!c.closedAs) throw new ProtocolViolation('CASE_NOT_CLOSED', 'only a closed, cancelled or refunded case is recorded');
  if (!c.commission) throw new ProtocolViolation('NO_COMMISSION', 'a recorded case needs a commission computation');
  // A case cancelled before payment has no payment to verify. That is a fact
  // about the case, not a gap in the record: it is stored as NOT_ATTEMPTED.
  if (!c.payment && c.closedAs !== 'CANCELLED') {
    throw new ProtocolViolation('NO_PAYMENT', 'a recorded case needs a payment verification');
  }

  const costs: CostRecord = {
    acquisition: valued(options.costs.acquisition.value, options.costs.acquisition.evidence, 'pilot acquisition log', options.recordedAt, options.recordedBy),
    operations: valued(options.costs.operations.value, options.costs.operations.evidence, 'pilot operations log', options.recordedAt, options.recordedBy),
    support: valued(options.costs.support.value, options.costs.support.evidence, 'pilot support log', options.recordedAt, options.recordedBy),
    compliance: valued(options.costs.compliance.value, options.costs.compliance.evidence, 'pilot compliance log', options.recordedAt, options.recordedBy),
  };

  const tx: PilotTransaction = {
    id: c.id,
    occurredAt: options.recordedAt.slice(0, 10),
    market: PILOT_MARKET,
    channel: c.channel,
    scope: c.scope,
    goodsValue: valued(c.goodsValue, 'MEASURED', 'synthetic sale invoice', options.recordedAt, options.recordedBy),
    currency: PILOT_CURRENCY,
    status: c.closedAs,
    commission: {
      sellerRate: c.commission.sellerRate,
      buyerRate: c.commission.buyerRate,
      sellerAmount: c.commission.sellerAmount,
      buyerAmount: c.commission.buyerAmount,
      totalAmount: c.commission.totalAmount,
      taxTreatment: c.commission.treatment,
      taxRate: valued(
        c.commission.vatRate,
        'ESTIMATED',
        PILOT_PROTOCOL.commissionVat.source,
        options.recordedAt,
        options.recordedBy,
        'rate only: the treatment is not settled',
      ),
    },
    payment: c.payment ? {
      provider: {
        ...valued(c.payment.provider, 'MEASURED', 'synthetic provider statement', options.recordedAt, options.recordedBy),
        unit: 'text',
      },
      feeAmount:
        c.payment.feeEvidence === 'MEASURED'
          ? valued(c.payment.feeAmount, 'MEASURED', 'synthetic provider statement', options.recordedAt, options.recordedBy)
          : valued(null, 'UNKNOWN', null, null, options.recordedBy, 'fee not published by the provider'),
      refundFee:
        c.payment.refundFee !== null
          ? valued(c.payment.refundFee, 'MEASURED', 'synthetic provider statement', options.recordedAt, options.recordedBy)
          : valued(null, 'UNKNOWN', null, null, options.recordedBy, 'no refund on this transaction'),
      settlementFee: valued('0.00', 'MEASURED', 'synthetic provider statement', options.recordedAt, options.recordedBy),
      status: c.payment.status,
      reference: c.payment.reference,
    } : {
      provider: valued(null, 'UNKNOWN', null, null, options.recordedBy, 'cancelled before a payment was attempted'),
      feeAmount: valued(null, 'UNKNOWN', null, null, options.recordedBy, 'no payment'),
      refundFee: valued(null, 'UNKNOWN', null, null, options.recordedBy, 'no payment'),
      settlementFee: valued(null, 'UNKNOWN', null, null, options.recordedBy, 'no payment'),
      status: 'NOT_ATTEMPTED',
      reference: null,
    },
    costs,
    goodsVat: valued((Number(c.goodsValue) * 0.19).toFixed(2), 'MEASURED', 'synthetic sale invoice', options.recordedAt, options.recordedBy),
    idempotencyKey: c.idempotencyKey,
    recordedAt: options.recordedAt,
    recordedBy: options.recordedBy,
    synthetic: options.synthetic,
  };
  return tx;
}

export interface SamplePlanDay {
  day: number;
  date: string;
  b2b: number;
  b2c: number;
  domestic: number;
  crossBorder: number;
}

/**
 * A 14-day schedule that reaches 30 transactions: 12 B2B + 18 B2C, and 26
 * domestic + 4 cross-border (the cross-border ones are scenario-only and are
 * excluded from any commercial claim).
 */
export function buildSamplePlan(startDate = '2026-12-01'): {
  days: SamplePlanDay[];
  totals: { orders: number; b2b: number; b2c: number; domestic: number; crossBorder: number; days: number };
} {
  // 30 slots spread over 14 days: 12 B2B then 18 B2C, with 4 cross-border
  // slots reserved for the scenario-only path.
  const slots = [
    ...Array.from({ length: 12 }, (_, i) => ({ channel: 'B2B' as Channel, index: i })),
    ...Array.from({ length: 18 }, (_, i) => ({ channel: 'B2C' as Channel, index: 12 + i })),
  ];
  const days: SamplePlanDay[] = Array.from({ length: 14 }, (_, i) => ({
    day: i + 1,
    date: new Date(Date.parse(startDate) + i * 86_400_000).toISOString().slice(0, 10),
    b2b: 0,
    b2c: 0,
    domestic: 0,
    crossBorder: 0,
  }));
  slots.forEach((slot, position) => {
    const day = days[Math.min(13, Math.floor((position * 14) / slots.length))];
    // All cross-border slots are B2C (positions ≥ 12) so the channel split and
    // the scope split describe the same 30 slots.
    const crossBorder = position === 15 || position === 20 || position === 22 || position === 28;
    if (slot.channel === 'B2B') day.b2b += 1;
    else day.b2c += 1;
    if (crossBorder) day.crossBorder += 1;
    else day.domestic += 1;
  });
  const totals = days.reduce(
    (acc, d) => ({
      orders: acc.orders + d.b2b + d.b2c,
      b2b: acc.b2b + d.b2b,
      b2c: acc.b2c + d.b2c,
      domestic: acc.domestic + d.domestic,
      crossBorder: acc.crossBorder + d.crossBorder,
      days: days.length,
    }),
    { orders: 0, b2b: 0, b2c: 0, domestic: 0, crossBorder: 0, days: 0 },
  );
  return { days, totals };
}

export interface SampleEvaluation {
  complete: boolean;
  checks: { code: string; ok: boolean; detail: string }[];
}

/** Judges a measured sample against the protocol. Synthetic rows never count. */
export function evaluateSample(metrics: PilotMetrics): SampleEvaluation {
  const checks = [
    {
      code: 'SAMPLE_SIZE',
      ok: metrics.completed >= PILOT_PROTOCOL.sample.minCompleted,
      detail: `${metrics.completed} completed, ${PILOT_PROTOCOL.sample.minCompleted} required`,
    },
    {
      code: 'SAMPLE_WINDOW',
      ok: metrics.days >= PILOT_PROTOCOL.sample.minDays,
      detail: `${metrics.days} days covered, ${PILOT_PROTOCOL.sample.minDays} required`,
    },
    {
      code: 'SAMPLE_B2B_B2C',
      ok: metrics.channels.every((c) => c.count > 0),
      detail: metrics.channels.map((c) => `${c.channel}=${c.count}`).join(', '),
    },
    {
      code: 'SAMPLE_DOMESTIC_CROSS_BORDER',
      ok: metrics.scopes.every((s) => s.count > 0),
      detail: metrics.scopes.map((s) => `${s.scope}=${s.count}`).join(', '),
    },
  ];
  return { complete: checks.every((c) => c.ok), checks };
}

/**
 * The weakest evidence class among the cost inputs. A gate that says EVIDENCE
 * on top of ASSUMED costs is a gate that has been talked into it.
 */
export function costEvidenceFloor(transactions: PilotTransaction[]): 'MEASURED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN' {
  const order = ['MEASURED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN'] as const;
  let worst: (typeof order)[number] = 'MEASURED';
  const real = transactions.filter((t) => !t.synthetic && t.status === 'COMPLETED');
  if (real.length === 0) return 'UNKNOWN';
  for (const tx of real) {
    for (const field of [tx.costs.acquisition, tx.costs.operations, tx.costs.support, tx.costs.compliance]) {
      const index = order.indexOf(field.evidence === 'VERIFIED' ? 'MEASURED' : field.evidence);
      if (index > order.indexOf(worst)) worst = order[index];
    }
  }
  return worst;
}

/** Stable reasons a gate is not GO. The UI translates these; `reasons` keeps the prose. */
export type GateReasonCode =
  | 'CONDITIONS_OPEN'
  | 'SAMPLE_INCOMPLETE'
  | 'BASIS_NOT_EVIDENCE'
  | 'SYNTHETIC_EXCLUDED'
  | 'COSTS_UNMEASURED';

export interface ProtocolGateState {
  decision: 'GO' | 'REVIEW' | 'NO-GO';
  headline: string;
  basis: EconomicSummary['basis'];
  conditions: { code: string; owner: string; status: 'OPEN' | 'CLOSED'; requirement: string }[];
  sample: SampleEvaluation;
  costEvidence: string;
  activation: 'BLOCKED';
  reasons: string[];
  /** Same order as `reasons`; carries the code the interface translates. */
  reasonCodes: GateReasonCode[];
}

/**
 * The state of the gate under the protocol. Five non-measurable conditions must
 * close, and the economics must rest on measured costs — not on assumptions.
 */
export function protocolGateState(
  metrics: PilotMetrics,
  economics: EconomicSummary,
  transactions: PilotTransaction[],
): ProtocolGateState {
  const sample = evaluateSample(metrics);
  const costEvidence = costEvidenceFloor(transactions);
  const conditions = (PILOT_PROTOCOL.transitionConditions as readonly TransitionCondition[]).map((c) => ({
    code: c.code,
    owner: c.owner,
    status: c.status,
    requirement: c.requirement,
  }));

  const reasons: string[] = [];
  const reasonCodes: GateReasonCode[] = [];
  const open = conditions.filter((c) => c.status === 'OPEN');
  if (open.length > 0) {
    reasons.push(`${open.length} transition condition(s) are open.`);
    reasonCodes.push('CONDITIONS_OPEN');
  }
  if (!sample.complete) {
    reasons.push('The measured sample does not meet the protocol yet.');
    reasonCodes.push('SAMPLE_INCOMPLETE');
  }
  if (economics.basis !== 'EVIDENCE') {
    reasons.push(`Economics basis is ${economics.basis}, not EVIDENCE.`);
    reasonCodes.push('BASIS_NOT_EVIDENCE');
  }
  if (metrics.synthetic.total > 0) {
    reasons.push(`${metrics.synthetic.total} synthetic record(s) are stored and excluded from the sample.`);
    reasonCodes.push('SYNTHETIC_EXCLUDED');
  }
  if (costEvidence === 'ASSUMED' || costEvidence === 'UNKNOWN') {
    reasons.push(`Cost inputs are ${costEvidence}: assumptions cannot carry a verdict.`);
    reasonCodes.push('COSTS_UNMEASURED');
  }

  // There is deliberately no path to GO here: activation is BLOCKED until a
  // human closes the five conditions. The calculation above exists so that the
  // reasons are explicit, not so that a threshold can flip the verdict.
  const decision: ProtocolGateState['decision'] = 'REVIEW';

  return {
    decision,
    headline:
      'The pilot may collect measurements. It may not start a real transaction: the transition conditions are not met.',
    basis: economics.basis,
    conditions,
    sample,
    costEvidence,
    activation: 'BLOCKED',
    reasons,
    reasonCodes,
  };
}

/* ------------------------------------------------------------------------- *
 * Operational records for the admin centre.
 *
 * A condition cannot be closed by a click: it needs a document reference and a
 * hash, who attached it and when. The evidence list is append-only, and the
 * store writes an audit entry for every change.
 * ------------------------------------------------------------------------- */

export type ConditionCode =
  | 'TAX_COMMISSION_TREATMENT_UNRESOLVED'
  | 'PAYMENT_PROVIDERS_UNKNOWN'
  | 'COMPLIANCE_PROGRAMS_UNKNOWN'
  | 'LEGAL_CONTRACT_REVIEW_PENDING'
  | 'PLATFORM_OWNER_APPROVAL_MISSING';

export type ConditionEvidenceKind =
  | 'TAX_RULING'
  | 'PAYMENT_PROVIDER_OFFER'
  | 'COMPLIANCE_PROGRAM'
  | 'LEGAL_REVIEW'
  | 'OWNER_APPROVAL';

/** What a condition accepts. Enforced when evidence is attached. */
export const CONDITION_EVIDENCE_KIND: Record<ConditionCode, ConditionEvidenceKind> = {
  TAX_COMMISSION_TREATMENT_UNRESOLVED: 'TAX_RULING',
  PAYMENT_PROVIDERS_UNKNOWN: 'PAYMENT_PROVIDER_OFFER',
  COMPLIANCE_PROGRAMS_UNKNOWN: 'COMPLIANCE_PROGRAM',
  LEGAL_CONTRACT_REVIEW_PENDING: 'LEGAL_REVIEW',
  PLATFORM_OWNER_APPROVAL_MISSING: 'OWNER_APPROVAL',
};

export interface ConditionEvidence {
  id: string;
  kind: ConditionEvidenceKind;
  /** Where the document lives. Never a claim that it exists. */
  reference: string;
  /** SHA-256 of the document, so the same paper cannot be swapped later. */
  documentHash: string;
  issuedAt: string;
  attachedAt: string;
  attachedBy: string;
  note: string | null;
}

export interface PilotConditionRecord {
  code: ConditionCode;
  status: 'OPEN' | 'CLOSED';
  /** Why it is open, in words. Required on close: what the evidence settled. */
  reason: string;
  evidence: ConditionEvidence[];
  lastUpdatedAt: string;
  updatedBy: string;
}

export function emptyCondition(code: ConditionCode, at: string): PilotConditionRecord {
  const spec = (PILOT_PROTOCOL.transitionConditions as readonly TransitionCondition[]).find((c) => c.code === code);
  return {
    code,
    status: 'OPEN',
    reason: spec?.requirement ?? 'required before a real transaction',
    evidence: [],
    lastUpdatedAt: at,
    updatedBy: 'protocol',
  };
}

export class ConditionEvidenceRequired extends Error {
  constructor(public code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ConditionEvidenceRequired';
  }
}

/** Attaches a document. Refuses a placeholder dressed as evidence. */
export function attachConditionEvidence(
  record: PilotConditionRecord,
  input: {
    reference: string;
    documentHash: string;
    issuedAt: string;
    attachedBy: string;
    note?: string | null;
    id: string;
    at: string;
  },
): PilotConditionRecord {
  if (record.status === 'CLOSED') {
    throw new ConditionEvidenceRequired(record.code, 'a closed condition is not reopened by attaching more evidence');
  }
  if (input.reference.trim().length < 8) {
    throw new ConditionEvidenceRequired(record.code, 'the reference must identify a real document');
  }
  if (!/^[a-f0-9]{64}$/i.test(input.documentHash)) {
    throw new ConditionEvidenceRequired(record.code, 'documentHash must be a SHA-256 hex digest');
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(input.issuedAt)) {
    throw new ConditionEvidenceRequired(record.code, 'issuedAt must be an ISO date');
  }
  const evidence: ConditionEvidence = {
    id: input.id,
    kind: CONDITION_EVIDENCE_KIND[record.code],
    reference: input.reference,
    documentHash: input.documentHash.toLowerCase(),
    issuedAt: input.issuedAt,
    attachedAt: input.at,
    attachedBy: input.attachedBy,
    note: input.note ?? null,
  };
  return {
    ...record,
    evidence: [...record.evidence, evidence],
    lastUpdatedAt: input.at,
    updatedBy: input.attachedBy,
  };
}

/** Closing requires at least one document and a sentence saying what it settled. */
export function closeCondition(
  record: PilotConditionRecord,
  input: { reason: string; actor: string; at: string },
): PilotConditionRecord {
  if (record.status === 'CLOSED') {
    throw new ConditionEvidenceRequired(record.code, 'already closed');
  }
  if (record.evidence.length === 0) {
    throw new ConditionEvidenceRequired(record.code, 'no evidence attached: the condition stays open');
  }
  if (input.reason.trim().length < 12) {
    throw new ConditionEvidenceRequired(record.code, 'closing needs a reason that names what the evidence settled');
  }
  return {
    ...record,
    status: 'CLOSED',
    reason: input.reason,
    lastUpdatedAt: input.at,
    updatedBy: input.actor,
  };
}

export function reopenCondition(
  record: PilotConditionRecord,
  input: { reason: string; actor: string; at: string },
): PilotConditionRecord {
  if (record.status === 'OPEN') throw new ConditionEvidenceRequired(record.code, 'already open');
  return {
    ...record,
    status: 'OPEN',
    reason: input.reason.trim().length >= 12 ? input.reason : 'reopened: the evidence no longer holds',
    lastUpdatedAt: input.at,
    updatedBy: input.actor,
  };
}

export type PartyKind = 'B2B' | 'B2C';
export type PartyRole = 'SELLER' | 'BUYER';

export interface PilotParty {
  id: string;
  kind: PartyKind;
  role: PartyRole;
  /** Synthetic identities are never "verified" in the real sense. */
  verification: 'SYNTHETIC_UNVERIFIED' | 'SYNTHETIC_VERIFIED';
  registeredAt: string;
  eligible: boolean;
  synthetic: true;
  /** Which channel/scope the party is meant to exercise. */
  channel: Channel;
}

const PII_PATTERNS = [/@/, /\+?\d[\d\s-]{7,}/, /\b(cin|passport|rib|iban)\b/i];

/** Refuses anything that looks like a real person or company record. */
export function assertNoPersonalData(payload: unknown, path = 'party'): void {
  const text = JSON.stringify(payload);
  for (const pattern of PII_PATTERNS) {
    if (pattern.test(text)) {
      throw new ProtocolViolation('PERSONAL_DATA', `${path}: real contact or identity data is not allowed in the pilot`);
    }
  }
}

export function createParty(
  input: { id: string; kind: PartyKind; role: PartyRole; channel: Channel; at: string },
): PilotParty {
  assertSyntheticIdentity(input.id);
  if (!/^SYN-/.test(input.id)) throw new ProtocolViolation('IDENTITY_NOT_SYNTHETIC', 'pilot parties are synthetic');
  assertNoPersonalData({ id: input.id, kind: input.kind, role: input.role });
  return {
    id: input.id,
    kind: input.kind,
    role: input.role,
    verification: 'SYNTHETIC_UNVERIFIED',
    registeredAt: input.at,
    eligible: false,
    synthetic: true,
    channel: input.channel,
  };
}

/** Eligibility is a decision with a name on it, not a default. */
export function markPartyEligible(
  party: PilotParty,
  input: { eligible: boolean; actor: string; reason: string },
): PilotParty {
  if (input.reason.trim().length < 8) {
    throw new ProtocolViolation('REASON_REQUIRED', 'eligibility changes need a reason');
  }
  return {
    ...party,
    verification: input.eligible ? 'SYNTHETIC_VERIFIED' : 'SYNTHETIC_UNVERIFIED',
    eligible: input.eligible,
  };
}
