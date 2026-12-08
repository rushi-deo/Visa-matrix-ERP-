-- Read-only post-remediation catalog verification for the confirmed staging
-- project only. This file does not apply or validate data-plane authorization.
-- Independently confirm the project reference in the Supabase Dashboard first.
BEGIN TRANSACTION READ ONLY;

-- Environment fingerprint and public relation count.
SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  current_setting('search_path') AS search_path;

SELECT
  n.nspname AS schema_name,
  count(*) FILTER (WHERE c.relkind IN ('r', 'p')) AS table_count,
  count(*) FILTER (WHERE c.relkind IN ('v', 'm')) AS view_count
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'storage', 'auth')
GROUP BY n.nspname
ORDER BY n.nspname;

-- Candidate application objects: absence is reported, not repaired.
WITH expected_objects(object_name) AS (
  VALUES
    ('organizations'), ('profiles'), ('roles'), ('permissions'),
    ('role_permissions'), ('user_roles'), ('departments'), ('branches'),
    ('countries'), ('visa_types'), ('visa_requirements'), ('visa_rules'),
    ('visa_fees_import'), ('customers'), ('leads'), ('new_applications'),
    ('applications'), ('application_status_history'), ('application_events'),
    ('application_timeline'), ('documents'), ('payments'), ('invoices'),
    ('invoice_items'), ('quotations'), ('quotation_items'), ('tasks'),
    ('workflows'), ('workflow_steps'), ('notifications'), ('form_configs'),
    ('audit_logs'), ('sessions'), ('login_history'), ('password_reset_tokens')
)
SELECT
  expected.object_name,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS force_rls
FROM expected_objects AS expected
LEFT JOIN pg_catalog.pg_class AS relation
  ON relation.relnamespace = 'public'::regnamespace
 AND relation.relname = expected.object_name
ORDER BY expected.object_name;

-- Sensitive-table RLS and policy coverage. Review each policy predicate;
-- policy count alone is not proof of correct tenant isolation.
WITH sensitive_tables(table_name) AS (
  VALUES
    ('profiles'), ('organizations'), ('roles'), ('permissions'),
    ('user_roles'), ('role_permissions'), ('customers'), ('leads'),
    ('new_applications'), ('applications'), ('documents'), ('payments'),
    ('invoices'), ('invoice_items'), ('quotations'), ('quotation_items'),
    ('tasks'), ('workflows'), ('notifications'), ('audit_logs')
)
SELECT
  expected.table_name,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS force_rls,
  count(policy.policyname) AS policy_count
FROM sensitive_tables AS expected
LEFT JOIN pg_catalog.pg_class AS relation
  ON relation.relnamespace = 'public'::regnamespace
 AND relation.relname = expected.table_name
LEFT JOIN pg_catalog.pg_policies AS policy
  ON policy.schemaname = 'public'
 AND policy.tablename = expected.table_name
GROUP BY expected.table_name, relation.relrowsecurity, relation.relforcerowsecurity
ORDER BY expected.table_name;

-- Effective table privileges for exposed roles. Review all returned grants,
-- including privileges inherited through PUBLIC/default privileges.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  relation.relrowsecurity AS rls_enabled,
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

-- Full policy predicates for public and Storage access review.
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

-- Ownership-related columns and FK definitions; column names alone do not
-- establish trustworthy tenant ownership.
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

-- Storage visibility and allowed upload types/sizes.
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
ORDER BY id;

-- Find candidate migration ledgers and their columns. Use the Supabase CLI's
-- explicit remote migration-list command to retrieve version rows; do not
-- assume any candidate table is the authoritative ledger.
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS relation_name,
  relation.relkind AS relation_kind,
  attribute.attname AS column_name,
  pg_catalog.format_type(attribute.atttypid, attribute.atttypmod) AS data_type
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.oid = relation.relnamespace
JOIN pg_catalog.pg_attribute AS attribute
  ON attribute.attrelid = relation.oid
WHERE relation.relname ~* '(migration|schema_version|version_history)'
  AND namespace.nspname NOT IN ('pg_catalog', 'information_schema')
  AND attribute.attnum > 0
  AND NOT attribute.attisdropped
ORDER BY namespace.nspname, relation.relname, attribute.attnum;

COMMIT;
