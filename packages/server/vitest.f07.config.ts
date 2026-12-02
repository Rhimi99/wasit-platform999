import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * WCDC F-07 — database-free runner.
 *
 * The F-07 change ships a migration that must not be applied anywhere yet, so its
 * specs check the canonical hash format, the verifier and the SQL artifacts as
 * text. No Postgres and no `globalSetup`, so this suite runs anywhere — including
 * a workstation that is forbidden from migrating its database.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/f07-*.test.ts'],
    testTimeout: 15000,
    env: {
      DOTENV_CONFIG_PATH: path.resolve(__dirname, 'tests/.env.test-does-not-exist'),
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-for-integration-tests-0123456789-abcdefghij',
      OBS_LOG_LEVEL: 'error',
    },
  },
});
