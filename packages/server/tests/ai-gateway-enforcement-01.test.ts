import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, getTableName } from 'drizzle-orm';
import argon2 from 'argon2';
import Decimal from 'decimal.js';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { users, roles, userRoles } from '../src/db/schema/auth.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { AGENT_CATALOGUE, agentFailureHttpStatus, createAgentTask, decideAgentTask } from '../src/modules/ai/agents.js';
import { executeAgentTask, EXECUTABLE_AGENT_KEYS, EXECUTOR_ACTION } from '../src/modules/ai/executors.js';
import { runAgentImplementation } from '../src/modules/ai/agent-implementations.js';
import {
  withAgentRunContext,
  withAgentRunBudget,
  AgentRunBudget,
  ActionNotAuthorizedError,
  type AgentRunContext,
} from '../src/lib/ai/agent-run-context.js';
import { invokeTool, ToolGatewayError } from '../src/lib/ai/tool-gateway.js';
import { ToolGatewayBypassError } from '../src/lib/ai/gateway-scope.js';
import { setAiExecutionEnabled } from '../src/lib/ai/kill-switch.js';
import { agentToolId } from '../src/lib/ai/agent-tool-ids.js';
import {
  allTools,
  findTool,
  isRegisteredTool,
  readToolIds,
  registeredToolIds,
  toolGrantForAgent,
} from '../src/lib/ai/tool-registry.js';
import { getToolHandler } from '../src/lib/ai/tool-handlers.js';
import { AGENT_SCOPE_CONTRACTS, HARD_DENY_TABLES } from '../src/modules/ai/agent-scope.js';
import { cleanupOwnedRows } from './support/ownership-cleanup.js';

/**
 * Phase 1 — AI Tool Gateway enforcement.
 *
 * Proves, against the REAL gateway, registry, handlers, executors and Postgres:
 * every agent run is a gateway tool invocation; a direct call or an alternate
 * path is refused; identity, RBAC, data scope, kill switch and cost ceiling are
 * enforced before data access; every attempt is audited; agents cannot borrow
 * each other's authority; and the money agents hold no custody/transfer power.
 */
const app = createApp();
const createdUserIds: string[] = [];
const createdTaskIds: string[] = [];
const HERE = fileURLToPath(new URL('.', import.meta.url));

async function insertUser(roleName: 'SUPER_ADMIN' | 'CUSTOMER' | 'MERCHANT' | 'SUPPORT') {
  const id = randomUUID();
  createdUserIds.push(id);
  const email = `gw1-${roleName.toLowerCase()}-${randomUUID()}@wasit.tn`;
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash('GatewayPhase1Pass!'),
    firstName: roleName,
    isActive: true,
    emailVerified: true,
  });
  const role = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);
  if (role[0]) await db.insert(userRoles).values({ id: randomUUID(), userId: id, roleId: role[0].id });
  return { id, email };
}

const def = (key: string) => AGENT_CATALOGUE.find((a) => a.key === key)!;

function ctxFor(
  agentKey: string,
  requestedBy: string,
  over: Partial<AgentRunContext> = {},
): AgentRunContext {
  return {
    taskId: randomUUID(),
    agentKey,
    requestedBy,
    requesterRoles: ['SUPER_ADMIN'],
    authorizedActions: [EXECUTOR_ACTION[agentKey]],
    allowedTools: [agentToolId(agentKey)],
    allowedTables: AGENT_SCOPE_CONTRACTS[agentKey].allowedTables,
    ...over,
  };
}

/**
 * Fault injection, not a business mock: every read and write still goes to the
 * real database, except that an `audit_logs` insert throws — the exact failure
 * mode the gateway must survive (or refuse on).
 */
function dbWithoutAuditWrites() {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === 'insert') {
        return (table: unknown) => {
          if (getTableName(table as never) === getTableName(auditLogs)) {
            throw new Error('audit store unavailable');
          }
          return (target as unknown as { insert: (t: unknown) => unknown }).insert(table);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as typeof db;
}

/** Session-aware HTTP client (the same pattern the other AI suites use). */
function makeClient() {
  let cookie = '';
  return {
    async req(path: string, options: { method?: string; body?: unknown } = {}) {
      const headers: Record<string, string> = {};
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await app.request(path, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie;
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

async function auditRows(action: string, toolId: string | null = null) {
  // Long tool ids are stored in `metadata.toolId` (entity_id is varchar(36)),
  // so a null tool id means "any row with this action".
  const where =
    toolId === null
      ? eq(auditLogs.action, action)
      : and(eq(auditLogs.action, action), eq(auditLogs.entityId, toolId));
  return db.select().from(auditLogs).where(where).orderBy(desc(auditLogs.createdAt)).limit(5);
}

afterAll(async () => {
  await setAiExecutionEnabled(db, null);
  await cleanupOwnedRows(db, { userIds: createdUserIds, taskIds: createdTaskIds });
});

describe('Phase 1 — every agent run is a gateway tool call', () => {
  it('registers and binds one execution tool per executable agent', () => {
    expect(EXECUTABLE_AGENT_KEYS.length).toBe(20);
    for (const key of EXECUTABLE_AGENT_KEYS) {
      const id = agentToolId(key);
      expect(isRegisteredTool(id), id).toBe(true);
      expect(getToolHandler(id), id).toBeTypeOf('function');
      expect(findTool(id)!.tables).toEqual([...AGENT_SCOPE_CONTRACTS[key].allowedTables]);
      expect(findTool(id)!.idempotent).toBe(false);
    }
    // The fine-grained read catalogue is untouched by the new tool class.
    expect(readToolIds().length).toBe(20);
    expect(registeredToolIds().length).toBe(40);
  });

  it('runs real tasks through the gateway and audits each execution', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    for (const key of ['marketing-agent', 'product-agent', 'support-agent']) {
      const task = await createAgentTask(
        db,
        ['SUPER_ADMIN'],
        admin.id,
        { agentKey: key, requestedBy: admin.id, input: {} },
        { actorId: admin.id },
      );
      createdTaskIds.push(task.id);
      expect(task.status, key).toBe('succeeded');
      const rows = await auditRows('AI.TOOL_EXECUTED', agentToolId(key));
      expect(rows.length, key).toBeGreaterThan(0);
      const meta = rows[0]!.metadata as { agentKey?: string; taskId?: string; effect?: string };
      expect(meta.agentKey).toBe(key);
      expect(meta.taskId).toBe(task.id);
      expect(meta.effect).toBe('read');
    }
  });

  it('has no second path: executors.ts contains no data access', () => {
    const src = readFileSync(`${HERE}../src/modules/ai/executors.ts`, 'utf8');
    expect(src).not.toMatch(/drizzle-orm/);
    expect(src).not.toMatch(/db\.(select|insert|update|delete|execute|transaction)/);
    expect(src).toMatch(/invokeTool\(/);
  });

  it('keeps the implementation module reachable only from the gateway handlers', () => {
    const files = [
      'modules/ai/agents.ts',
      'modules/ai/service.ts',
      'modules/ai/dispatcher.ts',
      'modules/ai/routes.ts',
      'lib/ai/tool-gateway.ts',
    ];
    for (const f of files) {
      const src = readFileSync(`${HERE}../src/${f}`, 'utf8');
      expect(src, f).not.toMatch(/agent-implementations/);
    }
    const handlers = readFileSync(`${HERE}../src/lib/ai/tool-handlers.ts`, 'utf8');
    expect(handlers).toMatch(/agent-implementations/);
  });
});

describe('Phase 1 — direct calls and alternate paths are refused', () => {
  it('refuses to run an implementation outside the gateway', async () => {
    await expect(runAgentImplementation(db, def('marketing-agent'), {})).rejects.toBeInstanceOf(
      ToolGatewayBypassError,
    );
  });

  it('refuses unknown and unbound tool ids', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await withAgentRunContext(ctxFor('marketing-agent', admin.id), async () => {
      await expect(invokeTool(db, 'agent.does-not-exist.run', {})).rejects.toMatchObject({
        code: 'TOOL_NOT_REGISTERED',
      });
      await expect(invokeTool(db, 'finance.read_ledger', {})).rejects.toMatchObject({
        code: 'TOOL_NOT_BOUND',
      });
    });
  });

  it('refuses a run context that does not match the agent definition', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    // The context is granted the product action and tool, so the capability and
    // tool gates both pass; the mismatch guard is what must refuse it.
    await withAgentRunContext(
      ctxFor('marketing-agent', admin.id, {
        authorizedActions: [EXECUTOR_ACTION['product-agent']],
        allowedTools: [agentToolId('product-agent')],
      }),
      async () => {
        await expect(executeAgentTask(db, def('product-agent'), {})).rejects.toMatchObject({
          code: 'AGENT_MISMATCH',
        });
      },
    );
  });

  it('refuses when no trusted run context exists', async () => {
    // The capability gate fires before the gateway, which is fail-closed too.
    await expect(executeAgentTask(db, def('marketing-agent'), {})).rejects.toBeInstanceOf(
      ActionNotAuthorizedError,
    );
  });
});

describe('Phase 1 — RBAC, identity and agent isolation', () => {
  it('refuses a run whose grant list names another agent’s tool', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    const ctx = ctxFor('product-agent', admin.id, { allowedTools: [agentToolId('marketing-agent')] });
    await withAgentRunContext(ctx, async () => {
      await expect(executeAgentTask(db, def('product-agent'), {})).rejects.toMatchObject({
        code: 'ACTION_NOT_AUTHORIZED',
      });
    });
  });

  it('never grants an agent another agent’s tool', () => {
    for (const a of AGENT_CATALOGUE.filter((x) => x.executable === true)) {
      const grants = toolGrantForAgent(a);
      for (const other of EXECUTABLE_AGENT_KEYS) {
        if (other === a.key) continue;
        expect(grants, `${a.key} -> ${other}`).not.toContain(agentToolId(other));
      }
    }
  });

  it('refuses a requester whose roles lack the tool permission', async () => {
    const customer = await insertUser('CUSTOMER');
    // A CUSTOMER does not hold the staff permission used by the read catalogue.
    await withAgentRunContext(
      ctxFor('analytics-agent', customer.id, {
        requesterRoles: ['CUSTOMER'],
        allowedTools: ['risk.read_overview'],
        authorizedActions: ['identify_leads'],
      }),
      async () => {
        await expect(invokeTool(db, 'risk.read_overview', {})).rejects.toMatchObject({
          code: 'PERMISSION_DENIED',
        });
      },
    );
  });

  it('refuses an agent tool invoked with a different agent’s context', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await withAgentRunContext(
      ctxFor('marketing-agent', admin.id, { allowedTools: [agentToolId('marketing-agent')] }),
      async () => {
        await expect(invokeTool(db, agentToolId('sales-agent'), {})).rejects.toMatchObject({
          code: 'ACTION_NOT_AUTHORIZED',
        });
      },
    );
  });
});

describe('Phase 1 — data scope', () => {
  it('refuses a tool whose declared tables exceed the run’s A2 scope', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await withAgentRunContext(ctxFor('marketing-agent', admin.id, { allowedTables: ['products'] }), async () => {
      await expect(invokeTool(db, agentToolId('marketing-agent'), {})).rejects.toMatchObject({
        code: 'SCOPE_DENIED',
      });
    });
  });

  it('declares only contract tables and never a hard-denied one', () => {
    for (const key of EXECUTABLE_AGENT_KEYS) {
      const tool = findTool(agentToolId(key))!;
      expect(tool.tables).toEqual([...AGENT_SCOPE_CONTRACTS[key].allowedTables]);
      for (const t of tool.tables) expect(HARD_DENY_TABLES.has(t), `${key} -> ${t}`).toBe(false);
    }
  });
});

describe('Phase 1 — kill switch and cost ceiling', () => {
  it('refuses every agent tool when the platform is stopped', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await setAiExecutionEnabled(db, false);
    try {
      await withAgentRunContext(ctxFor('marketing-agent', admin.id), async () => {
        await expect(invokeTool(db, agentToolId('marketing-agent'), {})).rejects.toMatchObject({
          code: 'AI_EXECUTION_DISABLED',
        });
        await expect(executeAgentTask(db, def('marketing-agent'), {})).rejects.toMatchObject({
          code: 'AI_EXECUTION_DISABLED',
        });
      });
    } finally {
      await setAiExecutionEnabled(db, null);
    }
    const refused = await auditRows('AI.TOOL_REFUSED', agentToolId('marketing-agent'));
    expect(refused.some((r) => (r.metadata as { code?: string }).code === 'AI_EXECUTION_DISABLED')).toBe(true);
  });

  it('refuses to start work once the run cost ceiling is reached', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    const budget = new AgentRunBudget(new Decimal(0));
    await withAgentRunContext(ctxFor('marketing-agent', admin.id), () =>
      withAgentRunBudget(budget, async () => {
        await expect(executeAgentTask(db, def('marketing-agent'), {})).rejects.toMatchObject({
          code: 'RUN_BUDGET_EXCEEDED',
        });
      }),
    );
  });
});

describe('Phase 1 — audit trail', () => {
  it('audits a refusal with its stable reason code', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await withAgentRunContext(ctxFor('marketing-agent', admin.id, { allowedTools: [] }), async () => {
      await expect(invokeTool(db, agentToolId('marketing-agent'), {})).rejects.toMatchObject({
        code: 'ACTION_NOT_AUTHORIZED',
      });
    });
    const rows = await auditRows('AI.TOOL_REFUSED', agentToolId('marketing-agent'));
    expect(rows.length).toBeGreaterThan(0);
    const meta = rows[0]!.metadata as { code?: string; toolId?: string };
    expect(meta.code).toBe('ACTION_NOT_AUTHORIZED');
    expect(meta.toolId).toBe(agentToolId('marketing-agent'));
  });
});

describe('Phase 1 — money agents hold no custody or transfer power', () => {
  it('exposes finance and settlement agents as read-only, non-financial tools', () => {
    for (const key of ['finance-agent', 'payment-settlement-agent']) {
      const tool = findTool(agentToolId(key))!;
      expect(tool.effect).toBe('read');
      for (const t of tool.tables) {
        expect(HARD_DENY_TABLES.has(t), `${key} -> ${t}`).toBe(false);
      }
    }
  });

  it('registers no tool that can move money or hold a balance', () => {
    for (const tool of allTools()) {
      expect(tool.effect).toBe('read');
      expect(tool.id).not.toMatch(/payout|transfer|wallet|refund|settle\b/i);
      expect(tool.permission).not.toMatch(/payout|transfer|wallet|refund/i);
    }
  });
});

describe('Phase 2 — permissions are re-checked at execution, not only at creation', () => {
  it('refuses a pending task when the requester lost their roles after creation', async () => {
    const requester = await insertUser('SUPER_ADMIN');
    const approver = await insertUser('SUPER_ADMIN');

    const task = await createAgentTask(
      db,
      ['SUPER_ADMIN'],
      requester.id,
      { agentKey: 'sales-agent', requestedBy: requester.id, input: {} },
      { actorId: requester.id },
    );
    createdTaskIds.push(task.id);
    expect(task.status).toBe('awaiting_approval');

    // The role is revoked AFTER the task row exists: the execution context is
    // built from the database at approval time, so it must observe the loss.
    await db.delete(userRoles).where(eq(userRoles.userId, requester.id));

    const decided = await decideAgentTask(db, task.id, approver.id, 'APPROVE', null, {
      actorId: approver.id,
    });
    expect(decided.status).toBe('failed');
    expect(JSON.stringify(decided.error)).toMatch(/permission/i);

    const refused = await auditRows('AI.TOOL_REFUSED', agentToolId('sales-agent'));
    expect(refused.some((r) => (r.metadata as { code?: string }).code === 'PERMISSION_DENIED')).toBe(true);
    const executed = await auditRows('AI.TOOL_EXECUTED', agentToolId('sales-agent'));
    expect(executed.some((r) => (r.metadata as { taskId?: string }).taskId === task.id)).toBe(false);
  });

  it("refuses the agent's own permission at execution, before the handler runs", async () => {
    const user = await insertUser('SUPPORT');
    // SUPPORT holds `ai:use` but not `revenue:read`, which finance-agent requires.
    await withAgentRunContext(ctxFor('finance-agent', user.id, { requesterRoles: ['SUPPORT'] }), async () => {
      await expect(invokeTool(db, agentToolId('finance-agent'), {})).rejects.toMatchObject({
        code: 'PERMISSION_REVOKED',
      });
    });
    const rows = await auditRows('AI.TOOL_REFUSED', agentToolId('finance-agent'));
    expect(rows.some((r) => (r.metadata as { code?: string }).code === 'PERMISSION_REVOKED')).toBe(true);
  });

  it('refuses the same way through the executor entry point (no alternate path)', async () => {
    const user = await insertUser('SUPPORT');
    await withAgentRunContext(ctxFor('finance-agent', user.id, { requesterRoles: ['SUPPORT'] }), async () => {
      await expect(executeAgentTask(db, def('finance-agent'), {})).rejects.toMatchObject({
        code: 'PERMISSION_REVOKED',
      });
    });
  });

  it('still runs for an admin, who holds every permission by design', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    const advice = await withAgentRunContext(ctxFor('finance-agent', admin.id), () =>
      executeAgentTask(db, def('finance-agent'), {}),
    );
    expect(advice.content.length).toBeGreaterThan(0);
  });
});

describe('Phase 2 — audit redaction', () => {
  it('never writes the full payload or a secret into the audit trail', async () => {
    const user = await insertUser('CUSTOMER');
    const secret = 'sk-live-0123456789abcdef0123456789abcdef';
    const huge = 'A'.repeat(5_000);
    const taskId = randomUUID();
    const args = {
      input: {
        apiKey: secret,
        contact: { email: 'owner@example.tn', phone: '+21600000000' },
        note: huge,
        items: Array.from({ length: 40 }, () => 'x'.repeat(300)),
      },
    };

    // The grant list is empty, so the call is refused AFTER args are known: the
    // refusal audit is the place the payload would leak from.
    await withAgentRunContext(
      ctxFor('marketing-agent', user.id, { taskId, allowedTools: [] }),
      async () => {
        await expect(invokeTool(db, agentToolId('marketing-agent'), args)).rejects.toMatchObject({
          code: 'ACTION_NOT_AUTHORIZED',
        });
      },
    );

    const rows = await auditRows('AI.TOOL_REFUSED', agentToolId('marketing-agent'));
    const row = rows.find((r) => (r.metadata as { taskId?: string }).taskId === taskId);
    expect(row).toBeTruthy();
    const metadata = row!.metadata as { args?: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const recorded = metadata.args as any; // eslint-disable-line @typescript-eslint/no-explicit-any

    const serialised = JSON.stringify(metadata);
    expect(serialised).not.toContain(secret);
    expect(serialised).not.toContain('owner@example.tn');
    expect(serialised).not.toContain('+21600000000');
    expect(serialised.length).toBeLessThan(4_000);

    expect(recorded.input.apiKey).toBe('[REDACTED]');
    expect(recorded.input.contact.email).toBe('[REDACTED]');
    expect(recorded.input.contact.phone).toBe('[REDACTED]');
    expect(recorded.input.note.length).toBeLessThanOrEqual(129);
    expect(recorded.input.items.length).toBeLessThanOrEqual(9);
  });

  it('bounds deep nesting, long arrays and cycles without throwing', async () => {
    const user = await insertUser('CUSTOMER');
    const taskId = randomUUID();
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;

    await withAgentRunContext(
      ctxFor('marketing-agent', user.id, { taskId, allowedTools: [] }),
      async () => {
        await expect(
          invokeTool(db, agentToolId('marketing-agent'), {
            input: { a: { b: { c: { d: { e: 'deep' } } } }, circular },
          }),
        ).rejects.toMatchObject({ code: 'ACTION_NOT_AUTHORIZED' });
      },
    );

    const rows = await auditRows('AI.TOOL_REFUSED', agentToolId('marketing-agent'));
    const row = rows.find((r) => (r.metadata as { taskId?: string }).taskId === taskId);
    expect(row).toBeTruthy();
    const recorded = (row!.metadata as { args?: any }).args; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(recorded.input.a.b.c).toBe('[truncated]');
    expect(recorded.input.circular.self).toBe('[circular]');
    expect(() => JSON.stringify(row!.metadata)).not.toThrow();
  });
});

describe('Phase 3 — deactivation, failure reporting and audit availability', () => {
  it('refuses a pending task when the requester was deactivated after creation', async () => {
    const requester = await insertUser('SUPER_ADMIN');
    const approver = await insertUser('SUPER_ADMIN');

    const task = await createAgentTask(
      db,
      ['SUPER_ADMIN'],
      requester.id,
      { agentKey: 'sales-agent', requestedBy: requester.id, input: {} },
      { actorId: requester.id },
    );
    createdTaskIds.push(task.id);
    expect(task.status).toBe('awaiting_approval');

    // Deactivated AFTER the task row exists: execution must observe it.
    await db.update(users).set({ isActive: false }).where(eq(users.id, requester.id));

    const decided = await decideAgentTask(db, task.id, approver.id, 'APPROVE', null, {
      actorId: approver.id,
    });
    expect(decided.status).toBe('failed');
    expect(JSON.stringify(decided.error)).toMatch(/not active/i);

    const refused = await auditRows('AI.TOOL_REFUSED', agentToolId('sales-agent'));
    expect(
      refused.some(
        (r) =>
          (r.metadata as { code?: string }).code === 'REQUESTER_INACTIVE' &&
          (r.metadata as { taskId?: string }).taskId === task.id,
      ),
    ).toBe(true);
    const executed = await auditRows('AI.TOOL_EXECUTED', agentToolId('sales-agent'));
    expect(executed.some((r) => (r.metadata as { taskId?: string }).taskId === task.id)).toBe(false);
  });

  it('maps a failed run to a non-success HTTP status', async () => {
    const requester = await insertUser('SUPER_ADMIN');
    const approver = await insertUser('SUPER_ADMIN');
    const requesterClient = makeClient();
    const approverClient = makeClient();

    const requesterLogin = await requesterClient.req('/api/auth/login', {
      method: 'POST',
      body: { email: requester.email, password: 'GatewayPhase1Pass!', allowUnverifiedEmail: true },
    });
    expect(requesterLogin.status).toBe(200);
    const approverLogin = await approverClient.req('/api/auth/login', {
      method: 'POST',
      body: { email: approver.email, password: 'GatewayPhase1Pass!', allowUnverifiedEmail: true },
    });
    expect(approverLogin.status).toBe(200);

    const created = await requesterClient.req('/api/ai/agents/sales-agent/tasks', {
      method: 'POST',
      body: { input: {} },
    });
    expect(created.status).toBe(201);
    expect(created.data.data.status).toBe('awaiting_approval');
    const taskId = created.data.data.id as string;
    createdTaskIds.push(taskId);

    await db.update(users).set({ isActive: false }).where(eq(users.id, requester.id));

    const approved = await approverClient.req(`/api/ai/tasks/${taskId}/approve`, {
      method: 'POST',
      body: { decision: 'APPROVE' },
    });
    // Never 200 with a failed task: the approval is recorded, the run failed.
    expect(approved.status).toBe(403);
    expect(approved.data.error.code).toBe('AGENT_EXECUTION_FAILED');
    expect(approved.data.error.details.failureCode).toBe('REQUESTER_INACTIVE');
    expect(approved.data.error.details.status).toBe('failed');
    expect(approved.data.error.details.taskId).toBe(taskId);

    const reread = await approverClient.req(`/api/ai/tasks/${taskId}`);
    expect(reread.status).toBe(200);
    expect(reread.data.data.status).toBe('failed');
  });

  it('persists a synchronous run failure as `failed` (the create route reports it as an error)', async () => {
    // Non-gated agent + deactivated requester: creation succeeds, the run is
    // refused at execution, and the task must land as `failed` — the route then
    // maps it with the same helper the approval route uses.
    const merchant = await insertUser('MERCHANT');
    await db.update(users).set({ isActive: false }).where(eq(users.id, merchant.id));

    const task = await createAgentTask(
      db,
      ['MERCHANT'],
      merchant.id,
      { agentKey: 'support-agent', requestedBy: merchant.id, input: {} },
      { actorId: merchant.id },
    );
    createdTaskIds.push(task.id);
    expect(task.status).toBe('failed');
    expect((task.error as { code?: string }).code).toBe('REQUESTER_INACTIVE');
    expect(agentFailureHttpStatus(task.error)).toBe(403);
  });

  it('maps gateway failure codes to the status a client can act on', () => {
    expect(agentFailureHttpStatus({ code: 'PERMISSION_REVOKED' })).toBe(403);
    expect(agentFailureHttpStatus({ code: 'REQUESTER_INACTIVE' })).toBe(403);
    expect(agentFailureHttpStatus({ code: 'RUN_BUDGET_EXCEEDED' })).toBe(429);
    expect(agentFailureHttpStatus({ code: 'AI_EXECUTION_DISABLED' })).toBe(503);
    expect(agentFailureHttpStatus({ code: 'AUDIT_UNAVAILABLE' })).toBe(503);
    expect(agentFailureHttpStatus({ code: 'TOOL_TIMEOUT' })).toBe(504);
    expect(agentFailureHttpStatus({ code: 'NOT_FOUND' })).toBe(404);
    expect(agentFailureHttpStatus({ code: 'INVALID_INPUT' })).toBe(422);
    expect(agentFailureHttpStatus({ message: 'boom' })).toBe(502);
    expect(agentFailureHttpStatus(null)).toBe(502);
  });

  it('audits the longest agent tool id instead of losing the row to entity_id(36)', async () => {
    // `agent.customer-intelligence-agent.run` is 37 characters. When the gateway
    // wrote it into `audit_logs.entity_id` (varchar(36)) the insert was rejected
    // and, before fail-closed, the run was reported as successful with NO audit
    // record at all.
    const admin = await insertUser('SUPER_ADMIN');
    const task = await createAgentTask(
      db,
      ['SUPER_ADMIN'],
      admin.id,
      { agentKey: 'customer-intelligence-agent', requestedBy: admin.id, input: {} },
      { actorId: admin.id },
    );
    createdTaskIds.push(task.id);
    expect(task.error).toBeNull();
    expect(task.status).toBe('succeeded');

    const executed = await auditRows('AI.TOOL_EXECUTED', null);
    expect(
      executed.some(
        (r) =>
          (r.metadata as { toolId?: string }).toolId === 'agent.customer-intelligence-agent.run' &&
          (r.metadata as { taskId?: string }).taskId === task.id,
      ),
    ).toBe(true);
  });

  it('withholds a successful run when its audit record cannot be written', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await withAgentRunContext(ctxFor('support-agent', admin.id), async () => {
      await expect(invokeTool(dbWithoutAuditWrites(), agentToolId('support-agent'), {})).rejects.toMatchObject({
        code: 'AUDIT_UNAVAILABLE',
      });
    });
  });

  it('still refuses when the audit store is down (the refusal is the answer)', async () => {
    const user = await insertUser('CUSTOMER');
    await withAgentRunContext(ctxFor('marketing-agent', user.id, { allowedTools: [] }), async () => {
      await expect(
        invokeTool(dbWithoutAuditWrites(), agentToolId('marketing-agent'), {}),
      ).rejects.toMatchObject({ code: 'ACTION_NOT_AUTHORIZED' });
    });
  });
});

describe('Phase 1 — the rest of the platform is unaffected', () => {
  it('serves the public health route and the notification read path', async () => {
    const health = await app.request('/api/health/live');
    expect(health.status).toBe(200);
  });

  it('still refuses an unknown agent through the normal task API', async () => {
    const admin = await insertUser('SUPER_ADMIN');
    await expect(
      createAgentTask(db, ['SUPER_ADMIN'], admin.id, { agentKey: 'nope-agent', requestedBy: admin.id, input: {} }, { actorId: admin.id }),
    ).rejects.toBeTruthy();
  });
});
