# Staging Bootstrap Review

**Review date:** 2026-11-26  
**Outcome:** **BLOCKED — no executable bootstrap migration is safe to author yet.**  
**Safety:** No remote connection, SQL execution, deployment, or production access occurred.

## Migration history inspected

All 23 backend migration files were read. The frontend’s separate history was not merged. The backend history contains duplicate Supabase version prefixes:

| Version | Files |
|---|---|
| `20260406` | `20260406_extend_invoices_for_visa_pricing.sql`, `20260406_visa_fees_import_access.sql` |
| `20260427` | `20260427_backend_standardization_audit_state.sql`, `20260427_visa_type_requirements_select_policy.sql` |
| `20260518` | `20260518_create_profiles_table.sql`, `20260518_enterprise_rbac_admin.sql` |
| `20260908` | `20260908_audit_contract.sql`, `20260908_customer_organization_ownership.sql` |
| `20261123` | `20261123_form_configs_and_nexus_permissions.sql`, `20261123_private_document_storage.sql`, `20261123_tenant_ownership_and_rls_repair.sql` |

These are distinct filenames but duplicate migration version identifiers. Historical files were not renamed or edited because remote application history is unknown and the user prohibited rewriting history.

## Schema dependency map (repository/migration evidence, not canonical live schema)

The relationships below are present in at least one backend migration or explicitly used by current backend code. Conflicting definitions are kept visible rather than merged.

```text
auth.users
  └─ profiles (20260522: profiles.id -> auth.users.id)
       ├─ organizations (profiles.organization_id -> organizations.id)
       ├─ departments (profiles.department_id -> departments.id)
       ├─ roles (profiles.role_id -> roles.id)
       ├─ profiles (reporting_manager_id self-reference)
       ├─ user_roles (user_roles.user_id -> profiles.id)
       ├─ employee_permissions (employee_id -> profiles.id)
       ├─ sessions / login_history / password_reset_tokens
       └─ audit_logs (20260522 uses profiles)

organizations
  ├─ departments
  ├─ roles
  ├─ profiles
  ├─ permissions (optional organization_id in 20260522)
  ├─ audit_logs (20260522 version)
  └─ branches (20260524)

roles ─ role_permissions ─ permissions
profiles ─ user_roles ─ roles

countries ─ visa_types ─ visa_requirements
       └──── visa_requirements
countries + visa_types ─ form_configs (20261123 draft only)

customers ─ applications ─ documents
                    ├──── payments
                    ├──── invoices
                    ├──── tasks
                    └──── workflows

applications ─ application_status_history / application_events (20260427)
applications ─ application_timeline (runtime reference; no backend CREATE TABLE found)
quotations ─ quotation_items ─ invoice_items (runtime references; table definitions absent)
```

### Relationship caveats

- The first `auth_and_erp_repair` migration creates a custom `users` table with a password column and role text; the later enterprise migration defines `profiles.id` as the Supabase Auth user ID. Runtime code still has both `users` and `profiles` access paths.
- `20260310` defines `leads`; current lead repositories query `new_applications`. A later tenant draft conditionally supports `new_applications` but does not define its schema.
- Country/visa catalog variants include `countries.name` and `country_name`, `code`/`iso2` and `country_code`; `visa_types.name`/`code`/`fee` and `visa_name`/`visa_category`/`visa_fee`; plus `visa_requirements` versus singular `visa_type` and `requirements`.
- Application customer/profile links differ: `20260310` has `customer_id`, `user_id`, and `profile_id`; one migration points `profile_id` at `customers`, while later business definitions use different fields.
- `audit_logs` is defined in three incompatible contracts: `users`-based old audit, `applications` event audit, and `profiles`/`organizations` enterprise audit. Later additive migrations add overlapping fields but do not establish one canonical row contract.
- `20261123_form_configs_and_nexus_permissions.sql` is a draft and creates `form_configs`; the older form migration comments describe `form_schemas`. Current application code uses `form_configs`. No `form_responses` table reference or DDL was found in the reviewed backend source/history.
- The `visa_fees_import` table is treated as imported/existing: no authoritative CREATE TABLE definition exists. Pricing code reads text-like `country_name`, `visa_type`, `govt_fee`, `service_fee`, and `consultation_fee`; later SQL conditionally adds IDs and lookup columns. Do not create, cast, normalize, or replace its fee columns without a trusted source schema.
- Workflow steps, quotation items, invoice items, `visa_rules`, and `application_timeline` are used by backend code but have no matching backend CREATE TABLE definition in the 23 migrations.

## Security review of source history

- `20260311_visa_matrix_erp_core.sql` explicitly disables RLS across business tables, grants broad DML to `anon`/`authenticated`, grants default table DML, and makes the document bucket public with public Storage policies.
- `20260406_visa_fees_import_access.sql` disables RLS and grants SELECT on `visa_fees_import` to `anon` and `authenticated`.
- `20260522_enterprise_auth_system.sql` seeds a default single organization and role/permission rows, creates some RLS policies but has incomplete table policy coverage. This seed is not a verified multi-tenant onboarding contract.
- `20260427_backend_standardization_audit_state.sql` creates authenticated read policies with `USING (true)` for application history/event tables.
- `20261123_tenant_ownership_and_rls_repair.sql` dynamically adds organization columns, tries to derive owners, quarantines unresolved rows, enables RLS, and revokes direct grants, but does not create per-table tenant RLS policies. It is a draft; it cannot establish data relationships for missing/incompatible schemas.
- Later `20261123_private_document_storage.sql` changes the bucket to private and drops four named public policies only. It does not prove that no other live policies exist.

No new grants or RLS policies are proposed because the trusted auth/tenant relation and frontend direct-Supabase behavior cannot be safely reconciled from these sources alone.

## New versioned artifact

`20261126_staging_bootstrap_v1.sql` is included as a **comment-only blocked review artifact** under `production-readiness/`, not in the Supabase migration directory. It contains no executable SQL and must not be applied or copied into the migration history.

An executable migration was deliberately not created. Choosing one of the conflicting histories would fabricate a canonical contract and could leave working module APIs unusable or grant unsafe access.

## Staging application procedure (future only; not authorized or runnable now)

The comment-only artifact is **not applicable**. Once blockers are resolved, an executable migration is reviewed, and the database owner explicitly approves a staging migration:

1. Use the Supabase CLI version pinned/approved for the project and confirm the candidate is in `visa-matrix-backend/backend/supabase/migrations/`.
2. From that backend directory, link only the approved staging target: `supabase link --project-ref rsvlxzespfidejaqisng`.
3. Before any database command, verify the linked project reference is exactly `rsvlxzespfidejaqisng`; stop if it is absent or differs. Do not link or use production project `hnanyyimuvdfxyjjgwbd`.
4. Run `supabase migration list --linked` and inspect the remote history. Stop if duplicate/unexpected versions or applied migrations conflict with the reviewed ordering; do not repair history by renaming/deleting files.
5. Review the generated migration diff, then run `supabase db push --dry-run`. Stop if it proposes any unreviewed changes, data conversion, destructive operation, or objects beyond the approved candidate.
6. Obtain explicit human approval for the exact target and reviewed SQL. Only then run `supabase db push`; verify the linked reference again immediately before confirmation.
7. Record the migration version, CLI output, target reference, and staging acceptance results without recording secrets.

No such command has been run. No SQL rollback is provided for a migration that does not exist. For a future approved migration, take a staging backup first and prefer a forward corrective migration; any restore/recreation or destructive reversal requires separate explicit approval.

## Local tooling and validation

- `psql` and `pg_format` are unavailable locally.
- No SQL was executed or parsed via a database engine. Because the candidate file contains comments only and no executable migration is proposed, there is no SQL migration syntax result to report.
- `tools/migration-static-check.js` scans backend and frontend histories separately for duplicate versions, unsafe grants/RLS statements, static RLS/policy gaps, and code table references without local CREATE TABLE definitions.
- Static scan result: **70 findings** (60 backend, 10 frontend). These are review findings, not proof of the live staging or production catalog. The scan exits nonzero intentionally while findings remain.
- Backend: migration-checker tests **3/3 passed**; full tests **26 passed, 0 failed**; build syntax-checked **242 JavaScript files**; lint passed. The added staging-package test verifies `SCHEMA_VALIDATION.sql` contains only read-only catalog statements.
- NEXUS: **200 tests passed**; typecheck, lint, and build passed under Node `v22.23.1`, below the package's declared Node `>=24` requirement. Passing under Node 22 does not establish supported-runtime validation.
- The checker test fixtures verify detection of duplicate ordering, broad grants, RLS gaps, unscoped policies, and unresolved table references; they do not certify the existing history.

## Next steps

Resolve each item in `STAGING_BOOTSTRAP_BLOCKERS.md`, then produce an approved canonical schema graph and a new executable `20261126` migration in the backend Supabase directory. Re-run static checks and SQL syntax validation using an approved local parser. Only after explicit human approval, independently verify staging project identity as `rsvlxzespfidejaqisng` before applying anything. Never use production.
