# Staging Bootstrap Manifest

**Status: BLOCKED — no executable migration files are included.**  
**Target (when approved):** Supabase staging project `rsvlxzespfidejaqisng`  
**Production project:** `hnanyyimuvdfxyjjgwbd` — must remain untouched.  
**Scope of this package:** repository-only review artifacts. No database connection succeeded and no SQL was executed.

**2026-11-30 evidence update:** The staging owner now reports verifying no tables in `public`, no ERP business tables in other application schemas, no ERP migration-history table visible, and that Supabase infrastructure tables exist. The raw catalog export is not present in the workspace, so this is recorded as owner-supplied evidence, not an independent query. The absence of a custom ERP history table does not establish the authoritative Supabase CLI migration state. Earlier explicit read-only migration-list attempts for the staging reference failed before returning ledger rows because IPv6 is unsupported on the current network.

**Cross-environment evidence note:** A partial production metadata snapshot has since been supplied by the user: it reports `new_applications` present and `leads`, `organizations`, and `organization_members` absent in production. It was not independently queried and is not evidence about staging. Do not transfer those production facts into staging assumptions or schema decisions.

## Why there is no executable DDL yet

The staging owner now reports no ERP business tables in any application schema. This permits planning for a clean application-schema bootstrap; it does not resolve the application schema contracts, Supabase Auth provisioning, role/permission seed policy, `visa_fees_import` source definition, or the effective direct-client authorization model. It also does not establish that Auth users or Storage objects are absent. The repository has conflicting definitions and active consumers for several objects.

Creating `001_*.sql` files now would choose incompatible contracts or leave active modules unusable. Accordingly, the directory contains no executable migration SQL. The proposed order is an authoring/review order only. `SCHEMA_VALIDATION.sql`, `PREFLIGHT.sql`, and `POST_MIGRATION_VALIDATION.sql` are read-only and are not migrations.

The backend's existing 23 migration files remain unchanged. Five backend version prefixes are duplicated, and the frontend's seven-file migration history is independent. This package does not merge or replay either history.

## Proposed dependency sequence (planning only; not an execution order)

The following grouping records dependencies visible in source/migration evidence. It is not approval to create or apply these stages. The detailed sequence and historical-file disposition are in [MIGRATION_ORDER.md](./MIGRATION_ORDER.md).

| Candidate stage | Objects / dependency | Status |
|---|---|---|
| 1. Identity and tenant root | Supabase `auth.users` → `organizations` → `profiles`; `departments`, `roles`; then `permissions`, `role_permissions`, `user_roles`, `employee_permissions` | Profile/role schema exists in competing histories; role seed and initial organization/admin provisioning are unresolved. |
| 2. Reference catalog | `countries` → `visa_types` → `visa_requirements` / `visa_rules` | Conflicting field and table names; active form/catalog readers require different names. |
| 3. CRM and leads | `customers`; frontend `leads`; backend `new_applications` | Backend/frontend lead table conflict; exact ownership/insert contract unresolved. |
| 4. Applications and events | `applications` → `application_status_history` / `application_events` / runtime `application_timeline` | Application columns and event table contract conflict. |
| 5. Documents and storage | `documents` → application ownership; private `visa-documents` bucket and object policies | Storage path-to-tenant mapping and exact metadata contract require confirmation. |
| 6. Finance and pricing | `visa_fees_import`; `quotations` → `quotation_items`; `invoices` → `invoice_items`; `payments` | Fee import DDL absent; item schemas, money/tax behavior, and payment lifecycle incomplete. |
| 7. Operations | `tasks`, `workflows`, `workflow_steps`, `notifications` | `workflow_steps` is runtime-only; workflows/tasks field contracts and tenant parentage need reconciliation. |
| 8. Forms, audit, NEXUS | `form_configs`; audit history; named NEXUS permissions | `form_configs` is canonical, but catalog dependencies, audit schema, permission provisioning and any response table remain unresolved. |
| 9. Security closure | RLS, grants, Storage policies, supporting functions/triggers/indexes | Must follow confirmed table/ownership definitions; a tenant policy cannot be safely authored against an unsettled schema. |

## Object inventory

Names below are confirmed as active backend/frontend references or migration objects. Presence here does not assert a canonical definition.

| Group | Objects | Evidence / qualification |
|---|---|---|
| Identity/RBAC | `organizations`, `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `employee_permissions`, `users`, `departments`, `branches` | Active auth/RBAC/HR access plus multiple incompatible migration versions. `users` remains queried by legacy repositories/reports. |
| Catalog | `countries`, `visa_types`, `visa_requirements`, `visa_rules`, `visa_fees_import` | Active catalog, forms and pricing code; names/columns differ across migrations. `visa_fees_import` has no authoritative CREATE TABLE contract. |
| CRM/application | `customers`, `leads`, `new_applications`, `applications`, `application_status_history`, `application_events`, `application_timeline` | Both frontend and backend access lead/application data; differing table/event contracts are blockers. |
| Documents | `documents`, `storage.buckets`, `storage.objects` | Document service uses metadata and Storage signed URLs; public/private policy history conflicts. |
| Finance | `quotations`, `quotation_items`, `invoices`, `invoice_items`, `payments` | Application references are confirmed; finance item DDL and complete relationship/amount contracts are not. |
| Operations | `tasks`, `workflows`, `workflow_steps`, `notifications` | Active module references; `workflow_steps` is absent from reviewed CREATE TABLE history. |
| Forms/NEXUS/audit | `form_configs`, `form_responses`, `audit_logs` | `form_configs` is canonical and used by code; no `form_responses` contract found; audit definitions and runtime writes conflict. |
| Security/support | `sessions`, `login_history`, `password_reset_tokens`, `tenant_ownership_quarantine`, `customer_ownership_quarantine`, `application_events` | Some are only in historical migrations/drafts; do not assume every item is required in a fresh schema. |

## Current package files

1. `00_BOOTSTRAP_MANIFEST.md` — this execution gate and dependency inventory.
2. `MIGRATION_ORDER.md` — proposed dependency order and evidence-backed contract gaps.
3. `PREFLIGHT.sql` — read-only schema, role, Storage, and ledger-candidate inspection.
4. `POST_MIGRATION_VALIDATION.sql` — read-only catalog and policy validation.
5. `SCHEMA_VALIDATION.sql` — existing read-only catalog report; not run.
6. `ROLLBACK_PLAN.md` — recovery requirements; no unreviewed destructive reverse SQL.
7. `RLS_POLICY_MATRIX.md` — required access boundaries and current contract gaps.
8. `UNRESOLVED_BLOCKERS.md` — decisions required before migration authoring.

There are deliberately **no versioned migration SQL files** in this package yet. The included SQL files are guarded read-only inspections. Supabase CLI will not treat this documentation directory as its configured migration directory automatically.

## Validation and release gate

- Static history checker: latest run has **69 findings** (59 backend, 10 historical frontend); expected nonzero until issues are reconciled.
- Package guard tests: **4/4 passed** on Node 24.11.1, including read-only SQL structure, backup hash equality, and required proposed-order scopes.
- Backend tests **37/37**, lint, and build syntax check (**245 files**) passed on Node 24.11.1.
- Frontend tests **10/10**, lint, typecheck, and build passed on Node 24.11.1; Vite reports a large-chunk advisory.
- NEXUS tests **200/200**, lint, typecheck, and build passed on Node 24.11.1. pnpm 11.18.0 ran while package metadata specifies 11.17.0.
- SQL syntax validation is not applicable: no executable candidate exists. `psql` and `pg_format` are unavailable.
- Automated package tests verify the 23 source/backup SHA-256 pairs and enforce read-only SQL structure for the package inspection scripts. These checks do not certify PostgreSQL syntax or authorization behavior.
- A future candidate must have unique migration versions, a complete table/column/FK/constraint/index/function/trigger inventory, and tests for migration ordering, required schema objects, authorization and cross-tenant isolation before it is considered for a staging dry run.
- No local file is approved for staging execution. Do not copy these artifacts into Supabase's migration directory or run them against a database.
