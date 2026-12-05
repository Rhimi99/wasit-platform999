import type {
  PilotDashboard,
  PilotEconomicsPanel,
  PilotEventLog,
  PilotEvidenceReview,
  PilotOperation,
  PilotParty,
} from '../packages/web/src/lib/api';

/**
 * Synthetic fixtures for the isolated UI verification.
 *
 * These are not measurements and not a substitute for the API tests: they let a
 * browser render the operations centre without a database, a session or a
 * server. Every value is invented, and the synthetic records are labelled as
 * such so the page's own separation logic is what gets exercised.
 */

// Owners and requirements mirror `PILOT_PROTOCOL.transitionConditions`
// (packages/server/src/lib/commercial-pilot/protocol.ts): `owner` is an enum
// code the interface translates, never a display string.
const CONDITION_CODES = [
  [
    'TAX_COMMISSION_TREATMENT_UNRESOLVED',
    'TAX_ADVISER',
    'Documented tax treatment of the intermediary commission (HT/TTC/SPLIT) with its rate.',
  ],
  [
    'PAYMENT_PROVIDERS_UNKNOWN',
    'PAYMENT_PROVIDER',
    'A current, accepted commercial payment offer with fees and settlement terms.',
  ],
  [
    'COMPLIANCE_PROGRAMS_UNKNOWN',
    'COMPLIANCE',
    'A documented compliance programme covering KYC, invoicing and dispute handling.',
  ],
  ['LEGAL_CONTRACT_REVIEW_PENDING', 'WASIT', 'Legal review of the marketplace terms, seller and buyer contracts.'],
  ['PLATFORM_OWNER_APPROVAL_MISSING', 'PLATFORM_OWNER', 'Explicit written approval from the platform owner to start the real pilot.'],
] as const;

export const conditions = CONDITION_CODES.map(([code, owner, requirement]) => ({
  code,
  status: 'OPEN' as const,
  requirement,
  owner,
  reason: `Open: ${requirement.toLowerCase()} has not been provided.`,
  evidenceKind: code === 'TAX_COMMISSION_TREATMENT_UNRESOLVED' ? 'TAX_RULING' : 'DOCUMENT',
  evidenceCount: 0,
  lastUpdatedAt: '2026-12-01T09:00:00.000Z',
  updatedBy: 'protocol',
  evidence: [],
}));

export const parties: PilotParty[] = [
  {
    id: 'SYN-seller-001',
    kind: 'B2B',
    role: 'SELLER',
    verification: 'SYNTHETIC_VERIFIED',
    registeredAt: '2026-12-01T09:10:00.000Z',
    eligible: true,
    synthetic: true,
    channel: 'B2B',
  },
  {
    id: 'SYN-seller-002',
    kind: 'B2C',
    role: 'SELLER',
    verification: 'SYNTHETIC_UNVERIFIED',
    registeredAt: '2026-12-01T09:11:00.000Z',
    eligible: false,
    synthetic: true,
    channel: 'B2C',
  },
  {
    id: 'SYN-buyer-001',
    kind: 'B2C',
    role: 'BUYER',
    verification: 'SYNTHETIC_VERIFIED',
    registeredAt: '2026-12-01T09:12:00.000Z',
    eligible: true,
    synthetic: true,
    channel: 'B2C',
  },
];

const STEPS = [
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

function stepsReached(count: number) {
  return STEPS.map((stage, index) => ({
    stage,
    reached: index < count,
    at: index < count ? '2026-12-02T10:00:00.000Z' : null,
    actor: index < count ? 'user-admin-1' : null,
  }));
}

export const operations: PilotOperation[] = [
  {
    id: 'SYN-op-0001',
    channel: 'B2C',
    scope: 'DOMESTIC',
    category: 'office-supplies',
    goodsValue: '250.00',
    sellerId: 'SYN-seller-001',
    buyerId: 'SYN-buyer-001',
    stage: 'RECORDED',
    stageIndex: 9,
    steps: stepsReached(10),
    status: 'COMPLETED',
    lastUpdated: '2026-12-02T10:40:00.000Z',
    commission: '10.00',
    evidence: { unknowns: 0, measured: 9, recorded: true },
    blockers: [],
    history: [{ stage: 'NEW', at: '2026-12-02T10:00:00.000Z', actor: 'user-admin-1', detail: 'case opened' }],
  },
  {
    id: 'SYN-op-0002',
    channel: 'B2B',
    scope: 'DOMESTIC',
    category: 'packaging',
    goodsValue: '1200.00',
    sellerId: 'SYN-seller-001',
    buyerId: 'SYN-buyer-002',
    stage: 'TERMS_CONFIRMED',
    stageIndex: 5,
    steps: stepsReached(6),
    status: 'IN_PROGRESS',
    lastUpdated: '2026-12-02T11:00:00.000Z',
    commission: '0.00',
    evidence: { unknowns: 2, measured: 4, recorded: false },
    blockers: ['payment not verified yet', 'commission not computed yet'],
    blockerCodes: ['PAYMENT_NOT_VERIFIED', 'COMMISSION_NOT_COMPUTED'],
    history: [{ stage: 'NEW', at: '2026-12-02T10:50:00.000Z', actor: 'user-admin-1', detail: 'case opened' }],
  },
];

export const dashboard: PilotDashboard = {
  status: 'BLOCKED',
  statusNote: 'The sample is complete, but at least one transition condition is still open.',
  gate: {
    decision: 'REVIEW',
    basis: 'MEASURED_AVERAGE',
    activation: 'BLOCKED',
    costEvidence: 'ESTIMATED',
    reasons: [
      '5 transition condition(s) are open.',
      'The measured sample does not meet the protocol yet.',
    ],
    reasonCodes: ['CONDITIONS_OPEN', 'SAMPLE_INCOMPLETE'],
    conditions: conditions.map((c) => ({
      code: c.code,
      owner: c.owner,
      status: c.status,
      requirement: c.requirement,
    })),
  },
  counts: {
    real: 1,
    synthetic: 2,
    completed: 1,
    cancelled: 0,
    refunded: 0,
    pending: 0,
    rejected: 0,
    inProgress: 1,
    b2b: 0,
    b2c: 1,
    domestic: 1,
    crossBorder: 0,
  },
  sample: {
    targetOrders: 30,
    targetDays: 14,
    completed: 1,
    days: 2,
    percent: 3,
    complete: false,
    // Codes are the ones `evaluateSample` actually emits (protocol.ts).
    checks: [
      { code: 'SAMPLE_SIZE', ok: false, detail: '1 completed, 30 required' },
      { code: 'SAMPLE_WINDOW', ok: false, detail: '2 days covered, 14 required' },
      { code: 'SAMPLE_B2B_B2C', ok: false, detail: 'B2B=0, B2C=1' },
      { code: 'SAMPLE_DOMESTIC_CROSS_BORDER', ok: false, detail: 'DOMESTIC=1, CROSS_BORDER=0' },
    ],
    split: { b2b: 0, b2c: 1, domestic: 1, crossBorder: 0 },
  },
  parties: { total: 3, sellers: 2, buyers: 1, b2b: 1, b2c: 2, eligible: 2, items: parties },
  conditions,
  capabilities: {
    canActivateMarket: false,
    canRecordRealTransaction: false,
    canCloseConditionWithoutEvidence: false,
    requiresOwnerApproval: true,
  },
};

function metrics(overrides: Record<string, unknown> = {}) {
  return {
    currency: 'TND',
    totalRecords: 1,
    completed: 1,
    synthetic: { total: 2, completed: 1, excluded: true },
    gmv: '250.00',
    averageBasket: '250.00',
    commission: { seller: '5.00', buyer: '5.00', total: '10.00', integrityOk: true },
    payment: { fees: '4.75', refundFees: '0.00', settlementFees: '0.00', refundedFees: '0.00', hasUnknownFees: false },
    costs: { acquisition: '0.00', operations: '0.50', support: '0.20', compliance: '0.10', total: '0.80' },
    netContribution: '4.45',
    contributionPerOrder: '4.45',
    goodsVatPassThrough: '47.50',
    statuses: [
      { status: 'COMPLETED', count: 1, share: '1.0000' },
      { status: 'CANCELLED', count: 0, share: '0.0000' },
    ],
    channels: [
      { channel: 'B2B', count: 0, gmv: '0.00', commission: '0.00', share: '0.0000' },
      { channel: 'B2C', count: 1, gmv: '250.00', commission: '10.00', share: '1.0000' },
    ],
    scopes: [
      { scope: 'DOMESTIC', count: 1, gmv: '250.00', share: '1.0000' },
      { scope: 'CROSS_BORDER', count: 0, gmv: '0.00', share: '0.0000' },
    ],
    missing: [],
    confidence: 'LOW',
    confidenceReasons: ['sample below target'],
    firstOccurredAt: '2026-12-02T10:00:00.000Z',
    lastOccurredAt: '2026-12-02T10:40:00.000Z',
    days: 2,
    fixedCosts: { monthly: '220.00', period: '2026-12', evidenced: true },
    ...overrides,
  };
}

const report = {
  currency: 'TND',
  measured: {
    completed: 1,
    gmv: '250.00',
    commission: '10.00',
    paymentFees: '4.75',
    costs: '0.80',
    contribution: '4.45',
    contributionPerOrder: '4.45',
    goodsVatPassThrough: '47.50',
  },
  conventions: [
    { convention: 'HT', label: 'HT', contribution: '4.45', contributionRate: '1.7800', vatRemitted: '1.67', note: 'reading' },
    { convention: 'TTC', label: 'TTC', contribution: '4.45', contributionRate: '1.7800', vatRemitted: '0.00', note: 'reading' },
    { convention: 'SPLIT', label: 'SPLIT', contribution: '4.45', contributionRate: '1.7800', vatRemitted: '0.84', note: 'reading' },
  ],
  projection: {
    basis: 'MEASURED_AVERAGE',
    ordersPerMonth: 30,
    monthly: { revenue: '300.00', paymentFees: '142.50', costs: '24.00', contribution: '133.50' },
    annual: { revenue: '3600.00', paymentFees: '1710.00', costs: '288.00', contribution: '1602.00' },
    fixedMonthly: '220.00',
    monthlyAfterFixed: '-86.50',
    breakEvenOrders: 49,
    caveat: 'A projection on one order, not a result.',
  },
};

export const economics = {
  actual: {
    metrics: metrics(),
    report,
    summary: { basis: 'MEASURED_AVERAGE', caveats: ['one completed order'] },
    label: 'Measured results: real records only. Synthetic rows are excluded.',
  },
  synthetic: {
    metrics: metrics({ totalRecords: 2, gmv: '1450.00', netContribution: '25.00' }),
    report,
    illustrativeOnly: true,
    label: 'Illustrative only: what the synthetic records would look like if they were real. Never a result.',
  },
  conventions: [
    { convention: 'HT', revenue: '1.67', contribution: '4.45', note: 'reading' },
    { convention: 'TTC', revenue: '0.00', contribution: '4.45', note: 'reading' },
    { convention: 'SPLIT', revenue: '0.84', contribution: '4.45', note: 'reading' },
  ],
  fixedCosts: { monthly: '220.00', period: '2026-12' },
} as unknown as PilotEconomicsPanel;

export const evidence: PilotEvidenceReview = {
  classes: [
    { evidence: 'MEASURED', fields: 9, records: 1 },
    { evidence: 'VERIFIED', fields: 1, records: 1 },
    { evidence: 'ESTIMATED', fields: 2, records: 1 },
    { evidence: 'ASSUMED', fields: 0, records: 0 },
    { evidence: 'UNKNOWN', fields: 1, records: 1 },
  ],
  warnings: [
    { code: 'MEASURED_WITHOUT_SOURCE', severity: 'ERROR', detail: 'A MEASURED value without a source is refused by validation.', count: 0 },
    { code: 'UNKNOWN_IS_NOT_ZERO', severity: 'WARNING', detail: 'UNKNOWN stays null and is reported as missing.', count: 1 },
    { code: 'ASSUMED_NOT_IN_RESULTS', severity: 'WARNING', detail: 'ASSUMED costs never enter the measured results.', count: 0 },
    { code: 'SYNTHETIC_NOT_IN_SAMPLE', severity: 'WARNING', detail: 'Synthetic records are excluded from the sample.', count: 2 },
  ],
  rows: [
    {
      recordId: 'SYN-op-0001',
      synthetic: false,
      field: 'goodsValue',
      evidence: 'MEASURED',
      value: '250.00',
      source: 'synthetic fixture',
      measuredAt: '2026-12-02',
      enteredBy: 'user-admin-1',
    },
    {
      recordId: 'SYN-op-0001',
      synthetic: false,
      field: 'commission.taxRate',
      evidence: 'ESTIMATED',
      value: '0.19',
      source: 'statutory rate, treatment unresolved',
      measuredAt: '2026-12-02',
      enteredBy: 'user-admin-1',
    },
    {
      recordId: 'SYN-op-0002',
      synthetic: false,
      field: 'payment.feeAmount',
      evidence: 'UNKNOWN',
      value: null,
      source: null,
      measuredAt: null,
      enteredBy: 'user-admin-1',
    },
  ],
};

export const events: PilotEventLog = {
  integrity: { ok: true, brokenAt: null },
  entries: [
    { seq: 1, at: '2026-12-01T09:10:00.000Z', actor: 'user-admin-1', action: 'PARTY_REGISTERED', recordId: 'SYN-seller-001', field: 'eligibility', reason: null },
    { seq: 2, at: '2026-12-01T09:12:00.000Z', actor: 'user-admin-1', action: 'PARTY_REGISTERED', recordId: 'SYN-buyer-001', field: 'eligibility', reason: null },
    { seq: 3, at: '2026-12-02T10:00:00.000Z', actor: 'user-admin-1', action: 'CASE_UPDATED', recordId: 'SYN-op-0001', field: 'stage', reason: 'case opened' },
    { seq: 4, at: '2026-12-02T10:40:00.000Z', actor: 'user-admin-1', action: 'CASE_UPDATED', recordId: 'SYN-op-0001', field: 'stage', reason: 'CLOSED → RECORDED' },
    { seq: 5, at: '2026-12-02T10:41:00.000Z', actor: 'user-admin-1', action: 'CREATED', recordId: 'SYN-op-0001', field: null, reason: null },
  ],
  gateBlockers: ['5 transition condition(s) are open.', 'The measured sample does not meet the protocol yet.'],
  gateBlockerCodes: ['CONDITIONS_OPEN', 'SAMPLE_INCOMPLETE'],
};

export const users = {
  SUPER_ADMIN: { id: 'user-super-1', email: 'super@syn.test', emailVerified: true, isActive: true, roles: ['SUPER_ADMIN'] },
  ADMIN: { id: 'user-admin-1', email: 'admin@syn.test', emailVerified: true, isActive: true, roles: ['ADMIN'] },
  CUSTOMER: { id: 'user-cust-1', email: 'cust@syn.test', emailVerified: true, isActive: true, roles: ['CUSTOMER'] },
  SUPPLIER: { id: 'user-supp-1', email: 'supp@syn.test', emailVerified: true, isActive: true, roles: ['SUPPLIER'] },
  MERCHANT: { id: 'user-merch-1', email: 'merch@syn.test', emailVerified: true, isActive: true, roles: ['MERCHANT'] },
  COMPANY: { id: 'user-comp-1', email: 'comp@syn.test', emailVerified: true, isActive: true, roles: ['COMPANY'] },
  SUPPORT: { id: 'user-sup-1', email: 'support@syn.test', emailVerified: true, isActive: true, roles: ['SUPPORT'] },
} as const;
