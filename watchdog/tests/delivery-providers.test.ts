import { describe, it, expect } from 'vitest';
import { createWebhookProvider, sendWithDeadline } from '../src/delivery/providers.js';
import type { AlertMessage } from '../src/delivery/types.js';
import { T0, iso } from './delivery-helpers.js';

const message: AlertMessage = {
  deliveryId: 'd1',
  incidentId: 'inc-1',
  incidentKey: 'test|FLEET|fleet|fleet_down',
  rule: 'fleet_down',
  severity: 'CRITICAL',
  scope: 'FLEET',
  target: 'fleet',
  transition: 'OPENED',
  level: 'L1',
  channel: 'primary',
  attempt: 1,
  openedAt: iso(T0),
  at: iso(T0),
  idempotencyKey: 'd1',
};

const signal = (): AbortSignal => new AbortController().signal;

describe('Provider adapters', () => {
  it('posts the alert as JSON and accepts 2xx', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const provider = createWebhookProvider({
      id: 'webhook',
      channel: 'primary',
      url: 'https://monitor.invalid/hook',
      token: 'synthetic-token-value',
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return { status: 204 } as Response;
      }) as unknown as typeof fetch,
    });

    const result = await provider.send(message, signal());
    expect(result).toEqual({ ok: true, status: 204 });
    expect(calls[0]?.url).toBe('https://monitor.invalid/hook');
    expect(calls[0]?.init.method).toBe('POST');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer synthetic-token-value');
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ incidentId: 'inc-1', level: 'L1' });
  });

  it('classifies a non-2xx response as http_error with the status', async () => {
    const provider = createWebhookProvider({
      id: 'webhook',
      channel: 'primary',
      url: 'https://monitor.invalid/hook',
      fetchImpl: (async () => ({ status: 503 }) as Response) as unknown as typeof fetch,
    });
    expect(await provider.send(message, signal())).toEqual({ ok: false, kind: 'http_error', status: 503 });
  });

  it('classifies a thrown connection error as network', async () => {
    const provider = createWebhookProvider({
      id: 'webhook',
      channel: 'primary',
      url: 'https://monitor.invalid/hook',
      fetchImpl: (async () => {
        throw new TypeError('fetch failed');
      }) as unknown as typeof fetch,
    });
    const result = await provider.send(message, signal());
    expect(result).toMatchObject({ ok: false, kind: 'network', errorName: 'TypeError' });
  });

  it('enforces the per-attempt deadline even when the provider hangs', async () => {
    const provider = createWebhookProvider({
      id: 'hanging',
      channel: 'backup',
      url: 'https://monitor.invalid/hook',
      timeoutMs: 20,
      fetchImpl: ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        })) as unknown as typeof fetch,
    });
    const result = await sendWithDeadline(provider, message, 30);
    expect(result).toMatchObject({ ok: false, kind: 'timeout' });
  });

  it('does not wait forever on a provider that ignores the abort signal', async () => {
    const stubborn = {
      id: 'stubborn',
      channel: 'primary' as const,
      send: () => new Promise<never>(() => undefined),
    };
    const result = await sendWithDeadline(stubborn, message, 25);
    expect(result).toMatchObject({ ok: false, kind: 'timeout' });
  });
});
