import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DeliveryEngine } from '../src/delivery/engine.js';
import { MemoryDeliveryStore } from '../src/delivery/store.js';
import { createWebhookProvider } from '../src/delivery/providers.js';
import { FakeClock, FakeProvider, OK, T0, makeIncident, snapshotWith } from './delivery-helpers.js';

const deliveryDir = fileURLToPath(new URL('../src/delivery/', import.meta.url));

function sourceFiles(): Array<{ name: string; text: string }> {
  return readdirSync(deliveryDir)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => ({ name, text: readFileSync(`${deliveryDir}${name}`, 'utf8') }));
}

describe('Delivery — security', () => {
  it('imports nothing from the application and touches no database', () => {
    for (const file of sourceFiles()) {
      expect(file.text, file.name).not.toMatch(/packages\/server|\.\.\/\.\.\/packages/);
      expect(file.text, file.name).not.toMatch(/from 'pg'|drizzle|DATABASE_URL/);
      expect(file.text, file.name).not.toMatch(/child_process|execSync|spawnSync/);
    }
  });

  it('sends only technical incident fields (no customer, payment or ledger data)', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = new DeliveryEngine({ primary, backup: null, clock: clock.now }, new MemoryDeliveryStore());
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    const sent = primary.calls[0]!;
    expect(Object.keys(sent).sort()).toEqual(
      [
        'at',
        'attempt',
        'channel',
        'deliveryId',
        'idempotencyKey',
        'incidentId',
        'incidentKey',
        'level',
        'openedAt',
        'rule',
        'scope',
        'severity',
        'target',
        'transition',
      ].sort(),
    );
    const serialised = JSON.stringify(sent);
    expect(serialised).not.toMatch(/@|password|token|secret|card|iban|amount|ledger/i);
  });

  it('never persists a provider token or an HMAC secret', async () => {
    const clock = new FakeClock(T0);
    const provider = createWebhookProvider({
      id: 'webhook',
      channel: 'primary',
      url: 'https://monitor.invalid/hook',
      token: 'synthetic-provider-token-abc',
      fetchImpl: (async () => ({ status: 200 }) as Response) as unknown as typeof fetch,
    });
    const engine = new DeliveryEngine({ primary: provider, backup: null, clock: clock.now }, new MemoryDeliveryStore());
    engine.sync(snapshotWith([makeIncident()]), T0);
    await engine.tick(T0);

    const persisted = JSON.stringify(engine.snapshot(T0));
    expect(persisted).not.toContain('synthetic-provider-token-abc');
    expect(persisted).not.toMatch(/hmac|secret/i);
  });

  it('cannot be used as a command channel into WASIT', async () => {
    const clock = new FakeClock(T0);
    const primary = new FakeProvider('p1', 'primary', [OK]);
    const engine = new DeliveryEngine({ primary, backup: null, clock: clock.now }, new MemoryDeliveryStore());
    engine.sync(
      snapshotWith([
        makeIncident({
          evidence: { command: 'restart', sql: 'DROP TABLE users', action: 'shutdown' } as unknown as Record<string, unknown>,
        }),
      ]),
      T0,
    );
    await engine.tick(T0);

    const sent = JSON.stringify(primary.calls[0]);
    expect(sent).not.toContain('DROP TABLE');
    expect(sent).not.toContain('restart');
    expect(sent).not.toContain('shutdown');
    expect(sent).not.toContain('evidence');
  });

  it('only providers.ts performs network I/O', () => {
    for (const file of sourceFiles()) {
      if (file.name === 'providers.ts') continue;
      expect(file.text, file.name).not.toMatch(/\bfetch\s*\(|https?\.request/);
    }
    expect(readFileSync(`${deliveryDir}providers.ts`, 'utf8')).toMatch(/fetch/);
  });
});
