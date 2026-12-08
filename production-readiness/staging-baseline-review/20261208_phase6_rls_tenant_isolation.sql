-- REVIEW CANDIDATE ONLY. Do not execute from the active migrations directory.
-- Phase 6: database-level tenant isolation for the schema contracts currently
-- supported by the repository migrations.
--
-- This candidate requires the approved identity contract:
--   profiles.id = auth.users.id, profiles.organization_id is UUID, and
--   profiles.is_active is boolean. Earlier migrations also create profiles.id
--   without the auth.users foreign key; this candidate deliberately refuses
--   that incompatible schema rather than guessing an identity mapping.
--
-- Existing application reads/writes use a backend service-role client. The
-- Supabase service_role has BYPASSRLS; these policies do not protect it. Keep
-- backend authentication, authorization, and tenant filters in place and
-- review every service-role repository separately. This candidate gives
-- authenticated direct clients tenant-scoped SELECT only. Writes remain API-
-- only. Tables without a UUID organization_id, or an approved owner relation,
-- are left with RLS enabled, no policies, and no anon/authenticated grants.
-- No ownership columns or parent relationships are added or inferred here.

BEGIN;

DO $$
DECLARE
  profile_id_type text;
  profile_org_type text;
  profile_active_type text;
  profile_name_type text;
  organization_id_type text;
  owner_bypasses_rls boolean;
  identity_fk_exists boolean;
  required_table text;
  required_column text;
  required_column_type text;
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Phase 6 requires public.organizations and public.profiles.';
  END IF;

  IF to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Phase 6 requires Supabase auth.uid().';
  END IF;

  SELECT rolsuper OR rolbypassrls
  INTO owner_bypasses_rls
  FROM pg_roles
  WHERE rolname = current_user;
  IF owner_bypasses_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Phase 6 helper owner must bypass RLS to read trusted profile context without policy recursion.';
  END IF;

  SELECT data_type INTO organization_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'organizations'
    AND column_name = 'id';
  IF organization_id_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION 'Phase 6 requires public.organizations.id to be UUID.';
  END IF;

  SELECT data_type INTO profile_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'profiles'
    AND column_name = 'id';
  SELECT data_type INTO profile_org_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'profiles'
    AND column_name = 'organization_id';
  SELECT data_type INTO profile_active_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'profiles'
    AND column_name = 'is_active';
  SELECT data_type INTO profile_name_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'profiles'
    AND column_name = 'full_name';

  IF profile_id_type IS DISTINCT FROM 'uuid'
     OR profile_org_type IS DISTINCT FROM 'uuid'
     OR profile_active_type IS DISTINCT FROM 'boolean'
     OR profile_name_type IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION 'Phase 6 requires UUID profiles.id/organization_id, boolean profiles.is_active, and text profiles.full_name.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint AS constraint_row
    WHERE constraint_row.contype = 'f'
      AND constraint_row.conrelid = 'public.profiles'::regclass
      AND constraint_row.confrelid = 'auth.users'::regclass
      AND cardinality(constraint_row.conkey) = 1
      AND cardinality(constraint_row.confkey) = 1
      AND constraint_row.conkey[1] = (
        SELECT attribute_row.attnum
        FROM pg_attribute AS attribute_row
        WHERE attribute_row.attrelid = 'public.profiles'::regclass
          AND attribute_row.attname = 'id'
          AND NOT attribute_row.attisdropped
      )
      AND constraint_row.confkey[1] = (
        SELECT attribute_row.attnum
        FROM pg_attribute AS attribute_row
        WHERE attribute_row.attrelid = 'auth.users'::regclass
          AND attribute_row.attname = 'id'
          AND NOT attribute_row.attisdropped
      )
  ) INTO identity_fk_exists;

  IF identity_fk_exists IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Phase 6 requires profiles.id to reference auth.users.id; reconcile the legacy profile identity migration first.';
  END IF;

  FOREACH required_table IN ARRAY ARRAY[
    'roles', 'permissions', 'user_roles', 'role_permissions'
  ] LOOP
    IF to_regclass(format('public.%I', required_table)) IS NULL THEN
      RAISE EXCEPTION 'Phase 6 RBAC contract is incomplete: public.% is missing.', required_table;
    END IF;
  END LOOP;

  FOREACH required_column IN ARRAY ARRAY[
    'roles.organization_id', 'roles.id', 'user_roles.user_id',
    'user_roles.role_id', 'role_permissions.role_id',
    'permissions.id', 'permissions.name', 'permissions.module',
    'permissions.action'
  ] LOOP
    required_table := split_part(required_column, '.', 1);
    required_column := split_part(required_column, '.', 2);
    SELECT data_type INTO required_column_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = required_table
      AND column_name = required_column;
    IF required_column_type IS NULL THEN
      RAISE EXCEPTION 'Phase 6 RBAC contract is incomplete: public.%.% is missing.', required_table, required_column;
    END IF;
    IF required_column IN ('id', 'organization_id', 'user_id', 'role_id')
       AND required_column_type IS DISTINCT FROM 'uuid' THEN
      RAISE EXCEPTION 'Phase 6 requires public.%.% to be UUID.', required_table, required_column;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_current_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT profile_row.organization_id
  FROM public.profiles AS profile_row
  WHERE profile_row.id = auth.uid()
    AND profile_row.is_active IS TRUE
$$;

REVOKE ALL PRIVILEGES ON FUNCTION public.phase6_current_organization_id()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phase6_current_organization_id()
  TO authenticated;

-- Remove permissive legacy policies and direct-client grants from the tenant
-- surface. Existing policies combine with OR; leaving one broad policy would
-- invalidate the tenant predicate below. Unknown ownership stays inaccessible.
DO $$
DECLARE
  target_table text;
  existing_policy record;
  target_column record;
  organization_column_type text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'organizations', 'profiles', 'roles', 'permissions', 'user_roles',
    'role_permissions', 'users', 'admin_users', 'customers', 'leads',
    'new_applications', 'applications', 'application_events',
    'application_status_history', 'documents', 'messages', 'reports',
    'audit_logs', 'payments', 'invoices', 'quotations', 'tasks', 'workflows',
    'notifications', 'departments', 'branches', 'employees', 'leaves',
    'attendance', 'workflow_steps', 'polls', 'poll_responses', 'feedback',
    'kudos', 'announcements', 'employee_salary_structure', 'payroll_logs',
    'workflow_definitions', 'workflow_instances', 'employee_permissions',
    'sessions', 'login_history', 'password_reset_tokens',
    'customer_ownership_quarantine', 'tenant_ownership_quarantine'
  ] LOOP
    IF to_regclass(format('public.%I', target_table)) IS NULL THEN
      RAISE NOTICE 'PHASE6_SKIP: public.% does not exist in this schema.', target_table;
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target_table);

    FOR existing_policy IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = target_table
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', existing_policy.policyname, target_table);
    END LOOP;

    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',
      target_table
    );

    FOR target_column IN
      SELECT attname
      FROM pg_attribute
      WHERE attrelid = format('public.%I', target_table)::regclass
        AND attnum > 0
        AND NOT attisdropped
    LOOP
      EXECUTE format(
        'REVOKE ALL PRIVILEGES (%I) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
        target_column.attname,
        target_table
      );
    END LOOP;

    IF target_table = ANY(ARRAY[
      'organizations', 'profiles', 'roles', 'permissions', 'user_roles',
      'role_permissions'
    ]::text[]) THEN
      CONTINUE;
    END IF;

    SELECT data_type INTO organization_column_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = target_table
      AND column_name = 'organization_id';

    IF organization_column_type = 'uuid' THEN
      EXECUTE format(
        'CREATE POLICY phase6_tenant_select ON public.%I FOR SELECT TO authenticated USING (organization_id = public.phase6_current_organization_id())',
        target_table
      );
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', target_table);
      RAISE NOTICE 'PHASE6_POLICY: public.% is scoped by UUID organization_id.', target_table;
    ELSE
      RAISE NOTICE 'PHASE6_DENY: public.% has no UUID organization_id; direct anon/authenticated access remains revoked pending an approved owner contract.', target_table;
    END IF;
  END LOOP;
END;
$$;

CREATE POLICY phase6_organization_select ON public.organizations
  FOR SELECT TO authenticated
  USING (id = public.phase6_current_organization_id());
GRANT SELECT (id, name) ON TABLE public.organizations TO authenticated;

CREATE POLICY phase6_profile_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR organization_id = public.phase6_current_organization_id()
  );
GRANT SELECT (id, full_name) ON TABLE public.profiles TO authenticated;

-- Roles are organization-owned. User role assignments are visible only to
-- their subject, and only when the assigned role belongs to that subject's
-- trusted profile organization.
CREATE POLICY phase6_role_select ON public.roles
  FOR SELECT TO authenticated
  USING (organization_id = public.phase6_current_organization_id());
GRANT SELECT ON TABLE public.roles TO authenticated;

CREATE POLICY phase6_user_role_select ON public.user_roles
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.roles AS role_row
      WHERE role_row.id = user_roles.role_id
        AND role_row.organization_id = public.phase6_current_organization_id()
    )
  );
GRANT SELECT (user_id, role_id, assigned_at) ON TABLE public.user_roles TO authenticated;

CREATE POLICY phase6_role_permission_select ON public.role_permissions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.roles AS role_row
      WHERE role_row.id = role_permissions.role_id
        AND role_row.organization_id = public.phase6_current_organization_id()
    )
  );
GRANT SELECT (role_id, permission_id) ON TABLE public.role_permissions TO authenticated;

-- Permission definitions are metadata. If organization_id exists, expose only
-- global definitions and definitions owned by the current organization.
DO $$
DECLARE
  permission_org_type text;
BEGIN
  SELECT data_type INTO permission_org_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'permissions'
    AND column_name = 'organization_id';

  IF permission_org_type IS NULL THEN
    CREATE POLICY phase6_permission_select ON public.permissions
      FOR SELECT TO authenticated USING (true);
  ELSIF permission_org_type = 'uuid' THEN
    CREATE POLICY phase6_permission_select ON public.permissions
      FOR SELECT TO authenticated
      USING (
        organization_id IS NULL
        OR organization_id = public.phase6_current_organization_id()
      );
  ELSE
    RAISE NOTICE 'PHASE6_DENY: public.permissions.organization_id is not UUID; direct access remains revoked.';
  END IF;

  IF permission_org_type IS NULL OR permission_org_type = 'uuid' THEN
    GRANT SELECT (id, name, description, module, action)
      ON TABLE public.permissions TO authenticated;
  END IF;
END;
$$;

-- No INSERT, UPDATE, or DELETE policy or grant is created. Authenticated
-- clients must use the existing API for mutations and its authorization.
-- service_role is intentionally not changed; it bypasses RLS and remains an
-- explicitly trusted backend path, not evidence that RLS is effective.

COMMIT;
