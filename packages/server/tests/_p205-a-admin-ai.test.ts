import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db, closeDb } from '../src/db/client.js';
import { roles, userRoles, users } from '../src/db/schema/auth.js';

/**
 * P2-05 audit — axis 1 (GM/admin) and axis 2 (AI layer).
 * Temporary audit harness: deleted after the audit run, never committed.
 */

const app = createApp();
let ipCounter = 100;
function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

function makeClient(ip = nextIp()) {
  let cookie = '';
  return {
    async req(path: string, options: { method?: string; body?: unknown } = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': ip };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await app.request(path, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { res, data: data as any, status: res.status };
    },
  };
}
type Client = ReturnType<typeof makeClient>;

const unique = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function register(c: Client, role: 'CUSTOMER' | 'SUPPLIER' | 'MERCHANT' | 'COMPANY'): Promise<string> {
  const email = `${unique('p205')}@wasit.tn`;
  const r = await c.req('/api/auth/register', {
    method: 'POST',
    body: { email, password: 'StrongPass123!', firstName: 'Audit', lastName: role, role },
  });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  const login = await c.req('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'StrongPass123!', allowUnverifiedEmail: true },
  });
  expect(login.status, JSON.stringify(login.data)).toBe(200);
  const me = await c.req('/api/auth/me');
  expect(me.status).toBe(200);
  return (me.data.data as { id: string }).id;
}

async function staffClient(roleName: 'ADMIN' | 'SUPER_ADMIN') {
  const c = makeClient();
  const id = await register(c, 'CUSTOMER');
  const [role] = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);
  expect(role, `role ${roleName} seeded`).toBeTruthy();
  await db.delete(userRoles).where(eq(userRoles.userId, id));
  await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: role.id });
  // Re-login so the session carries the new role set.
  const relogin = await c.req('/api/auth/logout', { method: 'POST' }).catch(() => null);
  void relogin;
  const c2 = makeClient();
  const email = (await db.select({ email: users.email }).from(users).where(eq(users.id, id)))[0].email;
  const login = await c2.req('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'StrongPass123!', allowUnverifiedEmail: true },
  });
  expect(login.status, JSON.stringify(login.data)).toBe(200);
  return { client: c2, id };
}

describe('P2-05 axis 1 — GM / admin surfaces', () => {
  it('separates SUPER_ADMIN from ADMIN on the staff desk', async () => {
    const su = await staffClient('SUPER_ADMIN');
    const admin = await staffClient('ADMIN');

    const suList = await su.client.req('/api/admin/staff');
    expect(suList.status, JSON.stringify(suList.data)).toBe(200);

    const adminList = await admin.client.req('/api/admin/staff');
    expect(adminList.status).toBe(403);

    const escalate = await su.client.req('/api/admin/staff', {
      method: 'POST',
      body: { email: `${unique('p205-esc')}@wasit.tn`, role: 'SUPER_ADMIN' },
    });
    expect(escalate.status, JSON.stringify(escalate.data)).toBe(422);

    const create = await su.client.req('/api/admin/staff', {
      method: 'POST',
      body: { email: `${unique('p205-ok')}@wasit.tn`, role: 'SUPPORT' },
    });
    expect(create.status, JSON.stringify(create.data)).toBe(201);

    const gm = await su.client.req('/api/admin/gm/overview');
    expect([200, 404]).toContain(gm.status);
  });

  it('refuses anonymous and customer access to admin surfaces', async () => {
    const anon = makeClient();
    expect((await anon.req('/api/admin/staff')).status).toBe(401);
    expect((await anon.req('/api/admin/gm/overview')).status).toBe(401);

    const customer = makeClient();
    await register(customer, 'CUSTOMER');
    expect((await customer.req('/api/admin/staff')).status).toBe(403);
    expect((await customer.req('/api/admin/gm/overview')).status).toBe(403);
    expect((await customer.req('/api/admin/ai/copilot/requests')).status).toBe(403);
  });
});

describe('P2-05 axis 2 — 20 agents, copilot, kill switch', () => {
  it('lists 20 agents, 20 executors, and copilot outside the count', async () => {
    const su = await staffClient('SUPER_ADMIN');
    const r = await su.client.req('/api/ai/agents');
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const agents = r.data.data.agents as Array<{ key: string; executable: boolean; isSupervisor?: boolean }>;
    const counts = r.data.data.counts as { total: number; specialised: number; supervisor: number; executable: number };
    expect(counts.specialised).toBe(20);
    expect(counts.supervisor).toBe(1);
    expect(counts.executable).toBe(20);
    expect(agents).toHaveLength(21);
    expect(agents.filter((a) => a.executable)).toHaveLength(20);
    expect(r.data.data.copilot).toBeTruthy();
  });

  it('executes every agent and returns a real result', async () => {
    let su = await staffClient('SUPER_ADMIN');
    const approver = await staffClient('ADMIN');
    const list = await su.client.req('/api/ai/agents');
    const agents = (list.data.data.agents as Array<{ key: string; executable: boolean }>).filter((a) => a.executable);

    const summary: string[] = [];
    let index = 0;
    for (const agent of agents) {
      index += 1;
      // The per-user AI ceiling is real; rotate the requester so the sweep
      // measures each agent instead of the limiter.
      if (index % 8 === 1 && index > 1) su = await staffClient('SUPER_ADMIN');
      const created = await su.client.req(`/api/ai/agents/${agent.key}/tasks`, {
        method: 'POST',
        body: { input: { periodDays: 30, locale: 'ar' } },
      });
      expect([201], `${agent.key}: ${JSON.stringify(created.data)}`).toContain(created.status);
      let task = created.data.data as { id: string; status: string; result: unknown };
      if (task.status === 'awaiting_approval') {
        const approved = await approver.client.req(`/api/ai/tasks/${task.id}/approve`, {
          method: 'POST',
          body: { decision: 'APPROVE', reason: 'P2-05 audit' },
        });
        expect(approved.status, `${agent.key}: ${JSON.stringify(approved.data)}`).toBe(200);
        task = approved.data.data as { id: string; status: string; result: unknown };
      }
      const fetched = await su.client.req(`/api/ai/tasks/${task.id}`);
      expect(fetched.status).toBe(200);
      const final = fetched.data.data as { status: string; result: unknown };
      summary.push(`${agent.key}=${final.status}`);
      expect(['succeeded', 'approved', 'awaiting_approval'], `${agent.key} -> ${final.status}`).toContain(final.status);
      if (final.status !== 'awaiting_approval') expect(final.result, `${agent.key} result`).toBeTruthy();
    }
    // eslint-disable-next-line no-console
    console.log('[P2-05 agents]', summary.join(' '));
  }, 180_000);

  it('routes a coordinated request through copilot without self-approval', async () => {
    const su = await staffClient('SUPER_ADMIN');
    const created = await su.client.req('/api/admin/ai/copilot/requests', {
      method: 'POST',
      body: { request: 'حلّل أداء المنصة هذا الشهر واقترح ثلاث خطوات لتحسين المبيعات', locale: 'ar' },
    });
    expect([200, 201], JSON.stringify(created.data)).toContain(created.status);
    const view = created.data.data as { report: { runId: string } | null; needsClarification: boolean };
    expect(view.report, JSON.stringify(created.data)).toBeTruthy();
    const fetched = await su.client.req(`/api/admin/ai/copilot/requests/${view.report!.runId}`);
    expect(fetched.status).toBe(200);
    const run = fetched.data.data as { steps: Array<{ status: string; requiresApproval?: boolean; approvedBy?: string | null }> };
    expect(Array.isArray(run.steps)).toBe(true);
    for (const step of run.steps) {
      if (step.status === 'succeeded') expect(step.approvedBy ?? null).toBeTruthy();
    }
    // eslint-disable-next-line no-console
    console.log('[P2-05 copilot]', JSON.stringify({ runId: view.report!.runId, status: fetched.data.data.status, steps: run.steps.map((s) => `${s.status}/${s.requiresApproval ?? false}`) }));
  }, 120_000);

  it('stops the whole fleet with the global kill switch and restores it', async () => {
    const su = await staffClient('SUPER_ADMIN');
    const before = await su.client.req('/api/admin/ai/execution-switch');
    expect(before.status, JSON.stringify(before.data)).toBe(200);
    try {
      const stop = await su.client.req('/api/admin/ai/execution-switch/global', {
        method: 'POST',
        body: { stopped: true, reason: 'P2-05 audit drill' },
      });
      expect([200, 201], JSON.stringify(stop.data)).toContain(stop.status);
      const blocked = await su.client.req('/api/ai/agents/analytics-agent/tasks', {
        method: 'POST',
        body: { input: { periodDays: 7 } },
      });
      expect(blocked.status).toBeGreaterThanOrEqual(400);
      // eslint-disable-next-line no-console
      console.log('[P2-05 killswitch] blocked with', blocked.status, JSON.stringify(blocked.data?.error?.code ?? null));
    } finally {
      const resume = await su.client.req('/api/admin/ai/execution-switch/global', {
        method: 'POST',
        body: { stopped: false, reason: 'P2-05 audit drill end' },
      });
      expect([200, 201]).toContain(resume.status);
    }
    const after = await su.client.req('/api/ai/agents/analytics-agent/tasks', {
      method: 'POST',
      body: { input: { periodDays: 7 } },
    });
    expect([201], JSON.stringify(after.data)).toContain(after.status);
  }, 120_000);
});

afterAll(async () => {
  await closeDb();
});
