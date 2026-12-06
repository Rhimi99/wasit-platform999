/**
 * Stable ids for the per-agent gateway tools.
 *
 * Every agent run is a tool invocation (`agent.<key>.run`). Keeping the id
 * derivation in a dependency-free module lets the registry, the handlers, the
 * runner and the executors agree without an import cycle.
 */
export const AGENT_TOOL_PREFIX = 'agent.';
export const AGENT_TOOL_SUFFIX = '.run';

/** The gateway tool id that runs `agentKey`. */
export function agentToolId(agentKey: string): string {
  return `${AGENT_TOOL_PREFIX}${agentKey}${AGENT_TOOL_SUFFIX}`;
}

/** The agent key behind a tool id, or `null` when the id is not an agent tool. */
export function agentKeyFromToolId(toolId: string): string | null {
  if (!toolId.startsWith(AGENT_TOOL_PREFIX) || !toolId.endsWith(AGENT_TOOL_SUFFIX)) return null;
  const key = toolId.slice(AGENT_TOOL_PREFIX.length, -AGENT_TOOL_SUFFIX.length);
  return key.length > 0 ? key : null;
}
