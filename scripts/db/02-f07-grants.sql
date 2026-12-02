-- WCDC P1 F-07 — least-privilege grants for the runtime and verifier roles.
--
-- RUN AS THE MIGRATION ROLE (or a superuser) AFTER `01-f07-roles.sql` AND AFTER
-- THE APPLICATION SCHEMA EXISTS, WITH EXPLICIT APPROVAL. Idempotent: it only
-- grants and revokes, it never creates or drops an object, and it never touches a
-- row. Substituting the owning role in `ALTER DEFAULT PRIVILEGES` is the only
-- edit a deployment may need if its migration role is not named `wasit_migrator`.
--
-- Connection: every role gets CONNECT on this database and nothing else — no
-- TEMPORARY (an app that can create temp tables can also fill the disk).

DO $$
DECLARE
  v_db text := current_database();
BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', v_db);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO wasit_migrator, wasit_app, wasit_audit_verifier', v_db);

  -- No role creates objects in `public`; DDL belongs to the migration role.
  EXECUTE 'REVOKE CREATE ON SCHEMA public FROM PUBLIC';
  EXECUTE 'REVOKE CREATE ON SCHEMA public FROM wasit_app, wasit_audit_verifier';
  EXECUTE 'GRANT USAGE ON SCHEMA public TO wasit_app, wasit_audit_verifier';
END $$;

-- Ownership: the objects the API uses must be owned by the migration role, not by
-- the runtime role. Reassigning is a metadata change only; it rewrites no row.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
      AND pg_get_userbyid(c.relowner) <> 'wasit_migrator'
  LOOP
    IF r.relkind = 'S' THEN
      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO wasit_migrator', r.relname);
    ELSIF r.relkind IN ('v', 'm') THEN
      EXECUTE format('ALTER %s public.%I OWNER TO wasit_migrator',
        CASE r.relkind WHEN 'v' THEN 'VIEW' ELSE 'MATERIALIZED VIEW' END, r.relname);
    ELSE
      EXECUTE format('ALTER TABLE public.%I OWNER TO wasit_migrator', r.relname);
    END IF;
  END LOOP;
END $$;

-- Runtime: read and write business rows, nothing structural.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wasit_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wasit_app;

-- Audit: append and read only. The chain table is written by a SECURITY DEFINER
-- trigger, so the runtime role needs no INSERT there either.
REVOKE ALL ON TABLE public.audit_logs FROM wasit_app;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO wasit_app;
REVOKE ALL ON TABLE public.audit_log_chain FROM wasit_app;
GRANT SELECT ON TABLE public.audit_log_chain TO wasit_app;
REVOKE ALL ON TABLE public.audit_chain_state FROM wasit_app;
GRANT SELECT ON TABLE public.audit_chain_state TO wasit_app;

-- Verifier: read-only over the audit tables and nothing else.
REVOKE ALL ON TABLE public.audit_logs FROM wasit_audit_verifier;
REVOKE ALL ON TABLE public.audit_log_chain FROM wasit_audit_verifier;
REVOKE ALL ON TABLE public.audit_chain_state FROM wasit_audit_verifier;
GRANT SELECT ON TABLE public.audit_logs, public.audit_log_chain, public.audit_chain_state TO wasit_audit_verifier;

-- Tables the migration role creates later inherit the runtime grants, so a new
-- business table does not silently become unreadable after a deploy.
ALTER DEFAULT PRIVILEGES FOR ROLE wasit_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wasit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wasit_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO wasit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wasit_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO wasit_audit_verifier;
