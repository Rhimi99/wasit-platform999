-- GMI-01 — market (country) isolation at the row level.
--
-- STATUS: NOT APPLIED. This file is a reviewed artifact, not a migration: the
-- project forbids schema changes without explicit owner approval, and there is
-- no database in the current environment. Apply it deliberately with
--   APPLY_MARKET_RLS=yes npx tsx src/scripts/apply-market-rls.ts
-- and verify with `npx tsx src/scripts/verify-market-isolation.ts`.
--
-- Preconditions before calling this "isolation":
--   1. The application must connect as a role that is NOT the table owner, or
--      RLS must be FORCEd (it is, below). Otherwise the owner bypasses policies.
--   2. Every request that must be isolated has to run inside a transaction that
--      calls set_config('app.market_country_id', <country>, true) — see
--      `src/lib/market-scope.ts` (withMarketScope / setMarketScope).
--   3. `app.market_scope_mode = 'enforce'` makes an unset scope match nothing.
--      In `compat` mode an unset scope means "unscoped" (platform jobs, admin
--      reads). Until every write path sets a scope, do not switch to enforce.
--
-- The policy is permissive on purpose: it never widens access, it only narrows
-- when a scope (or enforce mode) is present.

CREATE OR REPLACE FUNCTION app_market_row_visible(row_country text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN current_setting('app.market_scope_mode', true) = 'enforce'
      THEN row_country IS NOT NULL
           AND row_country = NULLIF(current_setting('app.market_country_id', true), '')
    WHEN NULLIF(current_setting('app.market_country_id', true), '') IS NULL
      THEN true
    ELSE row_country = NULLIF(current_setting('app.market_country_id', true), '')
  END
$$;

DO $$
DECLARE
  target text;
  targets text[] := ARRAY[
    'products',
    'suppliers',
    'merchants',
    'companies',
    'policies',
    'country_policy_gaps',
    'tax_jurisdictions'
  ];
BEGIN
  FOREACH target IN ARRAY targets LOOP
    IF to_regclass('public.' || target) IS NULL THEN
      RAISE NOTICE 'market isolation: table % does not exist, skipped', target;
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target);

    EXECUTE format('DROP POLICY IF EXISTS market_scope_isolation ON public.%I', target);
    EXECUTE format(
      'CREATE POLICY market_scope_isolation ON public.%I '
      'USING (app_market_row_visible(country_id)) '
      'WITH CHECK (app_market_row_visible(country_id))',
      target
    );
  END LOOP;
END
$$;
