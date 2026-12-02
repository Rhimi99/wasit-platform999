-- WCDC P1 F-07 — read-only proof that the separation actually holds.
-- Run after 02-f07-grants.sql. Every row must show `ok = true`; the file writes
-- nothing and changes no privilege.

SELECT * FROM (VALUES
  ('wasit_app cannot CREATE in public',   NOT has_schema_privilege('wasit_app', 'public', 'CREATE')),
  ('wasit_app cannot UPDATE audit_logs',  NOT has_table_privilege('wasit_app', 'public.audit_logs', 'UPDATE')),
  ('wasit_app cannot DELETE audit_logs',  NOT has_table_privilege('wasit_app', 'public.audit_logs', 'DELETE')),
  ('wasit_app cannot TRUNCATE audit_logs',NOT has_table_privilege('wasit_app', 'public.audit_logs', 'TRUNCATE')),
  ('wasit_app cannot INSERT into chain',  NOT has_table_privilege('wasit_app', 'public.audit_log_chain', 'INSERT')),
  ('wasit_app cannot UPDATE chain',       NOT has_table_privilege('wasit_app', 'public.audit_log_chain', 'UPDATE')),
  ('wasit_app cannot DELETE chain',       NOT has_table_privilege('wasit_app', 'public.audit_log_chain', 'DELETE')),
  ('wasit_app can INSERT audit rows',      has_table_privilege('wasit_app', 'public.audit_logs', 'INSERT')),
  ('wasit_app can SELECT audit rows',      has_table_privilege('wasit_app', 'public.audit_logs', 'SELECT')),
  ('verifier is read-only on audit rows',  has_table_privilege('wasit_audit_verifier', 'public.audit_logs', 'SELECT')
                                             AND NOT has_table_privilege('wasit_audit_verifier', 'public.audit_logs', 'UPDATE')),
  ('runtime cannot become the migrator',  NOT pg_has_role('wasit_app', 'wasit_migrator', 'MEMBER')),
  ('runtime is not a superuser',          NOT (SELECT rolsuper FROM pg_roles WHERE rolname = 'wasit_app')),
  ('runtime cannot create databases',     NOT (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'wasit_app')),
  ('runtime cannot create roles',         NOT (SELECT rolcreaterole FROM pg_roles WHERE rolname = 'wasit_app')),
  ('runtime cannot bypass RLS',           NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'wasit_app')),
  ('append trigger is not callable by PUBLIC', NOT has_function_privilege('public', 'public.wasit_audit_chain_append()', 'EXECUTE'))
) AS checks(check_name, ok);
