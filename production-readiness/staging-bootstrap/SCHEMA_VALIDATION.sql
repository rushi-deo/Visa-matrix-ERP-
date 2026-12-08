-- Read-only schema catalog report for an owner-approved staging review.
-- Do not run during this repository-only task. Confirm the selected project
-- reference out of band before a future operator executes this file.
BEGIN TRANSACTION READ ONLY;

-- Report application object presence without asserting that missing objects
-- should be created. Object names are drawn from active source/migration use.
WITH expected_objects(object_name) AS (
  VALUES
    ('organizations'), ('profiles'), ('roles'), ('permissions'),
    ('role_permissions'), ('user_roles'), ('employee_permissions'),
    ('users'), ('departments'), ('branches'),
    ('countries'), ('visa_types'), ('visa_requirements'), ('visa_rules'),
    ('visa_fees_import'),
    ('customers'), ('leads'), ('new_applications'), ('applications'),
    ('application_status_history'), ('application_events'), ('application_timeline'),
    ('documents'), ('payments'), ('invoices'), ('invoice_items'),
    ('quotations'), ('quotation_items'),
    ('tasks'), ('workflows'), ('workflow_steps'), ('notifications'),
    ('form_configs'), ('form_responses'), ('audit_logs'),
    ('sessions'), ('login_history'), ('password_reset_tokens'),
    ('tenant_ownership_quarantine'), ('customer_ownership_quarantine')
)
SELECT
  expected.object_name,
  to_regclass(format('public.%I', expected.object_name)) IS NOT NULL AS exists_in_public
FROM expected_objects AS expected
ORDER BY expected.object_name;

-- Public relations, owners, RLS state, and effective role privileges.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS object_name,
  pg_get_userbyid(relation.relowner) AS object_owner,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS force_rls,
  has_table_privilege('anon', relation.oid, 'SELECT') AS anon_select,
  has_table_privilege('anon', relation.oid, 'INSERT') AS anon_insert,
  has_table_privilege('anon', relation.oid, 'UPDATE') AS anon_update,
  has_table_privilege('anon', relation.oid, 'DELETE') AS anon_delete,
  has_table_privilege('authenticated', relation.oid, 'SELECT') AS authenticated_select,
  has_table_privilege('authenticated', relation.oid, 'INSERT') AS authenticated_insert,
  has_table_privilege('authenticated', relation.oid, 'UPDATE') AS authenticated_update,
  has_table_privilege('authenticated', relation.oid, 'DELETE') AS authenticated_delete,
  has_table_privilege('service_role', relation.oid, 'SELECT') AS service_role_select,
  has_table_privilege('service_role', relation.oid, 'INSERT') AS service_role_insert,
  has_table_privilege('service_role', relation.oid, 'UPDATE') AS service_role_update,
  has_table_privilege('service_role', relation.oid, 'DELETE') AS service_role_delete
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p', 'v', 'm')
ORDER BY relation.relname;

-- Actual columns and types; compare to the API field contracts before
-- approving any CREATE/ALTER statement.
SELECT
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

-- Primary keys, unique/check constraints, and foreign keys.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  constraint_row.conname AS constraint_name,
  constraint_row.contype AS constraint_type,
  constraint_row.convalidated AS is_validated,
  pg_get_constraintdef(constraint_row.oid, true) AS definition
FROM pg_catalog.pg_constraint AS constraint_row
JOIN pg_catalog.pg_class AS relation ON relation.oid = constraint_row.conrelid
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
ORDER BY relation.relname, constraint_row.conname;

-- Index definitions and table triggers.
SELECT schemaname, tablename, indexname, indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  trigger_row.tgname AS trigger_name,
  pg_get_triggerdef(trigger_row.oid, true) AS trigger_definition,
  procedure.proname AS function_name
FROM pg_catalog.pg_trigger AS trigger_row
JOIN pg_catalog.pg_class AS relation ON relation.oid = trigger_row.tgrelid
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
JOIN pg_catalog.pg_proc AS procedure ON procedure.oid = trigger_row.tgfoid
WHERE NOT trigger_row.tgisinternal
  AND namespace.nspname IN ('public', 'storage')
ORDER BY namespace.nspname, relation.relname, trigger_row.tgname;

-- RLS policies and predicates. A missing row is not evidence that access is safe.
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expression,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

-- Explicit grants and effective schema privileges. Review PUBLIC grants too.
SELECT
  grantee,
  table_schema,
  table_name,
  privilege_type,
  is_grantable
FROM information_schema.role_table_grants
WHERE table_schema IN ('public', 'storage')
ORDER BY table_schema, table_name, grantee, privilege_type;

SELECT
  role_name,
  has_schema_privilege(role_name, 'public', 'USAGE') AS public_schema_usage,
  has_schema_privilege(role_name, 'public', 'CREATE') AS public_schema_create,
  has_schema_privilege(role_name, 'storage', 'USAGE') AS storage_schema_usage
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(role_name);

-- Storage bucket visibility and object policies.
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;

-- SECURITY DEFINER functions and configured search_path. Review all returned
-- definitions and execute grants before relying on them in RLS policies.
SELECT
  namespace.nspname AS schema_name,
  procedure.proname AS function_name,
  pg_get_function_identity_arguments(procedure.oid) AS identity_arguments,
  pg_get_userbyid(procedure.proowner) AS function_owner,
  procedure.proconfig AS function_settings,
  has_function_privilege('anon', procedure.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', procedure.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', procedure.oid, 'EXECUTE') AS service_role_execute,
  pg_get_functiondef(procedure.oid) AS function_definition
FROM pg_catalog.pg_proc AS procedure
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = procedure.pronamespace
WHERE namespace.nspname IN ('public', 'storage')
  AND procedure.prosecdef
ORDER BY namespace.nspname, procedure.proname;

-- Migration/version tracking candidates; the authoritative ledger must be
-- identified by the staging project owner rather than assumed here.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS object_name,
  relation.relkind AS object_kind
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE relation.relname ~* '(migration|schema_version|version_history)'
  AND namespace.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY namespace.nspname, relation.relname;

COMMIT;
