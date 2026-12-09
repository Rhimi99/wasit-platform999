import type { MonitoringSnapshot, UnavailableReason } from './types';

/**
 * Data-source seam for the dashboard.
 *
 * There is **no authenticated read endpoint** for watchdog state today:
 * P2-2's `/state` is unauthenticated and must not be exposed over the network
 * (AD-P2-08), and P2-3 deliberately added no HTTP surface. So the app ships
 * `createUnavailableSource()`: the page renders "data unavailable" instead of
 * silently reaching for an insecure endpoint.
 *
 * Wiring a real source is a pre-deployment task: an authenticated, admin-only
 * endpoint (or a pull from the monitoring host over a trusted channel) injected
 * through the `source` prop. No URL, token or transport lives in this module.
 */

export class MonitoringSourceError extends Error {
  constructor(readonly reason: UnavailableReason) {
    super(`monitoring_source_${reason}`);
    this.name = 'MonitoringSourceError';
  }
}

export interface MonitoringSource {
  readonly id: string;
  /** Whether the page may poll it on a timer. */
  readonly pollable: boolean;
  load(): Promise<MonitoringSnapshot>;
}

export function createUnavailableSource(reason: UnavailableReason = 'no_source'): MonitoringSource {
  return {
    id: 'unavailable',
    pollable: false,
    load: async () => {
      throw new MonitoringSourceError(reason);
    },
  };
}

/**
 * Wraps any loader with a bounded polling contract. The loader is injected, so
 * this module stays transport-free and testable without a network.
 */
export function createPollingSource(
  loader: () => Promise<MonitoringSnapshot>,
  options: { id?: string; intervalMs?: number } = {},
): MonitoringSource {
  return {
    id: options.id ?? 'injected',
    pollable: true,
    load: loader,
  };
}
