import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Marks the async execution of a Tool Gateway handler.
 *
 * The gateway is the ONLY caller allowed to run an agent execution or a tool
 * handler. This flag is set around the handler call and read by the guarded
 * entry points, so a direct import-and-call cannot reach the data-access code:
 * it throws `ToolGatewayBypassError` before touching the database.
 *
 * It lives in its own module to keep `tool-gateway` and the handler modules free
 * of an import cycle.
 */
const gatewayStorage = new AsyncLocalStorage<true>();

/** Thrown when data-access code is entered outside a gateway invocation. */
export class ToolGatewayBypassError extends Error {
  readonly code = 'GATEWAY_BYPASS';
  constructor(what: string) {
    super(`${what} may only run inside the AI Tool Gateway (invokeTool)`);
    this.name = 'ToolGatewayBypassError';
  }
}

/** True only while a gateway handler is executing on this async execution. */
export function isInsideToolGateway(): boolean {
  return gatewayStorage.getStore() === true;
}

/** Runs `fn` marked as a gateway execution. */
export function runInsideToolGateway<T>(fn: () => Promise<T>): Promise<T> {
  return gatewayStorage.run(true, fn);
}

/** Fail-closed entry guard for every module that can reach business data. */
export function assertInsideToolGateway(what: string): void {
  if (!isInsideToolGateway()) throw new ToolGatewayBypassError(what);
}
