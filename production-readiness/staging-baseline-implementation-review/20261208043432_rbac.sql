-- Visa Matrix ERP canonical staging baseline implementation review.
-- Stage 2 of 2. Requires Stage 1:
--   20261208043431_identity_tenant_foundation.sql
-- This file is deliberately outside Supabase's active migrations directory.
-- No roles, permissions, or role assignments are seeded.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regprocedure('public.current_active_profile_organization_id()') IS NULL THEN
    RAISE EXCEPTION 'Stage 2 requires the completed Stage 1 organization/profile foundation.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'public.profiles'::regclass
      AND c.conname = 'profiles_id_organization_id_key'
      AND c.contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Stage 2 requires the Stage 1 tenant-preserving profiles (id, organization_id) unique constraint.';
  END IF;

  IF to_regclass('public.roles') IS NOT NULL
     OR to_regclass('public.permissions') IS NOT NULL
     OR to_regclass('public.user_roles') IS NOT NULL
     OR to_regclass('public.role_permissions') IS NOT NULL THEN
    RAISE EXCEPTION 'Stage 2 refused because one or more RBAC target tables already exist; reconcile their schema and data explicitly.';
  END IF;
END;
$preflight$;

CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  -- Retained for API compatibility. It is descriptive metadata only and
  -- grants no platform-wide or cross-tenant authority.
  level integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roles_organization_fk
    FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT,
  CONSTRAINT roles_name_nonblank CHECK (btrim(name) <> ''),
  CONSTRAINT roles_level_check CHECK (level BETWEEN 0 AND 4),
  CONSTRAINT roles_status_check CHECK (status IN ('active', 'inactive')),
  CONSTRAINT roles_organization_name_unique UNIQUE (organization_id, name),
  CONSTRAINT roles_id_organization_id_key UNIQUE (id, organization_id)
);

CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  module text NOT NULL,
  action text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT permissions_name_nonblank CHECK (btrim(name) <> ''),
  CONSTRAINT permissions_module_nonblank CHECK (btrim(module) <> ''),
  CONSTRAINT permissions_action_nonblank CHECK (btrim(action) <> ''),
  CONSTRAINT permissions_status_check CHECK (status IN ('active', 'inactive')),
  CONSTRAINT permissions_name_unique UNIQUE (name),
  CONSTRAINT permissions_module_action_unique UNIQUE (module, action)
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role_id uuid NOT NULL,
  -- Filled and verified by the trigger below. Composite FKs then guarantee
  -- that both the profile and role belong to this same organization.
  organization_id uuid NOT NULL,
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_roles_profile_organization_fk
    FOREIGN KEY (user_id, organization_id)
    REFERENCES public.profiles(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT user_roles_role_organization_fk
    FOREIGN KEY (role_id, organization_id)
    REFERENCES public.roles(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT user_roles_assigned_by_fk
    FOREIGN KEY (assigned_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- The approved API is singular. This is intentionally stronger than the
  -- historical (user_id, role_id) pair uniqueness.
  CONSTRAINT user_roles_one_role_per_profile UNIQUE (user_id)
);

CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL,
  permission_id uuid NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_permissions_role_fk
    FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE RESTRICT,
  CONSTRAINT role_permissions_permission_fk
    FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE RESTRICT,
  CONSTRAINT role_permissions_role_permission_unique UNIQUE (role_id, permission_id)
);

CREATE INDEX roles_organization_status_idx
  ON public.roles (organization_id, status);
CREATE INDEX permissions_status_module_idx
  ON public.permissions (status, module);
CREATE INDEX user_roles_role_organization_idx
  ON public.user_roles (role_id, organization_id);
CREATE INDEX role_permissions_permission_id_idx
  ON public.role_permissions (permission_id);

-- Keep the existing API's user_roles insert payload (user_id, role_id)
-- compatible while deriving organization ownership from trusted parent rows.
-- The composite FKs remain the final consistency check.
CREATE FUNCTION public.set_user_role_organization_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  profile_organization_id uuid;
  role_organization_id uuid;
  assigner_organization_id uuid;
BEGIN
  SELECT p.organization_id
    INTO profile_organization_id
    FROM public.profiles AS p
   WHERE p.id = NEW.user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot assign a role to a missing profile.' USING ERRCODE = '23503';
  END IF;

  SELECT r.organization_id
    INTO role_organization_id
    FROM public.roles AS r
   WHERE r.id = NEW.role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot assign a missing role.' USING ERRCODE = '23503';
  END IF;

  IF profile_organization_id IS DISTINCT FROM role_organization_id THEN
    RAISE EXCEPTION 'A role can only be assigned to a profile in the same organization.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.assigned_by IS NOT NULL THEN
    SELECT p.organization_id
      INTO assigner_organization_id
      FROM public.profiles AS p
     WHERE p.id = NEW.assigned_by;

    IF NOT FOUND OR assigner_organization_id IS DISTINCT FROM profile_organization_id THEN
      RAISE EXCEPTION 'The role assigner must belong to the profile organization.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.organization_id := profile_organization_id;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER user_roles_set_organization_before_write
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_user_role_organization_id();

REVOKE ALL ON FUNCTION public.set_user_role_organization_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_user_role_organization_id() FROM anon, authenticated;

COMMENT ON TABLE public.roles IS
  'Organization-scoped role catalog. Role names and level values never grant cross-tenant access.';
COMMENT ON COLUMN public.roles.level IS
  'Compatibility/display metadata only; no Super Admin or other role receives a cross-tenant bypass.';
COMMENT ON TABLE public.permissions IS
  'Global UUID permission catalog. Permission definitions are shared; grants remain role-specific.';
COMMENT ON TABLE public.user_roles IS
  'Sole role assignment authority. One row at most per profile; composite keys enforce same-organization assignment.';
COMMENT ON COLUMN public.user_roles.organization_id IS
  'Derived from the assigned profile and checked against the role by a trigger and composite foreign keys.';
COMMENT ON TABLE public.role_permissions IS
  'Links organization-scoped roles to the global permission catalog; direct employee permission grants are not used.';

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY roles_same_active_tenant_select
  ON public.roles
  FOR SELECT
  TO authenticated
  USING (organization_id = public.current_active_profile_organization_id());

CREATE POLICY permissions_active_profile_select
  ON public.permissions
  FOR SELECT
  TO authenticated
  USING (public.current_active_profile_organization_id() IS NOT NULL);

CREATE POLICY user_roles_self_active_select
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND organization_id = public.current_active_profile_organization_id()
    AND EXISTS (
      SELECT 1
      FROM public.roles AS r
      WHERE r.id = user_roles.role_id
        AND r.organization_id = user_roles.organization_id
        AND r.status = 'active'
    )
  );

CREATE POLICY role_permissions_active_tenant_select
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.roles AS r
      JOIN public.permissions AS p ON p.id = role_permissions.permission_id
      WHERE r.id = role_permissions.role_id
        AND r.organization_id = public.current_active_profile_organization_id()
        AND r.status = 'active'
        AND p.status = 'active'
    )
  );

-- No anon access and no direct authenticated mutations. The backend service
-- role is the only application writer and must validate caller permissions,
-- profile/role status, and tenant context because it bypasses RLS.
REVOKE ALL PRIVILEGES
  ON TABLE public.roles, public.permissions, public.user_roles, public.role_permissions
  FROM PUBLIC, anon, authenticated;
GRANT SELECT
  ON TABLE public.roles, public.permissions, public.user_roles, public.role_permissions
  TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.roles, public.permissions, public.user_roles, public.role_permissions
  TO service_role;

COMMIT;
