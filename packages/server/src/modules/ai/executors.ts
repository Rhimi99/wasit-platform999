import type { DB } from '../../db/client';
import type { AgentDefinition } from '../../lib/ai/types';
import { getAgentRunContext, requireAction } from '../../lib/ai/agent-run-context';
import { invokeTool, ToolGatewayError } from '../../lib/ai/tool-gateway';
import { agentToolId } from '../../lib/ai/agent-tool-ids';
import {
  EXECUTABLE_AGENT_KEYS,
  EXECUTOR_ACTION,
  type AgentExecutorResult,
} from './agent-implementations';

export { EXECUTABLE_AGENT_KEYS, EXECUTOR_ACTION };
export type { AgentExecutorResult };

/**
 * The single public entry point for running an agent task.
 *
 * Phase 1 — Tool Gateway enforcement: an agent run is a gateway tool invocation
 * (`agent.<key>.run`). There is no second path to the implementations: they live
 * in `agent-implementations.ts`, refuse to run outside a gateway handler, and
 * are not imported by any other module.
 *
 * What the gateway enforces on every run, in order, before a single row is read:
 *  1. the tool is registered (unknown/unbound ids are inert);
 *  2. the platform kill switch is ON for this agent;
 *  3. a trusted run context exists (identity never comes from task input);
 *  4. the run's server-derived grant list contains this agent's tool;
 *  5. the requester's roles satisfy the tool's permission;
 *  6. the arguments satisfy the tool schema;
 *  7. every table the agent may read is inside its A2 scope contract;
 *  8. the per-run cost ceiling is not exhausted;
 *  9. the run is audited (`AI.TOOL_EXECUTED` / `AI.TOOL_REFUSED`).
 */
export async function executeAgentTask(
  db: DB,
  agent: AgentDefinition,
  input: Record<string, unknown>,
): Promise<AgentExecutorResult> {
  // Trusted capability gate (AI-INTEG-P3-T2), kept from the pre-gateway design:
  // the action id is the executor's own code literal and the grant list is read
  // from the trusted context, never from `input`.
  requireAction(EXECUTOR_ACTION[agent.key] ?? agent.key);

  const ctx = getAgentRunContext();
  // Defence in depth: the gateway derives the tool id from the definition passed
  // here, so a mismatched pair must be refused explicitly rather than relying on
  // the grant list alone.
  if (ctx && ctx.agentKey !== agent.key) {
    throw new ToolGatewayError(
      'AGENT_MISMATCH',
      `Agent "${agent.key}" cannot run under a run context for "${ctx.agentKey}"`,
      agentToolId(agent.key),
    );
  }

  const result = await invokeTool(db, agentToolId(agent.key), { input }, { taskId: ctx?.taskId });
  return result.data as unknown as AgentExecutorResult;
}
