-- Provision the approved Visa Matrix tenant without assigning unrelated
-- profiles or changing the applications.organization_id column type.
-- Preserve legacy application organization IDs and expose their canonical
-- tenant mapping separately for compatibility-aware consumers.

BEGIN;

LOCK TABLE public.profiles, public.roles, public.user_roles, public.applications
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  required_column record;
  column_type text;
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.roles') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.applications') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Tenant reconciliation requires profiles, roles, user_roles, applications, and auth.users.';
  END IF;

  IF to_regclass('public.organizations') IS NOT NULL THEN
    RAISE EXCEPTION 'public.organizations already exists. Review its schema and RLS policies before applying this migration.';
  END IF;

  FOR required_column IN
    SELECT * FROM (VALUES
      ('profiles', 'id'),
      ('profiles', 'user_id'),
      ('roles', 'id'),
      ('roles', 'name'),
      ('user_roles', 'id'),
      ('user_roles', 'user_id'),
      ('user_roles', 'role_id'),
      ('applications', 'id'),
      ('applications', 'organization_id')
    ) AS required(table_name, column_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = required_column.table_name
        AND column_name = required_column.column_name
    ) THEN
      RAISE EXCEPTION 'Expected live column public.%.% is missing.', required_column.table_name, required_column.column_name;
    END IF;
  END LOOP;

  SELECT data_type INTO column_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'profiles'
    AND column_name = 'id';
  IF column_type <> 'uuid' THEN
    RAISE EXCEPTION 'public.profiles.id is %, expected uuid to match auth.users.id.', column_type;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'roles' AND column_name = 'id' AND data_type <> 'uuid')
        OR (table_name = 'user_roles' AND column_name IN ('user_id', 'role_id') AND data_type <> 'uuid')
      )
  ) THEN
    RAISE EXCEPTION 'roles.id and user_roles.user_id/role_id must be UUIDs before tenant ownership can be assigned.';
  END IF;

  SELECT data_type INTO column_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'applications'
    AND column_name = 'organization_id';
  IF column_type <> 'text' THEN
    RAISE EXCEPTION 'public.applications.organization_id is %, expected the confirmed legacy text type.', column_type;
  END IF;

  IF to_regclass('public.organization_legacy_codes') IS NOT NULL THEN
    RAISE EXCEPTION 'public.organization_legacy_codes already exists. Review its mappings before applying this migration.';
  END IF;

  IF to_regclass('public.application_legacy_organization_ids') IS NOT NULL THEN
    RAISE EXCEPTION 'public.application_legacy_organization_ids already exists. Review its mappings before applying this migration.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.applications
    WHERE organization_id = 'ORG-INTERNAL'
  ) THEN
    RAISE EXCEPTION 'No applications use the explicitly approved legacy code ORG-INTERNAL.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.applications
    WHERE organization_id IS DISTINCT FROM 'ORG-INTERNAL'
  ) THEN
    RAISE EXCEPTION 'Applications contain null or additional legacy organization IDs. Add verified mappings before proceeding.';
  END IF;

END;
$$;

CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text UNIQUE,
  description text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CHECK (status IN ('active', 'inactive', 'suspended'))
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.organizations
    WHERE slug = 'visa-matrix'
       OR name = 'Visa Matrix'
  ) THEN
    RAISE EXCEPTION 'A Visa Matrix organization record already exists. Review it explicitly instead of reusing its UUID.';
  END IF;
END;
$$;

CREATE TEMP TABLE auth_reconciliation_organization (
  organization_id uuid PRIMARY KEY
) ON COMMIT DROP;

WITH inserted_organization AS (
  INSERT INTO public.organizations (name, slug)
  VALUES ('Visa Matrix', 'visa-matrix')
  RETURNING id
)
INSERT INTO auth_reconciliation_organization (organization_id)
SELECT id FROM inserted_organization;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organization_id uuid;
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS organization_id uuid;

DO $$
DECLARE
  column_type text;
BEGIN
  SELECT data_type INTO column_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'profiles'
    AND column_name = 'organization_id';
  IF column_type <> 'uuid' THEN
    RAISE EXCEPTION 'public.profiles.organization_id is %, expected uuid.', column_type;
  END IF;

  SELECT data_type INTO column_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'roles'
    AND column_name = 'organization_id';
  IF column_type <> 'uuid' THEN
    RAISE EXCEPTION 'public.roles.organization_id is %, expected uuid.', column_type;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles WHERE organization_id IS NOT NULL
  ) OR EXISTS (
    SELECT 1 FROM public.roles WHERE organization_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Existing profile or role organization IDs were found. Review them instead of overwriting or reusing them.';
  END IF;
END;
$$;

CREATE TEMP TABLE auth_reconciliation_confirmed_profiles (
  profile_id uuid PRIMARY KEY
) ON COMMIT DROP;

INSERT INTO auth_reconciliation_confirmed_profiles (profile_id)
VALUES
  ('17e8a733-e4fd-48f3-ad4d-9c922be3ee8e'::uuid),
  ('403de9c9-c12f-42c4-adfc-ff4691672d8c'::uuid);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM auth_reconciliation_confirmed_profiles AS confirmed
    LEFT JOIN public.profiles AS profile ON profile.id = confirmed.profile_id
    LEFT JOIN auth.users AS auth_user ON auth_user.id = confirmed.profile_id
    WHERE profile.id IS NULL
       OR auth_user.id IS NULL
       OR (
         profile.user_id IS NOT NULL
         AND profile.user_id::text <> auth_user.id::text
       )
  ) THEN
    RAISE EXCEPTION 'Each pinned profile ID must match its verified Auth user ID and any non-null profiles.user_id.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth_reconciliation_confirmed_profiles AS confirmed
    LEFT JOIN public.user_roles AS assignment
      ON assignment.user_id = confirmed.profile_id
    GROUP BY confirmed.profile_id
    HAVING count(assignment.id) <> 1
  ) THEN
    RAISE EXCEPTION 'Each confirmed profile must have exactly one existing user_roles assignment; role assignments were not changed.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth_reconciliation_confirmed_profiles AS confirmed
    JOIN public.user_roles AS internal_assignment
      ON internal_assignment.user_id = confirmed.profile_id
    JOIN public.user_roles AS other_assignment
      ON other_assignment.role_id = internal_assignment.role_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM auth_reconciliation_confirmed_profiles AS other_confirmed
      WHERE other_confirmed.profile_id = other_assignment.user_id
    )
  ) THEN
    RAISE EXCEPTION 'A role used by a confirmed profile is also assigned to an unverified profile. Role tenant ownership is ambiguous.';
  END IF;
END;
$$;

UPDATE public.profiles AS profile
SET organization_id = tenant.organization_id
FROM auth_reconciliation_confirmed_profiles AS confirmed
CROSS JOIN auth_reconciliation_organization AS tenant
WHERE profile.id = confirmed.profile_id;

UPDATE public.roles AS role
SET organization_id = tenant.organization_id
FROM public.user_roles AS assignment
JOIN auth_reconciliation_confirmed_profiles AS confirmed
  ON confirmed.profile_id = assignment.user_id
CROSS JOIN auth_reconciliation_organization AS tenant
WHERE role.id = assignment.role_id;

CREATE TABLE public.organization_legacy_codes (
  legacy_code text PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.organization_legacy_codes (legacy_code, organization_id)
SELECT 'ORG-INTERNAL', organization_id
FROM auth_reconciliation_organization;

CREATE TABLE public.application_legacy_organization_ids (
  application_id text PRIMARY KEY,
  legacy_organization_id text NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  migrated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.application_legacy_organization_ids (
  application_id,
  legacy_organization_id,
  organization_id
)
SELECT
  application.id::text,
  application.organization_id,
  tenant.organization_id
FROM public.applications AS application
CROSS JOIN auth_reconciliation_organization AS tenant
WHERE application.organization_id = 'ORG-INTERNAL';

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_legacy_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_legacy_organization_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organization_legacy_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.application_legacy_organization_ids FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_organization_fk
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE SET NULL
    NOT VALID;

  ALTER TABLE public.roles
    ADD CONSTRAINT roles_organization_fk
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT
    NOT VALID;
END;
$$;

CREATE INDEX profiles_organization_id_auth_reconciliation_idx
  ON public.profiles (organization_id);
CREATE INDEX roles_organization_id_auth_reconciliation_idx
  ON public.roles (organization_id);

COMMIT;
