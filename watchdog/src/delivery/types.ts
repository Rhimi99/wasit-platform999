/** Delivery domain types (P2-3). Independent of the application and of P2-2 internals. */

export type DeliveryStatus =
  | 'PENDING'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'RETRY_PENDING'
  | 'DEAD_LETTER'
  /** Escalation cancelled because the incident resolved first. Not a failure. */
  | 'CANCELLED';

export type DeliveryChannel = 'primary' | 'backup';

export type DeliveryTransition = 'OPENED' | 'ACKED' | 'RESOLVED' | 'ESCALATION_L2' | 'ESCALATION_L3';

export type EscalationLevel = 'L1' | 'L2' | 'L3' | 'NONE';

export type FailureKind = 'timeout' | 'network' | 'http_error' | 'provider_error' | 'provider_unconfigured';

export interface AttemptRecord {
  attempt: number;
  at: string;
  result: 'delivered' | FailureKind;
  httpStatus?: number;
  errorName?: string;
}

export interface DeliveryRecord {
  deliveryId: string;
  incidentId: string;
  incidentKey: string;
  transition: DeliveryTransition;
  level: EscalationLevel;
  rule: string;
  severity: string;
  scope: string;
  target: string;
  channel: DeliveryChannel;
  status: DeliveryStatus;
  /** Attempts made on the current channel (max 3). */
  attemptsOnChannel: number;
  totalAttempts: number;
  attempts: AttemptRecord[];
  providerId: string | null;
  openedAt: string;
  createdAt: string;
  updatedAt: string;
  nextAttemptAt: number | null;
  deliveredAt: string | null;
  deliveredVia: DeliveryChannel | null;
  deadLetteredAt: string | null;
  cancelReason: string | null;
}

export type DeadLetterProcessing = 'UNPROCESSED' | 'REPLAYED' | 'DISCARDED';

export interface DeadLetterEntry {
  deadLetterId: string;
  incidentId: string;
  deliveryId: string;
  providerId: string | null;
  channel: DeliveryChannel;
  attempts: number;
  lastErrorClass: FailureKind;
  lastHttpStatus?: number;
  lastAttemptAt: string;
  deadLetteredAt: string;
  processingStatus: DeadLetterProcessing;
}

export interface DeliveryState {
  version: 1;
  jobs: DeliveryRecord[];
  deadLetters: DeadLetterEntry[];
  lastTickAt: number | null;
  ticks: number;
  deliveryFailures: number;
  persistedAt: string | null;
}

/** What a provider receives. Technical incident data only — never secrets or customer data. */
export interface AlertMessage {
  deliveryId: string;
  incidentId: string;
  incidentKey: string;
  rule: string;
  severity: string;
  scope: string;
  target: string;
  transition: DeliveryTransition;
  level: EscalationLevel;
  channel: DeliveryChannel;
  attempt: number;
  openedAt: string;
  at: string;
  /** At-least-once: receivers must dedupe on deliveryId. */
  idempotencyKey: string;
}

export type ProviderResult =
  | { ok: true; status?: number }
  | { ok: false; kind: FailureKind; status?: number; errorName?: string };

export interface AlertProvider {
  readonly id: string;
  readonly channel: DeliveryChannel;
  send(message: AlertMessage, signal: AbortSignal): Promise<ProviderResult>;
}

export interface EscalationPolicy {
  l2AfterMs: number;
  l3AfterMs: number;
}

export interface DeliveryConfig {
  primary: AlertProvider | null;
  backup: AlertProvider | null;
  /** Hard ceiling per channel (AD-P2-06: three). */
  maxAttemptsPerChannel?: number;
  /** Delay before attempt 2, then before attempt 3. */
  retryDelaysMs?: number[];
  attemptTimeoutMs?: number;
  escalation?: Partial<EscalationPolicy>;
  clock?: () => number;
}
