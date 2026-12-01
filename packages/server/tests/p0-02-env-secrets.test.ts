import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  JWT_SECRET_MIN_LENGTH,
  deployedSecretViolations,
  jwtSecretViolations,
  placeholderReason,
  secretViolations,
  weaknessReasons,
} from '../src/lib/secret-validation.js';
import { rateLimitConfigViolations } from '../src/lib/rate-limit/policy.js';

/**
 * P0-02 — F-04 / F-05 / F-06.
 *
 * Three defects, one theme: a deployment must not start on a value that was
 * published, guessed, or defaulted.
 *
 *   F-04  `.env.staging.example` asked for the in-process rate-limit store,
 *         which staging refuses at boot — the template could never start.
 *   F-05  a placeholder `JWT_SECRET` (`replace-with-…`) signed real sessions.
 *   F-06  `docker-compose.yml` shipped a default database password.
 *
 * The boot cases run the real environment module in a child process, so the
 * assertions are exit codes and stderr — not a simulated guard.
 */

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
const ROOT = path.resolve(SERVER_DIR, '../..');
const TSX_BIN = fileURLToPath(new URL('../../../node_modules/.bin/tsx', import.meta.url));

/** A generated-looking 64-hex value (deterministic so the test is stable). */
const STRONG_JWT = '9f2c1a7b4e8d3c6f1a5b9e2d7c4f8a3b6e1d9c2f5a8b4e7d1c3f6a9b2e5d8c4f';
const STAGING_TEMPLATE_JWT = 'replace-with-a-long-random-staging-secret-at-least-32-chars';

interface BootResult {
  status: number | null;
  output: string;
}

function boot(overrides: Record<string, string>): BootResult {
  const result = spawnSync(TSX_BIN, ['tests/fixtures/boot-config-probe.ts'], {
    cwd: SERVER_DIR,
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      DOTENV_CONFIG_PATH: '/nonexistent',
      ...overrides,
    },
    encoding: 'utf8',
    timeout: 90_000,
  });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Keys the environment schema accepts, read from its source (single source of truth). */
function schemaKeys(): Set<string> {
  const source = readFileSync(path.join(SERVER_DIR, 'src/lib/env.ts'), 'utf8');
  const keys = new Set<string>();
  for (const line of source.split('\n')) {
    const match = /^ {2}([A-Z0-9_]+): z\b/.exec(line);
    if (match) keys.add(match[1]);
  }
  return keys;
}

describe('P0-02 / F-05 — placeholder secrets are not secrets', () => {
  it('rejects the template phrases people actually copy', () => {
    const placeholders = [
      'replace-with-a-long-random-staging-secret-at-least-32-chars',
      'REPLACE_WITH_SOMETHING',
      'changeme-changeme-changeme-changeme',
      'change-me-please-change-me-now-123456',
      'your-secret-here-your-secret-here-123',
      'your_password_your_password_123456789',
      '<your-jwt-secret-value-here-32-chars>',
      'placeholder-placeholder-placeholder-1',
      'example-example-example-example-1234',
      'sample-secret-sample-secret-sample-12',
      'dummy-secret-dummy-secret-dummy-1234',
      'fake-token-fake-token-fake-token-1234',
      'todo-todo-todo-todo-todo-todo-todo-todo',
      'not-for-production-not-for-production-1',
      'dev-only-dev-only-dev-only-dev-only-12',
      'lorem-ipsum-dolor-sit-amet-consectetur',
    ];
    for (const value of placeholders) {
      expect(placeholderReason(value), value).not.toBeNull();
      expect(jwtSecretViolations(value), value).toHaveLength(1);
    }
  });

  it('rejects published defaults and the committed development secret', () => {
    for (const value of [
      'dev-only-secret-not-for-production-please-change-me-1234567890',
      'wasit_dev_password',
      'password',
      'secret',
      'changeme',
    ]) {
      expect(jwtSecretViolations(value), value).toHaveLength(1);
    }
  });

  it('rejects values that are long but carry no entropy', () => {
    const repeated = 'a'.repeat(64);
    const periodic = 'abcd'.repeat(16);
    const fewCharacters = 'ababababababababababababababab12';
    for (const value of [repeated, periodic, fewCharacters]) {
      const reasons = weaknessReasons(value, JWT_SECRET_MIN_LENGTH);
      expect(reasons.length, value).toBeGreaterThan(0);
    }
    const short = jwtSecretViolations('short-secret');
    expect(short.length).toBeGreaterThan(0);
    expect(short.join(' ')).toContain('shorter than 32');
  });

  it('accepts generated values and does not echo them in messages', () => {
    const generated = [
      STRONG_JWT,
      'b7f1c0d9a4e2f6b8c3d5e7a9f1b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a6b8',
      'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWprbG1ub3A',
    ];
    for (const value of generated) {
      expect(jwtSecretViolations(value), value).toEqual([]);
    }
    const message = jwtSecretViolations('replace-with-' + 'x'.repeat(40)).join(' ');
    expect(message).toContain('JWT_SECRET');
    expect(message).not.toContain('xxxxxxxx');
  });

  it('keeps optional credentials optional but refuses a template when one is set', () => {
    expect(deployedSecretViolations({ AI_API_KEY: undefined, METRICS_TOKEN: '' })).toEqual([]);
    const violations = deployedSecretViolations({
      AI_API_KEY: 'replace-with-your-openai-key-test',
      SMTP_PASSWORD: '',
    });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('AI_API_KEY');
    expect(violations[0]).not.toContain('openai');
  });

  it('reports a missing required secret instead of accepting undefined', () => {
    expect(secretViolations({ name: 'JWT_SECRET', value: undefined })[0]).toContain('required');
  });
});

describe('P0-02 / F-05 — boot fails closed in deployed tiers', () => {
  it('staging refuses a template JWT_SECRET without printing it', () => {
    const { status, output } = boot({
      NODE_ENV: 'staging',
      RATE_LIMIT_STORE: 'postgres',
      JWT_SECRET: STAGING_TEMPLATE_JWT,
    });
    expect(status).toBe(1);
    expect(output).toContain('Refusing to start: JWT_SECRET is not a secret');
    expect(output).toContain('replace-with');
    expect(output).not.toContain(STAGING_TEMPLATE_JWT);
    expect(output).not.toContain('BOOT_CONFIG_OK');
  });

  it('production refuses a short JWT_SECRET', () => {
    const { status, output } = boot({
      NODE_ENV: 'production',
      RATE_LIMIT_STORE: 'postgres',
      JWT_SECRET: 'too-short',
    });
    expect(status).toBe(1);
    // The schema's own `min(32)` fires first for a short value; either gate is
    // acceptable as long as the process refuses to start and names the variable.
    expect(output).toContain('JWT_SECRET');
    expect(output).not.toContain('BOOT_CONFIG_OK');
    expect(output).not.toContain('too-short');
  });

  it('staging refuses a placeholder vendor key as well', () => {
    const { status, output } = boot({
      NODE_ENV: 'staging',
      RATE_LIMIT_STORE: 'postgres',
      JWT_SECRET: STRONG_JWT,
      AI_API_KEY: 'your-api-key-here',
    });
    expect(status).toBe(1);
    expect(output).toContain('AI_API_KEY is not a secret');
    expect(output).not.toContain('your-api-key-here');
  });

  it('accepts a generated secret in staging and production', () => {
    for (const nodeEnv of ['staging', 'production']) {
      const { status, output } = boot({
        NODE_ENV: nodeEnv,
        RATE_LIMIT_STORE: 'postgres',
        JWT_SECRET: STRONG_JWT,
      });
      expect(status, `${nodeEnv}: ${output}`).toBe(0);
      expect(output).toContain('BOOT_CONFIG_OK');
    }
  });

  it('keeps the guarded local-development path working', () => {
    // No JWT_SECRET at all: development keeps the committed default, and the
    // in-process store is legal there.
    const development = boot({ NODE_ENV: 'development', RATE_LIMIT_STORE: 'memory' });
    expect(development.status).toBe(0);
    expect(development.output).toContain('BOOT_CONFIG_OK');

    // The rate-limit gate is untouched by this task: staging still refuses memory.
    const staging = boot({
      NODE_ENV: 'staging',
      RATE_LIMIT_STORE: 'memory',
      JWT_SECRET: STRONG_JWT,
    });
    expect(staging.status).toBe(1);
    expect(staging.output).toContain('RATE_LIMIT_STORE must be postgres in staging');
  });
});

describe('P0-02 / F-04 — the staging template can actually start', () => {
  const examplePath = path.join(ROOT, '.env.staging.example');
  const values = parseEnvFile(readFileSync(examplePath, 'utf8'));

  it('declares staging and the shared rate-limit store', () => {
    expect(values.NODE_ENV).toBe('staging');
    expect(values.RATE_LIMIT_STORE).toBe('postgres');
  });

  it('satisfies the rate-limit boot gate as written', () => {
    const violations = rateLimitConfigViolations({
      nodeEnv: values.NODE_ENV,
      store: values.RATE_LIMIT_STORE as 'memory' | 'postgres',
      allowMemoryStore: false,
      requireDurable: undefined,
    });
    expect(violations).toEqual([]);
  });

  it('ships placeholders that fail closed until they are replaced', () => {
    // The template must be safe to copy: it cannot boot as-is.
    expect(jwtSecretViolations(values.JWT_SECRET)).toHaveLength(1);
    expect(placeholderReason(values.POSTGRES_PASSWORD)).not.toBeNull();
  });

  it('only names variables the environment schema or the compose stack knows', () => {
    // Variables read by docker-compose.yml itself (not by the API process).
    const composeOnly = new Set([
      'POSTGRES_USER',
      'POSTGRES_PASSWORD',
      'POSTGRES_DB',
      'WEB_PORT',
      'BACKUP_RETENTION_COUNT',
      'BACKUP_INTERVAL_SECONDS',
    ]);
    const known = schemaKeys();
    expect(known.size).toBeGreaterThan(100);
    const unknown = Object.keys(values).filter((key) => !known.has(key) && !composeOnly.has(key));
    expect(unknown).toEqual([]);
  });

  it('boots once the two placeholders are filled', () => {
    const filled: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) filled[key] = value;
    filled.JWT_SECRET = STRONG_JWT;
    filled.POSTGRES_PASSWORD = 'generated-password-test-fixture-value-24';

    const { status, output } = boot(filled);
    expect(status, output).toBe(0);
    expect(output).toContain('BOOT_CONFIG_OK');
  });
});

const COMPOSE_AVAILABLE =
  spawnSync('docker', ['compose', 'version'], { encoding: 'utf8', timeout: 30_000 }).status === 0;

describe('P0-02 / F-06 — no default database password in the deployment stack', () => {
  const composePath = path.join(ROOT, 'docker-compose.yml');
  const compose = readFileSync(composePath, 'utf8');

  it('has no literal dev password left', () => {
    expect(compose).not.toContain('wasit_dev_password');
    expect(compose).not.toMatch(/POSTGRES_PASSWORD:\s*\$\{POSTGRES_PASSWORD:-/);
  });

  it('requires the password in the db service and in both connection strings', () => {
    expect(compose).toMatch(/POSTGRES_PASSWORD:\s*"?\$\{POSTGRES_PASSWORD:\?/);
    const connectionStrings = compose.match(/DATABASE_URL: postgresql:[^\n]*/g) ?? [];
    expect(connectionStrings).toHaveLength(2);
    for (const url of connectionStrings) {
      expect(url).toContain('${POSTGRES_PASSWORD:?');
      expect(url).not.toMatch(/\$\{POSTGRES_PASSWORD:-/);
    }
  });

  it.skipIf(!COMPOSE_AVAILABLE)('refuses to render without a password, and names the variable', () => {
    // JWT_SECRET is supplied so POSTGRES_PASSWORD is the only missing required
    // variable: compose reports whichever it hits first, which is not stable
    // across versions.
    const { status, stderr } = composeConfig({ JWT_SECRET: STRONG_JWT });
    expect(status).not.toBe(0);
    expect(`${stderr}`).toContain('POSTGRES_PASSWORD');
    expect(`${stderr}`).not.toContain('wasit_dev_password');
  });

  it.skipIf(!COMPOSE_AVAILABLE)('renders the password from the environment, never from the file', () => {
    const password = 'compose-test-password-not-a-real-credential';
    const { status, stdout, stderr } = composeConfig({
      POSTGRES_PASSWORD: password,
      JWT_SECRET: STRONG_JWT,
    });
    expect(status, stderr).toBe(0);
    const config = JSON.parse(stdout) as {
      services: Record<string, { environment?: Record<string, string> }>;
    };
    expect(config.services.db.environment?.POSTGRES_PASSWORD).toBe(password);
    expect(config.services.api.environment?.DATABASE_URL).toContain(password);
    expect(config.services.backup.environment?.DATABASE_URL).toContain(password);
    // Nothing else in the rendered stack carries a password.
    expect(stdout).not.toContain('wasit_dev_password');
  });

  it('documents an explicit, separate development path', () => {
    const script = path.join(ROOT, 'scripts/dev-compose-up.sh');
    expect(statSync(script).mode & 0o111).toBeGreaterThan(0);
    const body = readFileSync(script, 'utf8');
    expect(body).toContain('.env.dev');
    expect(body).toMatch(/NODE_ENV/);
    expect(readFileSync(path.join(ROOT, '.gitignore'), 'utf8')).toMatch(/^\.env\.dev$/m);
  });

  it('the development script refuses an .env.dev that claims a deployed tier', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'wasit-dev-env-'));
    const envFile = path.join(dir, '.env.dev');
    writeFileSync(envFile, 'NODE_ENV=staging\nPOSTGRES_PASSWORD=whatever\n');
    const result = spawnSync('bash', [path.join(ROOT, 'scripts/dev-compose-up.sh')], {
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DEV_ENV_FILE: envFile },
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(result.status).toBe(1);
    expect(`${result.stderr}`).toContain('development stack only runs development or test');
  });
});

/**
 * `docker compose config` interpolates the file and prints JSON. It needs the
 * compose CLI but no daemon, so it works in CI and on a laptop alike. Skipped
 * only when the CLI is absent, so the suite stays runnable on a bare host.
 */
function composeConfig(env: Record<string, string>): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync('docker', ['compose', '-f', 'docker-compose.yml', 'config', '--format', 'json'], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      DOTENV_CONFIG_PATH: '/nonexistent',
      ...env,
    },
    encoding: 'utf8',
    timeout: 60_000,
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}
