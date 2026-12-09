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
import { randomUUID } from 'node:crypto';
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

  // RLS is only real for a role that cannot bypass it. A superuser or a
  // BYPASSRLS role would make every policy below decorative.
  const role = (await db.execute(sql`
    select current_user as name, rolsuper, rolbypassrls from pg_roles where rolname = current_user
  `)) as unknown as { rows: { name: string; rolsuper: boolean; rolbypassrls: boolean }[] };
  const who = role.rows[0];
  if (!who) fail('could not read the connecting role');
  else if (who.rolsuper) fail(`role ${who.name} is a SUPERUSER — it bypasses every RLS policy`);
  else if (who.rolbypassrls) fail(`role ${who.name} has BYPASSRLS — policies do not apply to it`);
  else ok(`connecting role ${who.name} is subject to RLS (no SUPERUSER, no BYPASSRLS)`);

  const rowSecurity = (await db.execute(sql`show row_security`)) as unknown as { rows: { row_security: string }[] };
  const rowSecurityValue = rowSecurity.rows[0]?.row_security ?? '';
  if (rowSecurityValue.toLowerCase() !== 'on') fail(`row_security is '${rowSecurityValue}' — policies are skipped`);
  else ok('row_security is on');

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

  // Functional probe. Fixtures are created inside a transaction that is rolled
  // back, so the result never depends on pre-existing rows (an empty database
  // used to make this probe pass without proving anything).
  const probeIds = { marketA: randomUUID(), marketB: randomUUID(), productA: randomUUID(), productB: randomUUID() };
  const takenCodes = new Set(
    ((await db.execute(sql`select code from countries`)) as unknown as { rows: { code: string }[] }).rows.map((r) => r.code),
  );
  const pickCode = (): string => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 500; attempt++) {
      const code =
        alphabet[Math.floor(Math.random() * alphabet.length)] + alphabet[Math.floor(Math.random() * alphabet.length)];
      if (!takenCodes.has(code)) {
        takenCodes.add(code);
        return code;
      }
    }
    throw new Error('no free two-letter country code available for the probe');
  };
  const probeCodes = { a: pickCode(), b: pickCode() };

  await db
    .transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.market_scope_mode', 'compat', true)`);
      await tx.execute(sql`select set_config('app.market_country_id', '', true)`);

      for (const [id, code] of [
        [probeIds.marketA, probeCodes.a],
        [probeIds.marketB, probeCodes.b],
      ]) {
        await tx.execute(sql`
          insert into countries (id, code, name, phone_prefix, currency_code, default_language, is_active)
          values (${id}, ${code}, ${'Probe ' + code}, '+000', 'TND', 'ar', true)
        `);
      }
      for (const [id, countryId] of [
        [probeIds.productA, probeIds.marketA],
        [probeIds.productB, probeIds.marketB],
      ]) {
        await tx.execute(sql`
          insert into products (id, seller_id, seller_type, category_id, name, slug, sku, currency_code, base_price, country_id, status)
          values (${id}, ${randomUUID()}, 'SUPPLIER', ${randomUUID()}, ${'Probe ' + id}, ${'probe-' + id}, ${'PRB-' + id}, 'TND', 10.0000, ${countryId}, 'ACTIVE')
        `);
      }

      // Scoped to market A: only A's row is visible.
      await tx.execute(sql`select set_config('app.market_scope_mode', 'enforce', true)`);
      await tx.execute(sql`select set_config('app.market_country_id', ${probeIds.marketA}, true)`);
      const scoped = (await tx.execute(sql`
        select
          (select count(*)::int from products where id = ${probeIds.productA}) as own,
          (select count(*)::int from products where id = ${probeIds.productB}) as other,
          (select count(*)::int from products where country_id = ${probeIds.marketB}) as other_market
      `)) as unknown as { rows: { own: number; other: number; other_market: number }[] };
      const row = scoped.rows[0];
      if (!row || row.own !== 1) fail(`scoped probe could not read its own market row (own=${row?.own})`);
      else ok(`scoped read sees its own market row (${probeCodes.a})`);
      if (!row || row.other !== 0) fail(`leak: scope ${probeCodes.a} can read product of ${probeCodes.b}`);
      else ok(`scope ${probeCodes.a} cannot read a ${probeCodes.b} product by id`);
      if (!row || row.other_market !== 0) fail(`leak: scope ${probeCodes.a} counts rows of ${probeCodes.b}`);
      else ok(`scope ${probeCodes.a} counts zero rows of ${probeCodes.b}`);

      // Tampered scope: an id that is not a market must match nothing.
      await tx.execute(sql`select set_config('app.market_country_id', ${randomUUID()}, true)`);
      const tampered = (await tx.execute(sql`
        select count(*)::int as count from products where id in (${probeIds.productA}, ${probeIds.productB})
      `)) as unknown as { rows: { count: number }[] };
      if ((tampered.rows[0]?.count ?? -1) !== 0) fail('a tampered scope widened the result set');
      else ok('a tampered (unknown) scope matches nothing');

      // No scope at all under enforce: nothing is visible.
      await tx.execute(sql`select set_config('app.market_country_id', '', true)`);
      const unscoped = (await tx.execute(sql`
        select count(*)::int as count from products where id in (${probeIds.productA}, ${probeIds.productB})
      `)) as unknown as { rows: { count: number }[] };
      const total = unscoped.rows[0]?.count ?? -1;
      if (total !== 0) fail(`enforce mode with no scope returned ${total} row(s) instead of 0`);
      else ok('enforce mode with no scope returns no rows');

      // Switching the scope follows the last value.
      await tx.execute(sql`select set_config('app.market_country_id', ${probeIds.marketA}, true)`);
      await tx.execute(sql`select set_config('app.market_country_id', ${probeIds.marketB}, true)`);
      const switched = (await tx.execute(sql`
        select
          (select count(*)::int from products where id = ${probeIds.productA}) as a,
          (select count(*)::int from products where id = ${probeIds.productB}) as b
      `)) as unknown as { rows: { a: number; b: number }[] };
      if (switched.rows[0]?.a !== 0 || switched.rows[0]?.b !== 1) fail('switching the scope did not follow the last value');
      else ok('switching the scope follows the last value');

      // Cross-market write is refused by the policy, not by application code.
      let writeRefused = false;
      try {
        await tx.execute(sql`
          insert into products (id, seller_id, seller_type, category_id, name, slug, sku, currency_code, base_price, country_id, status)
          values (${randomUUID()}, ${randomUUID()}, 'SUPPLIER', ${randomUUID()}, 'Cross market', ${'x-' + randomUUID()}, ${'X-' + randomUUID()}, 'TND', 10.0000, ${probeIds.marketA}, 'ACTIVE')
        `);
      } catch {
        writeRefused = true;
      }
      if (!writeRefused) fail(`scope ${probeCodes.b} accepted a write into ${probeCodes.a}`);
      else ok(`scope ${probeCodes.b} refuses a write into ${probeCodes.a}`);

      throw new RollbackSignal();
    })
    .catch((error) => {
      if (!(error instanceof RollbackSignal)) throw error;
    });

  // The probe must have left nothing behind.
  const residue = (await db.execute(sql`
    select
      (select count(*)::int from countries where id in (${probeIds.marketA}, ${probeIds.marketB})) as markets,
      (select count(*)::int from products where id in (${probeIds.productA}, ${probeIds.productB})) as products
  `)) as unknown as { rows: { markets: number; products: number }[] };
  if ((residue.rows[0]?.markets ?? -1) !== 0 || (residue.rows[0]?.products ?? -1) !== 0) {
    fail('the probe left rows behind after rollback');
  } else {
    ok('the probe rolled back completely (no fixtures left behind)');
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
