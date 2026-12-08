-- Visa Matrix ERP canonical staging baseline implementation review.
-- Stage 1 of 2. Execute before 20261208043432_rbac.sql.
-- This file is deliberately outside Supabase's active migrations directory.
-- It assumes a clean target schema and does not migrate or infer ownership
-- from historical public tables.

BEGIN;

DO $preflight$
DECLARE
  target_relation text;
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Stage 1 requires Supabase-managed auth.users; no Auth table was found.';
  END IF;

  IF to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL
     OR to_regrole('service_role') IS NULL THEN
    RAISE EXCEPTION 'Stage 1 requires the Supabase anon, authenticated, and service_role database roles.';
  END IF;

  FOREACH target_relation IN ARRAY ARRAY[
    'public.organizations',
    'public.profiles'
  ] LOOP
    IF to_regclass(target_relation) IS NOT NULL THEN
      RAISE EXCEPTION
        'Stage 1 refused because %. already exists. Review and reconcile its schema and data explicitly before using this clean-baseline migration.',
        target_relation;
    END IF;
  END LOOP;
END;
$preflight$;

CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text,
  description text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organizations_name_nonblank CHECK (btrim(name) <> ''),
  CONSTRAINT organizations_slug_nonblank CHECK (slug IS NULL OR btrim(slug) <> ''),
  CONSTRAINT organizations_name_unique UNIQUE (name),
  CONSTRAINT organizations_slug_unique UNIQUE (slug),
  CONSTRAINT organizations_status_check
    CHECK (status IN ('active', 'inactive', 'suspended'))
);

CREATE TABLE public.profiles (
  -- The profile key is the Auth UUID. Credentials remain in auth.users.
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  email text NOT NULL,
  full_name text,
  first_name text,
  last_name text,
  avatar_url text,
  phone text,
  status text NOT NULL DEFAULT 'pending',
  is_active boolean NOT NULL DEFAULT false,
  is_locked boolean NOT NULL DEFAULT false,
  locked_until timestamptz,
  last_login_at timestamptz,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_auth_user_fk
    FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Physical organization deletion has no approved data-retention contract.
  -- Restrict deletion; use the explicit inactive/suspended lifecycle instead.
  CONSTRAINT profiles_organization_fk
    FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT,
  CONSTRAINT profiles_email_unique UNIQUE (email),
  -- Required as the target of tenant-preserving composite role-assignment FKs.
  CONSTRAINT profiles_id_organization_id_key UNIQUE (id, organization_id),
  CONSTRAINT profiles_status_check
    CHECK (status IN ('pending', 'active', 'inactive', 'suspended', 'deleted')),
  -- Keep the legacy API's boolean projection consistent with the canonical state.
  CONSTRAINT profiles_active_state_check
    CHECK (is_active = (status = 'active'))
);

CREATE INDEX profiles_organization_id_idx
  ON public.profiles (organization_id);

COMMENT ON TABLE public.organizations IS
  'Tenant root. No organization is seeded by this baseline; provisioning must use a trusted server-side principal.';
COMMENT ON COLUMN public.organizations.status IS
  'Tenant lifecycle state. Inactive or suspended organizations are denied by the active-profile RLS context helper.';
COMMENT ON TABLE public.profiles IS
  'Application profile keyed one-to-one by the Supabase Auth UUID; it contains no credentials or independent role authority.';
COMMENT ON COLUMN public.profiles.organization_id IS
  'Required tenant membership. No default tenant or ownership backfill is permitted.';
COMMENT ON COLUMN public.profiles.status IS
  'Only active profiles in active organizations receive direct authenticated access; pending, inactive, suspended, and deleted profiles are denied.';

-- This no-argument SECURITY DEFINER helper returns only the caller's active
-- tenant. Its fixed search_path, qualified relations, and absence of caller
-- supplied IDs prevent a cross-tenant lookup. The migration owner owns these
-- tables and RLS is not FORCEd, so the helper can inspect its own profile row
-- without recursive profile policies; row_security=off makes owner/bypass
-- assumptions fail closed if deployment ownership differs.
CREATE FUNCTION public.current_active_profile_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $function$
  SELECT p.organization_id
  FROM public.profiles AS p
  JOIN public.organizations AS o ON o.id = p.organization_id
  WHERE p.id = auth.uid()
    AND p.status = 'active'
    AND p.is_active
    AND NOT p.is_locked
    AND (p.locked_until IS NULL OR p.locked_until <= statement_timestamp())
    AND o.status = 'active'
$function$;

REVOKE ALL ON FUNCTION public.current_active_profile_organization_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_active_profile_organization_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.current_active_profile_organization_id() TO authenticated;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY organizations_same_active_tenant_select
  ON public.organizations
  FOR SELECT
  TO authenticated
  USING (id = public.current_active_profile_organization_id());

CREATE POLICY profiles_self_active_select
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    AND public.current_active_profile_organization_id() IS NOT NULL
  );

-- The browser receives only scoped reads. Profile, organization, and RBAC
-- writes are performed through the authenticated backend using service_role,
-- which bypasses RLS; that backend must keep its own tenant/permission checks.
REVOKE ALL PRIVILEGES ON TABLE public.organizations, public.profiles
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.organizations, public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.organizations, public.profiles TO service_role;

COMMIT;
