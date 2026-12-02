import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Migrations need DDL rights, the running API does not: prefer the
    // deployment role when one is configured. Local development and the test
    // harness set only DATABASE_URL, so nothing changes for them.
    url:
      process.env.MIGRATION_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://wasit:wasit_dev_password@localhost:5432/wasit_dev',
  },
  strict: true,
  verbose: true,
});