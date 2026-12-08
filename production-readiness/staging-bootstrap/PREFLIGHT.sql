-- Read-only preflight for an owner-approved staging review.
-- Confirm project reference rsvlxzespfidejaqisng out of band before use.
-- This script reports catalog state; it creates or changes nothing.
BEGIN TRANSACTION READ ONLY;

SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  current_setting('search_path') AS search_path,
  current_setting('server_version') AS server_version;

-- Show non-system schemas, including Supabase-managed schemas, rather than
-- assuming that the application uses public.
SELECT
  n.nspname AS schema_name,
  pg_get_userbyid(n.nspowner) AS schema_owner
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname NOT LIKE 'pg_%'
  AND n.nspname <> 'information_schema'
ORDER BY n.nspname;

-- Report application object candidates in every non-system schema.
WITH expected_objects(object_name) AS (
  VALUES
    ('organizations'), ('profiles'), ('roles'), ('permissions'),
    ('role_permissions'), ('user_roles'), ('employee_permissions'),
    ('users'), ('departments'), ('branches'),
    ('countries'), ('visa_types'), ('visa_requirements'), ('visa_rules'),
    ('visa_fees_import'), ('customers'), ('leads'), ('new_applications'),
    ('applications'), ('application_status_history'), ('application_events'),
    ('application_timeline'), ('documents'), ('payments'), ('invoices'),
    ('invoice_items'), ('quotations'), ('quotation_items'), ('tasks'),
    ('workflows'), ('workflow_steps'), ('notifications'), ('form_configs'),
    ('form_responses'), ('audit_logs'), ('sessions'), ('login_history'),
    ('password_reset_tokens')
)
SELECT
  expected.object_name,
  namespace.nspname AS schema_name,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled
FROM expected_objects AS expected
LEFT JOIN (
  SELECT
    relation.relname,
    relation.relkind,
    relation.relrowsecurity,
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

-- Identify candidate migration ledgers without assuming which is authoritative.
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

-- Confirm expected Supabase database roles exist; this does not prove their grants.
SELECT
  expected.role_name,
  pg_catalog.pg_roles.rolname IS NOT NULL AS role_exists
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS expected(role_name)
LEFT JOIN pg_catalog.pg_roles
  ON pg_catalog.pg_roles.rolname = expected.role_name
ORDER BY expected.role_name;

-- Report Storage bucket state and policies; do not infer safety from bucket
-- existence or visibility alone.
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;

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
WHERE schemaname = 'storage'
ORDER BY tablename, policyname;

COMMIT;

