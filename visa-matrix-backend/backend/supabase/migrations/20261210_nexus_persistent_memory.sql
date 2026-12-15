-- Durable, user-owned NEXUS context with tenant isolation and 90-day expiry.
-- Do not apply until the target environment's schema and migration ledger
-- have been reviewed. Application code also scopes service-role operations
-- to the authenticated user and organization from the ERP auth middleware.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'organization_id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'organizations'
         AND column_name = 'id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename = 'profiles'
         AND indexname = 'profiles_id_organization_id_phase5_uidx'
         AND indexdef ILIKE 'CREATE UNIQUE INDEX%'
     ) THEN
    RAISE EXCEPTION 'NEXUS memory requires UUID profile and organization IDs and the unique profile organization key.';
  END IF;

  IF to_regclass('public.nexus_memories') IS NOT NULL THEN
    RAISE EXCEPTION 'public.nexus_memories already exists; inspect it before applying this migration.';
  END IF;
END;
$$;

CREATE TABLE public.nexus_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  record_key text NOT NULL CHECK (length(record_key) BETWEEN 1 AND 200),
  content text NOT NULL CHECK (length(content) <= 5000),
  tags text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nexus_memories_owner_key_unique
    UNIQUE (organization_id, user_id, record_key),
  CONSTRAINT nexus_memories_user_organization_fk
    FOREIGN KEY (user_id, organization_id)
    REFERENCES public.profiles(id, organization_id)
    ON DELETE CASCADE,
  CONSTRAINT nexus_memories_tags_limit
    CHECK (cardinality(tags) <= 12)
);

CREATE INDEX nexus_memories_owner_expiry_idx
  ON public.nexus_memories (organization_id, user_id, expires_at, created_at DESC);

ALTER TABLE public.nexus_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_memories FORCE ROW LEVEL SECURITY;

CREATE POLICY nexus_memories_select_own
  ON public.nexus_memories
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND expires_at > now()
    AND organization_id = (
      SELECT profile.organization_id
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
  );

CREATE POLICY nexus_memories_insert_own
  ON public.nexus_memories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND expires_at > now()
    AND expires_at <= now() + interval '90 days'
    AND organization_id = (
      SELECT profile.organization_id
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
  );

CREATE POLICY nexus_memories_delete_own
  ON public.nexus_memories
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND organization_id = (
      SELECT profile.organization_id
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON TABLE public.nexus_memories FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.nexus_memories TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.nexus_memories TO service_role;

COMMIT;
