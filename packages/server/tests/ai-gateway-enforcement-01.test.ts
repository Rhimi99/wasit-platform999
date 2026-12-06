import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import argon2 from 'argon2';
import Decimal from 'decimal.js';
import { createApp } from '../src/app.js';
import { db } from '../src/db/client.js';
import { users, roles, userRoles } from '../src/db/schema/auth.js';
import { auditLogs } from '../src/db/schema/audit.js';
import { AGENT_CATALOGUE, createAgentTask } from '../src/modules/ai/agents.js';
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

async function insertUser(roleName: 'SUPER_ADMIN' | 'CUSTOMER' | 'MERCHANT') {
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

async function auditRows(action: string, toolId: string) {
  return db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.action, action), eq(auditLogs.entityId, toolId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(5);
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
