-- WCDC P1 F-07 — separate the runtime role from the migration role.
--
-- RUN AS A SUPERUSER, ONCE PER CLUSTER, WITH EXPLICIT APPROVAL. This file is not
-- part of the application migration path and is never executed by `npm run
-- db:migrate`; see docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md for the runbook.
--
-- No password is set here. Provision each role's credential from the deployment
-- secret store (`ALTER ROLE <name> PASSWORD '...'` run by the operator, or the
-- managed-database equivalent), so no secret ever lands in this repository.
--
--   wasit_migrator        owns the schema objects, runs migrations, DDL only
--   wasit_app             the API runtime: DML on business tables, no DDL
--   wasit_audit_verifier  read-only over the audit tables, for chain verification
--
-- All three are plain LOGIN roles: none is a superuser, none may create roles or
-- databases, none may bypass row-level security, and none is granted to another.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasit_migrator') THEN
    EXECUTE 'CREATE ROLE wasit_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasit_app') THEN
    EXECUTE 'CREATE ROLE wasit_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasit_audit_verifier') THEN
    EXECUTE 'CREATE ROLE wasit_audit_verifier LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5';
  END IF;

  -- Re-assert the attributes on roles that already existed: a role created by
  -- hand earlier must not keep CREATEROLE or BYPASSRLS.
  EXECUTE 'ALTER ROLE wasit_migrator NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS';
  EXECUTE 'ALTER ROLE wasit_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS';
  EXECUTE 'ALTER ROLE wasit_audit_verifier NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS';

  -- The runtime role must never be able to become the migration role.
  EXECUTE 'REVOKE wasit_migrator FROM wasit_app';
END $$;
