-- Read-only catalog validation after an explicitly approved staging apply.
-- Confirm project reference rsvlxzespfidejaqisng out of band before use.
-- This script cannot prove effective API, RLS, or Storage data-plane behavior.
BEGIN TRANSACTION READ ONLY;

SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  current_setting('search_path') AS search_path,
  current_setting('server_version') AS server_version;

-- Presence, schema, kind, and RLS flags for source-confirmed application names.
WITH expected_objects(object_name) AS (
  VALUES
    ('organizations'), ('profiles'), ('roles'), ('permissions'),
    ('role_permissions'), ('user_roles'), ('employee_permissions'),
    ('departments'), ('branches'),
    ('countries'), ('visa_types'), ('visa_requirements'), ('visa_rules'),
    ('customers'), ('leads'), ('new_applications'), ('applications'),
    ('application_status_history'), ('application_events'),
    ('application_timeline'), ('documents'), ('payments'), ('invoices'),
    ('invoice_items'), ('quotations'), ('quotation_items'), ('tasks'),
    ('workflows'), ('workflow_steps'), ('notifications'), ('form_configs'),
    ('audit_logs')
)
SELECT
  expected.object_name,
  namespace.nspname AS schema_name,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS force_rls
FROM expected_objects AS expected
LEFT JOIN (
  SELECT
    relation.relname,
    relation.relkind,
    relation.relrowsecurity,
    relation.relforcerowsecurity,
    namespace.nspname
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname NOT LIKE 'pg_%'
    AND namespace.nspname <> 'information_schema'
) AS relation
  ON relation.relname = expected.object_name
LEFT JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.nspname = relation.nspname
ORDER BY expected.object_name, namespace.nspname;

-- Full public table/view RLS state and policy counts. Inspect predicates,
-- including policies on storage.objects, in the next result set.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS relation_name,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS force_rls,
  count(policy.policyname) AS policy_count
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.oid = relation.relnamespace
LEFT JOIN pg_catalog.pg_policies AS policy
  ON policy.schemaname = namespace.nspname
 AND policy.tablename = relation.relname
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p', 'v', 'm')
GROUP BY namespace.nspname, relation.relname, relation.relkind,
         relation.relrowsecurity, relation.relforcerowsecurity
ORDER BY relation.relname;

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

-- Effective table privileges for exposed Supabase roles.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS relation_name,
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
JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p')
ORDER BY relation.relname;

-- Ownership columns and foreign-key definitions; presence alone does not prove
-- that ownership was assigned from a trusted source.
SELECT
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND column_name IN (
    'organization_id', 'tenant_id', 'customer_id', 'application_id',
    'user_id', 'auth_user_id', 'created_by', 'owner_id'
  )
ORDER BY table_name, ordinal_position;

SELECT
  table_name,
  constraint_name,
  constraint_type,
  is_validated,
  definition
FROM (
  SELECT
    table_ns.nspname AS schema_name,
    table_row.relname AS table_name,
    constraint_row.conname AS constraint_name,
    constraint_row.contype::text AS constraint_type,
    constraint_row.convalidated AS is_validated,
    pg_get_constraintdef(constraint_row.oid, true) AS definition
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS table_row
    ON table_row.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS table_ns
    ON table_ns.oid = table_row.relnamespace
) AS constraints
WHERE schema_name = 'public'
ORDER BY table_name, constraint_name;

-- The visa-documents bucket must be private. Review all listed Storage policies.
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;

-- Candidate ledger relations only; confirm actual versions using the approved
-- Supabase migration-list procedure.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS relation_name,
  relation.relkind AS relation_kind
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.oid = relation.relnamespace
WHERE relation.relname ~* '(migration|schema_version|version_history)'
  AND namespace.nspname NOT LIKE 'pg_%'
  AND namespace.nspname <> 'information_schema'
ORDER BY namespace.nspname, relation.relname;

COMMIT;

