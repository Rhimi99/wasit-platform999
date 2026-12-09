// أنواع مشتركة للواجهة تعكس عقود الـ API الحقيقية للخادم

export type UserRole = 'CUSTOMER' | 'MERCHANT' | 'SUPPLIER' | 'COMPANY' | 'MARKETER' | 'SUPPORT' | 'RISK' | 'DISPUTE' | 'ADMIN' | 'SUPER_ADMIN';

export const USER_ROLES: UserRole[] = [
  'CUSTOMER', 'MERCHANT', 'SUPPLIER', 'COMPANY', 'MARKETER',
  'SUPPORT', 'RISK', 'DISPUTE', 'ADMIN', 'SUPER_ADMIN',
];

export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  isActive: boolean;
  roles: UserRole[];
}

/** Login either returns a User or, when MFA is enabled, a pending challenge. */
export type LoginResponse =
  | (User & { mfaRequired: false })
  | { mfaRequired: true; challengeToken: string; expiresAt: string; mfaEnrollmentRequired?: boolean };

export interface MfaStatus {
  mfaEnabled: boolean;
  pendingEnrollment: boolean;
}

export interface MfaEnrollment {
  secretBase32: string;
  qrUri: string;
  recoveryCodes: string[];
}

export interface FieldError {
  field: string;
  message: string;
  code: string;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  statusCode?: number;
  fieldErrors?: FieldError[];
  /** Safe, error-specific context (e.g. the legal-acceptance `pending` list). */
  details?: unknown;
  traceId?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiErrorShape;
}

export interface PaginationInfo {
  page: number;
  pageSize: number;
  total: number;
}

export type SellerType = 'MERCHANT' | 'SUPPLIER' | 'COMPANY';

export interface ProductSummary {
  id: string;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  slug: string;
  brand: string | null;
  sku: string;
  basePrice: string;
  currencyCode: string;
  moq: number | null;
  unit: string | null;
  sellerId: string;
  sellerType: SellerType;
  categoryId: string;
  countryId: string | null;
  purchaseIntent: 'B2B' | 'B2C' | null;
  status: string;
  createdAt: string;
  image: string | null;
}

/** The caller's own company, or `null` when the account has none. */
export interface MyCompany {
  id: string;
  legalName: string;
  slug: string;
  countryId: string | null;
  cityId: string | null;
  industry: string | null;
  description: string | null;
  logoUrl: string | null;
  verified: boolean;
  isActive: boolean;
  registrationNumber?: string | null;
  taxId?: string | null;
}

/** RBAC-02 — staff accounts and the role catalogue of the staff desk. */
export type StaffRoleName = 'SUPPORT' | 'RISK' | 'DISPUTE' | 'ADMIN' | 'SUPER_ADMIN';
export type AssignableStaffRole = 'SUPPORT' | 'RISK' | 'DISPUTE' | 'ADMIN';

export interface StaffMember {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  roles: UserRole[];
  isActive: boolean;
  isLocked: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface StaffListResponse {
  items: StaffMember[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StaffRoleEntry {
  role: AssignableStaffRole;
  permissions: string[];
}

export interface StaffRoleCatalog {
  assignable: StaffRoleEntry[];
  allStaffRoles: StaffRoleName[];
  protectedRole: 'SUPER_ADMIN';
}

export interface StaffActivityRow {
  id: string;
  action: string;
  actorId: string | null;
  actorEmail: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: string;
}

/** ENTITY-01 — the caller's own entity profiles, as returned by `/api/entities/me`. */
export type EntityProfileType = 'merchant' | 'supplier' | 'company';

interface EntityProfileBase {
  id: string;
  slug: string;
  countryId: string | null;
  cityId: string | null;
  description: string | null;
  logoUrl: string | null;
  verified: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantProfile extends EntityProfileBase {
  type: 'merchant';
  storeName: string;
}

export interface SupplierProfile extends EntityProfileBase {
  type: 'supplier';
  companyName: string;
}

export interface CompanyProfile extends EntityProfileBase {
  type: 'company';
  legalName: string;
  industry: string | null;
}

export interface MyEntities {
  merchant: MerchantProfile | null;
  supplier: SupplierProfile | null;
  company: CompanyProfile | null;
}

/** How the buyer acts in this order; the server proves it before it is stored. */
export type BuyerType = 'CUSTOMER' | 'MERCHANT' | 'COMPANY';

/** One uploaded product photo, as returned by the media API. */
export interface ProductImageRow {
  id: string;
  productId: string;
  url: string;
  altText: string | null;
  isPrimary: boolean;
  sortOrder: number;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  kind: string;
  status: string;
  title: string;
  productId: string | null;
  campaignId: string | null;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  provider: string;
  language: string;
  previewable: boolean;
  downloadable: boolean;
  createdAt: string;
  updatedAt: string;
  previewUrl: string | null;
  downloadUrl: string | null;
}

export interface ProductDetail extends ProductSummary {
  description: string | null;
  barcode: string | null;
  specifications: Record<string, unknown> | null;
  isPublished: boolean;
  images: Array<{ id: string; url: string; altText: string | null; isPrimary: boolean; sortOrder: number }>;
  variants: Array<{ id: string; name: string; sku: string; price: string; attributes: Record<string, unknown> | null }>;
  category: { id: string; name: string; nameAr: string | null; slug: string } | null;
}

export interface Category {
  id: string;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  slug: string;
  parentId: string | null;
  description: string | null;
  icon: string | null;
  isActive: boolean | null;
  sortOrder: number | null;
}

export interface SupplierSummary {
  id: string;
  companyName: string;
  slug: string;
  verified: boolean | null;
  countryId: string | null;
  logoUrl: string | null;
}

export interface MerchantSummary {
  id: string;
  storeName: string;
  slug: string;
  verified: boolean | null;
  countryId: string | null;
  logoUrl: string | null;
}

export interface CompanySummary {
  id: string;
  legalName: string;
  slug: string;
  verified: boolean | null;
  countryId: string | null;
  logoUrl: string | null;
}

export interface SearchResultGroup {
  type: string;
  count: number;
  items: Array<Record<string, unknown>>;
}

export interface SearchResponse {
  query: string;
  page: number;
  pageSize: number;
  results: SearchResultGroup[];
}

export type AvailabilityBand = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';

export interface ComparisonOffer {
  productId: string;
  productSlug: string;
  name: string;
  currencyCode: string;
  basePrice: string;
  moq: number;
  unit: string;
  availability: AvailabilityBand;
  seller: {
    id: string | null;
    type: SellerType;
    name: string | null;
    slug: string | null;
    verified: boolean;
    countryId: string | null;
    logoUrl: string | null;
  };
  isLowestPrice: boolean;
  priceDeltaFromLowest: string;
}

export interface ComparisonGroup {
  key: string;
  matchedBy: 'BARCODE' | 'NAME';
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  brand: string | null;
  barcode: string | null;
  categoryId: string;
  categoryName: string | null;
  categoryNameAr: string | null;
  currencyCode: string;
  offerCount: number;
  sellerCount: number;
  lowestPrice: string;
  highestPrice: string;
  priceSpread: string;
  offers: ComparisonOffer[];
}

export interface PriceComparisonResponse {
  items: ComparisonGroup[];
  pagination: PaginationInfo;
}

export type LibraryEntityType = 'PRODUCT' | 'SUPPLIER' | 'MERCHANT' | 'COMPANY';

/** schema.org JSON-LD object returned by `/structured-data/:type/:id`. */
export type JsonLd = Record<string, unknown>;

export interface FavoriteRow {
  id: string;
  entityType: LibraryEntityType;
  entityId: string;
  createdAt: string;
  title: string | null;
  slug: string | null;
  subtitle: string | null;
  available: boolean;
}

export interface SavedItemRow {
  id: string;
  itemType: LibraryEntityType;
  itemId: string;
  notes: string | null;
  createdAt: string;
  title: string | null;
  slug: string | null;
  available: boolean;
}

export interface SearchHistoryRow {
  id: string;
  query: string;
  filters: Record<string, unknown> | null;
  resultsCount: string | null;
  createdAt: string;
}

export interface LibraryListResponse<T> {
  items: T[];
  pagination: PaginationInfo;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string | null;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
}

export type OrderStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'DISPUTED';

export type OrderPaymentStatus =
  | 'UNPAID'
  | 'PENDING'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export type OrderRefundStatus =
  | 'NONE'
  | 'REQUESTED'
  | 'PROCESSING'
  | 'APPROVED'
  | 'COMPLETED'
  | 'FAILED'
  | 'REJECTED';

export interface Order {
  id: string;
  orderNumber: string;
  buyerId: string;
  sellerId: string;
  currencyCode: string;
  itemsTotal: string;
  commission: string;
  buyerCommission: string;
  paymentFee: string;
  grandTotal: string;
  status: OrderStatus;
  paymentStatus?: OrderPaymentStatus;
  refundStatus?: OrderRefundStatus;
  createdAt: string;
  items?: OrderItem[];
  seller?: { id: string; name: string | null; type: SellerType };
  viewerRole?: 'SELLER' | 'BUYER' | 'NONE';
}

/**
 * M2.4-T2.4 — the per-seller refund attribution view for one order (admin desk).
 * Every amount is read from the server; nothing here is computed in the UI.
 */
export interface RefundAttributionRefund {
  refundId: string;
  status: OrderRefundStatus;
  amount: string;
  /** True only for a COMPLETED refund — a pending/failed refund is not money back. */
  counted: boolean;
  reason: string | null;
  externalRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RefundAttributionSeller {
  sellerOrderId: string;
  sellerOrderNumber: string;
  sellerId: string;
  sellerType: string;
  status: OrderStatus;
  settlementStatus: string;
  refundableCap: string;
  refundedAmount: string;
  remainingAmount: string;
  sellerCommission: string;
  sellerCommissionReversed: string;
  fullyRefunded: boolean;
  lineItems: Array<{ orderItemId: string; refundedAmount: string }>;
  refunds: RefundAttributionRefund[];
}

export interface RefundAttributionOrderRefund {
  id: string;
  amount: string;
  currencyCode: string;
  status: OrderRefundStatus;
  reason: string | null;
  externalRef: string | null;
  requestedById: string | null;
  processedById: string | null;
  createdAt: string;
  updatedAt: string;
  allocatedTo: string[];
}

export interface OrderRefundAttribution {
  order: {
    id: string;
    orderNumber: string;
    currencyCode: string;
    status: OrderStatus;
    paymentStatus: OrderPaymentStatus;
    refundStatus: OrderRefundStatus;
    grandTotal: string;
    refundedTotal: string;
    remainingTotal: string;
    fullyRefunded: boolean;
  };
  refunds: RefundAttributionOrderRefund[];
  sellers: RefundAttributionSeller[];
  legacy: boolean;
}

// ---- Inventory ----
export interface InventoryItem {
  id: string;
  productId: string;
  productVariantId: string | null;
  merchantId: string;
  quantity: number;
  reservedQuantity: number;
  lowStockThreshold: number;
  availableQuantity: number;
  lowStock: boolean;
  outOfStock: boolean;
  updatedAt: string;
  productName: string;
  productNameAr: string | null;
  productSku: string;
  productStatus: string;
  variantSku: string | null;
  variantName: string | null;
  currencyCode: string;
  basePrice: string;
}

export interface InventoryItemDetail extends InventoryItem {
  product: {
    id: string;
    name: string;
    nameAr: string | null;
    sku: string;
    basePrice: string;
    currencyCode: string;
    status: string;
  } | null;
  variant: { id: string; name: string; sku: string; price: string } | null;
}

export interface InventoryMovement {
  id: string;
  inventoryItemId: string;
  movementType: 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'RETURN' | 'RESERVATION' | 'RELEASE';
  quantityChange: number;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdById: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  transactionNumber: string;
  totalValue: string;
  commission: string;
  buyerCommission?: string;
  paymentFee: string;
  status: string;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  transactionId?: string;
  entryType: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  currencyCode: string;
  payerId?: string | null;
  beneficiaryId?: string | null;
  paymentProvider?: string | null;
  status: string;
  createdAt: string;
}

export interface AdminStats {
  users: number;
  products: number;
  orders: number;
  gmv: number;
  currencyCode: string;
  transactionsInCurrency: number;
  currencyScope: CurrencyScope;
}

export interface AdminAdSummary {
  campaigns: number;
  activeCampaigns: number;
  totalSpent: string;
  totalBudget: string;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  conversionRate: number;
}

export interface AdminCampaignRow extends CampaignSummary {
  advertiserName: string | null;
  ownerEmail: string | null;
}

// ---- Analytics Engine (Phase 16) ----

/**
 * How a money KPI was scoped: which single currency it is in, and which
 * currencies were therefore excluded (never converted — no FX rate is assumed).
 */
export interface CurrencyScope {
  currencyCode: string;
  excludedCurrencies: string[];
  multiCurrency: boolean;
  fxApplied: false;
  note: string;
}

export interface PlatformOverview {
  users: number;
  activeUsers30d: number;
  productOwners: number;
  suppliers: number;
  merchants: number;
  companies: number;
  products: number;
  publishedProducts: number;
  orders: number;
  ordersInCurrency: number;
  paidOrders: number;
  gmv: number;
  commission: number;
  paymentFees: number;
  avgOrderValue: number;
  inventoryItems: number;
  lowStock: number;
  outOfStock: number;
  activeCampaigns: number;
  subscriptionsActive: number;
  aiRequests: number;
  dailyKpiCount: number;
  currencyCode: string;
  currencyScope: CurrencyScope;
}

export interface RetentionSnapshot {
  totalUsers: number;
  usersCreated30d: number;
  activeUsers30d: number;
  activeUsers90d: number;
  retentionRate30d: number;
  newUserRetention: number;
  sessionsLast30d: number;
}

export interface ConversionSnapshot {
  orders: number;
  paidOrders: number;
  orders30d: number;
  paidOrders30d: number;
  conversionRate: number;
  conversionRate30d: number;
  avgOrderValue: number;
  abandonedOrders: number;
  users: number;
  ordersPerUser: number;
  currencyCode: string;
  currencyScope: CurrencyScope;
}

export interface RevenueBreakdown {
  transactionValue: number;
  commission: number;
  paymentFees: number;
  refunds: number;
  settlement: number;
  netRevenue: number;
  currencyCode: string;
  currencyScope: CurrencyScope;
}

export interface DailyKpiRow {
  id: string;
  date: string;
  metricName: string;
  metricValue: number;
  dimensions: Record<string, unknown> | null;
}

export interface DashboardReportRow {
  id: string;
  reportCode: string;
  title: string;
  reportData: Record<string, unknown> | null;
  generatedById: string | null;
  createdAt: string;
}

// B9 unit economics — every field is an aggregate of real orders/marketing cost.
export interface UnitEconomicsAssumptions {
  assumedRetentionMonths: number;
  assumedOrdersPerMonth: number;
}

export interface UnitEconomics {
  currencyCode: string;
  windowDays: number;
  newCustomers: number;
  marketingSpend: string;
  cac: string | null;
  customersWithOrders: number;
  paidOrders: number;
  grossMarginTotal: string;
  grossMarginPerOrder: string;
  arpu: string;
  ltvRealized: string;
  ltvProjected: string;
  ltvCacRatio: string | null;
  assumptions: UnitEconomicsAssumptions;
  contributionMarginPct: string;
  gmv: string;
  basedOn: string[];
}

export interface CohortRow {
  month: string;
  customers: number;
  gmv: string;
  grossMargin: string;
}

export interface MyAnalyticsOverview {
  hasBusinessEntity: boolean;
  sellerName: string | null;
  products: number;
  publishedProducts: number;
  inventoryItems: number;
  lowStock: number;
  outOfStock: number;
  ordersAsSeller: number;
  gmvAsSeller: number;
  commissionAsSeller: number;
  customers: number;
  disputesAsSeller: number;
  avgOrderValue: number;
  campaigns: number;
  activeCampaigns: number;
  currencyCode: string;
  currencyScope: CurrencyScope;
}

export interface CommissionPolicy {
  id: string;
  name: string;
  code: string;
  rate: string;
  isActive: boolean;
  currencyCode?: string;
  description?: string;
}

export type PlanTarget = 'CUSTOMER' | 'MERCHANT' | 'SUPPLIER' | 'COMPANY' | 'GLOBAL';

export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';

export type BillingCycle = 'MONTHLY' | 'YEARLY';

/** Mirrors the backend `SubscriptionPlanView` — the only source of plan prices. */
export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  planTarget: PlanTarget;
  priceMonthly: string;
  priceYearly: string;
  currencyCode: string;
  features: Record<string, unknown> | null;
  limits: Record<string, unknown> | null;
  isActive: boolean;
  isDefault: boolean;
  sortOrder: number;
}

/** Mirrors the backend `MySubscriptionView`. */
export interface MySubscription {
  id: string;
  planId: string;
  planCode: string;
  planName: string;
  planNameAr: string | null;
  planNameFr: string | null;
  status: SubscriptionStatus;
  billingCycle: string;
  autoRenew: boolean;
  startsAt: string | null;
  endsAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Mirrors the backend `InvoiceView` for subscription invoices. */
export interface SubscriptionInvoice {
  id: string;
  subscriptionId: string;
  invoiceNumber: string;
  amount: string;
  currencyCode: string;
  status: string;
  externalRef: string | null;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

/** Mirrors the backend `AdminSubscriptionView` — one row per subscription. */
export interface AdminSubscription {
  id: string;
  userId: string;
  userEmail: string | null;
  userName: string | null;
  planCode: string;
  planName: string;
  status: SubscriptionStatus;
  billingCycle: string;
  autoRenew: boolean;
  startsAt: string | null;
  endsAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

/** Mirrors the backend `AdminInvoiceView` — includes the owning user for the admin desk. */
export interface AdminSubscriptionInvoice {
  id: string;
  subscriptionId: string;
  userId: string | null;
  userEmail: string | null;
  invoiceNumber: string;
  amount: string;
  currencyCode: string;
  status: string;
  externalRef: string | null;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface RolloverResult {
  renewed: number;
  skipped: number;
  renewedIds: string[];
}

export interface ExpireLapsedResult {
  expired: number;
  expiredIds: string[];
}

export interface CollectResult {
  invoiceId: string;
  subscriptionId: string;
  amount: string;
  currencyCode: string;
  paidAt: string;
  subscriptionStatus: string;
  periodEnd: string;
}

// ---------------------------------------------------------------------------
// Admin AI governance — mirrors `modules/admin/ai-routes.ts`. Every field is a
// real column returned by the backend; nothing here is invented client-side.
// ---------------------------------------------------------------------------

export type AgentTaskStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected';

export interface AiAdminBudget {
  id: string;
  userId: string | null;
  roleTarget: string | null;
  period: 'DAILY' | 'MONTHLY';
  maxRequests: number | null;
  maxTokensInput: number | null;
  maxTokensOutput: number | null;
  maxCost: string | null;
  currencyCode: string;
  isActive: boolean;
  updatedAt: string;
}

export interface AiAdminModel {
  id: string;
  key: string;
  displayName: string;
  provider: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputPer1k: string;
  outputPer1k: string;
  currencyCode: string;
  isActive: boolean;
  updatedAt: string;
}

/**
 * AI provider configuration as the admin UI sees it. A key is described, never
 * returned: `keyState` says whether one exists and where it comes from.
 */
export interface AiProviderKeyState {
  present: boolean;
  source: 'DB' | 'ENV' | 'NONE';
  envVar: string | null;
  fingerprint: string | null;
  updatedAt: string | null;
}

export interface AiProviderUsage {
  provider: string;
  windowDays: number;
  models: { key: string; displayName: string; isActive: boolean }[];
  requests: number;
  tokensInput: number;
  tokensOutput: number;
  cost: string;
  agents: { agentKey: string; model: string; tasks: number }[];
}

export interface AiProviderRow {
  key: string;
  displayName: string;
  kind: 'vendor' | 'local' | 'test';
  enabled: boolean;
  activeFromEnv: boolean;
  isDefault: boolean;
  isFallback: boolean;
  model: string;
  baseUrl: string | null;
  requiresKey: boolean;
  keyState: AiProviderKeyState;
  lastTest: { status: string; mode: string | null; testedAt: string | null; detail: unknown };
  updatedAt: string;
  usage?: AiProviderUsage;
}

/** AI-05 consumption desk: every figure comes from recorded request rows. */
export interface AiSpendTotals {
  requests: number;
  succeeded: number;
  failed: number;
  tokensInput: number;
  tokensOutput: number;
  estimatedCost: string;
  vendorCost: string;
  localRequests: number;
  unknownCostRequests: number;
}

export interface AiSpendByAgent {
  agentKey: string;
  providerKey: string;
  vendorModel: string;
  requests: number;
  failed: number;
  tokensInput: number;
  tokensOutput: number;
  estimatedCost: string;
  vendorCost: string;
}

export interface AiSpendByProviderModel {
  providerKey: string;
  vendorModel: string;
  environment: string;
  requests: number;
  failed: number;
  tokensInput: number;
  tokensOutput: number;
  estimatedCost: string;
  vendorCost: string;
}

export interface AiSpendLimitRow {
  id: string;
  scope: 'GLOBAL' | 'PROVIDER' | 'AGENT';
  targetKey: string;
  period: 'DAILY' | 'MONTHLY';
  maxCost: string | null;
  maxRequests: number | null;
  warnRatio: string;
  currencyCode: string;
  isActive: boolean;
  spent: string;
  requests: number;
  state: 'OK' | 'WARNING' | 'BLOCKED';
}

export interface AiSpendAlertRow {
  id: string;
  scope: string;
  targetKey: string;
  period: string;
  level: string;
  spent: string;
  limitAmount: string | null;
  currencyCode: string;
  createdAt: string;
}

export interface AiSpendOverview {
  from: string;
  to: string;
  environment: string;
  totals: AiSpendTotals;
  byAgent: AiSpendByAgent[];
  byProviderModel: AiSpendByProviderModel[];
  limits: AiSpendLimitRow[];
  alerts: AiSpendAlertRow[];
}

export interface AiSpendGuardCap {
  limitId: string;
  maxCost: string;
  currencyCode: string;
  warnRatio: string;
  updatedAt: string;
}

export interface AiSpendGuardProvider {
  key: string;
  displayName: string;
  paid: boolean;
  enabled: boolean;
  isDefault: boolean;
  isFallback: boolean;
  keyPresent: boolean;
  keySource: string;
}

export interface AiSpendGuard {
  environment: string;
  ready: boolean;
  unavailable: boolean;
  missing: Array<'DAILY' | 'MONTHLY'>;
  caps: { daily: AiSpendGuardCap | null; monthly: AiSpendGuardCap | null };
  fix: { method: 'PUT'; path: string };
  providers: AiSpendGuardProvider[];
}

export interface AiSpendLimitList {
  environment: string;
  limits: Omit<AiSpendLimitRow, 'spent' | 'requests' | 'state'>[];
}

export interface AiProviderList {
  environment: string;
  secretStorage: { available: boolean; reason: string };
  liveTestAllowed: boolean;
  items: AiProviderRow[];
}

export interface AiProviderTestResult {
  provider: string;
  mode: 'CONFIG' | 'LIVE';
  status: 'OK' | 'FAILED' | 'CONFIG_ONLY' | 'BLOCKED';
  checks: { id: string; ok: boolean; detail: string }[];
  latencyMs: number | null;
  testedAt: string;
}

/** Aggregated usage for the current monthly window + every configured budget. */
export interface AiAdminUsage {
  window: { start: string; end: string };
  totals: {
    requests: number;
    tokensInput: number;
    tokensOutput: number;
    cost: string;
    distinctUsers: number;
  };
  budgets: AiAdminBudget[];
}

/** Central AI Kill Switch state (A1). `source` is where the state comes from. */
export interface AiExecutionSwitchRow {
  scope: 'GLOBAL' | 'AGENT';
  targetKey: string;
  stopped: boolean;
  reason: string | null;
  actorId: string | null;
  version: number;
  updatedAt: string;
}

export interface AiKillSwitchState {
  enabled: boolean;
  /** The shared database row, the env belt, or nothing readable (fail-closed). */
  source: 'database' | 'env' | 'unavailable';
  failClosed: boolean;
  globalStopped: boolean;
  envStopped: boolean;
  stoppedAgents: string[];
  global: AiExecutionSwitchRow | null;
  agents: AiExecutionSwitchRow[];
  checkedAt: string;
}

/** Result of a fleet switch change (POST /api/admin/ai/execution-switch/*). */
export interface AiSwitchChange {
  scope: 'GLOBAL' | 'AGENT';
  targetKey: string;
  stopped: boolean;
  reason: string | null;
  version: number;
  cancelledQueued: number;
  changed: boolean;
  independentResume: boolean | null;
  state: AiKillSwitchState;
}

export interface AiAdminRequestRow {
  id: string;
  userId: string;
  requestType: string;
  model: string;
  tokensInput: number;
  tokensOutput: number;
  cost: string;
  currencyCode: string;
  status: string;
  latencyMs: number;
  createdAt: string;
}

export interface AgentRegistryRow {
  id?: string;
  key: string;
  name: string;
  description: string | null;
  requiresHumanApproval: boolean;
  isActive: boolean;
  createdAt?: string;
  /** AI-REG-01 — code capability: false = declared in the catalogue, no executor. */
  executable?: boolean;
  category?: string;
  mission?: string | null;
  status?: string;
  isSupervisor?: boolean;
  isCopilot?: boolean;
  permissionsRequired?: string[];
}

/** Composition of the agent layer. The Copilot is counted apart. */
export interface AgentLayerCounts {
  total: number;
  specialised: number;
  supervisor: number;
  executable: number;
  declared: number;
  copilot: number;
}

export interface AgentTaskRow {
  id: string;
  agentKey: string;
  requestedBy: string;
  input: Record<string, unknown>;
  status: AgentTaskStatus;
  result: unknown;
  error: { message?: string } | null;
  requiresApproval: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  cost: string;
  model: string;
  latencyMs: number;
  createdAt: string;
}

/** WASIT-COPILOT-01 — the coordinator's report, as the API returns it. */
export interface CopilotReportStep {
  stepKey: string;
  agentKey: string;
  agentName: string;
  reason: string;
  status: string;
  requiresApproval: boolean;
  approvedBy: string | null;
  taskId: string | null;
  taskStatus: string | null;
  attempts: number;
  outcome: string | null;
  refused: boolean;
  costUsd: string | null;
  error: string | null;
}

export interface CopilotEscalation {
  kind: 'approval' | 'failure' | 'stalled';
  stepKey: string;
  agentKey: string;
  message: string;
}

export interface CopilotReport {
  runId: string;
  goal: string;
  request: string | null;
  status: string;
  requestedBy: string;
  createdAt: string;
  completedAt: string | null;
  plan: {
    source: 'llm' | 'heuristic';
    fallbackReason: string | null;
    promptVersion: string | null;
    injectionSuspected: boolean;
    constraints: string[];
    expectedOutputs: string[];
    model: string | null;
    costUsd: string;
  };
  steps: CopilotReportStep[];
  progress: {
    total: number;
    succeeded: number;
    failed: number;
    skipped: number;
    awaitingApproval: number;
    pending: number;
    running: number;
  };
  outcomes: { completed: string[]; partial: string[]; stalled: string[] };
  escalations: CopilotEscalation[];
  cost: { totalUsd: string; planningUsd: string; executionUsd: string; complete: boolean };
  governance: { approvalsRequired: number; selfApproval: false; dispatchable: boolean };
}

export interface CopilotIntentView {
  goal: string;
  constraints: string[];
  expectedOutputs: string[];
  locale: 'ar' | 'fr' | 'en';
  needsClarification: boolean;
  clarificationQuestion: string | null;
  signals: string[];
}

export interface CopilotRequestView {
  needsClarification: boolean;
  clarificationQuestion: string | null;
  intent: CopilotIntentView;
  report: CopilotReport | null;
}

export interface AgentTaskDecision {
  id: string;
  status: AgentTaskStatus;
}

// ----- A3: AI Company agent metrics ----------------------------------------
export type AgentHealth = 'healthy' | 'degraded' | 'failing' | 'idle' | 'no_data';

export interface AgentMetricsExecution {
  totalRuns: number;
  completed: number;
  failed: number;
  cancelledOrBlocked: number;
  pending: number;
  running: number;
  successRate: number | null;
}

export interface AgentMetricsPerformance {
  avgDurationMs: number | null;
  medianDurationMs: number | null;
  p95DurationMs: number | null;
  slowRuns: number;
  measuredRuns: number;
  retriedSteps: number;
  failedSteps: number;
  recoveredRuns: number;
}

export interface AgentMetricsCost {
  available: boolean;
  actualProviderCostUsd: string;
  currencyCode: string;
  tokensInput: number;
  tokensOutput: number;
  requests: number;
  byModel: { model: string; provider: string | null; requests: number; costUsd: string }[];
}

export interface AgentMetricsOutcomes {
  tasksWithStoredResult: number;
  businessOutcomesAchieved: number;
  note: string;
}

export interface AgentMetricsRow {
  agentKey: string;
  name: string;
  requiresHumanApproval: boolean;
  active: boolean;
  execution: AgentMetricsExecution;
  performance: AgentMetricsPerformance;
  cost: AgentMetricsCost;
  outcomes: AgentMetricsOutcomes;
  lastActivityAt: string | null;
  health: AgentHealth;
  healthReason: string;
}

export interface CompanyMetrics {
  generatedAt: string;
  window: { since: string | null; until: string };
  overall: {
    execution: AgentMetricsExecution;
    performance: AgentMetricsPerformance;
    cost: AgentMetricsCost;
    outcomes: AgentMetricsOutcomes;
  };
  agents: AgentMetricsRow[];
  attention: { agentKey: string; name: string; health: AgentHealth; reason: string }[];
  dataFreshness: { latestActivityAt: string | null; latestMetricAt: string | null };
  notes: string[];
}


export interface Country {
  id: string;
  isocode: string;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  isActive: boolean;
  flag: string | null;
  phoneCode: string | null;
}

export interface Currency {
  id: string;
  code: string;
  symbol: string;
  decimalPlaces: number;
  isActive: boolean;
}

export interface Language {
  id: string;
  code: string;
  name: string;
  direction: 'rtl' | 'ltr';
  isActive: boolean;
}

// ---- Messaging ----
export interface ThreadParticipant {
  userId: string;
  displayName: string | null;
  email: string;
  roles: string[];
  joinedAt: string;
  lastReadAt: string | null;
}

export interface ThreadMessage {
  id: string;
  senderId: string;
  body: string;
  messageType: string;
  status: 'SENT' | 'DELIVERED' | 'READ';
  readAt: string | null;
  createdAt: string;
  isDeleted: boolean;
}

export interface ThreadSummary {
  id: string;
  subject: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
  participantCount: number;
  unreadCount: number;
  participants: Array<{ userId: string; displayName: string | null; email: string }>;
  lastMessage: {
    id: string;
    body: string;
    senderId: string;
    senderName: string;
    status: string;
    createdAt: string;
  } | null;
}

export interface ThreadDetail {
  id: string;
  subject: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
  participants: ThreadParticipant[];
  messages: ThreadMessage[];
}

export interface MessagingSearchResponse {
  threads: ThreadSummary[];
  messages: Array<{
    id: string;
    threadId: string;
    senderId: string;
    body: string;
    createdAt: string;
    status: string;
  }>;
}

// ---- Notifications ----
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS';

export type NotificationCategory =
  | 'MESSAGE'
  | 'ORDER'
  | 'PAYMENT'
  | 'REFUND'
  | 'DISPUTE'
  | 'INVENTORY'
  | 'VERIFICATION'
  | 'RISK'
  | 'AI'
  | 'PAYOUT';

export interface NotificationPreferenceRow {
  channel: NotificationChannel;
  category: NotificationCategory;
  enabled: boolean;
  /** False when this is the default and the user has not chosen anything yet. */
  explicit: boolean;
  updatedAt: string | null;
}

export interface NotificationPreferenceMatrix {
  channels: NotificationChannel[];
  categories: NotificationCategory[];
  rows: NotificationPreferenceRow[];
  mandatoryCategories: NotificationCategory[];
}

export interface NotificationPreferenceInput {
  channel: NotificationChannel;
  category: NotificationCategory;
  enabled: boolean;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  page: number;
  pageSize: number;
  total: number;
  unreadCount: number;
}

// ---- Phase 9: Verification + Trust + Risk + Disputes ----

export type VerificationLevel = 'NONE' | 'BASIC' | 'VERIFIED' | 'BUSINESS_VERIFIED' | 'INTERNATIONAL_VERIFIED';

export interface VerificationRequestRow {
  id: string;
  targetLevel: Exclude<VerificationLevel, 'NONE'>;
  status: string;
  documentType: string | null;
  documentRef: string | null;
  isBusiness: boolean;
  businessId: string | null;
  reviewNotes: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface VerificationStatusOverview {
  currentLevel: VerificationLevel;
  emailVerified: boolean;
  phoneVerified: boolean;
  activeRequest: VerificationRequestRow | null;
  recentRequests: VerificationRequestRow[];
  nextStep: string | null;
}

export interface VerificationPolicy {
  id: string;
  code: string;
  name: string;
  description: string | null;
  rules: Record<string, unknown>;
  isActive: boolean;
}

export interface TrustScoreRow {
  id: string;
  userId: string;
  score: number;
  level: string;
  factors: Record<string, unknown>;
  summary: string | null;
  effectiveAt: string;
}

export interface TrustOverview {
  latest: TrustScoreRow | null;
  explanation: string | null;
  historyCount: number;
}

export interface DisputeSummary {
  id: string;
  disputeNumber: string;
  orderId: string;
  openedById: string;
  openedByEmail: string | null;
  reasonCode: string;
  description: string;
  status: string;
  decision: string;
  decisionNote: string | null;
  assignedToId: string | null;
  assignedToEmail: string | null;
  appealAllowed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeEventRow {
  id: string;
  disputeId: string;
  actorId: string | null;
  eventType: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface DisputeMessageRow {
  id: string;
  senderId: string;
  senderEmail: string | null;
  body: string;
  isEvidence: boolean;
  createdAt: string;
}

export interface DisputeEvidenceRow {
  id: string;
  uploadedById: string;
  fileRef: string;
  description: string | null;
  contentType: string | null;
  createdAt: string;
}

export interface DisputeDetail extends DisputeSummary {
  countryId: string | null;
  countryCode: string | null;
  policySource: 'COUNTRY' | 'GLOBAL';
  deadlines: {
    openWindowClosesAt: string | null;
    responseDeadline: string | null;
    evidenceDeadline: string | null;
    decisionDeadline: string | null;
    autoEscalateAt: string | null;
  };
  deadlineStatus: {
    responseOpen: boolean;
    evidenceOpen: boolean;
    decisionOverdue: boolean;
    needsEscalation: boolean;
    daysToEvidence: number | null;
    daysToDecision: number | null;
  };
  events: DisputeEventRow[];
  messages: DisputeMessageRow[];
  evidence: DisputeEvidenceRow[];
  appeals: DisputeAppealRow[];
}

/** AI-03 — the automatic dispute-assistant state for one case (admin only). */
export interface DisputeAssistantSummary {
  disputeNumber: string | null;
  status: string | null;
  recommendation: { action: string; confidence: number; rationale: string } | null;
  gaps: string[];
  evidenceCount: number | null;
  messages: number | null;
  deadlines: Record<string, unknown> | null;
}

export interface DisputeAssistantTask {
  id: string;
  status: string;
  requestedBy: string;
  reviewerEmail: string | null;
  createdAt: string;
  completedAt: string | null;
  requiresApproval: boolean;
  summary: DisputeAssistantSummary | null;
  error: string | null;
}

export interface DisputeAssistantView {
  disputeId: string;
  state:
    | 'CLOSED_CASE'
    | 'PENDING_NO_REVIEWER'
    | 'PENDING_REVIEWER_NOT_QUALIFIED'
    | 'PENDING_TASK'
    | 'TASK_CREATED'
    | 'TASK_EXISTS'
    | 'TASK_FAILED';
  reason: string | null;
  assignmentCycle: string | null;
  reviewer: { id: string; email: string | null; qualified: boolean; qualificationReason: string | null } | null;
  task: DisputeAssistantTask | null;
  supersededTaskCount: number;
}

/** Public legal document as disclosed by GET /api/public/legal/documents (no session). */
export interface PublicLegalDocument {
  code: string;
  audience: string;
  title: { ar: string; en: string };
  summary: { ar: string; en: string };
  version: string;
  effectiveDate: string | null;
  acceptanceRequired: boolean;
}

/** One legal document currently in force and open for acceptance. */
export interface LegalDocumentInForce {
  code: string;
  title: { ar: string; en: string };
  version: string;
  effectiveDate: string | null;
}

/** A legal document this user must (re-)accept, from the code catalogue. */
export interface PendingLegalAcceptance {
  code: string;
  title: { ar: string; en: string };
  version: string;
}

/** The caller's own legal state (session-scoped; no other user's data). */
export interface LegalAcceptanceState {
  acceptedVersions: Record<string, string>;
  pendingAcceptances: PendingLegalAcceptance[];
  inForce: LegalDocumentInForce[];
}

/** One entry of the caller's own legal-acceptance history. */
export interface LegalAcceptanceHistoryEntry {
  documentCode: string;
  version: string;
  acceptedAt: string | null;
  locale: string | null;
}

/** Public, client-safe refund/dispute policy summary (no session required). */
export interface PublicRefundPolicy {
  countryCode: string | null;
  source: 'COUNTRY' | 'GLOBAL';
  version: number | null;
  windows: {
    openWindowDays: number | null;
    responseWindowDays: number | null;
    evidenceDeadlineDays: number | null;
    decisionDeadlineDays: number | null;
    appealWindowDays: number | null;
    maxAppeals: number | null;
  };
  refundsBuyerOnBuyerFavourableDecision: boolean;
  operationalSummaryOnly: true;
}

export interface AdminDisputePolicy {
  id: string;
  name: string;
  description: string | null;
  rules: Record<string, unknown>;
  countryId: string | null;
  countryCode: string | null;
  version: number;
  isActive: boolean;
  updatedAt: string;
}

/** PR-02 slice 1 — Entities Desk (merchants / suppliers / companies). */
export type AdminEntityType = 'merchant' | 'supplier' | 'company';

export interface AdminEntitySummary {
  type: AdminEntityType;
  total: number;
  active: number;
  inactive: number;
  verified: number;
  unverified: number;
  newLast30Days: number;
}

export interface AdminEntityRow {
  type: AdminEntityType;
  id: string;
  name: string;
  slug: string;
  verified: boolean;
  isActive: boolean;
  createdAt: string;
  ownerEmail: string | null;
  ownerActive: boolean | null;
  countryCode: string | null;
  productCount: number;
  orderCount: number;
  gmv: string;
}

export interface AdminEntityList {
  items: AdminEntityRow[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminEntityDetail {
  type: AdminEntityType;
  entity: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    verified: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    countryCode: string | null;
    countryName: string | null;
    registrationNumber: string | null;
    taxId: string | null;
    industry: string | null;
  };
  owner: { id: string; email: string; isActive: boolean; createdAt: string } | null;
  metrics: {
    products: number;
    publishedProducts: number;
    orders: number;
    gmv: string;
    openDisputes: number;
    openDisputeValue: string;
  };
  trust: { score: number; level: string } | null;
  verification: { status: string; targetLevel: string; submittedAt: string } | null;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    grandTotal: string;
    currencyCode: string;
    createdAt: string;
  }>;
}

/** PR-02 slice 2 — Categories Desk (read-only). */
export interface AdminCategorySummary {
  total: number;
  active: number;
  inactive: number;
  roots: number;
  children: number;
  maxDepth: number;
  withProducts: number;
  empty: number;
  totalProducts: number;
  publishedProducts: number;
  newLast30Days: number;
}

export interface AdminCategoryRow {
  id: string;
  name: string;
  nameAr: string | null;
  nameFr: string | null;
  slug: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  parentId: string | null;
  parentName: string | null;
  depth: number;
  path: string;
  childrenCount: number;
  productCount: number;
  publishedProductCount: number;
  subtreeProductCount: number;
}

export interface AdminCategoryList {
  items: AdminCategoryRow[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminCategoryDetail {
  category: {
    id: string;
    name: string;
    nameAr: string | null;
    nameFr: string | null;
    slug: string;
    description: string | null;
    icon: string | null;
    isActive: boolean;
    sortOrder: number;
    parentId: string | null;
    parentName: string | null;
    depth: number;
    path: string;
    createdAt: string;
    updatedAt: string;
  };
  ancestors: Array<{ id: string; name: string; depth: number }>;
  children: Array<{
    id: string;
    name: string;
    isActive: boolean;
    sortOrder: number;
    productCount: number;
    childrenCount: number;
  }>;
  metrics: {
    directProducts: number;
    publishedProducts: number;
    draftProducts: number;
    subtreeProducts: number;
    subtreePublishedProducts: number;
    children: number;
    descendants: number;
  };
  recentProducts: Array<{
    id: string;
    name: string;
    status: string;
    isPublished: boolean;
    basePrice: string;
    currencyCode: string;
    sellerType: string;
    createdAt: string;
  }>;
}

export interface AdminRetentionPolicy {
  id: string;
  name: string;
  description: string | null;
  rules: Record<string, unknown>;
  countryId: string | null;
  countryCode: string | null;
  version: number;
  isActive: boolean;
  updatedAt: string;
}

export interface CountryPolicyGap {
  id: string;
  countryId: string;
  countryCode: string | null;
  status: 'DECISION_REQUIRED' | 'RESOLVED';
  reason: string | null;
  detectedAt: string;
}

export interface DisputeAppealRow {
  id: string;
  disputeId: string;
  appealedById: string;
  appealedByEmail: string | null;
  reason: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  decidedBy: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface RiskProfileRow {
  userId: string;
  email: string | null;
  currentScore: number;
  level: string;
  lastEvaluatedAt: string;
  flags: Record<string, unknown>;
}

export interface RiskEventRow {
  id: string;
  userId: string;
  eventType: string;
  severity: string;
  riskScore: number;
  reasonCode: string;
  recommendedAction: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

// ---- Ads ----
export interface CampaignSummary {
  id: string;
  advertiserId: string;
  advertiserType: 'MERCHANT' | 'SUPPLIER' | 'COMPANY';
  title: string;
  objective: string;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  budget: string;
  spent: string;
  currencyCode: string;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdCreativeRow {
  id: string;
  campaignId: string;
  type: string;
  title: string;
  body: string | null;
  mediaUrl: string | null;
  targetUrl: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CampaignDetail extends CampaignSummary {
  creatives: AdCreativeRow[];
}

export interface CampaignStats {
  campaignId: string;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  cpc: string;
  spent: string;
  budget: string;
}

export interface CampaignListResponse {
  items: CampaignSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ServedAdRow {
  campaignId: string;
  creativeId: string;
  title: string;
  body: string | null;
  mediaUrl: string | null;
  targetUrl: string | null;
  objective: string;
  advertiserType: string;
}

// ---- Admin observability (server enforces ADMIN_SYSTEM) ----

export interface ObservabilityMetricSeries {
  labels: Record<string, string>;
  count: number;
  sum: number;
  quantiles: Record<string, number>;
}

export interface ObservabilityMetricsSnapshot {
  counters: Record<string, Array<{ labels: Record<string, string>; value: number }>>;
  gauges: Record<string, Array<{ labels: Record<string, string>; value: number }>>;
  histograms: Record<string, ObservabilityMetricSeries[]>;
}

export interface ObservabilityFiringAlert {
  rule: string;
  firedAt: string | null;
}

export interface ObservabilityDashboard {
  metrics: ObservabilityMetricsSnapshot;
  alerts: {
    firing: ObservabilityFiringAlert[];
    lastEvaluatedAt: string | null;
    notifier: { notifier: string; available: boolean };
  };
  db: 'configured' | 'missing';
}

export interface ObservabilityLogRecord {
  time: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  msg: string;
  traceId?: string;
}

export interface AlertEventRow {
  id: string;
  rule: string;
  severity: string;
  status: 'FIRING' | 'RESOLVED' | 'CLOSED';
  summary: string;
  details: Record<string, unknown> | null;
  notifiedChannel: string | null;
  notifiedResult: string | null;
  startedAt: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AlertEvaluationResult {
  evaluated: number;
  fired: string[];
  resolved: string[];
}

/**
 * One supervisor escalation case as the GM sees it. Cases live in
 * `alert_events` with a `supervisor.` rule prefix and have their own lifecycle
 * (OPEN → ACKNOWLEDGED → RESOLVED), separate from platform alert rules.
 */
export interface EscalationRow {
  id: string;
  code: string;
  severity: 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  title: string;
  recommendation: string;
  recommendationKey: string;
  agentKey: string | null;
  taskId: string | null;
  runId: string | null;
  evidence: Record<string, unknown>;
  occurrences: number;
  createdAt: string;
  updatedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: { id: string; name: string } | null;
  resolvedAt: string | null;
  resolvedBy: { id: string; name: string } | null;
  resolutionNote: string | null;
}

export interface EscalationListResponse {
  items: EscalationRow[];
  total: number;
  lastScanAt: string | null;
}

export interface EscalationScanResult {
  skipped: boolean;
  findings: number;
  opened: number;
  escalated: number;
}

/**
 * OBS-OPS-01 operational snapshot — one read answering "is the platform
 * healthy, are the agents working, what needs a decision".
 *
 * Numbers that cannot be trusted arrive as null with a reason in
 * `unavailable[]`; the UI must show the reason instead of a zero.
 */
export interface OperationsSnapshot {
  generatedAt: string;
  window: { from: string; to: string };
  /** Actions the caller may take; independent of the right to read the desk. */
  capabilities: { aiEscalations: boolean };
  platform: {
    db: { status: 'up' | 'down'; latencyMs: number | null; error: string | null };
    http: {
      requests: number;
      errors: number;
      errorRatio: number | null;
      p95Seconds: number | null;
      slowestRoute: string | null;
      topErrorRoutes: Array<{ route: string; method: string; errors: number }>;
    };
    rateLimitRejections: number;
    backup: {
      configured: boolean;
      heartbeat: string;
      lastSuccessAt: string | null;
      ageHours: number | null;
      maxAgeHours: number;
    };
    killSwitch: { enabled: boolean; source: 'database' | 'env' | 'unavailable' };
  };
  scheduler: {
    running: boolean;
    startedAt: string | null;
    jobs: Array<{
      name: string;
      lastRunAt: string | null;
      lastDurationMs: number | null;
      lastOutcome: 'ok' | 'failed' | 'skipped' | 'never';
      consecutiveFailures: number;
      totalRuns: number;
      totalFailures: number;
      lastError: string | null;
    }>;
    alertsLastEvaluatedAt: string | null;
    escalationsLastScanAt: string | null;
    supervisorLastCycleAt: string | null;
  };
  agents: {
    catalogue: {
      total: number;
      executable: number;
      declaredOnly: number;
      copilot: boolean;
      registryStatus: { ACTIVE: number; PAUSED: number; DISABLED: number; total: number };
    };
    tasks: {
      byStatus: Record<string, number>;
      last24h: Record<string, number>;
      stalled: { count: number; oldestAgeMinutes: number | null; thresholdMinutes: number };
      pendingApprovals: number;
    };
    runs: {
      active: number;
      stuck: number;
      failedSteps: number;
      awaitingRetrySteps: number;
      contained: number;
      budgetExceeded: number;
      lastCycleAt: string | null;
    };
    escalations: { open: number; lastScanAt: string | null };
    performance24h: {
      attempts: number;
      succeeded: number;
      failed: number;
      successRate: number | null;
      scopeFailures: number;
      worstAgents: Array<{ agentKey: string; attempts: number; failed: number; successRate: number | null }>;
    };
    cost24h: {
      status: 'available' | 'unavailable';
      reason: string | null;
      byCurrency: Array<{ currencyCode: string; cost: string; requests: number }>;
      metricCoveragePercent: number | null;
    };
  };
  alerts: {
    firing: ObservabilityFiringAlert[];
    lastEvaluatedAt: string | null;
    notifier: { notifier: string; available: boolean };
    firingCount: number;
    acknowledgedFiring: number;
  };
  notifications: {
    byStatus: Record<string, number>;
    recentFailures: Array<{
      id: string;
      eventType: string;
      channel: string;
      attempts: number;
      lastError: string | null;
      createdAt: string;
    }>;
    failedLast24h: number;
  };
  recentEvents: Array<{
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
    metadata: unknown;
  }>;
  unavailable: string[];
}

/**
 * One terminal (FAILED / DEAD_LETTERED) provider webhook event, as surfaced to
 * an operator. Deliberately carries no raw `payload`/signature — only what an
 * operator needs to identify the stuck event and decide to replay it.
 */
export interface WebhookFailureRow {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  status: 'FAILED' | 'DEAD_LETTERED';
  attempts: number;
  /** OBS-01 — why the last attempt failed (TRANSIENT/PERMANENT/CONFLICT/CAPABILITY/STALE). */
  failureClass: string | null;
  /** OBS-01 — earliest moment a provider re-delivery may retry the event. */
  nextAttemptAt: string | null;
  firstFailedAt: string | null;
  /** OBS-01 — how many operator replays this event has consumed. */
  replayCount: number;
  lastError: string | null;
  deadLetteredAt: string | null;
  createdAt: string;
}

export interface WebhookFailuresResponse {
  items: WebhookFailureRow[];
  meta: { total: number; limit: number; offset: number };
}

// ---- Admin privacy / data-deletion desk (server enforces ADMIN/SUPER_ADMIN) ----

export type DeletionStage =
  | 'REQUESTED'
  | 'DEACTIVATED'
  | 'RETENTION'
  | 'REVIEW'
  | 'ELIGIBLE'
  | 'ANONYMIZED'
  | 'DELETED'
  | 'REJECTED';

/** Retention rules captured on the request at creation time (policy snapshot). */
export interface DeletionRetentionPolicy {
  defaultRetentionDays: number;
  legalHoldFinanciallyRequired: boolean;
  preserves: string[];
  policySource?: string;
  policyId?: string | null;
  policyVersion?: number;
  countryCode?: string | null;
}

export interface RetentionSweepResult {
  retained: number;
  eligible: number;
  requestIds: string[];
}

export interface DeletionRequestRow {
  requestId: string;
  userId: string;
  userEmail: string | null;
  userName: string | null;
  accountActive: boolean | null;
  stage: DeletionStage;
  reason: string | null;
  requestedBy: string;
  retentionUntil: string | null;
  retentionPolicy: DeletionRetentionPolicy | null;
  createdAt: string;
}

/** Role-scoped directory surfaces (merchant/supplier/company dashboards). */
export type DirectoryEntityType = 'MERCHANT' | 'SUPPLIER' | 'COMPANY';

export interface OwnedEntity {
  id: string;
  type: DirectoryEntityType;
  name: string;
  verified: boolean;
}

export interface BuyerRelation {
  userId: string;
  name: string;
  email: string | null;
  buyerType: string;
  orderCount: number;
  firstOrderAt: string;
  lastOrderAt: string;
}

export interface PartnerRelation {
  sellerId: string;
  sellerType: string;
  name: string;
  orderCount: number;
  firstOrderAt: string;
  lastOrderAt: string;
}

export interface DirectorySupplierRow {
  id: string;
  companyName: string;
  verified: boolean;
  countryId: string | null;
  cityId: string | null;
  logoUrl: string | null;
  description: string | null;
  /** Returned only when the caller may see supplier contact PII. */
  contactEmail?: string | null;
  contactPhone?: string | null;
}

export interface DirectoryMerchantRow {
  id: string;
  storeName: string;
  verified: boolean;
  countryId: string | null;
  cityId: string | null;
  logoUrl: string | null;
  description: string | null;
}

export interface DirectoryListResponse<T> {
  items: T[];
  pagination: PaginationInfo;
}

// ---- PS-01: Admin Finance Desk (settlement / payout / reconciliation / receipts) ----

/** A payout rail as described by `GET /api/admin/finance/payout-providers`. */
export interface PayoutProviderInfo {
  id: string;
  functional: boolean;
  available: boolean;
  demo: boolean;
  transferReference: boolean;
}

export interface PayoutProvidersResponse {
  active: string;
  providers: PayoutProviderInfo[];
}

export type PayoutStatus = 'CREATED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'HELD';

export interface PayoutRecord {
  id: string;
  orderId: string;
  transactionId: string;
  sellerOrderId?: string | null;
  sellerId: string;
  amount: string;
  currencyCode: string;
  providerId: string;
  status: PayoutStatus;
  payoutRef: string | null;
  providerRef: string | null;
  failureReason: string | null;
}

export interface SettlementResult {
  applied: boolean;
  duplicate: boolean;
  settlementEntryId: string | null;
}

/** M2.3 — why a seller suborder could not be settled. */
export type SuborderSettlementReason =
  | 'SUBORDER_NOT_FOUND'
  | 'SUBORDER_NOT_DELIVERED'
  | 'ALREADY_SETTLED'
  | 'PARENT_TRANSACTION_NOT_SETTLED'
  | 'PARENT_ORDER_NOT_PAID'
  | 'REFUND_PRESENT'
  | 'DISPUTE_OPEN';

/** M2.3 — the outcome of re-processing one seller suborder's settlement. */
export interface SuborderSettlementResult {
  sellerOrderId: string;
  settled: boolean;
  duplicate: boolean;
  reason?: SuborderSettlementReason;
}

export interface PayoutDispatchResult {
  payout: PayoutRecord;
  providerRef: string;
}

export interface PayoutSyncResult {
  payout: PayoutRecord;
  providerStatus: string;
}

export type ReconciliationStatus = 'MATCHED' | 'MISMATCH';

export interface ReconciliationDecision {
  reference: string;
  status: ReconciliationStatus;
  mismatches: string[];
  provider: { reference: string } | null;
  bank: { reference: string } | null;
  ledger: { reference: string } | null;
}

export interface ReconciliationReport {
  currencyCode: string;
  decisions: ReconciliationDecision[];
  matched: number;
  mismatched: number;
}

export interface ReconciliationImportResult {
  importId: string;
  duplicate: boolean;
  insertedLines: number;
  report: ReconciliationReport;
}

export type ReceiptSource = 'BANK_STATEMENT' | 'ACQUIRER' | 'PROVIDER';

export interface ReceiptResult {
  id: string;
  status: 'RECEIVED';
  reference: string;
  amount: string;
  currencyCode: string;
  source: ReceiptSource;
  duplicate: boolean;
}

/** PS-02 — read-only view of an order's manual-payment eligibility. */
export interface ManualPaymentView {
  order: {
    id: string;
    orderNumber: string;
    paymentStatus: string;
    settlementStatus: string;
    grandTotal: string;
    currencyCode: string;
  };
  intent: { id: string; provider: string; status: string; externalRef: string | null } | null;
  payment: { id: string; provider: string; status: string } | null;
  demoMode: boolean;
  eligible: boolean;
}

/** PS-02 — the result of recording a manual (offline-desk) payment completion. */
export interface ManualCompletionResult {
  orderId: string;
  intentId: string;
  externalRef: string;
  paymentReference: string;
  amount: string;
  currencyCode: string;
  alreadyPaid: boolean;
}

// ---- CART-01 — server-priced basket (POST /api/orders/quote) ----
export interface QuoteIssue {
  productId: string;
  code: 'PRODUCT_NOT_FOUND' | 'PRODUCT_UNAVAILABLE' | 'MOQ_VIOLATION' | 'INSUFFICIENT_STOCK' | 'CURRENCY_MISMATCH';
  message: string;
  available?: number;
  moq?: number;
}

export interface QuoteLine {
  productId: string;
  name: string;
  sku: string;
  image: string | null;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  moq: number;
  available: number;
}

export interface QuoteSeller {
  sellerId: string;
  sellerType: string;
  itemsTotal: string;
  commission: string;
  commissionSeller: string;
  commissionBuyer: string;
  lines: QuoteLine[];
}

export interface QuoteResult {
  currencyCode: string | null;
  itemsTotal: string;
  commission: string;
  commissionSeller: string;
  commissionBuyer: string;
  paymentFee: string;
  grandTotal: string;
  sellerCount: number;
  sellers: QuoteSeller[];
  issues: QuoteIssue[];
}

// ---------------------------------------------------------------------------
// B2B-01 — requests for quotation (RFQ), offers and negotiation.
// Mirrors the server projections in `modules/rfq/views.ts`: no user ids, no
// contact data, no payment fields — because the server never sends them.
// ---------------------------------------------------------------------------

export type RfqStatus = 'DRAFT' | 'OPEN' | 'AWARDED' | 'CANCELLED' | 'EXPIRED' | 'CLOSED';
export type RfqRecipientStatus = 'INVITED' | 'VIEWED' | 'QUOTED' | 'DECLINED' | 'WITHDRAWN';
export type RfqQuoteStatus = 'SUBMITTED' | 'SUPERSEDED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';

export interface RfqItem {
  id: string;
  productId: string | null;
  freeTextName: string | null;
  productName: string | null;
  quantity: string;
  unit: string | null;
  targetPrice: string | null;
  position: number;
}

export interface RfqCompanyCard {
  id: string;
  legalName: string;
  slug: string;
  verified: boolean;
}

export interface RfqRecipient {
  sellerId: string;
  sellerType: 'SUPPLIER' | 'MERCHANT' | 'COMPANY';
  sellerName: string;
  status: RfqRecipientStatus;
  invitedAt: string;
  viewedAt: string | null;
  respondedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
}

export interface RfqQuoteLine {
  rfqItemId: string;
  unitPrice: string;
  quantity: string;
  lineTotal: string;
}

export interface RfqQuote {
  id: string;
  sellerId: string;
  sellerType: 'SUPPLIER' | 'MERCHANT' | 'COMPANY';
  revision: number;
  status: RfqQuoteStatus;
  currencyCode: string;
  itemsTotal: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  notes: string | null;
  validUntil: string;
  submittedAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
  expiredAt: string | null;
  lines: RfqQuoteLine[];
}

export interface RfqTimelineEntry {
  id: string;
  eventType: string;
  actorType: 'USER' | 'SYSTEM';
  quoteId: string | null;
  quoteRevision: number | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface BuyerRfq {
  id: string;
  rfqNumber: string;
  title: string;
  description: string | null;
  currencyCode: string;
  status: RfqStatus;
  neededBy: string | null;
  expiresAt: string | null;
  sentAt: string | null;
  awardedAt: string | null;
  awardedQuoteId: string | null;
  orderId: string | null;
  cancelledAt: string | null;
  createdAt: string;
  company: RfqCompanyCard;
  items: RfqItem[];
  recipients: RfqRecipient[];
  quoteCount: number;
}

export interface SellerRfq {
  id: string;
  rfqNumber: string;
  title: string;
  description: string | null;
  currencyCode: string;
  status: RfqStatus;
  neededBy: string | null;
  expiresAt: string | null;
  sentAt: string | null;
  createdAt: string;
  buyer: RfqCompanyCard;
  items: RfqItem[];
  myInvitation: {
    sellerId: string;
    status: RfqRecipientStatus;
    invitedAt: string;
    viewedAt: string | null;
    respondedAt: string | null;
    declinedAt: string | null;
    declineReason: string | null;
  };
}

export interface RfqAcceptedOrder {
  rfqId: string;
  rfqNumber: string;
  status: 'AWARDED';
  quoteId: string;
  revision: number;
  sellerId: string;
  sellerName: string;
  order: {
    orderId: string;
    orderNumber: string;
    itemsTotal: string;
    commission: string;
    commissionSeller: string;
    commissionBuyer: string;
    commissionRate: string;
    commissionSellerRate: string;
    commissionBuyerRate: string;
    policyId: string | null;
    paymentFee: string;
    paymentFeePolicyId: string | null;
    grandTotal: string;
    currencyCode: string;
    transactionId: string;
    sellerOrderIds: string[];
    sellerCount: number;
    replayed?: boolean;
  };
  /** True when the award had already been made and this is the same answer. */
  replayed: boolean;
  rejectedQuoteIds: string[];
}

export type RfqComparisonReason =
  | 'SUPERSEDED'
  | 'EXPIRED'
  | 'WITHDRAWN'
  | 'REJECTED'
  | 'ACCEPTED'
  | 'CURRENCY_MISMATCH'
  | 'RFQ_NOT_OPEN';

export interface RfqComparisonLine {
  rfqItemId: string;
  itemName: string | null;
  requestedQuantity: string;
  quotedQuantity: string;
  unit: string | null;
  unitPrice: string;
  lineTotal: string;
  targetPrice: string | null;
  targetDelta: string | null;
}

export interface RfqComparisonRow {
  quoteId: string;
  sellerId: string;
  sellerName: string;
  sellerType: string;
  revision: number;
  status: RfqQuoteStatus;
  currencyCode: string;
  itemsTotal: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  notes: string | null;
  validUntil: string;
  submittedAt: string;
  comparable: boolean;
  priceRank: number | null;
  lines: RfqComparisonLine[];
}

export interface RfqComparisonExcluded {
  quoteId: string;
  sellerId: string;
  sellerName: string;
  revision: number;
  status: RfqQuoteStatus;
  reason: RfqComparisonReason;
}

export interface RfqComparison {
  rfq: {
    id: string;
    rfqNumber: string;
    title: string;
    currencyCode: string;
    status: RfqStatus;
    neededBy: string | null;
    expiresAt: string | null;
    acceptsQuotes: boolean;
  };
  scope: 'ALL' | 'OWN';
  items: RfqItem[];
  rows: RfqComparisonRow[];
  excluded: RfqComparisonExcluded[];
  summary: {
    comparableQuotes: number;
    lowestTotal: string | null;
    highestTotal: string | null;
    averageTotal: string | null;
    bestPriceQuoteId: string | null;
    fastestLeadTimeDays: number | null;
    fastestLeadTimeQuoteId: string | null;
    currencyMixed: boolean;
    perItem: Array<{
      rfqItemId: string;
      itemName: string | null;
      requestedQuantity: string;
      lowestUnitPrice: string | null;
      lowestQuoteId: string | null;
      highestUnitPrice: string | null;
      averageUnitPrice: string | null;
    }>;
  };
  generatedAt: string;
}

export type RfqView = BuyerRfq | SellerRfq;

export interface CreateRfqPayload {
  title: string;
  description?: string | null;
  currencyCode: string;
  neededBy?: string | null;
  items: Array<{
    productId?: string | null;
    freeTextName?: string | null;
    quantity: string;
    unit?: string | null;
    targetPrice?: string | null;
  }>;
}

export interface SubmitRfqQuotePayload {
  currencyCode: string;
  leadTimeDays?: number | null;
  paymentTerms?: string | null;
  notes?: string | null;
  lines: Array<{ rfqItemId: string; unitPrice: string; quantity: string }>;
}

// ---- GM command center (WASIT-GM-DASHBOARD-01) -----------------------------
// Mirrors `packages/server/src/modules/admin/gm/types.ts`. A section carries its
// own state so one failing source never blanks the dashboard, and a `null` value
// means "unknown" — the UI must not render it as zero.

export type GmSectionState = 'OK' | 'UNAVAILABLE' | 'LOADING';
export type GmHealthState = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

export interface GmSection<T> {
  state: GmSectionState;
  source: string;
  generatedAt: string;
  data: T | null;
  error: string | null;
}

export interface GmHealthCheck {
  key: string;
  state: GmHealthState;
  detail: string;
  probed: boolean;
  checkedAt: string;
}

export interface GmAgentRow {
  key: string;
  name: string;
  nameAr: string | null;
  mission: string | null;
  category: string | null;
  tier: string | null;
  active: boolean;
  status: string | null;
  requiresHumanApproval: boolean;
  approvalActions: string[];
  permissionsRequired: string[];
  allowedTools: string[];
  generation: 'llm' | 'deterministic' | 'none';
  generationCapability: string | null;
  execution: {
    total: number;
    completed: number;
    failed: number;
    pending: number;
    running: number;
    successRate: number | null;
  };
  cost: {
    available: boolean;
    requests: number;
    actualCostUsd: string | null;
    tokensInput: number;
    tokensOutput: number;
  };
  limit: { configured: boolean; maxCost: string | null; warnRatio: string | null };
  health: string;
  healthReason: string;
  lastActivityAt: string | null;
}

export interface GmAgentsData {
  items: GmAgentRow[];
  counts: { total: number; specialised: number; supervisor: number; executable: number; declared: number; copilot: number };
  company: {
    overall: Record<string, unknown>;
    attention: unknown[];
    dataFreshness: Record<string, unknown>;
    notes: string[];
    window: Record<string, unknown>;
  };
  generativeAgents: string[];
  deterministicAgents: string[];
  noExecutorAgents: string[];
}

export interface GmCopilotData {
  items: Array<{
    runId: string;
    goal: string;
    request: string | null;
    status: string;
    requestedBy: string;
    createdAt: string;
    completedAt: string | null;
    plan: { steps?: Array<{ stepKey: string; agentKey: string; agentName?: string; status: string }> };
  }>;
  totals: { total: number; succeeded: number; failed: number; awaiting: number; running: number };
  recentLimit: number;
}

export interface GmSupervisorData {
  overview: {
    activeRuns: number;
    stuckRuns: number;
    failedSteps: number;
    awaitingRetrySteps: number;
    containedRuns: number;
    budgetExceededRuns: number;
    limits: Record<string, unknown>;
    lastCycleAt: string | null;
  };
  alerts: {
    firing: number;
    items: Array<{ id: string; rule: string; severity: string; status: string; summary: string; startedAt: string; resolvedAt: string | null }>;
  };
}

export interface GmTaskRow {
  id: string;
  kind: 'agent_task' | 'copilot_run';
  agentKey: string;
  title: string | null;
  status: string;
  taskType: string | null;
  requestedBy: string;
  runId: string | null;
  severity: 'high' | 'medium' | 'low';
  cost: string;
  model: string;
  tokensInput: number;
  tokensOutput: number;
  durationMs: number | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface GmTasksData {
  items: GmTaskRow[];
  totals: {
    total: number;
    queued: number;
    running: number;
    awaitingApproval: number;
    completed: number;
    failed: number;
    cancelled: number;
    overdue: number;
  };
  page: number;
  pageSize: number;
}

export interface GmApprovalItem {
  id: string;
  kind: 'agent_task' | 'run_step';
  agentKey: string;
  action: string;
  title: string;
  requestedBy: string;
  requestedAt: string;
  ageMinutes: number;
  risk: 'high' | 'medium' | 'low';
  evidence: string[];
  runId: string | null;
  stepKey: string | null;
  reason: string;
  selfApprovalBlocked: boolean;
  independentApproverAvailable: boolean;
  state: 'PENDING' | 'BLOCKED_PENDING_INDEPENDENT_APPROVER';
}

export interface GmApprovalsData {
  items: GmApprovalItem[];
  blocked: number;
  approverRoles: string[];
}

export interface GmProviderRow {
  key: string;
  displayName: string;
  kind: string;
  enabled: boolean;
  requiresKey: boolean;
  keyState: { present: boolean; source: string; envVar: string | null; fingerprint: string | null };
  lastTest: { status: string | null; mode: string | null; testedAt: string | null; detail: string | null };
}

export interface GmProvidersData {
  environment: string;
  liveTestAllowed: boolean;
  secretStorage: { available: boolean; reason: string | null };
  items: GmProviderRow[];
}

export interface GmSpendingData {
  overview: {
    from: string;
    to: string;
    environment: string;
    totals: {
      requests: number;
      succeeded: number;
      failed: number;
      tokensInput: number;
      tokensOutput: number;
      estimatedCost: string;
      vendorCost: string;
      localRequests: number;
      unknownCostRequests: number;
    };
    byAgent: Array<{ agentKey: string; requests: number; tokensInput: number; tokensOutput: number; costUsd: string | null }>;
    limits: Array<{
      id: string;
      scope: string;
      targetKey: string;
      period: string;
      maxCost: string | null;
      maxRequests: number | null;
      warnRatio: string;
      spent: string;
      requests: number;
      state: 'OK' | 'WARNING' | 'BLOCKED';
      isActive: boolean;
    }>;
    alerts: Array<{ id: string; scope: string; targetKey: string; period: string; level: string; spent: string; limitAmount: string | null; createdAt: string }>;
  };
  guard: {
    environment: string;
    ready: boolean;
    unavailable: boolean;
    missing: string[];
    caps: Array<{ period: string; maxCost: string | null; isActive: boolean }>;
    fix: { method: string; path: string };
  };
}

export interface GmAuditRow {
  id: string;
  action: string;
  actorId: string | null;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}

export interface GmPlatformData {
  killSwitch: {
    enabled: boolean;
    source: 'database' | 'env' | 'unavailable';
    failClosed: boolean;
    globalStopped: boolean;
    envStopped: boolean;
    stoppedAgents: string[];
    reason: string | null;
    actorId: string | null;
    updatedAt: string | null;
  };
  agents: { total: number; active: number; generative: number; noExecutor: number } | null;
  tasks: { queued: number; running: number; awaitingApproval: number; failed24h: number } | null;
  copilot: { total: number; failed: number; awaiting: number } | null;
  approvalsPending: number | null;
  approvalsBlocked: number | null;
  alertsFiring: number | null;
  providers: { total: number; enabled: number; withKey: number } | null;
  spend24h: { costUsd: string; requests: number } | null;
  lastActivityAt: string | null;
}

export interface GmOverview {
  generatedAt: string;
  environment: string;
  window: { days: number; from: string; to: string };
  viewer: { id: string; roles: string[]; canDecideApprovals: boolean };
  sections: {
    platform: GmSection<GmPlatformData>;
    agents: GmSection<GmAgentsData>;
    copilot: GmSection<GmCopilotData>;
    supervisor: GmSection<GmSupervisorData>;
    tasks: GmSection<GmTasksData>;
    approvals: GmSection<GmApprovalsData>;
    providers: GmSection<GmProvidersData>;
    spending: GmSection<GmSpendingData>;
    health: GmSection<{ overall: GmHealthState; items: GmHealthCheck[] }>;
    audit: GmSection<{ items: GmAuditRow[]; page: number; pageSize: number }>;
  };
}
