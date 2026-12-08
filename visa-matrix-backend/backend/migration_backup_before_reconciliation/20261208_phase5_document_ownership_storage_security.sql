-- Phase 5 local migration candidate. Do not execute until the live schema,
-- migration ledger, document ownership rows, bucket visibility, and every
-- storage.objects policy have been reviewed in the intended environment.
-- This file has not been applied to Supabase, Staging, or Production.

BEGIN;

DO $$
DECLARE
  extra_storage_policy text;
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.customers') IS NULL
     OR to_regclass('public.applications') IS NULL
     OR to_regclass('public.documents') IS NULL THEN
    RAISE EXCEPTION 'Phase 5 requires organizations, profiles, customers, applications, and documents tables.';
  END IF;

  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Supabase Storage is unavailable; inspect the project before applying.';
  END IF;

  ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS organization_id uuid;
  ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS uploaded_by uuid;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents'
      AND column_name = 'application_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'applications'
      AND column_name = 'organization_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents'
      AND column_name = 'organization_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents'
      AND column_name = 'uploaded_by' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'applications'
      AND column_name = 'customer_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'organization_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customers'
      AND column_name = 'organization_id' AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Phase 5 requires UUID application, customer, profile, and organization ownership columns.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'organizations'
      AND column_name = 'id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customers'
      AND column_name = 'id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'applications'
      AND column_name = 'id' AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Phase 5 requires UUID profile, customer, and application identifiers.';
  END IF;

  -- Only parent-derived ownership is backfilled. Unresolved rows are retained
  -- and remain inaccessible until reviewed and assigned an owner.
  UPDATE public.documents AS document
  SET organization_id = application.organization_id
  FROM public.applications AS application
  WHERE document.organization_id IS NULL
    AND document.application_id = application.id
    AND application.organization_id IS NOT NULL;

  -- Fail closed if policies beyond the four known legacy policies could
  -- grant access to bucket objects. A complete catalog review is still needed
  -- for policies that delegate to helper functions.
  SELECT policyname INTO extra_storage_policy
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname NOT IN (
      'visa_documents_public_select',
      'visa_documents_public_insert',
      'visa_documents_public_update',
      'visa_documents_public_delete'
    )
    AND (
      coalesce(qual, '') || ' ' || coalesce(with_check, '')
    ) ILIKE '%bucket_id%';
  IF extra_storage_policy IS NOT NULL THEN
    RAISE EXCEPTION 'Review storage.objects policy % before changing visa-documents access.', extra_storage_policy;
  END IF;

  UPDATE storage.buckets SET public = false WHERE id = 'visa-documents';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The visa-documents bucket was not found; inspect Storage before applying.';
  END IF;

  DROP POLICY IF EXISTS visa_documents_public_select ON storage.objects;
  DROP POLICY IF EXISTS visa_documents_public_insert ON storage.objects;
  DROP POLICY IF EXISTS visa_documents_public_update ON storage.objects;
  DROP POLICY IF EXISTS visa_documents_public_delete ON storage.objects;
END;
$$;

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS applications_id_organization_id_phase5_uidx
  ON public.applications (id, organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS customers_id_organization_id_phase5_uidx
  ON public.customers (id, organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_id_organization_id_phase5_uidx
  ON public.profiles (id, organization_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND conname = 'documents_organization_id_phase5_fkey'
  ) THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_organization_id_phase5_fkey
      FOREIGN KEY (organization_id) REFERENCES public.organizations(id) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND conname = 'documents_application_organization_phase5_fkey'
  ) THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_application_organization_phase5_fkey
      FOREIGN KEY (application_id, organization_id)
      REFERENCES public.applications(id, organization_id) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND conname = 'documents_uploader_organization_phase5_fkey'
  ) THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_uploader_organization_phase5_fkey
      FOREIGN KEY (uploaded_by, organization_id)
      REFERENCES public.profiles(id, organization_id) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND conname = 'documents_owner_required_phase5_check'
  ) THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_owner_required_phase5_check
      CHECK (organization_id IS NOT NULL AND application_id IS NOT NULL) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.applications'::regclass
      AND conname = 'applications_customer_organization_phase5_fkey'
  ) THEN
    ALTER TABLE public.applications
      ADD CONSTRAINT applications_customer_organization_phase5_fkey
      FOREIGN KEY (customer_id, organization_id)
      REFERENCES public.customers(id, organization_id) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.documents FROM PUBLIC, anon, authenticated;

COMMIT;
