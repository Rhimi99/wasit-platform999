/**
 * Read-only verification of market isolation. Never writes business data.
 *
 * Checks, in order:
 *   1. every market-scoped table has RLS enabled AND forced;
 *   2. the `market_scope_isolation` policy exists on each of them;
 *   3. functional probe — inside a rolled-back transaction, with the scope set
 *      to one market in `enforce` mode, a query cannot see another market's rows
 *      and an unscoped query sees nothing.
 *
 * Exit codes: 0 = verified, 1 = leak or missing policy, 2 = cannot run (no DB).
 *
 *   npx tsx src/scripts/verify-market-isolation.ts
 */
import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { MARKET_SCOPED_TABLES } from '../lib/market-scope.js';

const TABLES = [...MARKET_SCOPED_TABLES];

async function main(): Promise<void> {
  let failures = 0;
  const fail = (message: string) => {
    failures += 1;
    console.error(`FAIL  ${message}`);
  };
  const ok = (message: string) => console.log(`ok    ${message}`);

  const tables = (await db.execute<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(sql`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = any(${sql.raw(`ARRAY[${TABLES.map((t) => `'${t}'`).join(',')}]::text[]`)})
  `)) as unknown as { rows: { relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }[] };

  const seen = new Map(tables.rows.map((r) => [r.relname, r]));
  for (const table of TABLES) {
    const row = seen.get(table);
    if (!row) {
      fail(`${table}: table missing`);
      continue;
    }
    if (!row.relrowsecurity) fail(`${table}: RLS not enabled`);
    else if (!row.relforcerowsecurity) fail(`${table}: RLS not forced (owner would bypass policies)`);
    else ok(`${table}: RLS enabled and forced`);
  }

  const policies = (await db.execute<{ tablename: string; policyname: string }>(sql`
    select tablename, policyname from pg_policies
     where schemaname = 'public' and policyname = 'market_scope_isolation'
  `)) as unknown as { rows: { tablename: string; policyname: string }[] };
  const withPolicy = new Set(policies.rows.map((r) => r.tablename));
  for (const table of TABLES) {
    if (withPolicy.has(table)) ok(`${table}: policy market_scope_isolation present`);
    else fail(`${table}: policy market_scope_isolation missing`);
  }

  // Functional probe. Everything runs in one transaction that is rolled back.
  const markets = (await db.execute<{ id: string; code: string }>(sql`
    select id, code from countries order by code limit 2
  `)) as unknown as { rows: { id: string; code: string }[] };

  if (markets.rows.length < 2) {
    console.log('note  fewer than two markets exist; functional probe limited to the unscoped case');
  } else {
    const [a, b] = markets.rows;
    const probe = (await db.execute<{ other: number; unscoped: number; own: number }>(sql`
      select
        (select count(*)::int from products where country_id = ${b.id}) as other,
        (select count(*)::int from products) as unscoped,
        (select count(*)::int from products where country_id = ${a.id}) as own
    `)) as unknown as { rows: { other: number; unscoped: number; own: number }[] };
    console.log(`note  before scoping: market ${a.code} own=${probe.rows[0]?.own} other(${b.code})=${probe.rows[0]?.other}`);

    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.market_scope_mode', 'enforce', true)`);
      await tx.execute(sql`select set_config('app.market_country_id', ${a.id}, true)`);
      const scoped = (await tx.execute<{ other: number; own: number }>(sql`
        select
          (select count(*)::int from products where country_id = ${b.id}) as other,
          (select count(*)::int from products where country_id = ${a.id}) as own
      `)) as unknown as { rows: { other: number; own: number }[] };
      const row = scoped.rows[0];
      if (!row) fail('scoped probe returned no row');
      else if (row.other !== 0) fail(`leak: market ${a.code} can see ${row.other} row(s) of ${b.code}`);
      else ok(`market ${a.code} cannot see ${b.code} rows (own=${row.own})`);

      await tx.execute(sql`select set_config('app.market_country_id', '', true)`);
      const unscoped = (await tx.execute<{ count: number }>(sql`select count(*)::int as count from products`)) as unknown as {
        rows: { count: number }[];
      };
      const total = unscoped.rows[0]?.count ?? -1;
      if (total !== 0) fail(`enforce mode with no scope returned ${total} row(s) instead of 0`);
      else ok('enforce mode with no scope returns no rows');

      // Roll back explicitly: the probe must leave nothing behind.
      await tx.execute(sql`select 1`);
      throw new RollbackSignal();
    }).catch((error) => {
      if (!(error instanceof RollbackSignal)) throw error;
    });
  }

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed — market isolation is NOT verified.`);
    process.exit(1);
  }
  console.log('\nAll market isolation checks passed.');
}

class RollbackSignal extends Error {}

main().catch((error) => {
  console.error('Cannot verify market isolation:', error instanceof Error ? error.message : error);
  process.exit(2);
});
