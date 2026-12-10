import type { AlertMessage, AlertProvider, DeliveryChannel, ProviderResult } from './types.js';

/**
 * Provider adapters. The delivery engine knows only this interface, so a
 * deployment can use a chat webhook, a pager bridge or a mail relay without a
 * code change (AD-P2-06 §2.4).
 *
 * No real endpoint is configured anywhere in this repository, and no test opens
 * a socket: `fetchImpl` is injected.
 */

export interface WebhookProviderOptions {
  id: string;
  channel: DeliveryChannel;
  url: string;
  /** Optional bearer token for the receiving endpoint. Never logged. */
  token?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createWebhookProvider(options: WebhookProviderOptions): AlertProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5000;

  return {
    id: options.id,
    channel: options.channel,
    async send(message: AlertMessage, signal: AbortSignal): Promise<ProviderResult> {
      const controller = new AbortController();
      const onAbort = (): void => controller.abort();
      signal.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(options.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
          },
          body: JSON.stringify(message),
          signal: controller.signal,
        });
        if (response.status >= 200 && response.status < 300) {
          return { ok: true, status: response.status };
        }
        return { ok: false, kind: 'http_error', status: response.status };
      } catch (err) {
        const name = (err as Error).name;
        return {
          ok: false,
          kind: name === 'AbortError' ? 'timeout' : 'network',
          errorName: name,
        };
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
      }
    },
  };
}

/**
 * Enforces the per-attempt deadline even if a provider ignores its signal, so a
 * stuck adapter can never wedge the delivery loop.
 */
export async function sendWithDeadline(
  provider: AlertProvider,
  message: AlertMessage,
  timeoutMs: number,
): Promise<ProviderResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<ProviderResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, kind: 'timeout', errorName: 'DeadlineExceeded' });
    }, timeoutMs);
  });

  try {
    return await Promise.race([provider.send(message, controller.signal), deadline]);
  } catch (err) {
    return { ok: false, kind: 'provider_error', errorName: (err as Error).name };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
