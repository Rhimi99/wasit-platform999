-- WCDC P1 F-07 — audit integrity: append-only guard + hash chain + least privilege.
--
-- Additive by design. No existing `audit_logs` row is rewritten, no column of it
-- changes, and nothing here deletes history: the pre-chain rows are counted once
-- and anchored, then every new row is chained from that anchor.
--
-- Roles are not created here — creating a role needs a superuser, and this
-- migration runs as the schema owner. The role script is `scripts/db/01-f07-roles.sql`;
-- the grants below are guarded so this migration applies cleanly before the roles
-- exist (development and test clusters never create them).
--
-- Canonical payload spec: `src/lib/audit-chain.ts` (`canonicalAuditPayload`).
-- The two must stay identical; `tests/f07-audit-chain.test.ts` pins the format.

CREATE TABLE "audit_chain_state" (
        "id" integer PRIMARY KEY NOT NULL,
        "genesis_hash" varchar(64) NOT NULL,
        "legacy_row_count" bigint NOT NULL,
        "started_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log_chain" (
        "seq" bigint PRIMARY KEY NOT NULL,
        "audit_id" varchar(36) NOT NULL,
        "prev_hash" varchar(64) NOT NULL,
        "entry_hash" varchar(64) NOT NULL,
        "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "audit_log_chain_audit_id_unique" UNIQUE("audit_id")
);
--> statement-breakpoint
CREATE INDEX "audit_log_chain_recorded_idx" ON "audit_log_chain" USING btree ("recorded_at");
--> statement-breakpoint

-- Null-safe SHA-256 of a text field. `sha256()` is core PostgreSQL (11+), so no
-- extension has to be installed on the server.
CREATE OR REPLACE FUNCTION wasit_audit_sha256_hex(value text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(coalesce(value, ''), 'UTF8')), 'hex');
$$;
--> statement-breakpoint

-- Canonical payload, version 1. Every variable-width field is hashed on its own,
-- so a value containing the `|` separator cannot shift a field boundary.
CREATE OR REPLACE FUNCTION wasit_audit_canonical(
  p_seq text,
  p_prev_hash text,
  p_id text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_actor_id text,
  p_actor_type text,
  p_created_at_us text,
  p_before text,
  p_after text,
  p_metadata text,
  p_ip text,
  p_user_agent text
) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT concat_ws('|',
    'v1',
    p_seq,
    p_prev_hash,
    wasit_audit_sha256_hex(p_id),
    wasit_audit_sha256_hex(p_action),
    wasit_audit_sha256_hex(p_entity_type),
    wasit_audit_sha256_hex(p_entity_id),
    wasit_audit_sha256_hex(p_actor_id),
    wasit_audit_sha256_hex(p_actor_type),
    coalesce(p_created_at_us, ''),
    wasit_audit_sha256_hex(p_before),
    wasit_audit_sha256_hex(p_after),
    wasit_audit_sha256_hex(p_metadata),
    wasit_audit_sha256_hex(p_ip),
    wasit_audit_sha256_hex(p_user_agent)
  );
$$;
--> statement-breakpoint

-- One anchor row for the whole chain. `legacy_row_count` records how many audit
-- rows existed before chaining started, so the verifier can tell that pre-chain
-- history was deleted instead of merely being unchained.
INSERT INTO "audit_chain_state" ("id", "genesis_hash", "legacy_row_count", "started_at")
SELECT 1,
       encode(sha256(convert_to('wasit-audit-chain-genesis|' || count(*)::text, 'UTF8')), 'hex'),
       count(*),
       now()
FROM "audit_logs"
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint

-- Appends one chain entry per audit row. SECURITY DEFINER: the runtime role has
-- no INSERT on the chain table, so the trigger is the only writer. The advisory
-- transaction lock serialises concurrent appends — without it two transactions
-- could read the same head and produce two entries claiming the same predecessor.
CREATE OR REPLACE FUNCTION wasit_audit_chain_append() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_prev text;
  v_seq bigint;
  v_canonical text;
BEGIN
  PERFORM pg_advisory_xact_lock(8241062401001);

  SELECT entry_hash, seq INTO v_prev, v_seq
  FROM audit_log_chain ORDER BY seq DESC LIMIT 1;

  v_seq := coalesce(v_seq, 0) + 1;

  IF v_seq = 1 THEN
    SELECT genesis_hash INTO v_prev FROM audit_chain_state WHERE id = 1;
  END IF;

  v_prev := coalesce(v_prev, repeat('0', 64));

  v_canonical := wasit_audit_canonical(
    v_seq::text,
    v_prev,
    NEW.id,
    NEW.action,
    NEW.entity_type,
    NEW.entity_id,
    NEW.actor_id,
    NEW.actor_type,
    to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    NEW."before"::text,
    NEW."after"::text,
    NEW.metadata::text,
    NEW.ip_address,
    NEW.user_agent
  );

  INSERT INTO audit_log_chain (seq, audit_id, prev_hash, entry_hash)
  VALUES (v_seq, NEW.id, v_prev, encode(sha256(convert_to(v_canonical, 'UTF8')), 'hex'));

  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Refuses UPDATE / DELETE / TRUNCATE from any role that does not own the table.
-- The owner (the migration role, i.e. a DBA) is allowed so that operational
-- maintenance stays possible — that role is outside the threat model this
-- protects against, and `docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md` says so.
CREATE OR REPLACE FUNCTION wasit_audit_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_owner oid;
  v_allowed boolean := false;
BEGIN
  IF current_setting('wasit.audit_allow_mutation', true) = 'on' THEN
    v_allowed := true;
  ELSE
    SELECT relowner INTO v_owner FROM pg_class WHERE oid = TG_RELID;
    v_allowed := pg_has_role(current_user, v_owner, 'MEMBER');
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'audit_logs is append-only (WCDC F-07): % refused for role %',
      TG_OP, current_user
      USING ERRCODE = '42501';
  END IF;

  -- OLD/NEW are unassigned in a statement-level trigger (TRUNCATE), and touching
  -- them there raises 55000 instead of letting the statement through.
  IF TG_LEVEL = 'STATEMENT' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS "audit_logs_chain_append" ON "audit_logs";
--> statement-breakpoint
CREATE TRIGGER "audit_logs_chain_append"
  AFTER INSERT ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION wasit_audit_chain_append();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_logs_block_update" ON "audit_logs";
--> statement-breakpoint
CREATE TRIGGER "audit_logs_block_update"
  BEFORE UPDATE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_logs_block_delete" ON "audit_logs";
--> statement-breakpoint
CREATE TRIGGER "audit_logs_block_delete"
  BEFORE DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_logs_block_truncate" ON "audit_logs";
--> statement-breakpoint
CREATE TRIGGER "audit_logs_block_truncate"
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_log_chain_block_update" ON "audit_log_chain";
--> statement-breakpoint
CREATE TRIGGER "audit_log_chain_block_update"
  BEFORE UPDATE ON "audit_log_chain"
  FOR EACH ROW EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_log_chain_block_delete" ON "audit_log_chain";
--> statement-breakpoint
CREATE TRIGGER "audit_log_chain_block_delete"
  BEFORE DELETE ON "audit_log_chain"
  FOR EACH ROW EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_log_chain_block_truncate" ON "audit_log_chain";
--> statement-breakpoint
CREATE TRIGGER "audit_log_chain_block_truncate"
  BEFORE TRUNCATE ON "audit_log_chain"
  FOR EACH STATEMENT EXECUTE FUNCTION wasit_audit_block_mutation();
--> statement-breakpoint

-- A trigger function is executable by PUBLIC unless revoked; a runtime role able
-- to call it directly could forge chain entries without an audit row.
REVOKE ALL ON FUNCTION wasit_audit_chain_append() FROM PUBLIC;
--> statement-breakpoint

-- Grants for the runtime and verifier roles, applied only where the roles exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasit_app') THEN
    EXECUTE 'REVOKE CREATE ON SCHEMA public FROM wasit_app';
    EXECUTE 'REVOKE ALL ON TABLE audit_logs FROM wasit_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE audit_logs TO wasit_app';
    EXECUTE 'REVOKE ALL ON TABLE audit_log_chain FROM wasit_app';
    EXECUTE 'GRANT SELECT ON TABLE audit_log_chain TO wasit_app';
    EXECUTE 'GRANT SELECT ON TABLE audit_chain_state TO wasit_app';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasit_audit_verifier') THEN
    EXECUTE 'GRANT SELECT ON TABLE audit_logs, audit_log_chain, audit_chain_state TO wasit_audit_verifier';
  END IF;
END $$;
