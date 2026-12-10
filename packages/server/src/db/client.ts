import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
// Imported for its side effect: loads the environment (dotenv) before the
// connection string below is read. Without it, any entry point that reaches
// this module before `lib/env.js` runs builds the pool from `process.env` while
// it is still empty, silently ignoring the configured DATABASE_URL and falling
// back to the hardcoded development default.
import '../lib/env.js';
import * as schema from './schema/index';

const { Pool } = pg;

const connectionString = (() => {
  const configured = process.env.DATABASE_URL;
  if (configured) return configured;
  const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' || process.env.VITEST === '1';
  if (isTest) {
    // A test run must never reach the development database through this default.
    throw new Error('DATABASE_URL is not set; refusing to fall back to the development database in a test run');
  }
  return 'postgresql://wasit:wasit_dev_password@localhost:5432/wasit_dev';
})();

const pool = new Pool({ connectionString });

export const db = drizzle(pool, { schema });

export type DB = typeof db;

/**
 * Set on an agent-scoped handle (`withAgentDataScope`) and pointing at the raw
 * client. Platform plumbing that must read a table no agent may touch — AI
 * provider configuration — unwraps it with `platformDb`. Agent query builders
 * never expose this symbol, so an executor's own reads stay denied.
 */
export const PLATFORM_DB = Symbol.for('wasit.platformDb');

export function platformDb(handle: DB): DB {
  const raw = (handle as unknown as Record<symbol, DB | undefined>)[PLATFORM_DB];
  return raw ?? handle;
}

export async function closeDb(): Promise<void> {
  await pool.end();
}

export async function pingDb(): Promise<boolean> {
  await db.execute(sql`SELECT 1`);
  return true;
}