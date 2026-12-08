# Proposed Staging Bootstrap Order

**Status: REVIEW PACKAGE ONLY — no executable DDL is included.**
**Target:** staging project `rsvlxzespfidejaqisng`.

The current uniquely versioned review order is in
[`../staging-baseline-review/BASELINE_MIGRATION_PLAN.md`](../staging-baseline-review/BASELINE_MIGRATION_PLAN.md).
This file remains historical dependency evidence only; it is not a second
migration package and does not supersede that plan.

The staging owner reports that there are no tables in `public`, no ERP business
tables in other application schemas, no ERP migration-history table visible,
and Supabase infrastructure tables are present. This narrows the target to a
fresh application-schema bootstrap. The evidence was supplied by the owner and
was not independently queried in this review. The authoritative Supabase CLI
migration ledger still requires separate confirmation; absence of a custom ERP
history table does not prove that no migration was attempted.

## Canonical contract found in source

There is **no single canonical SQL schema** among the 23 backend migrations.
Several files use `CREATE TABLE IF NOT EXISTS` to mask incompatible table
shapes, and the auth/RBAC histories disagree about identity and scope. The
evidence-backed application contract is therefore a set of confirmed
relationships and unresolved alternatives, not an executable schema:

- Supabase `auth.users` is the authentication authority, and the approved
  contract selects `profiles.id = auth.users.id`, organization-scoped roles,
  global permissions, and role-only employee permissions. Historical
  migrations remain conflicting evidence and are not executable as-is.
- Organizations are intended tenant roots; profile-to-organization membership
  and initial organization/admin provisioning still need an approved contract.
- `form_configs` is the canonical dynamic-form table. Do not introduce
  `form_schemas`.
- Historical DDL creates `leads`; no reviewed migration creates
  `new_applications`. The mounted API expects numeric IDs and fields not
  represented by the UUID-backed `leads` DDL; lead persistence remains
  disabled pending an approved compatibility contract.
- Applications, customers, catalogs, finance, events, workflows, and document
  metadata each have incompatible or incomplete definitions in migration
  history and active callers. `visa_fees_import` has no authoritative
  `CREATE TABLE` definition.

See [MIGRATION_RECONCILIATION_MAP.md](../../MIGRATION_RECONCILIATION_MAP.md),
[CANONICAL_DATABASE_SCHEMA.md](../../CANONICAL_DATABASE_SCHEMA.md), and
[UNRESOLVED_BLOCKERS.md](./UNRESOLVED_BLOCKERS.md) for per-file evidence and
the decisions needed to turn these relationships into DDL.

## Proposed dependency order

This is the recommended **authoring and review order**, not an instruction to
replay files by timestamp. Each stage must create its least-privilege grants
and RLS policy in the same approved migration as the table; the final stage is
a coverage review, not a period of unprotected access.

| Order | Scope | Required dependencies and exit conditions |
|---|---|---|
| 0 | Read-only preflight and migration-ledger reconciliation | Confirm staging reference, all application schemas, platform-managed Auth/Storage objects, effective grants/policies, and the authoritative Supabase migration ledger. See [PREFLIGHT.sql](./PREFLIGHT.sql). |
| 1 | Tenant and identity foundation: `organizations`, Auth-linked `profiles`, `departments`, `branches` | Approve `profiles.id = auth.users.id` (or a documented alternative), organization onboarding, initial admin provisioning, identifier types, and department/branch ownership. Do not create a password-bearing `public.users` table. |
| 2 | RBAC: `roles`, `permissions`, `user_roles`, `role_permissions`, and any confirmed employee-specific assignments | Approve global versus organization-scoped catalogs, role assignment lifecycle, named permission inventory from mounted routes, and uniqueness/FK contracts. Do not seed a broad administrator role by default. |
| 3 | Reference data: countries, visa types, requirements/rules, fee source | Confirm exact columns and relations from active callers. `visa_fees_import` remains deferred until its source schema/import contract is supplied. |
| 4 | CRM/customer and lead persistence | Confirm customer ownership and choose a compatible persistence contract for frontend `leads` and backend `new_applications`; avoid two unsynchronized stores. |
| 5 | Applications and status/event history | Confirm exact API fields, status vocabulary, customer/catalog FKs, and event/audit writers. Tenant assignment must be trusted and tested before enabling writes. |
| 6 | Documents and private Storage access | Confirm document metadata fields and object-key derivation. Create/verify a private bucket and authenticated tenant/application-checked access; never replay public policies. |
| 7 | Finance: quotations/items, invoices/items, payments | Confirm the complete route/service payloads, money/tax behavior, lifecycle, parent FKs, and transaction boundaries. Defer any item table lacking a source contract. |
| 8 | Operations: tasks, workflows/steps, notifications, HR | Confirm `workflow_steps`, assignment identity types, notification recipient scope, and tenant parents from active code. Missing field contracts block only the affected scope. |
| 9 | Forms, audit, NEXUS permissions | Keep `form_configs`; confirm catalog ID types, audit event contract, and exact NEXUS route permissions before seed/assignment. |
| 10 | Security closure and acceptance | Reconcile RLS/grants on every sensitive table and `storage.objects`; run positive and negative cross-tenant, ownership, role, and document tests. Validate after each stage, not only at the end. |

## Historical migration disposition

All 23 backend migration files remain unchanged, and all 23 files in
`migration_backup_before_reconciliation` currently match their same-named
sources by SHA-256. Do not replay the historical set as the bootstrap:

- Duplicate prefixes: `20260406`, `20260427`, `20260518`, `20260908`, and
  `20261123` (three files share the last prefix).
- `20260306_admin_dashboard.sql` alters `applications` before the local core
  migrations create it.
- The early core files create a password-bearing `public.users`, conflicting
  with Supabase Auth-backed profiles.
- `20260515_rbac_schema.sql` references `profiles` and `roles` before the
  local profile and enterprise-role definitions.
- `20260518_create_profiles_table.sql` conflicts with the Auth-linked profile
  definition in `20260522_enterprise_auth_system.sql`.
- Historical core SQL disables RLS, grants broad `anon`/`authenticated` DML,
  and creates a public `visa-documents` bucket with public object policies.
- The finance, lead, catalog, events, audit, and workflow contracts are
  inconsistent or incomplete; filename order cannot resolve them.

These are source dependencies/findings, not evidence that any file ran on
staging. Preserve the originals and backups. Any future executable migrations
must use a reviewed, unique version sequence after the canonical contracts and
authoritative ledger are confirmed.

## Transaction and approval requirements

Every future executable stage must have reviewed schema/version preconditions,
explicit transactions for transactional DDL, bounded local lock/statement
timeouts, no broad `IF NOT EXISTS` shape masking, and an abort on unexpected
objects or types. Do not add guessed data, ownership backfills, or generic
destructive down-migrations. Before an approved apply, verify the staging
reference, take and validate an approved staging recovery point, review exact
file hashes, and run these package checks. On failure, stop and inspect the
result; do not retry blindly or modify migration history.

Approval to execute must identify the exact staging project, exact migration
file list and hashes, backup/recovery point, operator, and maintenance window.
It does not replace the unresolved schema/API decisions above. Production is
out of scope.

## Package SQL

- [PREFLIGHT.sql](./PREFLIGHT.sql) — read-only target/schema/role/storage/
  migration-ledger discovery; does not assert that absent objects should be
  created.
- [POST_MIGRATION_VALIDATION.sql](./POST_MIGRATION_VALIDATION.sql) — read-only
  catalog and policy review after a separately approved apply; does not prove
  data-plane authorization.
- [ROLLBACK_PLAN.md](./ROLLBACK_PLAN.md) — recovery safeguards. No executable
  rollback SQL is provided.

