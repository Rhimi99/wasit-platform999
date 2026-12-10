// عميل الـ API الموحّد — يستخدم fetch مع إرسال الجلسة كـ cookie (same-origin عبر Vite proxy).
// يعالج استجابة {success,data,error} الموحّدة من الـ Backend.

import { shouldRedirectToLegalAcceptance, redirectToLegalAcceptance } from './legal-gate';
import type {
  AdminStats, AdminAdSummary, AdminCampaignRow, ApiResponse, CampaignDetail, CampaignListResponse, CampaignStats,
  AdminDisputePolicy, AdminRetentionPolicy, CountryPolicyGap, CopilotReport, CopilotRequestView,
  AdminEntityDetail, AdminEntityList, AdminEntitySummary, AdminEntityType,
  AdminCategoryDetail, AdminCategoryList, AdminCategorySummary,
  Category, CompanySummary, ConversionSnapshot, Country, Currency, MediaAsset,
  DailyKpiRow, DashboardReportRow, CohortRow, UnitEconomics, DisputeAppealRow, DisputeAssistantView, DisputeDetail, DisputeSummary, InventoryItem, InventoryItemDetail, InventoryMovement, Language, LedgerEntry,
  MerchantSummary, MessagingSearchResponse, MyAnalyticsOverview, NotificationListResponse, Order, OrderStatus, PaginationInfo,
  NotificationPreferenceMatrix, NotificationPreferenceInput,
  FavoriteRow, LibraryEntityType, LibraryListResponse, SavedItemRow, SearchHistoryRow,
  JsonLd, LoginResponse, MfaEnrollment, MfaStatus,
  PlatformOverview, ProductDetail, ProductSummary, RetentionSnapshot, RevenueBreakdown, RiskEventRow, RiskProfileRow, SearchResponse, ServedAdRow, SupplierSummary, ThreadDetail,
  PriceComparisonResponse,
  QuoteResult,
  ProductImageRow,
  MyCompany,
  AssignableStaffRole,
  StaffActivityRow,
  StaffListResponse,
  StaffMember,
  StaffRoleCatalog,
  MyEntities,
  EntityProfileType,
  MerchantProfile,
  SupplierProfile,
  CompanyProfile,
  ThreadSummary, Transaction, TrustOverview, TrustScoreRow, User, VerificationPolicy, VerificationRequestRow,
  VerificationStatusOverview,
  PlanTarget, BillingCycle, SubscriptionPlan, MySubscription, SubscriptionInvoice,
  AdminSubscription, AdminSubscriptionInvoice, CollectResult, RolloverResult, ExpireLapsedResult,
  AiAdminUsage, AiAdminModel, AiAdminBudget, AiAdminRequestRow, AgentRegistryRow, AgentLayerCounts, AgentTaskRow, AgentTaskDecision, AiKillSwitchState, AiSwitchChange, CompanyMetrics,
  GmOverview, GmTasksData, GmAuditRow,
  AiProviderList, AiProviderRow, AiProviderUsage, AiProviderTestResult,
  AiSpendOverview, AiSpendLimitList, AiSpendLimitRow, AiSpendGuard,
  ObservabilityDashboard, ObservabilityLogRecord, ObservabilityFiringAlert, AlertEventRow, AlertEvaluationResult,
  OperationsSnapshot, EscalationRow, EscalationListResponse, EscalationScanResult,
  WebhookFailureRow, WebhookFailuresResponse,
  DeletionRequestRow, DeletionStage, RetentionSweepResult, FieldError,
  OwnedEntity, BuyerRelation, PartnerRelation, DirectorySupplierRow, DirectoryMerchantRow, DirectoryListResponse,
  PayoutProvidersResponse, PayoutRecord, SettlementResult, PayoutDispatchResult, PayoutSyncResult,
  SuborderSettlementResult,
  OrderRefundAttribution,
  ReconciliationImportResult, ReceiptResult, ReceiptSource, ManualPaymentView, ManualCompletionResult,
  PublicLegalDocument,
  PublicRefundPolicy,
  LegalAcceptanceState,
  LegalAcceptanceHistoryEntry,
  BuyerRfq, CreateRfqPayload, RfqAcceptedOrder, RfqComparison, RfqQuote, RfqTimelineEntry, RfqView, SellerRfq, SubmitRfqQuotePayload,
} from './types';

export class ApiClientError extends Error {
  code: string;
  statusCode?: number;
  fieldErrors?: FieldError[];
  traceId?: string;
  /** Safe, error-specific context (e.g. the legal `pending` list). */
  details?: unknown;

  constructor(message: string, code: string, statusCode?: number, fieldErrors?: FieldError[], traceId?: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.statusCode = statusCode;
    this.fieldErrors = fieldErrors;
    this.traceId = traceId;
    this.details = details;
  }
}

/**
 * Prefers the field-level reason over the generic envelope message: the server
 * says "Refund exceeds remaining refundable amount 316.2000" in fieldErrors while
 * `message` is only "Validation failed".
 */
export function apiErrorMessage(e: unknown): string {
  if (e instanceof ApiClientError) {
    return e.fieldErrors?.map((f) => f.message).join('; ') || e.message;
  }
  return e instanceof Error ? e.message : 'unknown error';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  // A FormData body must keep the browser-generated multipart boundary: setting
  // `Content-Type: application/json` here would make the upload unparseable.
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const res = await fetch(path, {
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
    credentials: 'include',
    ...options,
  });

  let body: ApiResponse<T> | null = null;
  try {
    body = (await res.json()) as ApiResponse<T>;
  } catch {
    // لا يوجد JSON
  }

  if (!res.ok || !body?.success) {
    const err = body?.error;
    const statusCode = err?.statusCode ?? res.status;
    const error = new ApiClientError(
      err?.message ?? 'Request failed',
      err?.code ?? 'UNKNOWN',
      statusCode,
      err?.fieldErrors,
      err?.traceId,
      (err as { details?: unknown } | undefined)?.details,
    );
    // Central, single place that reacts to a pending legal acceptance: route the
    // signed-in user to the acceptance page. The guard inside the helper keeps
    // this from looping (not already there, and not a request *for* that page).
    if (shouldRedirectToLegalAcceptance({ statusCode, code: error.code }, path, window.location.pathname)) {
      redirectToLegalAcceptance();
    }
    throw error;
  }

  return body.data as T;
}


// ── WCDC-01 — GM Security Center ────────────────────────────────────────────
export type SecuritySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SecurityIncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'CONTAINED' | 'RESOLVED' | 'CLOSED';

export interface SecurityOverview {
  posture: { level: 'CALM' | 'ELEVATED' | 'HIGH' | 'CRITICAL'; score: number; basis: string; worstRule: string | null };
  counts: {
    events24h: number;
    incidentsOpen: number;
    incidentsContained: number;
    incidentsResolved24h: number;
    criticalOpen: number;
    blockedAddresses: number;
    atRiskSessions: number;
    pendingApprovals: number;
  };
  bySeverity: Record<SecuritySeverity, number>;
  topRules: Array<{ ruleId: string; title: string; count: number; severity: SecuritySeverity }>;
  protection: {
    api: {
      enabled: boolean;
      blockedAddresses: number;
      tightened: string;
      addressControls: 'forwarded' | 'socket';
    };
    uploads: { rejected24h: number; quarantinedAssets: number };
    agents: { outOfScope24h: number; aiExecutionStopped: boolean | null };
    audit: { tamperAttempts24h: number; lastWriteAt: string | null };
    edge: {
      provider: string;
      note: string | null;
      providerConfigured: boolean;
      coversVolumetric: boolean;
    };
  };
  policy: {
    autoContainment: 'off' | 'limited';
    source: 'default' | 'policy';
    policyId: string | null;
    version: number | null;
    burstMax: number;
    burstWindowSeconds: number;
    blockTtlMinutes: number;
  };
  generatedAt: string;
}

export interface SecurityEventRow {
  id: string;
  occurredAt: string;
  source: string;
  category: string;
  ruleId: string;
  severity: SecuritySeverity;
  actorId: string | null;
  ipAddress: string | null;
  method: string | null;
  route: string | null;
  statusCode: number | null;
  sessionHash: string | null;
  incidentId: string | null;
  metadata: Record<string, unknown> | null;
}

export interface SecurityIncidentRow {
  id: string;
  ruleId: string;
  category: string;
  title: string;
  severity: SecuritySeverity;
  status: SecurityIncidentStatus;
  riskScore: number;
  actorId: string | null;
  ipAddress: string | null;
  eventCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  containment: Record<string, unknown> | null;
  resolutionNote: string | null;
}

export interface SecurityActionRow {
  id: string;
  incidentId: string | null;
  actionType: string;
  status: 'EXECUTED' | 'REQUIRES_APPROVAL' | 'REFUSED' | 'FAILED';
  mode: 'AUTO' | 'MANUAL';
  target: string | null;
  reason: string | null;
  requestedById: string | null;
  approvedById: string | null;
  result: Record<string, unknown> | null;
  createdAt: string;
}

export interface SecurityRuleRow {
  id: string;
  category: string;
  title: string;
  severity: SecuritySeverity;
  threshold: number;
  windowSeconds: number;
  autoEligible: boolean;
  effectiveThreshold: number;
  effectiveWindowSeconds: number;
}

export interface SecurityActionSpec {
  action: string;
  label: string;
  requiresApproval: boolean;
  autoEligible: boolean;
  targetKind: 'ip' | 'user' | 'session' | 'asset' | 'incident' | 'none';
}

export interface SecurityBlockRow {
  id: string;
  kind: 'IP' | 'SESSION';
  target: string;
  reason: string | null;
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  active: boolean;
}

/** A block on the caller's own address, with the rule behind it (WCDC-P1-F08). */
export interface SecurityRecoveryBlock extends SecurityBlockRow {
  ruleId: string | null;
  incidentId: string | null;
  severity: SecuritySeverity | null;
}

/** One row of the recovery path's audit trail, as the screen renders it. */
export interface SecurityRecoveryAttempt {
  id: string;
  at: string;
  actorId: string | null;
  outcome: string;
  ip: string | null;
  lifted: number;
  limit: number | null;
  windowSeconds: number | null;
}

export interface SecurityRecoveryState {
  endpoint: string;
  currentAddress: string | null;
  addressBlocks: SecurityRecoveryBlock[];
  attempts: SecurityRecoveryAttempt[];
  limit: { max: number; windowSeconds: number };
  store: { id: 'memory' | 'postgres'; durable: boolean; required: boolean } | null;
  canRespond: boolean;
}

export interface SecurityRecoveryResult {
  ip: string;
  preview?: true;
  active?: SecurityRecoveryBlock[];
  lifted?: SecurityBlockRow[];
}

export const SECURITY_READ_SCOPES = [
  'overview',
  'incidents',
  'events',
  'actions',
  'blocks',
  'rules',
  'sessions',
  'external',
] as const;

export type SecurityReadScope = (typeof SECURITY_READ_SCOPES)[number];

export interface SecurityDelegationRow {
  id: string;
  adminUserId: string;
  adminEmail: string | null;
  scopes: string[];
  reason: string;
  grantedById: string;
  expiresAt: string;
  lastAmendedById: string | null;
  lastAmendedByEmail: string | null;
  revokedAt: string | null;
  revokedById: string | null;
  expiredAt: string | null;
  createdAt: string;
}

export interface SecurityMyDelegation {
  heldByRole: boolean;
  grant: {
    id: string;
    scopes: string[];
    expiresAt: string;
    grantedById: string;
    reason: string;
  } | null;
}

export interface SecurityAtRiskSession {
  sessionId: string;
  userId: string;
  email: string | null;
  sessionIp: string | null;
  lastSeenAt: string | null;
  addressesSeen: number;
}


export type MarketEntryDecision = 'GO' | 'REVIEW' | 'NO-GO';

export interface MarketEntrySourcedValue {
  value: unknown;
  confidence: 'OFFICIAL' | 'ESTIMATE' | 'UNKNOWN';
  source: string | null;
  asOf: string | null;
  note?: string;
}

export interface MarketEntryScenario {
  name: 'conservative' | 'base' | 'optimistic';
  monthlyOrders: string;
  averageOrderValue: string;
  commission: string;
  goodsTax: string;
  commissionTax: string;
  paymentFee: string;
  fxCost: string;
  customsDuty: string;
  complianceCost: string;
  operatingCost: string;
  marginPerOrder: string;
  marginRate: string;
  monthlyMargin: string;
  breakEvenOrders: number | null;
}

export interface MarketEntryEvaluation {
  market: string;
  countryName: string;
  currencyCode: string;
  evaluatedAt: string;
  decision: MarketEntryDecision;
  headline: string;
  blockers: { code: string; category: 'LEGAL' | 'DATA' | 'TAX' | 'ECONOMIC' | 'COMPLIANCE'; message: string }[];
  missingInputs: string[];
  tax: {
    countryCode: string;
    standardRate: string | null;
    standardRuleId: string | null;
    standardEffectiveFrom: string | null;
    commissionRuleId: string | null;
    commissionRate: string | null;
    verifiedRules: number;
    needsVerificationRules: number;
    expiredRules: string[];
    unusableRules: string[];
    eInvoicing: string;
    commissionTaxStatus: 'VERIFIED' | 'NEEDS_VERIFICATION' | 'LEGAL_REVIEW_REQUIRED' | 'NOT_APPLICABLE' | 'NO_STUDY';
    commissionTaxRate: string | null;
    commissionTaxSettled: boolean;
    commissionTaxResponsible: { registrant: string; filer: string; payer: string } | null;
    marketplaceCollectsTax: boolean | null;
    withholdingApplies: boolean | null;
    citations: string[];
    notes: string[];
  };
  commissionTax: {
    status: 'VERIFIED' | 'NEEDS_VERIFICATION' | 'LEGAL_REVIEW_REQUIRED' | 'NOT_APPLICABLE' | 'NO_STUDY';
    rate: string | null;
    settled: boolean;
    responsible: { registrant: string; filer: string; payer: string; invoiceIssuer: string } | null;
    reverseCharge: boolean | null;
    openQuestions: string[];
    citations: string[];
  } | null;
  scenarios: MarketEntryScenario[];
  assumptions: {
    commissionPolicy: { sellerRate: string; buyerRate: string; policyRef: string };
    stress: { aovDown: string; volumeDown: string; costUp: string; source: string };
    inputs: Record<string, MarketEntrySourcedValue>;
  };
  sources: string[];
  rulesVersion: string;
}

export interface MarketEntryDecisionRecord {
  seq: number;
  actorId: string;
  market: string;
  decision: MarketEntryDecision;
  reason: string;
  evidenceHash: string;
  rulesVersion: string;
  evaluatedAt: string;
  recordedAt: string;
  prevHash: string | null;
  hash: string;
}


// ---- Commercial pilot (measurement only; never activates a market) ----
export type PilotEvidenceClass = 'MEASURED' | 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';

export interface PilotMetrics {
  currency: string;
  totalRecords: number;
  completed: number;
  synthetic: { total: number; completed: number; excluded: boolean };
  gmv: string;
  averageBasket: string;
  commission: { seller: string; buyer: string; total: string; integrityOk: boolean };
  payment: { fees: string; refundFees: string; settlementFees: string; refundedFees: string; hasUnknownFees: boolean };
  costs: { acquisition: string; operations: string; support: string; compliance: string; total: string };
  netContribution: string;
  contributionPerOrder: string;
  goodsVatPassThrough: string;
  statuses: { status: string; count: number; share: string }[];
  channels: { channel: string; count: number; gmv: string; commission: string; share: string }[];
  scopes: { scope: string; count: number; gmv: string; share: string }[];
  missing: { field: string; records: number }[];
  confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceReasons: string[];
  firstOccurredAt: string | null;
  lastOccurredAt: string | null;
  days: number;
  fixedCosts: { monthly: string; period: string | null; evidenced: boolean } | null;
}

export interface PilotConventionRow {
  convention: 'HT' | 'TTC' | 'SPLIT';
  label: string;
  contribution: string;
  contributionRate: string;
  vatRemitted: string;
  note: string;
}

export interface PilotFeasibility {
  currency: string;
  measured: {
    completed: number;
    gmv: string;
    commission: string;
    paymentFees: string;
    costs: string;
    contribution: string;
    contributionPerOrder: string;
    goodsVatPassThrough: string;
  };
  conventions: PilotConventionRow[];
  projection: {
    basis: 'MEASURED_AVERAGE';
    ordersPerMonth: number;
    monthly: { revenue: string; paymentFees: string; costs: string; contribution: string };
    annual: { revenue: string; paymentFees: string; costs: string; contribution: string };
    fixedMonthly: string | null;
    monthlyAfterFixed: string | null;
    breakEvenOrders: number | null;
    caveat: string;
  };
}

// ---- Pilot operations centre ----
export type PilotStatus = 'NOT_STARTED' | 'PREPARATION' | 'BLOCKED' | 'READY_FOR_APPROVAL';

export interface PilotConditionEvidence {
  id: string;
  kind: string;
  reference: string;
  documentHash: string;
  issuedAt: string;
  attachedAt: string;
  attachedBy: string;
  note: string | null;
}

export interface PilotCondition {
  code: string;
  status: 'OPEN' | 'CLOSED';
  requirement: string;
  owner: string;
  reason: string;
  evidenceKind: string;
  evidenceCount: number;
  lastUpdatedAt: string;
  updatedBy: string;
  evidence: PilotConditionEvidence[];
}

export interface PilotParty {
  id: string;
  kind: 'B2B' | 'B2C';
  role: 'SELLER' | 'BUYER';
  verification: 'SYNTHETIC_UNVERIFIED' | 'SYNTHETIC_VERIFIED';
  registeredAt: string;
  eligible: boolean;
  synthetic: true;
  channel: 'B2B' | 'B2C';
}

export interface PilotOperationStep {
  stage: string;
  reached: boolean;
  at: string | null;
  actor: string | null;
}

export interface PilotOperation {
  id: string;
  channel: string;
  scope: string;
  category: string;
  goodsValue: string;
  sellerId: string;
  buyerId: string;
  stage: string;
  stageIndex: number;
  steps: PilotOperationStep[];
  status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED';
  lastUpdated: string;
  commission: string;
  evidence: { unknowns: number; measured: number; recorded: boolean };
  blockers: string[];
  /** Same order as `blockers`; translated by the interface, `blockers` is the fallback. */
  blockerCodes?: string[];
  history: { stage: string; at: string; actor: string; detail: string }[];
}

export interface PilotDashboard {
  status: PilotStatus;
  statusNote: string;
  gate: {
    decision: 'GO' | 'REVIEW' | 'NO-GO';
    basis: string;
    activation: 'BLOCKED';
    costEvidence: string;
    reasons: string[];
    /** Same order as `reasons`; translated by the interface, `reasons` is the fallback. */
    reasonCodes?: string[];
    conditions: { code: string; owner: string; status: string; requirement: string }[];
  };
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
  parties: { total: number; sellers: number; buyers: number; b2b: number; b2c: number; eligible: number; items: PilotParty[] };
  conditions: PilotCondition[];
  capabilities: {
    canActivateMarket: false;
    canRecordRealTransaction: false;
    canCloseConditionWithoutEvidence: false;
    requiresOwnerApproval: true;
  };
}

export interface PilotEvidenceReview {
  classes: { evidence: string; fields: number; records: number }[];
  warnings: { code: string; severity: 'ERROR' | 'WARNING'; detail: string; count: number }[];
  rows: {
    recordId: string;
    synthetic: boolean;
    field: string;
    evidence: string;
    value: string | null;
    source: string | null;
    measuredAt: string | null;
    enteredBy: string;
  }[];
}

export interface PilotEconomicsPanel {
  actual: { metrics: PilotMetrics; report: PilotFeasibility; summary: { basis: string; caveats: string[] }; label: string };
  synthetic: { metrics: PilotMetrics; report: PilotFeasibility; illustrativeOnly: true; label: string };
  conventions: { convention: string; revenue: string; contribution: string; note: string }[];
  fixedCosts: { monthly: string; period: string | null } | null;
}

export interface PilotEventLog {
  integrity: { ok: boolean; brokenAt: number | null };
  entries: { seq: number; at: string; actor: string; action: string; recordId: string; field: string | null; reason: string | null }[];
  gateBlockers: string[];
  gateBlockerCodes?: string[];
}

export interface PilotSummary {
  metrics: PilotMetrics;
  report: PilotFeasibility;
  sufficiency: { sufficient: boolean; reasons: string[]; completed: number; days: number };
}

export interface PilotGateResult {
  decision: 'GO' | 'REVIEW' | 'NO-GO';
  headline: string;
  blockers: { code: string; category: string; message: string }[];
  sufficiency: { sufficient: boolean; reasons: string[]; completed: number; days: number };
  economics: { basis: string; dataQuality: string; base: { totalRevenue: string; netProfit: string; marginRate: string } | null; caveats: string[] } | null;
  activation: string;
}

export interface PilotAuditEntry {
  seq: number;
  at: string;
  actor: string;
  action: 'CREATED' | 'EVIDENCE_UPDATED' | 'FIXED_COSTS_UPDATED';
  recordId: string;
  field: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
}

export const api = {
  // ---- Auth ----
  /**
   * `gmTicket` is the single-use operator recovery ticket (GM-ACCESS-01). It is
   * only consulted by the server when the email-verification gate is the
   * blocker, so sending it never changes the outcome of a normal sign-in.
   */
  async login(email: string, password: string, gmTicket?: string) {
    return request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(gmTicket ? { email, password, gmTicket } : { email, password }),
    });
  },
  async mfaChallenge(challengeToken: string, code: string) {
    return request<User>('/api/auth/mfa/challenge', {
      method: 'POST',
      body: JSON.stringify({ challengeToken, code }),
    });
  },
  /**
   * LC-06: begin mandatory staff MFA enrollment. Takes the enrollment challenge
   * token returned by `login` (when `mfaEnrollmentRequired` is set) and returns a
   * fresh TOTP secret, the otpauth URI and the one-time recovery codes.
   */
  async mfaStaffEnroll(challengeToken: string) {
    return request<MfaEnrollment>('/api/auth/mfa/staff-enroll', {
      method: 'POST',
      body: JSON.stringify({ challengeToken }),
    });
  },
  /** LC-06: complete mandatory staff MFA enrollment and open the session. */
  async mfaStaffConfirm(challengeToken: string, code: string) {
    return request<User>('/api/auth/mfa/staff-confirm', {
      method: 'POST',
      body: JSON.stringify({ challengeToken, code }),
    });
  },
  /**
   * Public-demo auto-login. Opens a session for the seeded demo account on the
   * server; returns the same shape as `login`. The server refuses it outside the
   * demo, so the SPA only calls it from the demo entry route.
   */
  async demoSession() {
    return request<User>('/api/auth/demo-session', { method: 'POST', body: JSON.stringify({}) });
  },
  /**
   * Owner Audit Center: opens a session for one whitelisted demo fixture. The
   * body carries only the persona id; the server resolves it against a
   * compiled-in roster and refuses anything else. Returns the session user plus
   * the persona id it actually opened, so the UI never has to assume which one.
   */
  async demoAuditSession(persona: string) {
    return request<User & { persona: string }>('/api/auth/demo-audit-session', {
      method: 'POST',
      body: JSON.stringify({ persona }),
    });
  },
  async mfaStatus() {
    return request<MfaStatus>('/api/auth/mfa/status');
  },
  /**
   * Re-proves identity before a factor is created or replaced: the password is
   * always required, and a current TOTP/recovery code as well when a factor is
   * already enabled. A session cookie alone must not be able to move the factor.
   */
  async mfaEnroll(password: string, code?: string) {
    return request<MfaEnrollment>('/api/auth/mfa/enroll', {
      method: 'POST',
      body: JSON.stringify(code ? { password, code } : { password }),
    });
  },
  async mfaConfirm(code: string) {
    return request('/api/auth/mfa/confirm', { method: 'POST', body: JSON.stringify({ code }) });
  },
  async mfaDisable(code: string) {
    return request('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ code }) });
  },
  async mfaRecoveryCodes(code: string) {
    return request<{ recoveryCodes: string[] }>('/api/auth/mfa/recovery-codes', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },
  async register(data: { email: string; password: string; firstName?: string; lastName?: string; locale?: string; role?: string }) {
    return request<{ userId: string; requiresEmailVerification: boolean }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async logout() {
    return request<{ success: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  async me() {
    return request<User>('/api/auth/me');
  },
  async sessions() {
    return request<Array<{ id: string; createdAt: string; expiresAt: string; ipAddress: string | null; userAgent: string | null; isCurrent: boolean }>>('/api/auth/sessions');
  },
  async revokeSession(sessionId: string) {
    return request<{ revokedCurrent: boolean }>('/api/auth/sessions/revoke', { method: 'POST', body: JSON.stringify({ sessionId }) });
  },
  async forgotPassword(email: string) {
    return request<{ devResetToken?: string }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  },
  async resetPassword(token: string, newPassword: string) {
    return request('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword }) });
  },
  async verifyEmail(token: string) {
    return request('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
  },

  // ---- Health ----
  async healthReady() {
    return request<{ status: string; db: string }>('/api/health/ready');
  },

  // ---- Marketplace / Products ----
  async listProducts(params: Record<string, string | number | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    const data = await request<{ items: ProductSummary[]; pagination: PaginationInfo }>(`/api/products?${qs.toString()}`);
    return data;
  },
  async getProduct(id: string) {
    return request<ProductDetail>(`/api/products/${id}`);
  },
  // ---- Price Comparison ----
  async comparePrices(params: Record<string, string | number | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<PriceComparisonResponse>(`/api/price-comparison?${qs.toString()}`);
  },
  async listMyProducts(params?: { page?: number; pageSize?: number }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: ProductSummary[]; pagination: PaginationInfo }>(`/api/products/mine${suffix}`);
  },
  async listMySellerEntities() {
    return request<{ items: Array<{ id: string; sellerType: 'SUPPLIER' | 'MERCHANT' | 'COMPANY'; name: string }> }>('/api/products/mine/entities');
  },
  async updateProductStatus(id: string, status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' | 'SUSPENDED') {
    return request<{ success: boolean }>(`/api/products/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
  },

  // ---- Media (marketing videos) ----
  async generateMarketingVideo(data: {
    productId: string;
    title?: string;
    language?: 'ar' | 'fr' | 'en' | 'zh';
    audience?: 'B2B' | 'B2C';
    style?: 'MODERN' | 'MINIMAL' | 'BOLD' | 'ELEGANT';
    durationSeconds?: number;
    campaignId?: string | null;
  }) {
    return request<MediaAsset>(`/api/media/marketing-videos`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async listMyMedia(params?: { kind?: 'MARKETING_VIDEO' | 'IMAGE' | 'OTHER'; productId?: string; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.kind) qs.set('kind', params.kind);
    if (params?.productId) qs.set('productId', params.productId);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: MediaAsset[] }>(`/api/media/assets${suffix}`);
  },
  async deleteMediaAsset(id: string) {
    return request<{ id: string }>(`/api/media/assets/${id}`, { method: 'DELETE' });
  },

  // ---- Product images ----
  async listProductImages(productId: string) {
    return request<{ items: ProductImageRow[] }>(
      `/api/media/product-images?productId=${encodeURIComponent(productId)}`,
    );
  },
  async uploadProductImage(
    productId: string,
    file: File,
    opts: { altText?: string; isPrimary?: boolean } = {},
  ) {
    const form = new FormData();
    form.set('productId', productId);
    form.set('file', file);
    if (opts.altText) form.set('altText', opts.altText);
    if (opts.isPrimary) form.set('isPrimary', 'true');
    return request<ProductImageRow>('/api/media/product-images', { method: 'POST', body: form });
  },
  async setPrimaryProductImage(id: string) {
    return request<ProductImageRow>(`/api/media/product-images/${id}/primary`, { method: 'PATCH' });
  },
  async deleteProductImage(id: string) {
    return request<{ deleted: boolean }>(`/api/media/product-images/${id}`, { method: 'DELETE' });
  },
  async getStructuredData(type: LibraryEntityType | 'CATEGORY' | 'COUNTRY', id: string) {
    return request<JsonLd>(`/api/seo/structured-data/${type}/${id}`);
  },

  // ---- Geo (public) ----
  async listCountries() {
    return request<{ items: Country[] }>('/api/geo/countries');
  },
  async getCountryByCode(code: string) {
    return request<Country>(`/api/geo/countries/by-code/${code}`);
  },
  async createProduct(data: {
    sellerId: string;
    sellerType: 'MERCHANT' | 'SUPPLIER' | 'COMPANY';
    categoryId: string;
    name: string;
    nameAr?: string;
    description?: string;
    sku: string;
    currencyCode: string;
    basePrice: string;
    moq?: number;
    unit?: string;
    purchaseIntent?: 'B2B' | 'B2C';
  }) {
    return request<{ id: string }>('/api/products', { method: 'POST', body: JSON.stringify(data) });
  },

  async updateProduct(id: string, data: {
    categoryId?: string;
    name?: string;
    nameAr?: string | null;
    description?: string | null;
    brand?: string | null;
    barcode?: string | null;
    basePrice?: string;
    moq?: number;
    unit?: string;
    purchaseIntent?: 'B2B' | 'B2C';
  }) {
    return request<{ success: boolean }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  },

  // ---- Categories ----
  async listCategories() {
    return request<Category[]>('/api/categories');
  },

  // ---- Search ----
  async search(params: { q: string; type?: string; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.type) qs.set('type', params.type);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return request<SearchResponse>(`/api/search?${qs.toString()}`);
  },

  // ---- Suppliers ----
  async listSuppliers() {
    return request<{ items: SupplierSummary[] }>('/api/suppliers');
  },
  async getSupplier(id: string) {
    return request<Record<string, unknown>>(`/api/suppliers/${id}`);
  },
  async createSupplier(data: { companyName: string; countryId?: string; cityId?: string; description?: string; logoUrl?: string }) {
    return request<{ id: string }>('/api/suppliers', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Merchants ----
  async listMerchants() {
    return request<{ items: MerchantSummary[] }>('/api/merchants');
  },
  async getMerchant(id: string) {
    return request<Record<string, unknown>>(`/api/merchants/${id}`);
  },
  async createMerchant(data: { storeName: string; countryId?: string; cityId?: string; description?: string; logoUrl?: string }) {
    return request<{ id: string }>('/api/merchants', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Companies ----
  async listCompanies() {
    return request<{ items: CompanySummary[] }>('/api/companies');
  },
  async getCompany(id: string) {
    return request<Record<string, unknown>>(`/api/companies/${id}`);
  },
  async createCompany(data: { legalName: string; registrationNumber?: string; taxId?: string; countryId?: string; cityId?: string; industry?: string; description?: string; logoUrl?: string }) {
    return request<{ id: string }>('/api/companies', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Entity profiles (ENTITY-01) ----
  /** The caller's own merchant/supplier/company profile; each may be `null`. */
  async myEntityProfiles() {
    return request<MyEntities>('/api/entities/me');
  },
  /** Self-service update: the server resolves the row from the session, never from the body. */
  async updateMyEntity(type: EntityProfileType, data: Record<string, unknown>) {
    return request<{ entity: MerchantProfile | SupplierProfile | CompanyProfile; changed: boolean }>(
      `/api/entities/${type}/me`,
      { method: 'PATCH', body: JSON.stringify(data) },
    );
  },

  // ---- Orders ----
  async createOrder(data: {
    buyerId: string;
    items: { productId: string; quantity: number }[];
    currencyCode?: string;
    notes?: string;
    /** Identity the buyer claims; the server verifies it against their entities. */
    buyerType?: 'CUSTOMER' | 'MERCHANT' | 'COMPANY';
    /** Only for a COMPANY order, and only ever the caller's own company. */
    companyId?: string;
    /** A retried submit with the same key returns the original order. */
    idempotencyKey?: string;
  }) {
    return request<{ orderId: string; orderNumber: string; itemsTotal: string; commission: string; commissionSeller: string; commissionBuyer: string; paymentFee: string; grandTotal: string; currencyCode: string; transactionId: string; sellerCount?: number; replayed?: boolean }>('/api/orders', { method: 'POST', body: JSON.stringify(data) });
  },
  /** Server-priced basket for the cart and checkout. Writes nothing. */
  async quoteOrder(items: { productId: string; quantity: number }[]) {
    return request<QuoteResult>('/api/orders/quote', { method: 'POST', body: JSON.stringify({ items }) });
  },
  /** The caller's own company, or `null`. Drives the company option in checkout. */
  async myCompany() {
    return request<{ company: MyCompany | null }>('/api/companies/mine');
  },
  // ---- Payments ----
  async getPaymentMethods() {
    return request<{
      active: string;
      providers: {
        id: string;
        functional: boolean;
        available: boolean;
        methods: { method: { type: 'CARD' | 'MOBILE_WALLET'; scheme?: string }; available: boolean; reason?: string }[];
      }[];
    }>('/api/payments/methods');
  },
  async createPaymentIntent(orderId: string, idempotencyKey?: string, method?: { type: 'CARD' | 'MOBILE_WALLET'; scheme?: string }) {
    return request<{
      intent: { id: string; orderId: string; amount: string; currencyCode: string; provider: string; externalRef: string | null; status: string; method: string | null; scheme: string | null };
      checkoutUrl: string | null;
      reused: boolean;
    }>(`/api/payments/orders/${orderId}/intent`, {
      method: 'POST',
      body: JSON.stringify({ ...(idempotencyKey ? { idempotencyKey } : {}), ...(method ? { method } : {}) }),
    });
  },
  async getOrderPayment(orderId: string) {
    return request<{
      intent: { id: string; status: string; provider: string; amount: string; currencyCode: string; externalRef: string | null; method: string | null; scheme: string | null } | null;
      payment: { id: string; status: string; provider: string; amount: string; currencyCode: string } | null;
    }>(`/api/payments/orders/${orderId}`);
  },
  async createRefund(orderId: string, data: { amount?: string; reason?: string; idempotencyKey?: string } = {}) {
    return request<{ refund: { id: string; status: string; amount: string; currencyCode: string }; reused: boolean }>(
      `/api/payments/orders/${orderId}/refunds`,
      { method: 'POST', body: JSON.stringify(data) },
    );
  },
  async listMyOrders() {
    return request<Order[]>('/api/orders');
  },
  async getOrder(id: string) {
    return request<Order>(`/api/orders/${id}`);
  },
  async updateOrderStatus(id: string, status: OrderStatus) {
    return request<{ success: boolean }>(`/api/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  // ---- Inventory ----
  async listMyInventory(params: Record<string, string | number | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<{ items: InventoryItem[]; total: number; page: number; pageSize: number }>(`/api/inventory?${qs.toString()}`);
  },
  async getInventoryItem(id: string) {
    return request<InventoryItemDetail>(`/api/inventory/${id}`);
  },
  async adjustInventory(id: string, data: { quantityChange: number; movementType?: string; reason?: string }) {
    return request<{ itemId: string; newQuantity: number }>(`/api/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) });
  },
  async updateInventory(id: string, data: { quantity?: number; reservedQuantity?: number; lowStockThreshold?: number }) {
    return request<{ itemId: string; quantity: number; reservedQuantity: number; lowStockThreshold: number }>(`/api/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  },
  async inventoryMovements(id: string, params: Record<string, string | number | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<{ items: InventoryMovement[]; total: number; page: number; pageSize: number }>(`/api/inventory/${id}/movements?${qs.toString()}`);
  },

  // ---- Admin ----
  async adminStats() {
    return request<AdminStats>('/api/admin/stats');
  },
  async adminUsers() {
    return request<{ items: Array<{ id: string; email: string; isActive: boolean; emailVerified: boolean; createdAt: string }> }>('/api/admin/users');
  },
  async adminOrders() {
    return request<{ items: Order[] }>('/api/admin/orders');
  },
  async orderRefunds(orderId: string) {
    return request<{ id: string; amount: string; currencyCode: string; status: string; reason: string | null; createdAt: string }[]>(
      `/api/payments/orders/${orderId}/refunds`,
    );
  },
  /**
   * M2.4-T2.4 — the per-seller refund attribution view. Admin-only
   * (`refund:manage`); a customer/merchant/supplier caller gets a 403.
   */
  async orderRefundAttribution(orderId: string) {
    return request<OrderRefundAttribution>(`/api/payments/orders/${orderId}/refund-attribution`);
  },
  async adminTransactions() {
    return request<{ items: Transaction[] }>('/api/admin/transactions');
  },
  async adminLedger() {
    return request<{ items: LedgerEntry[] }>('/api/admin/ledger');
  },
  // ---- Admin Finance Desk (PS-01) ----
  // These mirror the existing money-movement routes 1:1; no new backend surface.
  async financePayoutProviders() {
    return request<PayoutProvidersResponse>('/api/admin/finance/payout-providers');
  },
  async financeConfirmSettlement(body: {
    externalRef: string;
    amount: string;
    currencyCode: string;
    providerId: string;
    settlementRef: string;
    providerRef?: string | null;
  }) {
    return request<SettlementResult>('/api/admin/finance/settlements/confirm', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  /** M2.3 — re-processes seller-suborder settlements for one order, or all pending ones. */
  async financeReconcileSettlements(body: { orderId?: string | null }) {
    return request<SuborderSettlementResult[]>('/api/admin/finance/settlements/suborders/reconcile', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async financeCreatePayout(body: { transactionId: string; providerId: string; sellerOrderId?: string | null; idempotencyKey?: string | null }) {
    return request<PayoutRecord>('/api/admin/finance/payouts', { method: 'POST', body: JSON.stringify(body) });
  },
  async financeGetPayout(id: string) {
    return request<PayoutRecord>(`/api/admin/finance/payouts/${id}`);
  },
  async financeDispatchPayout(id: string, body: { beneficiaryRef: string; providerId?: string }) {
    return request<PayoutDispatchResult>(`/api/admin/finance/payouts/${id}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async financeSyncPayout(id: string) {
    return request<PayoutSyncResult>(`/api/admin/finance/payouts/${id}/sync`, { method: 'POST', body: JSON.stringify({}) });
  },
  async financeImportReconciliation(body: {
    source: 'PROVIDER' | 'BANK';
    currencyCode: string;
    importKey?: string | null;
    providerId?: string | null;
    provider: Array<Record<string, unknown>>;
    bank: Array<Record<string, unknown>>;
    ledger: Array<Record<string, unknown>>;
  }) {
    return request<ReconciliationImportResult>('/api/admin/finance/reconciliation/import', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async financeRecordReceipt(body: {
    transactionId: string;
    evidence: { source: ReceiptSource; reference: string; amount: string; currencyCode: string };
  }) {
    return request<ReceiptResult>('/api/admin/finance/receipts', { method: 'POST', body: JSON.stringify(body) });
  },
  // ---- PS-02 manual payment completion (DEMO only) ----
  async financeManualPaymentAvailability() {
    return request<{ demoMode: boolean; provider: string }>('/api/admin/finance/manual-payment-availability');
  },
  async financeGetManualPaymentView(orderId: string) {
    return request<ManualPaymentView>(`/api/admin/finance/manual-completions/${orderId}`);
  },
  async financeCompleteManualPayment(body: { orderId: string; paymentReference: string }) {
    return request<ManualCompletionResult>('/api/admin/finance/manual-completions', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async adminAuditLogs() {
    return request<{ items: Array<Record<string, unknown>> }>('/api/admin/audit-logs');
  },
  async adminProducts() {
    return request<{ items: Array<{ id: string; name: string; sku: string; status: string; sellerId: string; basePrice: string }> }>('/api/admin/products');
  },
  async adminSuspendProduct(id: string) {
    return request<{ success: boolean }>(`/api/products/${id}/suspend`, { method: 'PATCH' });
  },
  async adminSetProductStatus(id: string, status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' | 'SUSPENDED') {
    return request<{ success: boolean }>(`/api/products/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
  },
  // ---- PR-02 slice 2: Categories Desk (read-only) ----
  async adminCategorySummary() {
    return request<AdminCategorySummary>('/api/admin/categories/summary');
  },
  async adminCategories(params: {
    q?: string;
    status?: 'all' | 'active' | 'inactive';
    level?: 'all' | 'root' | 'child' | 'leaf';
    parentId?: string;
    hasProducts?: 'all' | 'yes' | 'no';
    page?: number;
    pageSize?: number;
  } = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.level && params.level !== 'all') qs.set('level', params.level);
    if (params.parentId) qs.set('parentId', params.parentId);
    if (params.hasProducts && params.hasProducts !== 'all') qs.set('hasProducts', params.hasProducts);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString();
    return request<AdminCategoryList>(`/api/admin/categories${suffix ? `?${suffix}` : ''}`);
  },
  async adminCategoryDetail(id: string) {
    return request<AdminCategoryDetail>(`/api/admin/categories/${id}`);
  },

  // ---- PR-02 slice 1: Entities Desk (read-only) ----
  async adminEntitySummary() {
    return request<{ items: AdminEntitySummary[] }>('/api/admin/entities/summary');
  },
  async adminEntities(params: {
    type: AdminEntityType;
    q?: string;
    status?: 'all' | 'active' | 'inactive';
    verified?: 'all' | 'yes' | 'no';
    page?: number;
    pageSize?: number;
  }) {
    const qs = new URLSearchParams({ type: params.type });
    if (params.q) qs.set('q', params.q);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.verified && params.verified !== 'all') qs.set('verified', params.verified);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return request<AdminEntityList>(`/api/admin/entities?${qs.toString()}`);
  },
  async adminEntityDetail(type: AdminEntityType, id: string) {
    return request<AdminEntityDetail>(`/api/admin/entities/${type}/${id}`);
  },

  async adminSetUserStatus(id: string, isActive: boolean) {
    return request('/api/admin/users/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ isActive }) });
  },

  // ---- RBAC-02: staff desk (SUPER_ADMIN only; the server is the gate) ----
  async adminStaffList(params: { q?: string; role?: string; status?: string; page?: number; pageSize?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.role) qs.set('role', params.role);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString();
    return request<StaffListResponse>(`/api/admin/staff${suffix ? `?${suffix}` : ''}`);
  },
  async adminStaffRoles() {
    return request<StaffRoleCatalog>('/api/admin/staff/roles');
  },
  async adminStaffMember(id: string) {
    return request<{ member: StaffMember }>(`/api/admin/staff/${id}`);
  },
  async adminStaffActivity(id: string) {
    return request<{ items: StaffActivityRow[] }>(`/api/admin/staff/${id}/activity`);
  },
  async adminStaffCreate(data: {
    email: string;
    firstName?: string;
    lastName?: string;
    role: AssignableStaffRole;
    sendInvite?: boolean;
  }) {
    return request<{ member: StaffMember; inviteSent: boolean; devResetToken?: string }>('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async adminStaffSetRole(id: string, role: AssignableStaffRole) {
    return request<{ member: StaffMember }>(`/api/admin/staff/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },
  async adminStaffSetStatus(id: string, isActive: boolean) {
    return request<{ member: StaffMember }>(`/api/admin/staff/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  // ---- Phase 9: Verification ----
  async verificationStatus() {
    return request<VerificationStatusOverview>('/api/verification/me');
  },
  async verificationPolicies() {
    return request<VerificationPolicy[]>('/api/verification/policies');
  },
  async listVerificationRequests() {
    return request<{ items: VerificationRequestRow[] }>('/api/verification/requests');
  },
  async submitVerificationRequest(data: { targetLevel: string; documentType?: string; documentRef?: string; isBusiness?: boolean; businessId?: string }) {
    return request<{ id: string }>('/api/verification/requests', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Phase 9: Trust ----
  async trustOverview() {
    return request<TrustOverview>('/api/trust/me');
  },
  async trustHistory() {
    return request<{ items: TrustScoreRow[] }>('/api/trust/me/history');
  },
  async recomputeTrust() {
    return request<{ score: TrustScoreRow; history: TrustScoreRow[] }>('/api/trust/me/recompute', { method: 'POST' });
  },

  // ---- Phase 9: Disputes (user side) ----
  async listMyDisputes() {
    return request<{ items: DisputeSummary[] }>('/api/disputes');
  },
  async createDispute(data: { orderId: string; reasonCode: string; description: string }) {
    return request<{ id: string }>('/api/disputes', { method: 'POST', body: JSON.stringify(data) });
  },
  async disputeDetail(id: string) {
    return request<DisputeDetail>(`/api/disputes/${id}`);
  },
  async addDisputeMessage(id: string, bodyText: string) {
    return request<{ id: string }>(`/api/disputes/${id}/messages`, { method: 'POST', body: JSON.stringify({ body: bodyText }) });
  },
  async addDisputeEvidence(id: string, data: { fileRef: string; description?: string; contentType?: string }) {
    return request<{ id: string }>(`/api/disputes/${id}/evidence`, { method: 'POST', body: JSON.stringify(data) });
  },
  async disputePolicies(orderId?: string) {
    const qs = orderId ? `?orderId=${encodeURIComponent(orderId)}` : '';
    return request<{ rules: Record<string, unknown> }>(`/api/disputes/policies${qs}`);
  },
  async withdrawDispute(id: string) {
    return request<{ id: string; status: string }>(`/api/disputes/${id}/withdraw`, { method: 'POST' });
  },
  /** Public legal-document index (no session). Only published documents appear. */
  async publicLegalDocuments() {
    return request<{ items: PublicLegalDocument[] }>('/api/public/legal/documents');
  },
  /** Public legal-document detail by code (no session). Unpublished → 404. */
  async publicLegalDocument(code: string) {
    return request<PublicLegalDocument>(`/api/public/legal/documents/${encodeURIComponent(code)}`);
  },
  /** The caller's own legal state: accepted versions, pending acceptances, docs in force. */
  async legalAcceptances() {
    return request<LegalAcceptanceState>('/api/legal/acceptances/me');
  },
  /** The caller's own acceptance history (append-only), newest first. */
  async legalAcceptanceHistory() {
    return request<{ items: LegalAcceptanceHistoryEntry[] }>('/api/legal/acceptances/history');
  },
  /** Records acceptance of a published version currently in force. */
  async acceptLegalDocument(documentCode: string, version: string, locale?: string) {
    return request<{ documentCode: string; version: string; acceptedAt: string }>('/api/legal/acceptances', {
      method: 'POST',
      body: JSON.stringify({ documentCode, version, locale }),
    });
  },
  /** Public refund/dispute policy summary (no session). */
  async publicRefundPolicy(country?: string) {
    const qs = country ? `?country=${encodeURIComponent(country)}` : '';
    return request<PublicRefundPolicy>(`/api/public/disputes/refund-policy${qs}`);
  },
  async adminDisputePolicies() {
    return request<{
      items: AdminDisputePolicy[];
      gaps: CountryPolicyGap[];
      countries: { id: string; code: string; name: string; nameAr: string | null; isActive: boolean }[];
    }>('/api/admin/policies/dispute');
  },
  async saveAdminDisputePolicy(data: {
    countryId: string | null;
    name: string;
    description?: string | null;
    rules: Record<string, unknown>;
    reason: string;
  }) {
    return request<{ id: string | null; countryId: string | null; created: boolean }>('/api/admin/policies/dispute', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  async adminRetentionPolicies() {
    return request<{
      items: AdminRetentionPolicy[];
      gaps: CountryPolicyGap[];
      countries: { id: string; code: string; name: string; nameAr: string | null; isActive: boolean }[];
    }>('/api/admin/policies/retention');
  },
  async saveAdminRetentionPolicy(data: {
    countryId: string | null;
    name: string;
    description?: string | null;
    rules: {
      defaultRetentionDays?: number;
      legalHoldFinanciallyRequired?: boolean;
      preserves?: string[];
    };
    reason: string;
  }) {
    return request<{ id: string | null; countryId: string | null; created: boolean }>('/api/admin/policies/retention', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  async listAdminCountries() {
    return request<{
      items: {
        id: string; code: string; iso3: string | null; name: string; nameAr: string | null;
        nameFr: string | null; currencyCode: string; defaultLanguage: string; isActive: boolean; activatedAt: string | null;
      }[];
    }>('/api/admin/countries');
  },
  async setCountryActivation(id: string, data: { isActive: boolean; reason: string }) {
    return request<{ id: string; code: string; isActive: boolean }>(`/api/admin/countries/${id}/activation`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  // ---- TAX & MARKET ENTRY GATE (admin:policies to read, SUPER_ADMIN to record) ----
  async adminMarketEntry(at?: string) {
    return request<{ at: string; evaluations: MarketEntryEvaluation[] }>(
      `/api/admin/market-entry${at ? `?at=${encodeURIComponent(at)}` : ''}`,
    );
  },
  async adminMarketEntryOne(code: string, at?: string) {
    return request<MarketEntryEvaluation>(
      `/api/admin/market-entry/${encodeURIComponent(code)}${at ? `?at=${encodeURIComponent(at)}` : ''}`,
    );
  },
  async adminMarketEntryDecide(code: string, data: { decision: MarketEntryDecision; reason: string }) {
    return request<{ record: MarketEntryDecisionRecord; evaluation: MarketEntryEvaluation }>(
      `/api/admin/market-entry/${encodeURIComponent(code)}/decision`,
      { method: 'POST', body: JSON.stringify(data) },
    );
  },
  async adminMarketEconomics(at?: string) {
    return request<{ at: string; economics: MarketEconomics[] }>(
      `/api/admin/market-entry/economics${at ? `?at=${encodeURIComponent(at)}` : ''}`,
    );
  },

  async adminMarketEconomicsRecompute(
    code: string,
    body: {
      at?: string;
      overrides?: Record<string, { value: string; quality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED'; source: string | null; asOf: string | null }>;
      scenarios?: { name: 'conservative' | 'base' | 'optimistic'; aovDelta: string; volumeDelta: string; costDelta: string }[];
    },
  ) {
    return request<MarketEconomics>(`/api/admin/market-entry/economics/${encodeURIComponent(code)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async adminMarketEconomicsOne(code: string, at?: string) {
    return request<MarketEconomics>(
      `/api/admin/market-entry/economics/${encodeURIComponent(code)}${at ? `?at=${encodeURIComponent(at)}` : ''}`,
    );
  },

  // ---- Commercial pilot ----
  async pilotSummary() {
    return request<PilotSummary>('/api/admin/pilot/summary');
  },

  async pilotGate() {
    return request<PilotGateResult>('/api/admin/pilot/gate');
  },

  async pilotTransactions() {
    return request<{ transactions: unknown[] }>('/api/admin/pilot/transactions');
  },

  async pilotAudit() {
    return request<{ entries: PilotAuditEntry[]; integrity: { ok: boolean; brokenAt: number | null } }>(
      '/api/admin/pilot/audit',
    );
  },

  // ---- Pilot operations centre (staff only; never activates the market) ----
  async pilotDashboard() {
    return request<PilotDashboard>('/api/admin/pilot/operations/dashboard');
  },

  async pilotOperations() {
    return request<{ operations: PilotOperation[] }>('/api/admin/pilot/operations');
  },

  async pilotOpenOperation(payload: {
    id: string;
    channel: 'B2B' | 'B2C';
    scope: 'DOMESTIC' | 'CROSS_BORDER';
    category: string;
    goodsValue: string;
    sellerId: string;
    buyerId: string;
    idempotencyKey?: string | null;
  }) {
    return request<PilotOperation>('/api/admin/pilot/operations', { method: 'POST', body: JSON.stringify(payload) });
  },

  async pilotAdvanceOperation(id: string, payload: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/admin/pilot/operations/${encodeURIComponent(id)}/advance`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pilotConditions() {
    return request<{ conditions: PilotCondition[]; status: PilotStatus }>('/api/admin/pilot/conditions');
  },

  async pilotAttachConditionEvidence(code: string, payload: { reference: string; documentHash: string; issuedAt: string; note?: string | null }) {
    return request<Record<string, unknown>>(`/api/admin/pilot/conditions/${encodeURIComponent(code)}/evidence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pilotCloseCondition(code: string, reason: string) {
    return request<Record<string, unknown>>(`/api/admin/pilot/conditions/${encodeURIComponent(code)}/close`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async pilotReopenCondition(code: string, reason: string) {
    return request<Record<string, unknown>>(`/api/admin/pilot/conditions/${encodeURIComponent(code)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async pilotParties() {
    return request<{ parties: PilotParty[] }>('/api/admin/pilot/parties');
  },

  async pilotRegisterParty(payload: { id: string; kind: 'B2B' | 'B2C'; role: 'SELLER' | 'BUYER'; channel: 'B2B' | 'B2C' }) {
    return request<PilotParty>('/api/admin/pilot/parties', { method: 'POST', body: JSON.stringify(payload) });
  },

  async pilotSetPartyEligibility(id: string, eligible: boolean, reason: string) {
    return request<PilotParty>(`/api/admin/pilot/parties/${encodeURIComponent(id)}/eligibility`, {
      method: 'POST',
      body: JSON.stringify({ eligible, reason }),
    });
  },

  async pilotEvidence() {
    return request<PilotEvidenceReview>('/api/admin/pilot/evidence');
  },

  async pilotEconomics() {
    return request<PilotEconomicsPanel>('/api/admin/pilot/economics');
  },

  async pilotEvents() {
    return request<PilotEventLog>('/api/admin/pilot/events');
  },

  async pilotRecordTransaction(payload: unknown) {
    return request<{ id: string; deduplicated: boolean; fingerprint: string }>('/api/admin/pilot/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async adminMarketEntryJournal() {
    return request<{ entries: MarketEntryDecisionRecord[]; integrity: { ok: boolean; brokenAt: number | null } }>(
      '/api/admin/market-entry/decisions',
    );
  },
  // ---- GMI-01: market desk (read for admin:policies, write for SUPER_ADMIN) ----
  async adminMarkets() {
    return request<{
      items: {
        countryId: string;
        code: string;
        name: string;
        isActive: boolean;
        mode: 'trade' | 'browse';
        tradeEnabled: boolean;
        isDefault: boolean;
        currencyCode: string | null;
        defaultLanguage: string | null;
        ready: boolean;
        missing: string[];
        checks: { key: string; label: string; mandatory: boolean; passed: boolean; detail?: string }[];
      }[];
    }>('/api/admin/markets');
  },
  async setAdminMarketMode(code: string, data: { mode: 'trade' | 'browse'; reason: string; confirm: true }) {
    return request<{
      code: string;
      before: { mode: 'trade' | 'browse'; tradeEnabled: boolean };
      after: { mode: 'trade' | 'browse'; tradeEnabled: boolean };
    }>(`/api/admin/markets/${encodeURIComponent(code)}/mode`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  async listDisputeAppeals(id: string) {
    return request<{ items: DisputeAppealRow[] }>(`/api/disputes/${id}/appeals`);
  },
  async createDisputeAppeal(id: string, reason: string) {
    return request<{ id: string }>(`/api/disputes/${id}/appeals`, { method: 'POST', body: JSON.stringify({ reason }) });
  },

  // ---- Phase 9: Admin engines ----
  async adminVerificationRequests(params: { status?: string; level?: string; q?: string; page?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.level) qs.set('level', params.level);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    return request<{ items: Array<VerificationRequestRow & { userId: string; email: string | null }>; total: number; page: number; pageSize: number }>(`/api/admin/verification/requests?${qs.toString()}`);
  },
  async adminReviewVerification(id: string, decision: 'APPROVED' | 'REJECTED', notes?: string) {
    return request<{ id: string }>(`/api/admin/verification/requests/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, notes }) });
  },
  async adminTrust() {
    return request<{ items: Array<TrustScoreRow & { email: string | null }> }>('/api/admin/trust');
  },
  async adminTrustRecompute(userId: string) {
    return request<{ latest: TrustScoreRow }>(`/api/admin/trust/${userId}/recompute`, { method: 'POST' });
  },
  async adminRiskProfiles() {
    return request<{ items: RiskProfileRow[] }>('/api/admin/risk/profiles');
  },
  async adminRiskProfile(userId: string) {
    return request<RiskProfileRow & { events: RiskEventRow[] }>(`/api/admin/risk/profiles/${userId}`);
  },
  async adminRiskReassess(userId: string) {
    return request<RiskProfileRow & { events: RiskEventRow[] }>(`/api/admin/risk/profiles/${userId}/reassess`, { method: 'POST' });
  },
  async adminRiskEvents(params: { userId?: string; level?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.userId) qs.set('userId', params.userId);
    if (params.level) qs.set('level', params.level);
    return request<{ items: RiskEventRow[]; total: number }>(`/api/admin/risk/events?${qs.toString()}`);
  },
  async adminDisputes(params: { status?: string; q?: string; page?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    return request<{ items: DisputeSummary[]; total: number; page: number; pageSize: number }>(`/api/admin/disputes?${qs.toString()}`);
  },
  async adminDispute(id: string) {
    return request<DisputeDetail>(`/api/admin/disputes/${id}`);
  },
  async adminAssignDispute(id: string, reviewerUserId: string) {
    return request<{ id: string }>(`/api/admin/disputes/${id}/assign`, { method: 'POST', body: JSON.stringify({ reviewerUserId }) });
  },
  async adminUpdateDisputeStatus(id: string, status: string, note?: string) {
    return request<{ id: string }>(`/api/admin/disputes/${id}/status`, { method: 'POST', body: JSON.stringify({ status, note }) });
  },
  async adminDisputeAssistant(id: string) {
    return request<DisputeAssistantView>(`/api/admin/disputes/${id}/assistant`);
  },
  async adminRetryDisputeAssistant(id: string) {
    return request<{ disputeId: string; state: string; reason: string | null; taskId: string | null }>(
      `/api/admin/disputes/${id}/assistant/retry`,
      { method: 'POST' },
    );
  },
  async adminDecideDispute(id: string, decision: string, note?: string) {
    return request<{ id: string }>(`/api/admin/disputes/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision, note }) });
  },
  async adminDisputeAppeals(id: string) {
    return request<{ items: DisputeAppealRow[] }>(`/api/admin/disputes/${id}/appeals`);
  },
  async adminReviewDisputeAppeal(id: string, appealId: string, status: 'ACCEPTED' | 'REJECTED', note?: string) {
    return request<{ id: string }>(`/api/admin/disputes/${id}/appeals/${appealId}/review`, { method: 'POST', body: JSON.stringify({ status, note }) });
  },

  // ---- Analytics (Phase 16) ----
  async myAnalyticsOverview() {
    return request<MyAnalyticsOverview>('/api/analytics/my-overview');
  },
  async myAnalyticsEvents(params: { limit?: number; eventName?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.eventName) qs.set('eventName', params.eventName);
    return request<{ items: Array<{ id: string; eventName: string; properties: Record<string, unknown> | null; createdAt: string }> }>(`/api/analytics/events?${qs.toString()}`);
  },
  async captureAnalyticsEvent(data: { eventName: string; properties?: Record<string, unknown> }) {
    return request<{ id: string }>('/api/analytics/events', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Admin Analytics ----
  async adminAnalyticsOverview() {
    return request<PlatformOverview>('/api/admin/analytics/overview');
  },
  async adminAnalyticsRetention() {
    return request<RetentionSnapshot>('/api/admin/analytics/retention');
  },
  async adminAnalyticsConversion() {
    return request<ConversionSnapshot>('/api/admin/analytics/conversion');
  },
  async adminAnalyticsRevenue() {
    return request<RevenueBreakdown>('/api/admin/analytics/revenue-breakdown');
  },
  async adminAnalyticsDailyKpis(days?: number) {
    const qs = new URLSearchParams();
    if (days) qs.set('days', String(days));
    return request<{ items: DailyKpiRow[] }>(`/api/admin/analytics/daily-kpis?${qs.toString()}`);
  },
  async adminAnalyticsRollup() {
    return request<{ inserted: number; items: DailyKpiRow[] }>('/api/admin/analytics/daily-kpis/rollup', { method: 'POST' });
  },
  async adminAnalyticsReports() {
    return request<{ items: DashboardReportRow[] }>('/api/admin/analytics/reports');
  },
  async adminAnalyticsUnitEconomics(params: { currency?: string; windowDays?: number; retentionMonths?: number; ordersPerMonth?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.currency) qs.set('currency', params.currency);
    if (params.windowDays) qs.set('windowDays', String(params.windowDays));
    if (params.retentionMonths !== undefined) qs.set('retentionMonths', String(params.retentionMonths));
    if (params.ordersPerMonth !== undefined) qs.set('ordersPerMonth', String(params.ordersPerMonth));
    return request<UnitEconomics>(`/api/admin/analytics/unit-economics?${qs.toString()}`);
  },
  async adminAnalyticsCohorts(params: { currency?: string; months?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.currency) qs.set('currency', params.currency);
    if (params.months) qs.set('months', String(params.months));
    return request<{ items: CohortRow[] }>(`/api/admin/analytics/cohorts?${qs.toString()}`);
  },
  async adminCreateAnalyticsReport(data: { reportCode: string; title: string; reportData?: Record<string, unknown> }) {
    return request<{ id: string }>('/api/admin/analytics/reports', { method: 'POST', body: JSON.stringify(data) });
  },

  // ---- Messaging ----
  async listThreads(params: { q?: string; page?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    return request<{ items: ThreadSummary[]; page: number; pageSize: number; total: number }>(`/api/messages?${qs.toString()}`);
  },
  async openThread(data: { participantUserId: string; subject?: string; body: string }) {
    return request<{ threadId: string; messageId: string }>('/api/messages', { method: 'POST', body: JSON.stringify(data) });
  },
  async getThread(id: string) {
    return request<ThreadDetail>(`/api/messages/${id}`);
  },
  async sendMessage(threadId: string, body: string) {
    return request<{ id: string; createdAt: string; status: string }>(`/api/messages/${threadId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  },
  async markThreadRead(threadId: string) {
    return request<{ threadId: string }>(`/api/messages/${threadId}/read`, { method: 'POST' });
  },
  async searchMessages(q: string) {
    return request<MessagingSearchResponse>(`/api/messages/search?q=${encodeURIComponent(q)}`);
  },

  // ---- Notifications ----
  async listNotifications(params: { page?: number; pageSize?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return request<NotificationListResponse>(`/api/notifications?${qs.toString()}`);
  },
  async unreadNotificationCount() {
    return request<{ count: number }>('/api/notifications/unread-count');
  },
  async markNotificationRead(id: string) {
    return request<{ id: string }>(`/api/notifications/${id}/read`, { method: 'POST', body: JSON.stringify({ id }) });
  },
  async markAllNotificationsRead() {
    return request<{ count: number }>('/api/notifications/read-all', { method: 'POST' });
  },
  async notificationPreferences() {
    return request<NotificationPreferenceMatrix>('/api/notifications/preferences');
  },
  async updateNotificationPreferences(preferences: NotificationPreferenceInput[]) {
    return request<NotificationPreferenceMatrix>('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify({ preferences }),
    });
  },

  // ---- Ads ----
  async listCampaigns(params: { status?: string; page?: number; pageSize?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return request<CampaignListResponse>(`/api/ads/campaigns?${qs.toString()}`);
  },
  async getCampaign(id: string) {
    return request<CampaignDetail>(`/api/ads/campaigns/${id}`);
  },
  async createCampaign(data: {
    advertiserId: string;
    advertiserType: string;
    title: string;
    objective: string;
    budget: string;
    currencyCode?: string;
    startsAt: string;
    endsAt?: string | null;
    adUnits?: Record<string, unknown> | null;
  }) {
    return request<CampaignDetail>(`/api/ads/campaigns`, { method: 'POST', body: JSON.stringify(data) });
  },
  async updateCampaign(id: string, data: Record<string, unknown>) {
    return request<CampaignDetail>(`/api/ads/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  },
  async addCreative(campaignId: string, data: { type: string; title: string; body?: string | null; mediaUrl?: string | null; targetUrl?: string | null }) {
    return request<{ id: string }>(`/api/ads/campaigns/${campaignId}/creatives`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async campaignStats(id: string) {
    return request<CampaignStats>(`/api/ads/campaigns/${id}/stats`);
  },
  async servedAds(params: { placement?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.placement) qs.set('placement', params.placement);
    return request<{ items: ServedAdRow[] }>(`/api/ads/served?${qs.toString()}`);
  },
  async recordAdEvent(data: { campaignId: string; creativeId?: string | null; eventType: 'IMPRESSION' | 'CLICK' | 'CONVERSION'; sessionId?: string | null; metadata?: Record<string, unknown> | null }) {
    return request<{ id: string; eventType: string; campaignId: string }>('/api/ads/events', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async myAdvertisers() {
    return request<{ items: Array<{ id: string; type: 'MERCHANT' | 'SUPPLIER' | 'COMPANY'; name: string }> }>('/api/ads/my-advertisers');
  },
  async adsRecommendations() {
    return request<{
      kind: string;
      model: string;
      confidence: number;
      data: {
        totalCampaigns: number;
        activeCampaigns: number;
        totalSpent: string;
        totalBudget: string;
        averageCtr: number;
        averageConversionRate: number;
        bestObjective: string;
        note: string;
      };
      estimate: string;
    }>('/api/ai/ads-recommendations', { method: 'POST' });
  },
  async adminAdsSummary() {
    return request<AdminAdSummary>('/api/admin/ads/summary');
  },
  async adminAdsCampaigns() {
    return request<{ items: AdminCampaignRow[] }>('/api/admin/ads/campaigns');
  },

  // ---- AI Core ----
  async aiStatus() {
    return request<{ provider: string; providerAvailable: boolean; defaultModel: string; monthlyBudgetUsd: string; period: string; usageCurrent: number }>('/api/ai/status');
  },
  async aiModels() {
    return request<{ items: Array<{ key: string; displayName: string; provider: string; isActive: boolean }> }>('/api/ai/models');
  },
  async aiMyBudget() {
    return request<{ period: string; window: { start: string; end: string }; usage: { requests: number; tokensInput: number; tokensOutput: number; cost: string } }>('/api/ai/budgets/me');
  },
  async aiActivity() {
    return request<{ items: Array<{ id: string; requestType: string; model: string; tokensInput: number; tokensOutput: number; cost: string; createdAt: string }> }>('/api/ai/activity');
  },
  async aiRun(data: { requestType: string; system?: string; user: string; maxTokens?: number; model?: string }) {
    return request<{ requestId: string; kind: string; model: string; content: string; tokensInput: number; tokensOutput: number; cost: string }>('/api/ai/run', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async aiAgents() {
    return request<{
      agents: Array<{
        key: string;
        name: string;
        description: string;
        requiresHumanApproval: boolean;
        executable?: boolean;
        category?: string;
        isSupervisor?: boolean;
      }>;
      counts: AgentLayerCounts;
      copilot: { key: string; name: string; description: string };
    }>('/api/ai/agents');
  },
  async aiVoiceCapabilities() {
    return request<{
      engine: string;
      ready: boolean;
      languages: Array<{ language: string; voice: string | null; available: boolean; reason: string | null }>;
    }>('/api/ai/voice-capabilities');
  },
  async aiCreateAgentTask(agentKey: string, input: Record<string, unknown>, requestedModel?: string) {
    return request<{
      id: string;
      agentKey: string;
      status: 'queued' | 'running' | 'succeeded' | 'failed' | 'awaiting_approval' | 'approved' | 'rejected';
      result?: unknown;
      error?: { message: string } | null;
    }>(`/api/ai/agents/${agentKey}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ input, requestedModel: requestedModel ?? undefined }),
    });
  },
  async aiMyTasks(agentKey?: string) {
    const path = agentKey ? `/api/ai/agents/${agentKey}/tasks` : '/api/ai/tasks';
    return request<{
      items: Array<{
        id: string;
        agentKey: string;
        status: string;
        result?: unknown;
        error?: { message?: string } | null;
        requiresApproval: boolean;
        createdAt: string;
      }>;
    }>(path);
  },
  /** One task, owner-scoped server-side (403 for a stranger). */
  async aiTask(taskId: string) {
    return request<AgentTaskRow>(`/api/ai/tasks/${encodeURIComponent(taskId)}`);
  },
  /**
   * Same-origin URL of the rendered MP4. The server resolves the storage key
   * from the task row and checks ownership, so no key ever reaches the client.
   */
  aiTaskVideoUrl(taskId: string, download = false) {
    return `/api/ai/tasks/${encodeURIComponent(taskId)}/video${download ? '?download=1' : ''}`;
  },
  async privacyConsents() {
    return request<Array<{ type: string; label: string; granted: boolean }>>('/api/privacy/consents');
  },
  async setPrivacyConsent(consentType: string, granted: boolean) {
    return request<{ success: boolean }>('/api/privacy/consents', {
      method: 'PUT',
      body: JSON.stringify({ consentType, granted }),
    });
  },
  async aiSmartFeatures(path: 'smart-search' | 'recommendations' | 'supplier-recommendations', body: Record<string, unknown>) {
    return request<{ kind: string; model: string; data: Record<string, unknown>; estimate: string }>(`/api/ai/${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async aiMarketAnalysis() {
    return request<{ kind: string; model: string; data: Record<string, unknown>; estimate: string }>('/api/ai/market-analysis', { method: 'POST' });
  },
  async aiPriceIntelligence() {
    return request<{ kind: string; model: string; data: Record<string, unknown>; estimate: string }>('/api/ai/price-intelligence', { method: 'POST' });
  },
  async aiSalesIntelligence() {
    return request<{ kind: string; model: string; data: Record<string, unknown>; estimate: string }>('/api/ai/sales-intelligence', { method: 'POST' });
  },

  // ------------------------------------------------------------ library (customer)
  async listFavorites(params?: { entityType?: LibraryEntityType; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams();
    if (params?.entityType) qs.set('entityType', params.entityType);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<LibraryListResponse<FavoriteRow>>(`/api/library/favorites${suffix}`);
  },
  async addFavorite(entityType: LibraryEntityType, entityId: string) {
    return request<{ id: string; created: boolean }>('/api/library/favorites', {
      method: 'POST',
      body: JSON.stringify({ entityType, entityId }),
    });
  },
  async removeFavorite(entityType: LibraryEntityType, entityId: string) {
    return request<{ id: string }>(`/api/library/favorites/${entityType}/${entityId}`, { method: 'DELETE' });
  },
  async listSavedItems(params?: { itemType?: LibraryEntityType; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams();
    if (params?.itemType) qs.set('itemType', params.itemType);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<LibraryListResponse<SavedItemRow>>(`/api/library/saved${suffix}`);
  },
  async saveItem(itemType: LibraryEntityType, itemId: string, notes?: string | null) {
    return request<{ id: string; created: boolean }>('/api/library/saved', {
      method: 'POST',
      body: JSON.stringify({ itemType, itemId, notes: notes ?? null }),
    });
  },
  async removeSavedItem(itemType: LibraryEntityType, itemId: string) {
    return request<{ id: string }>(`/api/library/saved/${itemType}/${itemId}`, { method: 'DELETE' });
  },
  async listSearchHistory(params?: { page?: number; pageSize?: number }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<LibraryListResponse<SearchHistoryRow>>(`/api/library/search-history${suffix}`);
  },
  async clearSearchHistory() {
    return request<{ removed: number }>('/api/library/search-history', { method: 'DELETE' });
  },
  async deleteSearchHistoryEntry(id: string) {
    return request<{ id: string }>(`/api/library/search-history/${id}`, { method: 'DELETE' });
  },

  // ---- Subscriptions (plans + own subscription are owned by the backend) ----
  async listSubscriptionPlans(target?: PlanTarget) {
    const suffix = target ? `?target=${target}` : '';
    return request<{ items: SubscriptionPlan[] }>(`/api/subscriptions/plans${suffix}`);
  },
  async mySubscription() {
    return request<{ subscription: MySubscription | null }>('/api/subscriptions/me');
  },
  async mySubscriptionInvoices() {
    return request<{ items: SubscriptionInvoice[] }>('/api/subscriptions/me/invoices');
  },
  async subscribeToPlan(planId: string, billingCycle: BillingCycle = 'MONTHLY') {
    return request<{ subscription: MySubscription }>('/api/subscriptions/subscribe', {
      method: 'POST',
      body: JSON.stringify({ planId, billingCycle }),
    });
  },
  async changeSubscriptionPlan(planId: string, billingCycle: BillingCycle = 'MONTHLY') {
    return request<{ subscription: MySubscription }>('/api/subscriptions/me/plan', {
      method: 'PATCH',
      body: JSON.stringify({ planId, billingCycle }),
    });
  },
  async cancelSubscription() {
    return request<{ cancelled: boolean }>('/api/subscriptions/me/cancel', { method: 'POST' });
  },
  async paySubscriptionInvoice(invoiceId: string, idempotencyKey?: string) {
    return request<{ checkoutUrl: string | null }>(`/api/subscriptions/me/invoices/${invoiceId}/pay`, {
      method: 'POST',
      body: JSON.stringify(idempotencyKey ? { idempotencyKey } : {}),
    });
  },

  // ---- Admin subscriptions (server enforces SUBSCRIPTION_MANAGE) ----
  async adminSubscriptionPlans() {
    return request<{ items: SubscriptionPlan[] }>('/api/subscriptions/admin/plans');
  },
  async adminSetPlanActive(planId: string, isActive: boolean) {
    return request<{ plan: SubscriptionPlan }>(`/api/subscriptions/admin/plans/${planId}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },
  async adminSubscriptions() {
    return request<{ items: AdminSubscription[] }>('/api/subscriptions/admin/subscriptions');
  },
  async adminSubscriptionInvoices() {
    return request<{ items: AdminSubscriptionInvoice[] }>('/api/subscriptions/admin/invoices');
  },
  async adminPendingSubscriptionInvoices() {
    return request<{ items: SubscriptionInvoice[] }>('/api/subscriptions/admin/invoices/pending');
  },
  async adminCollectSubscriptionInvoice(invoiceId: string, idempotencyKey?: string) {
    return request<CollectResult>(`/api/subscriptions/admin/invoices/${invoiceId}/collect`, {
      method: 'POST',
      body: JSON.stringify(idempotencyKey ? { idempotencyKey } : {}),
    });
  },
  async adminRunSubscriptionRollover() {
    return request<RolloverResult>('/api/subscriptions/admin/rollover', { method: 'POST' });
  },
  async adminExpireLapsedSubscriptions() {
    return request<ExpireLapsedResult>('/api/subscriptions/admin/expire-lapsed', { method: 'POST' });
  },

  // ---- Admin AI governance (server enforces AI_MANAGE / ADMIN_AI) ----
  async adminAiUsage() {
    return request<AiAdminUsage>('/api/admin/ai/usage');
  },
  async adminAiCompanyMetrics(params: { agentKey?: string; since?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.agentKey) qs.set('agentKey', params.agentKey);
    if (params.since) qs.set('since', params.since);
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<CompanyMetrics>(`/api/admin/ai/company-metrics${suffix}`);
  },
  async adminAiKillSwitch() {
    return request<AiKillSwitchState>('/api/admin/ai/kill-switch');
  },
  async adminSetAiKillSwitch(enabled: boolean, reason?: string | null) {
    return request<AiKillSwitchState>('/api/admin/ai/kill-switch', {
      method: 'POST',
      body: JSON.stringify({ enabled, reason: reason ?? null }),
    });
  },
  // Fleet switch (WASIT-AI-KILLSWITCH-FLEET-01): one persisted decision per
  // scope. The legacy `/kill-switch` pair above still works; these expose the
  // per-agent scope the legacy pair cannot express.
  async adminAiExecutionSwitch() {
    return request<AiKillSwitchState>('/api/admin/ai/execution-switch');
  },
  async adminSetGlobalAiExecutionSwitch(stopped: boolean, reason?: string | null) {
    return request<AiSwitchChange>('/api/admin/ai/execution-switch/global', {
      method: 'POST',
      body: JSON.stringify({ stopped, reason: reason ?? null }),
    });
  },
  async adminSetAgentAiExecutionSwitch(agentKey: string, stopped: boolean, reason?: string | null) {
    return request<AiSwitchChange>(`/api/admin/ai/execution-switch/agents/${encodeURIComponent(agentKey)}`, {
      method: 'POST',
      body: JSON.stringify({ stopped, reason: reason ?? null }),
    });
  },
  // ---- Copilot (WASIT-COPILOT-01): the General Manager's coordinator ----
  async copilotCreate(body: { request: string; locale?: 'ar' | 'fr' | 'en'; requestId?: string; autoAdvance?: boolean }) {
    return request<CopilotRequestView>('/api/admin/ai/copilot/requests', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async copilotList() {
    return request<{ items: CopilotReport[] }>('/api/admin/ai/copilot/requests');
  },
  async copilotGet(runId: string) {
    return request<CopilotReport>(`/api/admin/ai/copilot/requests/${runId}`);
  },
  async copilotAdvance(runId: string) {
    return request<{ dispatched: string[]; blocked: string[]; status: string; report: CopilotReport }>(
      `/api/admin/ai/copilot/requests/${runId}/advance`,
      { method: 'POST' },
    );
  },
  async adminAiRequests(limit = 50) {
    return request<{ items: AiAdminRequestRow[] }>(`/api/admin/ai/requests?limit=${limit}`);
  },
  async adminAiBudgets() {
    return request<{ items: AiAdminBudget[] }>('/api/admin/ai/budgets');
  },
  async adminUpsertAiBudget(data: {
    userId?: string | null;
    roleTarget?: string | null;
    period: 'DAILY' | 'MONTHLY';
    maxRequests?: number | null;
    maxCost?: string | null;
    currencyCode?: string;
    isActive?: boolean;
  }) {
    return request<AiAdminBudget>('/api/admin/ai/budgets', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async adminAiModels() {
    return request<{ items: AiAdminModel[] }>('/api/admin/ai/models');
  },
  async adminUpsertAiModel(data: {
    key: string;
    displayName: string;
    provider: string;
    contextWindow?: number;
    maxOutputTokens?: number;
    inputPer1k?: string;
    outputPer1k?: string;
    currencyCode?: string;
    isActive?: boolean;
  }) {
    return request<AiAdminModel>('/api/admin/ai/models', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async adminAiAgents() {
    return request<{ items: AgentRegistryRow[]; counts: AgentLayerCounts; copilot: AgentRegistryRow }>(
      '/api/admin/ai/agents',
    );
  },
  async adminAiTasks(params: { status?: string; agentKey?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.agentKey) qs.set('agentKey', params.agentKey);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<{ items: AgentTaskRow[] }>(`/api/admin/ai/tasks${suffix}`);
  },
  async decideAgentTask(taskId: string, decision: 'APPROVE' | 'REJECT', reason?: string) {
    return request<AgentTaskDecision>(`/api/ai/tasks/${taskId}/${decision === 'APPROVE' ? 'approve' : 'reject'}`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason: reason ?? null }),
    });
  },

  // ---- GM command center (WASIT-GM-DASHBOARD-01) ----
  // Read-only aggregation. Every action below calls an endpoint that already
  // existed before the dashboard; the dashboard itself exposes no write path.
  async adminGmOverview(days = 30) {
    return request<GmOverview>(`/api/admin/gm/overview?days=${days}`);
  },
  async adminGmTasks(params: {
    status?: string;
    agentKey?: string;
    kind?: 'agent_task' | 'copilot_run';
    severity?: 'high' | 'medium' | 'low';
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  } = {}) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') qs.set(key, String(value));
    }
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<GmTasksData>(`/api/admin/gm/tasks${suffix}`);
  },
  async adminGmAudit(params: { action?: string; entityType?: string; page?: number; pageSize?: number } = {}) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') qs.set(key, String(value));
    }
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<{ items: GmAuditRow[]; page: number; pageSize: number }>(`/api/admin/gm/audit${suffix}`);
  },
  async adminApproveRunStep(runId: string, stepKey: string) {
    return request<unknown>(
      `/api/admin/ai/agent-runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(stepKey)}/approve`,
      { method: 'POST' },
    );
  },
  async adminCancelAgentRun(runId: string) {
    return request<{ runId: string; status: string }>(`/api/admin/ai/agent-runs/${encodeURIComponent(runId)}/cancel`, {
      method: 'POST',
    });
  },

  // ---- AI provider management (server enforces AI_MANAGE / ADMIN_AI) ----
  async adminAiProviders() {
    return request<AiProviderList>('/api/admin/ai/providers');
  },
  async adminAiProvider(key: string) {
    return request<AiProviderRow>(`/api/admin/ai/providers/${encodeURIComponent(key)}`);
  },
  async adminUpdateAiProvider(
    key: string,
    patch: {
      enabled?: boolean;
      model?: string;
      baseUrl?: string | null;
      keyEnvVar?: string | null;
      role?: 'DEFAULT' | 'FALLBACK' | 'NONE';
    },
  ) {
    return request<AiProviderRow>(`/api/admin/ai/providers/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  /** Write-only: the value is never read back. */
  async adminSetAiProviderSecret(key: string, secret: string) {
    return request<AiProviderRow>(`/api/admin/ai/providers/${encodeURIComponent(key)}/secret`, {
      method: 'PUT',
      body: JSON.stringify({ secret }),
    });
  },
  async adminClearAiProviderSecret(key: string) {
    return request<AiProviderRow>(`/api/admin/ai/providers/${encodeURIComponent(key)}/secret`, {
      method: 'DELETE',
    });
  },
  async adminTestAiProvider(key: string, mode: 'CONFIG' | 'LIVE' = 'CONFIG') {
    return request<AiProviderTestResult>(`/api/admin/ai/providers/${encodeURIComponent(key)}/test`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
  },
  async adminAiSpend(params: { days?: number; environment?: string } = {}) {
    const q = new URLSearchParams();
    if (params.days) q.set('days', String(params.days));
    if (params.environment) q.set('environment', params.environment);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    return request<AiSpendOverview>(`/api/admin/ai/spend${suffix}`);
  },
  async adminAiSpendLimits(environment?: string) {
    const suffix = environment ? `?environment=${encodeURIComponent(environment)}` : '';
    return request<AiSpendLimitList>(`/api/admin/ai/spend/limits${suffix}`);
  },
  async adminUpsertAiSpendLimit(body: {
    environment?: string;
    scope: 'GLOBAL' | 'PROVIDER' | 'AGENT';
    targetKey?: string | null;
    period: 'DAILY' | 'MONTHLY';
    maxCost?: string | null;
    maxRequests?: number | null;
    warnRatio?: string;
    isActive?: boolean;
  }) {
    return request<AiSpendLimitRow>('/api/admin/ai/spend/limits', { method: 'PUT', body: JSON.stringify(body) });
  },
  async adminAiSpendGuard(environment?: string) {
    const suffix = environment ? `?environment=${encodeURIComponent(environment)}` : '';
    return request<AiSpendGuard>(`/api/admin/ai/spend/guard${suffix}`);
  },
  async adminSetAiSpendGuard(body: {
    environment?: string;
    dailyMaxCost: string;
    monthlyMaxCost: string;
    currencyCode?: string;
  }) {
    return request<AiSpendGuard>('/api/admin/ai/spend/guard', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },
  async adminDeleteAiSpendLimit(id: string) {
    return request<{ deleted: boolean }>(`/api/admin/ai/spend/limits/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async adminAiProviderUsage(key: string, days = 30) {
    return request<AiProviderUsage>(`/api/admin/ai/providers/${encodeURIComponent(key)}/usage?days=${days}`);
  },

  // ---- Admin observability (server enforces ADMIN_SYSTEM) ----
  async adminObservabilityMetrics() {
    return request<ObservabilityDashboard>('/api/admin/observability/metrics');
  },
  async adminObservabilityLogs(params: { level?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.level) qs.set('level', params.level);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<ObservabilityLogRecord[]>(`/api/admin/observability/logs${suffix}`);
  },
  async adminObservabilityAlerts(params: { status?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<{ items: AlertEventRow[]; meta: { firing: ObservabilityFiringAlert[]; lastEvaluatedAt: string | null } }>(
      `/api/admin/observability/alerts${suffix}`,
    );
  },
  async adminEvaluateAlerts() {
    return request<AlertEvaluationResult>('/api/admin/observability/alerts/evaluate', { method: 'POST' });
  },
  async adminObservabilityOperations() {
    return request<OperationsSnapshot>('/api/admin/observability/operations');
  },
  async adminAcknowledgeAlert(id: string, note?: string) {
    return request<AlertEventRow>(`/api/admin/observability/alerts/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },
  async adminResolveAlert(id: string, note: string) {
    return request<AlertEventRow>(`/api/admin/observability/alerts/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },

  // ---- Supervisor escalations (server enforces ADMIN_AI) ----
  async adminEscalations(params: { status?: string; severity?: string; agentKey?: string; limit?: number; offset?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.severity) qs.set('severity', params.severity);
    if (params.agentKey) qs.set('agentKey', params.agentKey);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<EscalationListResponse>(`/api/admin/ai/escalations${suffix}`);
  },
  async adminAcknowledgeEscalation(id: string, note?: string) {
    return request<EscalationRow>(`/api/admin/ai/escalations/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },
  async adminResolveEscalation(id: string, note: string) {
    return request<EscalationRow>(`/api/admin/ai/escalations/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },
  async adminScanEscalations() {
    return request<EscalationScanResult>('/api/admin/ai/escalations/scan', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  // ---- Webhook failure desk (server enforces REFUND_MANAGE → ADMIN/SUPER_ADMIN) ----
  async adminWebhookFailures(params: { limit?: number; offset?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<WebhookFailuresResponse>(`/api/payments/webhook-failures${suffix}`);
  },
  async adminReplayWebhookFailure(id: string) {
    return request<{ replayed: boolean }>(`/api/payments/webhook-failures/${id}/replay`, { method: 'POST' });
  },

  // ---- Admin privacy / data-deletion desk (server enforces ADMIN/SUPER_ADMIN) ----
  async adminDeletionRequests(params: { stage?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.stage) qs.set('stage', params.stage);
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<DeletionRequestRow[]>(`/api/admin/privacy/deletions${suffix}`);
  },
  async adminAdvanceDeletion(
    requestId: string,
    stage: DeletionStage,
    opts: { legalHoldOverride?: boolean } = {},
  ) {
    return request<{ success: boolean }>(`/api/admin/privacy/deletions/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify({ stage, legalHoldOverride: opts.legalHoldOverride ?? false }),
    });
  },
  async adminRunRetentionSweep() {
    return request<RetentionSweepResult>('/api/admin/privacy/deletions/retention-sweep', {
      method: 'POST',
    });
  },

  // ---- Role-scoped directories (real order/entity data) ----
  async myEntities() {
    return request<{ items: OwnedEntity[] }>('/api/directory/my-entities');
  },
  async directoryBuyers(params: { q?: string; page?: number; pageSize?: number; buyerType?: 'CUSTOMER' | 'MERCHANT' | 'COMPANY' } = {}) {
    return request<DirectoryListResponse<BuyerRelation>>(`/api/directory/buyers?${directoryQuery(params)}`);
  },
  async mySellerPartners(kind: 'suppliers' | 'merchants', params: { q?: string; page?: number; pageSize?: number; buyerType?: 'CUSTOMER' | 'MERCHANT' | 'COMPANY' } = {}) {
    return request<DirectoryListResponse<PartnerRelation>>(`/api/directory/my/${kind}?${directoryQuery(params)}`);
  },
  async directorySuppliers(params: { q?: string; page?: number; pageSize?: number } = {}) {
    return request<DirectoryListResponse<DirectorySupplierRow>>(`/api/directory/suppliers?${directoryQuery(params)}`);
  },
  async directoryMerchants(params: { q?: string; page?: number; pageSize?: number } = {}) {
    return request<DirectoryListResponse<DirectoryMerchantRow>>(`/api/directory/merchants?${directoryQuery(params)}`);
  },

  // ---- B2B-01: requests for quotation -------------------------------------
  // The server derives the caller's side (buyer or invited seller) from the
  // session; none of these calls take a company or seller id from the client.
  async rfqs() {
    return request<BuyerRfq[]>('/api/rfqs');
  },
  async rfqInbox() {
    return request<SellerRfq[]>('/api/rfqs/inbox');
  },
  async rfq(id: string) {
    return request<RfqView>(`/api/rfqs/${encodeURIComponent(id)}`);
  },
  async createRfq(payload: CreateRfqPayload) {
    return request<{ id: string; rfqNumber: string; status: string }>('/api/rfqs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async sendRfq(id: string, sellerIds: string[], acknowledgeDisclosure: boolean) {
    return request<{ status: string; recipientCount: number; expiresAt: string }>(
      `/api/rfqs/${encodeURIComponent(id)}/send`,
      { method: 'POST', body: JSON.stringify({ sellerIds, acknowledgeDisclosure }) },
    );
  },
  async cancelRfq(id: string, reason?: string | null) {
    return request<{ status: string }>(`/api/rfqs/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || null }),
    });
  },
  async rfqQuotes(id: string) {
    return request<RfqQuote[]>(`/api/rfqs/${encodeURIComponent(id)}/quotes`);
  },
  async rfqQuoteRevisions(id: string, quoteId: string) {
    return request<RfqQuote[]>(
      `/api/rfqs/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}/revisions`,
    );
  },
  /**
   * Accepting an offer sends nothing: the server derives the company, the seller,
   * the prices and the idempotency key from the session and the stored quote.
   */
  async rfqAcceptQuote(rfqId: string, quoteId: string) {
    return request<RfqAcceptedOrder>(
      `/api/rfqs/${encodeURIComponent(rfqId)}/quotes/${encodeURIComponent(quoteId)}/accept`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  async rfqComparison(id: string) {
    return request<RfqComparison>(`/api/rfqs/${encodeURIComponent(id)}/comparison`);
  },
  async rfqTimeline(id: string) {
    return request<RfqTimelineEntry[]>(`/api/rfqs/${encodeURIComponent(id)}/timeline`);
  },
  async submitRfqQuote(id: string, payload: SubmitRfqQuotePayload) {
    return request<{ quoteId: string; revision: number; itemsTotal: string }>(
      `/api/rfqs/${encodeURIComponent(id)}/quotes`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },
  async declineRfq(id: string, reason?: string | null) {
    return request<{ status: string }>(`/api/rfqs/${encodeURIComponent(id)}/decline`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || null }),
    });
  },
  async withdrawRfqQuote(id: string, quoteId: string, reason?: string | null) {
    return request<{ status: string }>(
      `/api/rfqs/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}/withdraw`,
      { method: 'POST', body: JSON.stringify({ reason: reason?.trim() || null }) },
    );
  },
  async rejectRfqQuote(id: string, quoteId: string, reason: string) {
    return request<{ status: string; revision: number }>(
      `/api/rfqs/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },
  // ── WCDC-01 — GM Security Center ──────────────────────────────────────────
  async adminSecurityOverview() {
    return request<SecurityOverview>('/api/admin/security/overview');
  },
  async adminSecurityRules() {
    return request<{ rules: SecurityRuleRow[]; actions: SecurityActionSpec[]; forbiddenActions: string[]; policy: Record<string, unknown> }>(
      '/api/admin/security/rules',
    );
  },
  async adminSecurityEvents(params: { ruleId?: string; severity?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.ruleId) qs.set('ruleId', params.ruleId);
    if (params.severity) qs.set('severity', params.severity);
    qs.set('limit', String(params.limit ?? 50));
    return request<{ items: SecurityEventRow[]; total: number }>(`/api/admin/security/events?${qs}`);
  },
  async adminSecurityIncidents(params: { status?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    qs.set('limit', String(params.limit ?? 50));
    return request<{ items: SecurityIncidentRow[]; total: number }>(`/api/admin/security/incidents?${qs}`);
  },
  async adminSecurityIncident(id: string) {
    return request<{ incident: SecurityIncidentRow; events: SecurityEventRow[]; actions: SecurityActionRow[] }>(
      `/api/admin/security/incidents/${id}`,
    );
  },
  async adminSecuritySetStatus(id: string, status: SecurityIncidentStatus, note?: string) {
    return request<SecurityIncidentRow>(`/api/admin/security/incidents/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, note }),
    });
  },
  async adminSecurityRespond(id: string, body: { action: string; target?: string; reason: string }) {
    return request<{ id: string; status: string; detail: string; requiresApproval: boolean }>(
      `/api/admin/security/incidents/${id}/respond`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  async adminSecurityApprove(actionId: string) {
    return request<{ id: string; status: string; detail: string }>(`/api/admin/security/actions/${actionId}/approve`, {
      method: 'POST',
    });
  },
  async adminSecurityActions(params: { status?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    qs.set('limit', String(params.limit ?? 50));
    return request<{ items: SecurityActionRow[] }>(`/api/admin/security/actions?${qs}`);
  },
  async adminSecurityScan(windowMinutes = 60) {
    return request<{ scanned: number; recorded: number; incidentsOpened: number; windowMinutes: number }>(
      '/api/admin/security/scan',
      { method: 'POST', body: JSON.stringify({ windowMinutes }) },
    );
  },
  async adminSecurityBlocks(activeOnly = true) {
    return request<{ items: SecurityBlockRow[] }>(
      `/api/admin/security/blocks?activeOnly=${activeOnly ? 'true' : 'false'}`,
    );
  },
  async adminSecurityRevokeBlock(id: string) {
    return request<{ id: string; status: string; target: string | null; detail: string }>(
      `/api/admin/security/blocks/${id}/revoke`,
      { method: 'POST' },
    );
  },
  /**
   * What the recovery screen reads: the caller's own address, its active blocks
   * with the rule behind them, the recovery audit trail, the enforced limit and
   * whether the caller holds `SECURITY_RESPOND`.
   */
  async adminSecurityRecovery() {
    return request<SecurityRecoveryState>('/api/admin/security/recovery');
  },
  /** Reads the blocks on the caller's address without lifting them. */
  async adminSecurityRecoveryPreview() {
    return request<SecurityRecoveryResult>('/api/admin/security/emergency-unblock?preview=true', {
      method: 'POST',
    });
  },
  /**
   * Lifts the blocks on the caller's own address. The address is never sent: the
   * server uses the one the request arrived from, and re-checks the permission.
   */
  async adminSecurityEmergencyUnblock() {
    return request<SecurityRecoveryResult>('/api/admin/security/emergency-unblock', { method: 'POST' });
  },
  async adminSecurityDelegations(includeClosed = false) {
    return request<{ items: SecurityDelegationRow[]; scopes: readonly string[]; maxDays: number }>(
      `/api/admin/security/delegations?includeClosed=${includeClosed ? 'true' : 'false'}`,
    );
  },
  async adminSecurityMyDelegation() {
    return request<SecurityMyDelegation>('/api/admin/security/delegations/me');
  },
  async adminSecurityCreateDelegation(body: {
    adminEmail: string;
    scopes: string[];
    expiresInDays: number;
    reason: string;
  }) {
    return request<SecurityDelegationRow>('/api/admin/security/delegations', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async adminSecurityAmendDelegation(
    id: string,
    body: { scopes?: string[]; expiresInDays?: number; reason?: string },
  ) {
    return request<SecurityDelegationRow>(`/api/admin/security/delegations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  async adminSecurityRevokeDelegation(id: string, reason?: string) {
    return request<SecurityDelegationRow>(`/api/admin/security/delegations/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    });
  },
  async adminSecuritySessionsAtRisk() {
    return request<{ items: SecurityAtRiskSession[] }>('/api/admin/security/sessions/at-risk');
  },
  async adminSecurityExternal() {
    return request<{
      provider: string;
      configured: boolean;
      notes: string | null;
      coversVolumetricDdos: boolean;
      recommendation: string;
      integrationMode: string;
    }>('/api/admin/security/external');
  },

};

function directoryQuery(params: { q?: string; page?: number; pageSize?: number; buyerType?: 'CUSTOMER' | 'MERCHANT' | 'COMPANY' }): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.buyerType) qs.set('buyerType', params.buyerType);
  return qs.toString();
}

export function formatMoney(
  value: string | number | undefined | null,
  currencyCode = 'TND',
  locale = 'fr-TN',
): string {
  if (value === undefined || value === null || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  // An empty code would make Intl throw and blank the page; a quote with no
  // priceable line legitimately has none.
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode || 'TND' }).format(num);
}

export function formatDate(value: string | Date | undefined | null): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('fr-TN', { year: 'numeric', month: 'short', day: 'numeric' });
}

export async function apiCall<T>(
  fn: () => Promise<T>,
): Promise<{ data: T | null; error: string | null; errorObject?: ApiClientError }> {
  try {
    const data = await fn();
    return { data, error: null };
  } catch (e) {
    // `errorObject` is additive: existing `{ data, error }` destructuring is
    // unchanged, while a caller that needs the structured error — e.g. the
    // legal acceptance UI reading `details.pending` — can reach it here.
    return { data: null, error: apiErrorMessage(e), errorObject: e instanceof ApiClientError ? e : undefined };
  }
}
export type EconomicScenario = {
  name: 'conservative' | 'base' | 'optimistic';
  gmv: string;
  sellerCommission: string;
  buyerCommission: string;
  totalRevenue: string;
  paymentCost: string;
  fxCost: string;
  customsCost: string;
  complianceCost: string;
  operatingCost: string;
  commissionTax: string;
  goodsTaxPassThrough: string;
  netProfit: string;
  marginRate: string;
  breakEvenOrders: number | null;
  ceilingMarginRate: string;
  minViableOrders: number | null;
};

export type MarketEconomics = {
  market: string;
  currencyCode: string;
  evaluatedAt: string;
  basis: 'EVIDENCE' | 'HYPOTHESIS' | 'INSUFFICIENT';
  dataQuality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN';
  scenarios: EconomicScenario[];
  missingInputs: string[];
  assumedInputs: { field: string; note: string }[];
  includesCommissionTax: boolean;
  commissionTaxStatus: string;
  caveats: string[];
  fixedMonthlyCost: string;
  scenarioDefinition: { name: 'conservative' | 'base' | 'optimistic'; aovDelta: string; volumeDelta: string; costDelta: string }[];
  responsible: { registrant: string; filer: string; payer: string; invoiceIssuer: string } | null;
  inputs: Record<string, { value: unknown; quality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'UNKNOWN'; source: string | null; asOf: string | null; note?: string }>;
  sources: string[];
  recommendation: { market: string; recommendation: 'GO' | 'REVIEW' | 'NO-GO'; reasons: string[] };
};
