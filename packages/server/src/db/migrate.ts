import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import '../lib/env.js';

/**
 * Migrations change the schema, so they must not run as the runtime role.
 * `MIGRATION_DATABASE_URL` is the deployment role's connection string; when it is
 * absent the runtime URL is used, which keeps development and the test harness
 * working unchanged. See `docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md`.
 */
const migrationUrl = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;

const { Pool } = pg;

async function runMigrations(): Promise<void> {
  if (!migrationUrl) {
    console.error('Refusing to migrate: neither MIGRATION_DATABASE_URL nor DATABASE_URL is set.');
    process.exitCode = 1;
    return;
  }

  console.log(
    process.env.MIGRATION_DATABASE_URL
      ? 'Running migrations as the migration role (MIGRATION_DATABASE_URL).'
      : 'Running migrations with DATABASE_URL — no separate migration role configured.',
  );

  const pool = new Pool({ connectionString: migrationUrl });
  try {
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });
    console.log('Migrations complete.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exitCode = 1;
});
