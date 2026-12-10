import { execSync } from 'node:child_process';
import path from 'node:path';
import { resolveTestDatabaseUrl } from './test-db-guard';
import { removeTestMediaDir, resetTestMediaDir } from './test-media-dir';

/**
 * Global setup for integration tests.
 *
 * The destructive steps below (DROP DATABASE / CREATE DATABASE) run only against
 * the single authorized isolated target. `resolveTestDatabaseUrl` refuses to
 * proceed unless `TEST_DATABASE_URL` is supplied explicitly and points at
 * PostgreSQL on 127.0.0.1:5434, database `wasit_test` — there is no fallback to
 * `DATABASE_URL`, `localhost`, or the default port. See `tests/test-db-guard.ts`.
 *
 * Test media is reset before the run and deleted afterwards. The target is the
 * dedicated `.wasit-media-test` store (pinned by vitest.config.ts); the real
 * `.wasit-media` store is never read, written or cleaned here.
 *
 * `SKIP_DB_SETUP=1` is for DB-free suites (e.g. media storage isolation): it
 * skips provisioning only. A spec that touches the database then fails loudly
 * instead of silently using an unexpected one.
 */
/**
 * Marks the seeded reference market as trade-enabled in the disposable test
 * database, so commerce specs can create listings. Guarded by
 * `resolveTestDatabaseUrl`, which only accepts 127.0.0.1:5434/wasit_test.
 */
async function openReferenceMarketForTests(url: string): Promise<void> {
  const { Client } = await import('pg');
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`
      update countries
         set policy_config = jsonb_set(
               case when policy_config is null then '{}'::jsonb else policy_config::jsonb end,
               '{market}',
               coalesce(
                 case when policy_config is null then null else policy_config::jsonb -> 'market' end,
                 '{}'::jsonb
               ) || '{"mode":"trade","tradeEnabled":true}'::jsonb
             )
       where code = 'TN'
    `);
  } finally {
    await client.end();
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  await resetTestMediaDir();
  const teardown = async (): Promise<void> => {
    await removeTestMediaDir();
  };

  if (process.env.SKIP_DB_SETUP === '1') {
    return teardown;
  }

  try {
    const TEST_DB_URL = resolveTestDatabaseUrl().url;
    const { Client } = await import('pg');
    const url = new URL(TEST_DB_URL);
    const dbName = url.pathname.slice(1);
    const adminUrl = new URL(TEST_DB_URL);
    adminUrl.pathname = '/postgres';

    const client = new Client({ connectionString: adminUrl.toString() });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await client.query(`CREATE DATABASE ${dbName}`);
    await client.end();

    const serverRoot = path.resolve(process.cwd(), 'src');
    // `drizzle.config.ts` prefers `MIGRATION_DATABASE_URL` over `DATABASE_URL`,
    // so an inherited deployment value would send the migrations to another
    // database. Both are pinned to the authorised target here.
    const childEnv = { ...process.env, DATABASE_URL: TEST_DB_URL, MIGRATION_DATABASE_URL: TEST_DB_URL };
    execSync(`npx drizzle-kit migrate`, {
      cwd: path.resolve(serverRoot, '..'),
      stdio: 'inherit',
      env: childEnv,
    });
    execSync(`npx tsx src/scripts/seed.ts`, {
      cwd: path.resolve(serverRoot, '..'),
      stdio: 'inherit',
      env: childEnv,
    });

    // The seeded reference market carries no `market` block, and the policy
    // reads that as browse-only. That default is correct for a real market, but
    // it would stop every commerce test at product creation (409
    // MARKET_BROWSE_ONLY) before it reached the behaviour under test. Only this
    // disposable database is opened for trade; seeds and other environments are
    // untouched.
    await openReferenceMarketForTests(TEST_DB_URL);
  } catch (error) {
    // A failed provisioning must not leave the test media store behind.
    await removeTestMediaDir();
    throw error;
  }

  return teardown;
}