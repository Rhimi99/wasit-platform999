import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import argon2 from 'argon2';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { securityBlocks, securityEvents } from '../src/db/schema/security.js';
import { roles, userRoles, users } from '../src/db/schema/auth.js';
import {
  canonicalIp,
  clientIpDiagnostics,
  isConfiguredTrustedProxy,
  parseForwardedFor,
  publicClientIpDiagnostics,
  resetClientIpDiagnostics,
  resolveClientIp,
} from '../src/lib/net/client-ip.js';
import { assertAddressCanBeContained } from '../src/lib/wcdc/address-guard.js';
import { invalidateBlockedIps, resetWcdcEnforcement } from '../src/lib/wcdc/enforcement.js';
import { resetWcdcCounters } from '../src/lib/wcdc/collector.js';
import { resetWcdcMiddlewareCache } from '../src/lib/wcdc/middleware.js';
import { MemoryRateLimitStore } from '../src/lib/rate-limit/memory.js';
import { setRateLimitStore } from '../src/lib/rate-limit/resolve.js';
import { rateLimit, resetRateLimitStore } from '../src/middleware/rate-limit.js';
import { errorBody } from '../src/middleware/errors.js';
import { env } from '../src/lib/env.js';

/**
 * EDGE-02 — the trusted proxy chain.
 *
 * The chain under test is the one the deployment actually produces:
 *
 *   client → [Cloudflare] → nginx (real_ip, writes a one-entry XFF) → API
 *
 * The API's socket peer is nginx, and nginx's address is the only entry in
 * `TRUSTED_PROXY_CIDRS`. The socket peer is injected through Hono's
 * `app.request(path, init, env)` — the same seam `@hono/node-server` reads in
 * production — so the resolution path is real, not mocked.
 */

const PROXY = '172.28.0.10'; // nginx on the compose `edge` network
const CLIENT_A = '203.0.113.51';
const CLIENT_B = '203.0.113.52';
const FORGED = '198.51.100.77';
const BLOCKED_CLIENT = '203.0.113.60';

const app = createApp();
const createdBlocks: string[] = [];
const savedHops = env.TRUSTED_PROXY_HOPS;
const savedCidrs = env.TRUSTED_PROXY_CIDRS;

/** Runs `fn` with env overrides, restoring the previous values afterwards. */
async function withEnv<T>(overrides: Record<string, unknown>, fn: () => Promise<T> | T): Promise<T> {
  const target = env as unknown as Record<string, unknown>;
  const previous = Object.fromEntries(Object.keys(overrides).map((k) => [k, target[k]]));
  Object.assign(target, overrides);
  try {
    return await fn();
  } finally {
    Object.assign(target, previous);
  }
}

const proxyChain = (client: string, extra: Record<string, string> = {}) => ({
  'x-forwarded-for': client,
  ...extra,
});

const socketEnv = (address: string) => ({
  incoming: { socket: { remoteAddress: address, remotePort: 0, remoteFamily: 'IPv4' } },
});

/** Minimal app that echoes the resolved client address. */
function echoApp() {
  const echo = new Hono();
  echo.get('/', (c) => c.json({ ip: resolveClientIp(c) }));
  return echo;
}

async function resolved(peer: string, headers: Record<string, string> = {}): Promise<string | null> {
  const res = await echoApp().request('/', { headers }, socketEnv(peer) as never);
  return ((await res.json()) as { ip: string | null }).ip;
}

beforeAll(() => {
  resetRateLimitStore();
  // The isolation tests count buckets in-process; the default store would need
  // the request-scoped database handle.
  setRateLimitStore(new MemoryRateLimitStore());
});

beforeEach(() => {
  resetClientIpDiagnostics();
});

afterAll(async () => {
  env.TRUSTED_PROXY_HOPS = savedHops;
  env.TRUSTED_PROXY_CIDRS = savedCidrs;
  resetRateLimitStore();
  setRateLimitStore(null);
  resetWcdcCounters();
  resetWcdcEnforcement();
  resetWcdcMiddlewareCache();
  if (createdBlocks.length > 0) {
    await db.delete(securityBlocks).where(inArray(securityBlocks.id, createdBlocks));
  }
  await db.delete(securityEvents).where(inArray(securityEvents.ipAddress, [CLIENT_A, CLIENT_B, FORGED]));
});

describe('EDGE-02 — chain resolution', () => {
  it('1. reads the visitor address from the trusted proxy chain', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, proxyChain(CLIENT_A)),
    );
    expect(ip).toBe(CLIENT_A);
  });

  it('2. discards a prefix the client forged before the proxy wrote its value', async () => {
    // nginx writes `$remote_addr` (replace), so the only entry is the visitor.
    // Even if a deployment regressed to appending, the hop count reads from the
    // right and never returns the attacker-controlled prefix.
    const replaced = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'x-forwarded-for': CLIENT_A }),
    );
    expect(replaced).toBe(CLIENT_A);

    const appended = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'x-forwarded-for': `${FORGED}, ${CLIENT_A}` }),
    );
    expect(appended).toBe(CLIENT_A);
    expect(appended).not.toBe(FORGED);
  });

  it('3. never trusts CF-Connecting-IP, from any peer', async () => {
    const fromClient = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(CLIENT_B, { 'cf-connecting-ip': FORGED, 'x-forwarded-for': FORGED }),
    );
    expect(fromClient).toBe(CLIENT_B);

    const fromProxy = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'cf-connecting-ip': FORGED, 'x-forwarded-for': CLIENT_A }),
    );
    expect(fromProxy).toBe(CLIENT_A);
  });

  it('4. fails closed when the chain is shorter than the declared hop count', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 2, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'x-forwarded-for': CLIENT_A }),
    );
    expect(ip).toBeNull();
    expect(clientIpDiagnostics().chainRejected).toBe(1);
  });

  it('5. grants no trust when the allowlist is empty, even with hops set', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 3, TRUSTED_PROXY_CIDRS: '' }, () =>
      resolved(PROXY, proxyChain(CLIENT_A)),
    );
    expect(ip).toBe(PROXY);
    expect(isConfiguredTrustedProxy(PROXY)).toBe(false);
  });

  it('6. ignores an unparseable allowlist instead of trusting everything', async () => {
    const ip = await withEnv(
      { TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: 'not-a-cidr, 999.1.1.1/33' },
      () => resolved(PROXY, proxyChain(CLIENT_A)),
    );
    expect(ip).toBe(PROXY);
    expect(clientIpDiagnostics().trustedProxies).toBe(0);
  });

  it('7. keeps the pre-existing direct deployment behaviour with the defaults', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 0, TRUSTED_PROXY_CIDRS: '' }, () =>
      resolved(CLIENT_A, { 'x-forwarded-for': FORGED, 'x-real-ip': FORGED }),
    );
    expect(ip).toBe(CLIENT_A);
  });

  it('8. never reports the proxy itself as the client when the chain is valid', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, proxyChain(CLIENT_B)),
    );
    expect(ip).toBe(CLIENT_B);
    expect(ip).not.toBe(PROXY);
  });
});

describe('EDGE-02 — rate limiting behind the proxy', () => {
  /** App whose only route is counted per address, like `/api/search`. */
  function limitedApp(max: number) {
    const limited = new Hono();
    limited.onError(errorBody);
    limited.use('*', rateLimit({ windowSeconds: 60, max, keyPrefix: 'edge02', subject: 'ip' }));
    limited.get('/', (c) => c.json({ ok: true }));
    return limited;
  }

  async function hit(appToUse: Hono, peer: string, headers: Record<string, string>) {
    const res = await appToUse.request('/', { headers }, socketEnv(peer) as never);
    return res.status;
  }

  it('9. gives each visitor behind the same proxy its own bucket', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      const limited = limitedApp(2);
      expect(await hit(limited, PROXY, proxyChain(CLIENT_A))).toBe(200);
      expect(await hit(limited, PROXY, proxyChain(CLIENT_A))).toBe(200);
      expect(await hit(limited, PROXY, proxyChain(CLIENT_A))).toBe(429);
      // A different visitor behind the same proxy is untouched.
      expect(await hit(limited, PROXY, proxyChain(CLIENT_B))).toBe(200);
      // And the proxy address itself was never the bucket key.
      expect(await hit(limited, PROXY, proxyChain('203.0.113.53'))).toBe(200);
    });
  });

  it('10. does not let a direct client rotate its bucket with a forged header', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      const limited = limitedApp(2);
      // Same TCP peer, different forged chains: still one bucket.
      setRateLimitStore(new MemoryRateLimitStore());
      expect(await hit(limited, CLIENT_A, { 'x-forwarded-for': '10.0.0.1' })).toBe(200);
      expect(await hit(limited, CLIENT_A, { 'x-forwarded-for': '10.0.0.2' })).toBe(200);
      expect(await hit(limited, CLIENT_A, { 'x-forwarded-for': '10.0.0.3' })).toBe(429);
    });
  });
});

describe('EDGE-02 — containment targets the client, never the proxy', () => {
  it('11. refuses to contain a declared proxy address', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      await expect(assertAddressCanBeContained(db, PROXY, null)).rejects.toMatchObject({
        statusCode: 409,
      });
    });
  });

  it('12. still allows containing an ordinary client address', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      await expect(assertAddressCanBeContained(db, CLIENT_B, null)).resolves.toBeUndefined();
    });
  });

  it('13. a block on one client does not refuse the proxy or other visitors', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      const id = randomUUID();
      createdBlocks.push(id);
      await db.insert(securityBlocks).values({
        id,
        kind: 'IP',
        target: BLOCKED_CLIENT,
        reason: 'edge-02 fixture',
        expiresAt: new Date(Date.now() + 600_000),
      });
      invalidateBlockedIps();

      const blocked = await app.request('/api/health/live', {}, socketEnv(PROXY) as never);
      const fromBlockedClient = await app.request(
        '/api/health/live',
        { headers: proxyChain(BLOCKED_CLIENT) },
        socketEnv(PROXY) as never,
      );
      const fromOtherClient = await app.request(
        '/api/health/live',
        { headers: proxyChain(CLIENT_B) },
        socketEnv(PROXY) as never,
      );

      // The guard runs before routing, so the blocked client is refused and
      // everyone else (including the proxy's own address) is served.
      expect(fromBlockedClient.status).toBe(403);
      expect(fromOtherClient.status).toBe(200);
      expect(blocked.status).toBe(200);
    });
  });
});

describe('EDGE-02 — WCDC records the resolved address', () => {
  it('14. stores the client address, not the proxy and not a forged header', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      const res = await app.request(
        `/api/search?q=${encodeURIComponent("' OR 1=1 --")}`,
        { headers: proxyChain(CLIENT_A, { 'cf-connecting-ip': FORGED }) },
        socketEnv(PROXY) as never,
      );
      // WCDC blocks the payload at the edge of the app (403) or the search
      // answers (200); either way the observation must carry the client address.
      expect([200, 400, 403, 429]).toContain(res.status);

      const rows = await db
        .select({ address: securityEvents.ipAddress, rule: securityEvents.ruleId })
        .from(securityEvents)
        .where(eq(securityEvents.ipAddress, CLIENT_A));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((row) => row.rule === 'SQL_INJECTION')).toBe(true);

      const forgedRows = await db
        .select({ id: securityEvents.id })
        .from(securityEvents)
        .where(eq(securityEvents.ipAddress, FORGED));
      expect(forgedRows).toHaveLength(0);
    });
  });
});

describe('EDGE-02 — webhooks keep their own integrity check', () => {
  it('15. rejects an unsigned webhook regardless of the proxy chain', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      const res = await app.request(
        '/api/payment-webhooks',
        {
          method: 'POST',
          headers: {
            ...proxyChain(CLIENT_A),
            'content-type': 'application/json',
            'x-wasit-signature': 'forged',
          },
          body: JSON.stringify({ provider: 'manual', eventId: 'edge02-unsigned', type: 'payment.succeeded' }),
        },
        socketEnv(PROXY) as never,
      );
      // The provider verifies the signature itself; the proxy chain neither
      // adds nor removes that check. 401/403 both mean "rejected", never 200.
      expect([401, 403]).toContain(res.status);
      const body = (await res.json()) as { success?: boolean; error?: { code?: string } };
      expect(body.success).not.toBe(true);
      expect(body.error?.code).toBeDefined();
    });
  });
});

describe('EDGE-02 — deployment artifacts', () => {
  const repoRoot = join(process.cwd(), '..', '..');

  it('16. nginx replaces the forwarded chain instead of appending to it', () => {
    const conf = readFileSync(join(repoRoot, 'deploy', 'nginx.conf'), 'utf8');
    const active = conf
      .split('\n')
      .filter((line) => line.trim().length > 0 && !line.trim().startsWith('#'));
    expect(active).toContain('        proxy_set_header X-Forwarded-For $remote_addr;');
    expect(active.some((line) => line.includes('$proxy_add_x_forwarded_for'))).toBe(false);
    expect(active).toContain('    include /etc/nginx/wasit/real-ip.conf;');
  });

  it('17. the shipped real_ip snippet trusts nothing', () => {
    const snippet = readFileSync(join(repoRoot, 'deploy', 'nginx', 'wasit-real-ip.conf'), 'utf8');
    const active = snippet
      .split('\n')
      .filter((line) => line.trim().length > 0 && !line.trim().startsWith('#'));
    expect(active).toHaveLength(0);
  });

  it('18. compose declares the single proxy hop and a single-address allowlist', () => {
    const compose = readFileSync(join(repoRoot, 'docker-compose.yml'), 'utf8');
    expect(compose).toContain('TRUSTED_PROXY_HOPS: ${TRUSTED_PROXY_HOPS:-1}');
    expect(compose).toContain('TRUSTED_PROXY_CIDRS: ${TRUSTED_PROXY_CIDRS:-172.28.0.10/32}');
    expect(compose).toContain('ipv4_address: 172.28.0.10');
    expect(compose).not.toContain('172.28.0.0/24\n      TRUSTED');
  });
});

describe('EDGE-02 — misconfiguration is observable', () => {
  it('19. counts forwarded headers that arrived but were ignored', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 0, TRUSTED_PROXY_CIDRS: '' }, async () => {
      await resolved(PROXY, proxyChain(CLIENT_A));
      await resolved(PROXY, proxyChain(CLIENT_B));
      const diagnostics = clientIpDiagnostics();
      expect(diagnostics.mode).toBe('socket');
      expect(diagnostics.forwardedSeen).toBe(2);
      expect(diagnostics.forwardedIgnored).toBe(2);
    });
  });

  it('20. reports the forwarded mode only when a chain is actually configured', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () => {
      const diagnostics = clientIpDiagnostics();
      expect(diagnostics.mode).toBe('forwarded');
      expect(diagnostics.hops).toBe(1);
      expect(diagnostics.trustedProxies).toBe(1);
    });
  });
});

describe('EDGE-02 — review findings (strict literals, canonical keys, exposure)', () => {
  it('21. rejects chain tokens that only look like IPv6 and fails closed', async () => {
    for (const token of [':::::', ':::', '1:2:3:4:5:6:7:8:9']) {
      expect(parseForwardedFor(token), token).toBeNull();
    }
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'x-forwarded-for': ':::::' }),
    );
    expect(ip).toBeNull();
    expect(clientIpDiagnostics().chainRejected).toBe(1);
  });

  it('22. one IPv6 address yields one key whichever spelling arrived', () => {
    const forms = ['2001:DB8::1', '2001:db8::1', '2001:0db8:0000::1', '2001:0db8:0:0:0:0:0:1'];
    expect(new Set(forms.map((form) => canonicalIp(form)))).toEqual(new Set(['2001:db8::1']));
    expect(canonicalIp('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(canonicalIp('not-an-ip')).toBeNull();
  });

  it('23. a chain longer than the declared hops still selects the declared client', async () => {
    const ip = await withEnv({ TRUSTED_PROXY_HOPS: 2, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, () =>
      resolved(PROXY, { 'x-forwarded-for': `${FORGED}, ${CLIENT_A}, ${PROXY}` }),
    );
    expect(ip).toBe(CLIENT_A);
    expect(ip).not.toBe(FORGED);
  });

  it('24. the public health payload describes no topology and no volume', async () => {
    await withEnv({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: `${PROXY}/32` }, async () => {
      await resolved(PROXY, proxyChain(CLIENT_A));
      const res = await app.request('/api/health/channels');
      expect(res.status).toBe(200);
      const body = (await res.json()) as { clientIp: Record<string, unknown> };
      expect(Object.keys(body.clientIp).sort()).toEqual([
        'chainRejected',
        'forwardedHeadersIgnored',
        'forwardedHeadersSeen',
        'mode',
      ]);
      expect(body.clientIp.mode).toBe('forwarded');
      expect(body.clientIp.forwardedHeadersSeen).toBe(true);
      expect(JSON.stringify(body)).not.toContain('203.0.113');
    });
    expect(publicClientIpDiagnostics()).not.toHaveProperty('hops');
    expect(publicClientIpDiagnostics()).not.toHaveProperty('trustedProxies');
  });

  it('25. the full diagnostics are staff-only', async () => {
    const anonymous = await app.request('/api/admin/observability/client-ip');
    expect(anonymous.status).toBe(401);

    const id = randomUUID();
    const email = `edge02-admin-${randomUUID()}@wasit.tn`;
    const password = 'Passw0rd!Edge02';
    await db.insert(users).values({
      id,
      email,
      passwordHash: await argon2.hash(password),
      firstName: 'edge02',
      isActive: true,
      emailVerified: true,
    });
    const [roleRow] = await db.select().from(roles).where(eq(roles.name, 'SUPER_ADMIN')).limit(1);
    if (roleRow) await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: roleRow.id });

    const login = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];

    const res = await app.request('/api/admin/observability/client-ip', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data).toMatchObject({ mode: expect.any(String), hops: expect.any(Number), trustedProxies: expect.any(Number) });

    await db.delete(users).where(eq(users.id, id));
  });
});
