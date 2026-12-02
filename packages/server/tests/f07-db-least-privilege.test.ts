import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * WCDC F-07 — the SQL artifacts of the privilege split and the append-only guard.
 *
 * Database-free on purpose: the task that introduces this change must not apply a
 * migration anywhere, so the migration, the DBA scripts and the application source
 * are checked as text. Nothing here connects to PostgreSQL; the runbook in
 * `docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md` covers the execution rehearsal.
 */

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(SERVER_ROOT, '../..');

function read(relativeToRepo: string): string {
  return readFileSync(path.join(REPO_ROOT, relativeToRepo), 'utf8');
}

/** Strips `--` line comments so prose never satisfies or breaks a code check. */
function stripSqlComments(sql: string): string {
  return sql
    .split('\n')
    .map((line) => {
      const index = line.indexOf('--');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

/** Drops `'...'` literals: a label such as 'cannot UPDATE' is not a statement. */
function stripSqlStrings(sql: string): string {
  return sql.replace(/'([^']|'')*'/g, "''");
}

function walk(directory: string, out: string[] = []): string[] {
  for (const name of readdirSync(directory)) {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'dist' || name === 'migrations') continue;
      walk(full, out);
    } else if (name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

const MIGRATION_PATH = 'packages/server/src/db/migrations/0052_wcdc_f07_audit_integrity.sql';
const ROLES_PATH = 'scripts/db/01-f07-roles.sql';
const GRANTS_PATH = 'scripts/db/02-f07-grants.sql';
const VERIFY_PATH = 'scripts/db/03-f07-verify.sql';

const migration = read(MIGRATION_PATH);
const migrationCode = stripSqlComments(migration);
const rolesSql = stripSqlComments(read(ROLES_PATH));
const grantsSql = stripSqlComments(read(GRANTS_PATH));
const verifySql = stripSqlStrings(stripSqlComments(read(VERIFY_PATH)));

describe('F-07 — audit_logs is append-only in the schema', () => {
  it('blocks UPDATE, DELETE and TRUNCATE on audit_logs', () => {
    expect(migrationCode).toMatch(/CREATE TRIGGER "audit_logs_block_update"\s+BEFORE UPDATE ON "audit_logs"/);
    expect(migrationCode).toMatch(/CREATE TRIGGER "audit_logs_block_delete"\s+BEFORE DELETE ON "audit_logs"/);
    expect(migrationCode).toMatch(
      /CREATE TRIGGER "audit_logs_block_truncate"\s+BEFORE TRUNCATE ON "audit_logs"\s+FOR EACH STATEMENT/,
    );
  });

  it('blocks the same operations on the chain table', () => {
    for (const operation of ['UPDATE', 'DELETE', 'TRUNCATE']) {
      expect(migrationCode).toContain(`BEFORE ${operation} ON "audit_log_chain"`);
    }
  });

  it('raises a privilege error rather than silently ignoring the write', () => {
    expect(migrationCode).toContain("RAISE EXCEPTION 'audit_logs is append-only (WCDC F-07)");
    expect(migrationCode).toContain("ERRCODE = '42501'");
  });

  it('never rewrites or removes existing audit rows', () => {
    expect(migrationCode).not.toMatch(/\bUPDATE\s+"?audit_logs"?/i);
    expect(migrationCode).not.toMatch(/\bDELETE\s+FROM\s+"?audit_logs"?/i);
    expect(migrationCode).not.toMatch(/\bTRUNCATE\s+"?audit_logs"?/i);
    expect(migrationCode).not.toMatch(/\bDROP\s+TABLE/i);
  });
});

describe('F-07 — hash chain is written by the database, not by a caller', () => {
  it('appends on every insert', () => {
    expect(migrationCode).toMatch(/CREATE TRIGGER "audit_logs_chain_append"\s+AFTER INSERT ON "audit_logs"/);
  });

  it('serialises concurrent appends with a transaction-scoped advisory lock', () => {
    expect(migrationCode).toContain('pg_advisory_xact_lock(');
    expect(migrationCode).toContain('SECURITY DEFINER');
  });

  it('keeps the trigger function out of reach of the runtime role', () => {
    expect(migrationCode).toContain('REVOKE ALL ON FUNCTION wasit_audit_chain_append() FROM PUBLIC');
  });

  it('anchors the chain so pre-chain history cannot be dropped unnoticed', () => {
    expect(migrationCode).toMatch(/INSERT INTO "audit_chain_state"/);
    expect(migrationCode).toContain("'wasit-audit-chain-genesis|'");
    expect(migrationCode).toContain('legacy_row_count');
  });

  it('stores no payload and no secret in the chain row', () => {
    const chainTable = migrationCode.slice(
      migrationCode.indexOf('CREATE TABLE "audit_log_chain"'),
      migrationCode.indexOf('CREATE INDEX "audit_log_chain_recorded_idx"'),
    );
    expect(chainTable).toContain('"seq"');
    expect(chainTable).toContain('"audit_id"');
    expect(chainTable).toContain('"prev_hash"');
    expect(chainTable).toContain('"entry_hash"');
    expect(chainTable).not.toMatch(/"before"|"after"|"metadata"|token|secret|password/i);
  });
});

describe('F-07 — canonical payload parity between TypeScript and SQL', () => {
  const body = migrationCode.slice(
    migrationCode.indexOf('CREATE OR REPLACE FUNCTION wasit_audit_canonical'),
    migrationCode.indexOf('CREATE OR REPLACE FUNCTION wasit_audit_chain_append'),
  );

  it('hashes the same fields in the same order', () => {
    const order = [...body.matchAll(/wasit_audit_sha256_hex\(p_(\w+)\)/g)].map((m) => m[1]);
    expect(order).toEqual([
      'id',
      'action',
      'entity_type',
      'entity_id',
      'actor_id',
      'actor_type',
      'before',
      'after',
      'metadata',
      'ip',
      'user_agent',
    ]);
  });

  it('starts with the same version marker and the same literal columns', () => {
    const literals = body.slice(body.indexOf('concat_ws'), body.indexOf('wasit_audit_sha256_hex'));
    expect(literals).toContain("'v1'");
    expect(literals).toContain('p_seq');
    expect(literals).toContain('p_prev_hash');
    expect(migrationCode).toContain("to_char(NEW.created_at AT TIME ZONE 'UTC'");
  });
});

describe('F-07 — role separation', () => {
  it('defines the three roles with no elevated attribute', () => {
    expect(rolesSql).toContain('CREATE ROLE wasit_migrator');
    expect(rolesSql).toContain('CREATE ROLE wasit_app');
    expect(rolesSql).toContain('CREATE ROLE wasit_audit_verifier');

    for (const role of ['wasit_migrator', 'wasit_app', 'wasit_audit_verifier']) {
      const creation = rolesSql.match(new RegExp(`CREATE ROLE ${role}[^']*`))?.[0] ?? '';
      expect(creation).toContain('NOSUPERUSER');
      expect(creation).toContain('NOCREATEDB');
      expect(creation).toContain('NOCREATEROLE');
      expect(creation).toContain('NOBYPASSRLS');
      expect(creation).not.toMatch(/(?<!NO)SUPERUSER/);
    }
  });

  it('never lets the runtime role become the migration role', () => {
    expect(rolesSql).toContain('REVOKE wasit_migrator FROM wasit_app');
  });

  it('carries no credential', () => {
    for (const sql of [rolesSql, grantsSql, verifySql, migrationCode]) {
      expect(sql).not.toMatch(/PASSWORD\s+'/i);
      expect(sql).not.toMatch(/CREATE\s+EXTENSION/i);
    }
  });

  it('takes DDL away from the runtime role and keeps it with the migrator', () => {
    expect(grantsSql).toContain('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    expect(grantsSql).toContain('REVOKE CREATE ON SCHEMA public FROM wasit_app, wasit_audit_verifier');
    expect(grantsSql).toMatch(/ALTER TABLE public\.%I OWNER TO wasit_migrator/);
  });

  it('grants the runtime role append-and-read on audit, never mutate', () => {
    expect(grantsSql).toContain('GRANT SELECT, INSERT ON TABLE public.audit_logs TO wasit_app');
    expect(grantsSql).not.toMatch(/GRANT[^;]*UPDATE[^;]*audit_logs/i);
    expect(grantsSql).not.toMatch(/GRANT[^;]*DELETE[^;]*audit_logs/i);
    expect(grantsSql).not.toMatch(/GRANT ALL/i);
    expect(grantsSql).toContain('REVOKE ALL ON TABLE public.audit_log_chain FROM wasit_app');
  });

  it('grants the verifier role SELECT only', () => {
    const verifierGrants = grantsSql
      .split('\n')
      .filter((line) => line.includes('wasit_audit_verifier') && line.trim().startsWith('GRANT'));
    expect(verifierGrants.length).toBeGreaterThan(0);
    for (const line of verifierGrants) {
      expect(line).not.toMatch(/INSERT|UPDATE|DELETE|ALL/);
    }
  });

  it('keeps the verification script read-only', () => {
    expect(verifySql).toMatch(/SELECT/i);
    expect(verifySql).not.toMatch(/\b(GRANT|REVOKE|CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE)\b/i);
  });
});

describe('F-07 — the application cannot route around the guard', () => {
  const sourceFiles = walk(path.join(SERVER_ROOT, 'src'));

  it('has no UPDATE or DELETE against audit_logs', () => {
    const offenders = sourceFiles.filter((file) => {
      const code = readFileSync(file, 'utf8');
      return /update\(auditLogs\)|delete\(auditLogs\)/.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it('writes audit rows through writeAudit only', () => {
    const writers = sourceFiles.filter((file) =>
      /insert\(auditLogs\)/.test(readFileSync(file, 'utf8')),
    );
    expect(writers.map((file) => path.relative(SERVER_ROOT, file))).toEqual(['src/lib/audit.ts']);
  });

  it('never issues DDL or a privilege change from application code', () => {
    const offenders = sourceFiles.filter((file) => {
      const code = readFileSync(file, 'utf8');
      return /\b(GRANT|REVOKE)\s+(SELECT|INSERT|UPDATE|DELETE|ALL|CREATE|USAGE)\b/.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it('keeps the verifier read-only', () => {
    const verifier = readFileSync(path.join(SERVER_ROOT, 'src/scripts/verify-audit-chain.ts'), 'utf8');
    expect(verifier).not.toMatch(/\b(INSERT INTO|UPDATE\s+\w+ SET|DELETE FROM|TRUNCATE|GRANT|REVOKE)\b/i);
  });
});

describe('F-07 — migrations run as the migration role', () => {
  it('prefers MIGRATION_DATABASE_URL in both entry points', () => {
    expect(readFileSync(path.join(SERVER_ROOT, 'src/db/migrate.ts'), 'utf8')).toContain(
      'process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL',
    );
    expect(readFileSync(path.join(SERVER_ROOT, 'drizzle.config.ts'), 'utf8')).toContain(
      'process.env.MIGRATION_DATABASE_URL',
    );
  });

  it('still falls back to DATABASE_URL so development and tests are unchanged', () => {
    expect(readFileSync(path.join(SERVER_ROOT, 'src/db/migrate.ts'), 'utf8')).toMatch(
      /MIGRATION_DATABASE_URL \?\? process\.env\.DATABASE_URL/,
    );
  });
});
