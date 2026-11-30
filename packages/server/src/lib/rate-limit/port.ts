/**
 * Rate-limit store contract.
 *
 * The middleware owns the window/limit semantics; a store only has to answer
 * "how many hits has this bucket seen in the current window?" atomically and
 * cheaply. Two implementations exist:
 *
 *  - `MemoryRateLimitStore`   — single-process (dev / tests / one instance)
 *  - `PostgresRateLimitStore` — shared across instances, survives restarts
 *
 * Keeping the interface this small is what makes the distributed store a swap
 * rather than a rewrite: the router does not know which one is active.
 */
/**
 * Rows one sweep may delete. Expired buckets are worthless once their window
 * ended, so a sweep is pure housekeeping: bounded so a backlog cannot turn it
 * into a long-running statement.
 */
export const RATE_LIMIT_PURGE_BATCH = 5_000;

export interface RateLimitStore {
  /** Implementation id, surfaced by health. */
  readonly id: 'memory' | 'postgres';
  /**
   * Records one hit for `key` and returns the count within the current window.
   * Must create the bucket (count = 1) when absent or expired.
   */
  increment(key: string, windowSeconds: number): Promise<number>;
  /** Removes all buckets. Used by tests; never called in production flows. */
  reset(): Promise<void>;
  /**
   * Deletes expired buckets. Returns how many rows were removed.
   *
   * `limit` bounds one call: a sweep must never become an unbounded scan that
   * holds locks behind a large backlog. Callers that need to drain more repeat
   * the call — expiry is monotonic, so repeated bounded sweeps converge.
   */
  purgeExpired(now?: number, limit?: number): Promise<number>;
  /**
   * Cheap liveness check used by the boot gate and the readiness endpoint. Must
   * prove the store can answer (table present, connection usable) without
   * mutating a bucket, and must throw when it cannot.
   */
  probe(): Promise<void>;
}