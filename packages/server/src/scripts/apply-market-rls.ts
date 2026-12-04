/**
 * Applies the market-isolation RLS artifact (`src/db/rls/market_isolation.sql`).
 *
 * Deliberately manual: schema changes require explicit owner approval, so this
 * script refuses to run unless `APPLY_MARKET_RLS=yes` is set. It is idempotent
 * (ENABLE/FORCE + DROP POLICY IF EXISTS + CREATE POLICY).
 *
 *   APPLY_MARKET_RLS=yes npx tsx src/scripts/apply-market-rls.ts
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import '../lib/env.js';

const here = dirname(fileURLToPath(import.meta.url));
const SQL_PATH = resolve(here, '../db/rls/market_isolation.sql');

async function main(): Promise<void> {
  if (process.env.APPLY_MARKET_RLS !== 'yes') {
    console.error('Refusing to apply RLS: set APPLY_MARKET_RLS=yes after owner approval.');
    process.exit(2);
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL is required.');
    process.exit(2);
  }

  const sqlText = readFileSync(SQL_PATH, 'utf8');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // Simple query protocol: the file contains several statements and a DO block.
    await client.query(sqlText);
    const { rows } = await client.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = any($1::text[])
        order by c.relname`,
      [[
        'products',
        'suppliers',
        'merchants',
        'companies',
        'policies',
        'country_policy_gaps',
        'tax_jurisdictions',
      ]],
    );
    for (const row of rows) {
      console.log(`${row.relname}: rls=${row.relrowsecurity} force=${row.relforcerowsecurity}`);
    }
    console.log('Market isolation policies applied. Run verify-market-isolation.ts next.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
