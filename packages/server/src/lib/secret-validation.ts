/**
 * P0-02 (F-05) — a value is only a secret if it could not have been written by
 * someone copying a template.
 *
 * Length alone is not evidence of secrecy: `replace-with-a-long-random-secret`
 * is 36 characters and signs sessions exactly as well as 32 random bytes would —
 * for anyone who has read the repository. This module answers one question for a
 * deployed tier: could an outsider guess this value from what is published?
 *
 * It is deliberately import-free so `env.ts` can use it during module
 * evaluation (before the database, logger or config exist) and so operator
 * scripts and tests can use it without booting the server.
 *
 * Messages name the variable and the reason, never the value: a validation
 * error ends up in logs and CI output, and echoing the secret there would undo
 * the check.
 */

export interface SecretCheck {
  /** Environment variable name — the only identifier a message may contain. */
  name: string;
  /** Value as read from the environment; `undefined`/empty means "not set". */
  value: string | undefined;
  /** Minimum length for a value that is expected to carry entropy. */
  minLength?: number;
  /** Whether an unset value is a problem. Defaults to true. */
  required?: boolean;
}

/** A phrase that marks a value as a template, never as a generated secret. */
const PLACEHOLDER_MARKERS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'replace-with', pattern: /replace[-_ ]?with/i },
  { label: 'change-me', pattern: /change[-_ ]?me/i },
  { label: 'your-<secret>', pattern: /your[-_ ]?(secret|password|passwd|api[-_ ]?key|token|key|value)/i },
  { label: 'placeholder', pattern: /placeholder/i },
  { label: 'example', pattern: /\bexample\b/i },
  { label: 'sample', pattern: /\bsample\b/i },
  { label: 'dummy', pattern: /\bdummy\b/i },
  { label: 'fake', pattern: /\bfake\b/i },
  { label: 'todo', pattern: /\btodo\b/i },
  { label: 'fixme', pattern: /\bfixme\b/i },
  { label: 'not-for-production', pattern: /not[-_ ]?for[-_ ]?production/i },
  { label: 'dev-only', pattern: /dev[-_ ]?only/i },
  { label: 'lorem-ipsum', pattern: /lorem[-_ ]?ipsum/i },
  { label: 'angle-brackets', pattern: /^<.*>$/ },
  { label: 'all-same-character', pattern: /^(.)\1{7,}$/ },
  { label: 'keyboard-run', pattern: /^(?:0123456789|1234567890|abcdefghij|qwertyuiop)/i },
];

/**
 * Values published in this repository (or in every tutorial), and therefore
 * known to anyone who can read either. Matched exactly after trimming and
 * lower-casing, so a generated value cannot collide by accident.
 */
const KNOWN_DEFAULTS = new Set([
  'dev-only-secret-not-for-production-please-change-me-1234567890',
  'wasit_dev_password',
  'password',
  'passwd',
  'secret',
  'jwt-secret',
  'mysecret',
  'supersecret',
  'changeme',
  'change-me',
  'test',
  'admin',
]);

/** Below this many distinct characters a value carries almost no entropy. */
const MIN_DISTINCT_CHARACTERS = 10;

/** A value built from a unit repeated this many times is a pattern, not a key. */
const MIN_REPEAT_FACTOR = 4;

/** Longest unit worth testing for repetition ("abcd" repeated 8×). */
const MAX_REPEAT_UNIT = 8;

/** The reason a value is not a secret, or `null` when it could be one. */
export function placeholderReason(value: string): string | null {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (KNOWN_DEFAULTS.has(lower)) return 'it is a published default value';
  for (const marker of PLACEHOLDER_MARKERS) {
    if (marker.pattern.test(trimmed)) return `it contains the template marker "${marker.label}"`;
  }
  return null;
}

/**
 * Reasons a value is too weak to be a generated key, independent of what it
 * spells. Only meaningful for values that must carry entropy (a signing key);
 * an opaque vendor token has its own format and is not judged here.
 */
export function weaknessReasons(value: string, minLength: number): string[] {
  const reasons: string[] = [];
  const trimmed = value.trim();
  if (trimmed.length < minLength) {
    reasons.push(`it is shorter than ${minLength} characters`);
  }
  const distinct = new Set(trimmed).size;
  if (distinct > 0 && distinct < MIN_DISTINCT_CHARACTERS) {
    reasons.push(`it uses only ${distinct} distinct characters`);
  }
  if (isRepeatedUnit(trimmed)) {
    reasons.push('it repeats one short unit');
  }
  return reasons;
}

function isRepeatedUnit(value: string): boolean {
  const length = value.length;
  const longestUnit = Math.min(MAX_REPEAT_UNIT, Math.floor(length / MIN_REPEAT_FACTOR));
  for (let unit = 1; unit <= longestUnit; unit += 1) {
    if (length % unit !== 0) continue;
    if (value.slice(0, unit).repeat(length / unit) === value) return true;
  }
  return false;
}

/**
 * Problems with a single secret. Empty means the value may be used in a
 * deployed tier. An unset (`undefined`/empty) value is reported only when
 * `required` is true, so optional credentials can be omitted.
 */
export function secretViolations(check: SecretCheck): string[] {
  const { name, value, minLength, required = true } = check;
  const trimmed = (value ?? '').trim();
  if (trimmed.length === 0) {
    return required ? [`${name} is required in this environment`] : [];
  }
  const placeholder = placeholderReason(trimmed);
  if (placeholder) {
    return [
      `${name} is not a secret: ${placeholder}. Generate one with \`openssl rand -hex 32\` and store it in the secret store`,
    ];
  }
  if (minLength === undefined) return [];
  return weaknessReasons(trimmed, minLength).map((reason) => `${name} is too weak: ${reason}`);
}

/** Length a JWT signing key must reach before it is considered to carry entropy. */
export const JWT_SECRET_MIN_LENGTH = 32;

/** Checks for the session signing key, which must be strong in every tier. */
export function jwtSecretViolations(value: string | undefined): string[] {
  return secretViolations({ name: 'JWT_SECRET', value, minLength: JWT_SECRET_MIN_LENGTH });
}

/**
 * Placeholder checks for the other credentials a deployment may carry. Only
 * values that are actually set are judged, and only for being templates: their
 * real format belongs to the vendor, so no length or variety rule applies.
 */
export function deployedSecretViolations(values: Record<string, string | undefined>): string[] {
  return Object.entries(values).flatMap(([name, value]) =>
    secretViolations({ name, value, required: false }),
  );
}
