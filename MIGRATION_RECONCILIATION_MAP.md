# Migration Reconciliation Map

**Status:** Local static review only; no migration is approved for execution.
**Scope:** 23 backend SQL migrations, 7 frontend SQL migrations, and the backend pre-reconciliation backup.

## Preservation and history

- Backend source migrations: **23**.
- Backend backup copies: **23**; every same-named source/backup pair has a matching SHA-256 hash.
- Frontend migrations: **7** plus a README marking them as historical inputs.
- Backend duplicate version prefixes: `20260406`, `20260427`, `20260518`, `20260908`, and `20261123` (the last has three files).
- The staging owner now reports no ERP business tables in `public` or other application schemas and no ERP migration-history table visible. The raw catalog export is not in the workspace; this remains owner-supplied evidence, not an independent query.
- Applied, failed, and pending remote states: **unknown**. Earlier explicit read-only CLI attempts failed before returning the authoritative ledger; absence of a custom ERP history table does not establish Supabase CLI migration state.

The backend directory is the candidate forward-migration location, not a certified deployment sequence. Keep both histories intact until the remote ledger and live schema are reconciled. Do not rename or edit originals to mask duplicate versions.

## Backend migration inventory and dependency notes

| Version / file | Local prerequisite or dependency evidence |
|---|---|
| `20260306_admin_dashboard.sql` | Alters and updates `public.applications` before a local migration creates it. Requires an external/pre-existing applications table; not a clean-install baseline. |
| `20260310_auth_and_erp_repair.sql` | Defines timestamp/constraint helpers and creates or alters core roles, users, countries, customers, applications, documents, payments, invoices, workflows, tasks, notifications, messages, reports, audit logs, and related tables. Conditionally references profiles. |
| `20260311_visa_matrix_erp_core.sql` | Re-defines helpers and core business tables; assumes or overlaps the prior repair migration. Contains broad grants and RLS disablement. |
| `20260406_extend_invoices_for_visa_pricing.sql` | Requires `public.invoices`; adds visa-pricing columns. |
| `20260406_visa_fees_import_access.sql` | Requires `public.visa_fees_import`; grants public/authenticated read and disables RLS. |
| `20260415_relational_pricing_lookup.sql` | Depends on countries, visa types, applications, and optionally `visa_fees_import`; alters/adds relational pricing fields. |
| `20260422_form_configs.sql` | Historical form migration note; does not establish a reliable `form_configs` baseline. |
| `20260427_backend_standardization_audit_state.sql` | Depends on applications and audit-log structures; adds application history/events and access policies. |
| `20260427_visa_type_requirements_select_policy.sql` | Uses singular `visa_type` / `requirements` names; local core migration uses differently named catalog objects. Verify exact live table names before ordering. |
| `20260515_rbac_schema.sql` | Creates permissions, user_roles, and role_permissions; references roles and profiles. Its profile dependency precedes the local profile-creation migration, so the current order is invalid for a clean baseline. |
| `20260518_create_profiles_table.sql` | Creates a profile definition with a generated ID; depends on earlier helper functions. Conflicts with the later auth-linked profile definition. |
| `20260518_enterprise_rbac_admin.sql` | Depends on organizations, profiles, permissions, and the helper functions; adds organization/profile state and seeds permissions. |
| `20260522_enterprise_auth_system.sql` | Defines organizations, departments, roles, permissions, profiles, user_roles, employee permissions, sessions, login history, audit logs, and reset tokens. `CREATE TABLE IF NOT EXISTS` does not reconcile earlier incompatible definitions. |
| `20260523_enterprise_role_guest.sql` | Requires organizations and roles; seeds an organization-scoped Guest role. |
| `20260524_employee_identity_hierarchy.sql` | Requires profiles and helper functions; adds branch and employee identity/hierarchy fields. |
| `20260527_accounts_module_permissions.sql` | Depends on roles, permissions, and role_permissions; adds accounts-module permission data. |
| `20260609_reconcile_customers_schema.sql` | Requires customers, profiles, and country relationships; changes customer columns and constraints. Validate existing rows and FK types first. |
| `20260720_forms_module_upgrade.sql` | Historical form upgrade note; does not establish the canonical `form_configs` contract. |
| `20260908_audit_contract.sql` | Depends on the audit-log base table and current audit contract. |
| `20260908_customer_organization_ownership.sql` | Depends on customers, profiles, organizations, and trustworthy customer-to-profile ownership. Quarantines unresolved ownership rather than inventing it. |
| `20261123_form_configs_and_nexus_permissions.sql` | Depends on the canonical `form_configs` table and RBAC permission/role tables. Draft only. |
| `20261123_private_document_storage.sql` | Depends on the `visa-documents` bucket and storage object policies. Draft changes bucket privacy and removes known unrestricted policies only. |
| `20261123_tenant_ownership_and_rls_repair.sql` | Depends on business tables, profiles, organizations, and verified parent ownership. Draft adds conditional ownership/RLS handling but no complete replacement policy set. |

## Dependency graph (local object references)

```text
External/pre-existing public.applications
  └─ 20260306_admin_dashboard

20260310_auth_and_erp_repair
  ├─ helper functions ──> 20260311_visa_matrix_erp_core
  ├─ core business tables ──> 20260406 invoice/pricing, 20260415 pricing,
  │                            20260427 audit/state, 20260609 customer repair
  └─ roles/permissions ──> 20260515_rbac_schema

20260518_create_profiles_table
  ├─ profiles ──> 20260518_enterprise_rbac_admin
  ├─ profiles + organizations/RBAC ──> 20260522_enterprise_auth_system
  │    ├─> 20260523_enterprise_role_guest
  │    ├─> 20260524_employee_identity_hierarchy
  │    └─> 20260527_accounts_module_permissions
  └─ profiles + customers ──> 20260609_reconcile_customers_schema
                               └─> 20260908_customer_organization_ownership

applications + audit_logs ──> 20260908_audit_contract
form_configs + permissions ──> 20261123_form_configs_and_nexus_permissions
visa-documents bucket + storage.objects ──> 20261123_private_document_storage
business tables + verified owner relationships ──> 20261123_tenant_ownership_and_rls_repair
```

This is the complete **local static dependency map** of the reviewed files, not proof that each edge matches a deployed schema. In particular, the `20260515`/`20260518` ordering conflict, duplicate version keys, `CREATE TABLE IF NOT EXISTS` shape drift, and singular/plural table-name mismatches make a linear deployment order unsafe. The two form migrations are legacy notes, not proof that `form_schemas` exists; `form_configs` remains canonical.

## Blockers before a safe sequence can be prepared

1. Read staging migration history and catalog without writes.
2. Reconcile both histories against actual tables, columns, FK types, functions, grants, policies, and storage policies.
3. Count orphan and unowned rows using synthetic-safe, aggregate-only queries.
4. Resolve duplicate version prefixes without changing files that may already be recorded remotely.
5. Build and test a forward-only migration against a disposable local database.
6. Obtain explicit approval before any staging database write.

No source migration was renamed, edited, or applied in this execution.
