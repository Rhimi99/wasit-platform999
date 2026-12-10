import type { Decision } from './types.js';

/**
 * What a human may record, given what the gate computed.
 *
 * The gate exists to stop optimism from opening a market. A decider may always
 * be more cautious than the model, and may always refuse. A decider may not
 * upgrade a verdict: no GO over an open blocker, and no REVIEW over a hard
 * NO-GO. The reason is recorded either way, so the exception, if one is ever
 * granted, is a documented owner decision — not a silent override.
 */
export class DecisionNotAllowedError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DecisionNotAllowedError';
    this.code = code;
  }
}

export function assertDecisionAllowed(computed: Decision, requested: Decision): void {
  if (requested === computed) return;

  if (requested === 'GO') {
    throw new DecisionNotAllowedError(
      'DECISION_UPGRADE_REFUSED',
      `The gate computed ${computed}; a GO cannot be recorded while a blocker is open.`,
    );
  }

  if (computed === 'NO-GO') {
    throw new DecisionNotAllowedError(
      'DECISION_SOFTENED_REFUSED',
      'A NO-GO cannot be downgraded to REVIEW: the blocking evidence stands until it is resolved.',
    );
  }

  // GO → REVIEW / NO-GO, and REVIEW → NO-GO: caution is always permitted.
}
