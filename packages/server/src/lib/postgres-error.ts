/**
 * Postgres driver errors, independent of the ORM's error wrapping.
 *
 * drizzle-orm 0.44+ wraps every failed query in a `DrizzleQueryError` whose own
 * `message` is "Failed query: <sql>" and whose `code` is undefined; the real
 * driver error (SQLSTATE, constraint name, trigger message) is on `cause`.
 * Code that reads `err.code` directly therefore stopped seeing '23505' and
 * turned a duplicate into a 500. Every SQLSTATE/message inspection goes through
 * here instead.
 */

interface PostgresErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
  message?: string;
}

const SQLSTATE_RE = /^[0-9A-Z]{5}$/;

/** Walks the `cause` chain and returns the first object carrying a SQLSTATE. */
export function postgresError(err: unknown): PostgresErrorLike | null {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
    const candidate = current as PostgresErrorLike & { cause?: unknown };
    if (typeof candidate.code === 'string' && SQLSTATE_RE.test(candidate.code)) return candidate;
    current = candidate.cause;
  }
  return null;
}

/** SQLSTATE of the driver error, or `undefined` for a non-database failure. */
export function postgresErrorCode(err: unknown): string | undefined {
  return postgresError(err)?.code;
}

/** True when Postgres rejected the write on a unique constraint (23505). */
export function isUniqueViolation(err: unknown): boolean {
  return postgresErrorCode(err) === '23505';
}

/**
 * The driver's own message (e.g. a trigger's "… is append-only"), never the
 * ORM's "Failed query" wrapper. Falls back to the thrown error's message.
 */
export function postgresErrorMessage(err: unknown): string {
  const pg = postgresError(err);
  if (pg?.message) return pg.message;
  return err instanceof Error ? err.message : String(err);
}
