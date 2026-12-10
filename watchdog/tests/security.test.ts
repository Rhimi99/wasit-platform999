import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBeat, feed, makeWatchdog, SECRET_A, SECRET_B, T0 } from './helpers.js';
import { signHeartbeat } from '../src/contract.js';

const srcDir = fileURLToPath(new URL('../src/', import.meta.url));

function sourceFiles(): Array<{ name: string; text: string }> {
  return readdirSync(srcDir)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => ({ name, text: readFileSync(`${srcDir}${name}`, 'utf8') }));
}

describe('Security — independence from WASIT', () => {
  it('imports nothing from the application or its database layer', () => {
    for (const file of sourceFiles()) {
      expect(file.text, `${file.name} must not import app code`).not.toMatch(/packages\/server|\.\.\/\.\.\/packages/);
      expect(file.text, `${file.name} must not use a DB driver`).not.toMatch(/from 'pg'|drizzle|DATABASE_URL/);
    }
  });

  it('makes no outbound network call and starts no subprocess', () => {
    for (const file of sourceFiles()) {
      expect(file.text, `${file.name} must not call fetch`).not.toMatch(/\bfetch\s*\(/);
      expect(file.text, `${file.name} must not make http requests`).not.toMatch(/https?\.request|https?\.get\s*\(/);
      expect(file.text, `${file.name} must not spawn processes`).not.toMatch(/child_process|execSync|spawnSync/);
    }
  });

  it('never exposes the HMAC secrets in a snapshot or an incident', () => {
    const w = makeWatchdog();
    feed(w, { instanceId: 'api-1', seq: 1 }, T0);
    feed(w, { instanceId: 'api-2', seq: 1 }, T0);
    w.evaluate(T0 + 200_000);
    const serialised = JSON.stringify(w.snapshot(T0 + 200_000));
    expect(serialised).not.toContain(SECRET_A);
    expect(serialised).not.toContain(SECRET_B);
    expect(serialised).not.toMatch(/secret/i);
  });

  it('ignores control fields smuggled into a heartbeat', () => {
    const w = makeWatchdog();
    const beat = buildBeat({
      instanceId: 'api-1',
      seq: 1,
      mutate: (payload) => {
        Object.assign(payload as unknown as Record<string, unknown>, {
          command: 'shutdown',
          action: 'delete_all',
          sql: 'DROP TABLE users',
        });
      },
    });
    expect(w.ingest({ headers: beat.headers, body: beat.body, nowMs: T0 }).status).toBe(202);

    const snapshot = JSON.stringify(w.snapshot(T0));
    expect(snapshot).not.toContain('shutdown');
    expect(snapshot).not.toContain('DROP TABLE');
    expect(snapshot).not.toContain('delete_all');
  });

  it('is not vulnerable to prototype pollution through the payload', () => {
    const w = makeWatchdog();
    const body = JSON.stringify({
      v: 1,
      env: 'test',
      instanceId: 'api-1',
      seq: 1,
      generation: 'aaaa1111',
      sentAt: new Date(T0).toISOString(),
      startedAt: new Date(T0 - 60_000).toISOString(),
      version: '0.1.0',
      role: 'api',
      schedulerEnabled: true,
      alertLoopAgeMs: 1000,
      dbUp: true,
      __proto__: { polluted: true },
      constructor: { prototype: { polluted: true } },
    });
    // Signed properly so the payload is actually processed.
    const timestamp = String(Math.floor(T0 / 1000));
    const signature = signHeartbeat(SECRET_A, timestamp, body);
    w.ingest({
      headers: {
        'x-wasit-signature': `v1=${signature}`,
        'x-wasit-timestamp': timestamp,
        'x-wasit-key-id': 'k1',
      },
      body,
      nowMs: T0,
    });

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });

  it('cannot be reached from WASIT: no inbound route exists in the application', () => {
    // The watchdog is a separate tree; nothing under the server package imports it.
    const serverRoot = fileURLToPath(new URL('../../packages/server/src/', import.meta.url));
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = `${dir}${entry.name}`;
        if (entry.isDirectory()) return walk(`${full}/`);
        return entry.name.endsWith('.ts') ? [full] : [];
      });
    for (const file of walk(serverRoot)) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/watchdog\//);
    }
  });
});
