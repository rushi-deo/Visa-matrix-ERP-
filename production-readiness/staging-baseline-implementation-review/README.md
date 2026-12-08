# Staging baseline implementation review — Stages 1 and 2

These executable PostgreSQL migration drafts implement the approved identity,
organization, and RBAC contract. They are intentionally outside the active
Supabase migration directory and were not executed.

## Execution order

1. `20261208043431_identity_tenant_foundation.sql`
2. `20261208043432_rbac.sql`

Both files use explicit transactions and fail-closed preflights. Stage 1
requires Supabase Auth and Supabase database roles, and refuses existing
`public.organizations` or `public.profiles` relations. Stage 2 requires the
Stage 1 tenant-preserving profile key and refuses existing RBAC relations.
This avoids silently treating historical, incompatible tables as canonical.
These are one-time baseline migrations: after a successful application, use
the migration ledger rather than rerunning the files.

## Included contract

- `profiles.id` is the Supabase Auth UUID, and every profile has one required
  organization. Auth credentials remain in `auth.users`.
- Organizations, profiles, roles, permissions, assignments, and role grants
  are created without seed rows or inferred ownership. `form_configs` is not
  recreated or altered.
- Roles are organization-scoped UUIDs; permissions are a global UUID catalog.
  Both catalogs support `active` and `inactive` states.
- `user_roles` is the only role assignment table and enforces at most one role
  per profile. A write trigger derives its tenant from the profile, and
  composite foreign keys reject cross-organization assignments.
- No `employee_permissions` table, profile role authority, or cross-tenant
  Super Admin policy is created.
- RLS allows authenticated users scoped reads only. Anonymous access and
  direct authenticated writes are revoked. Backend writes use `service_role`
  and still require server-side authorization and tenant checks.
- Physical organization/role/permission deletion is restricted where it
  would discard tenant or grant relationships; use status lifecycle changes.

## Unresolved before staging application

- Verify the actual Staging migration ledger, `public` catalog, Auth state,
  grants, and RLS. The reported empty schema was not independently checked.
- A target containing historical `organizations`, `profiles`, or RBAC tables
  needs a separately reviewed reconciliation/data-retention plan. This set
  deliberately performs no backfill or ownership inference.
- Historical `public.users` rows and foreign keys from other domain tables
  are not migrated here. Inventory any remaining legacy consumers and decide
  their disposition before applying a complete baseline.
- The live Staging state must be checked for existing multiple role
  assignments and role/permission seed data before any data-preserving
  reconciliation. These migrations create empty canonical catalogs only.
- Trusted organization and first-tenant-Admin provisioning, the configured
  platform Auth UUID/allowlist, and the invite lifecycle are outside these
  schema-only stages. No organization, role, or permission is seeded.
- RLS denies protected reads for pending, inactive, suspended, locked, or
  deleted profiles and inactive organizations. SQL cannot prevent Supabase
  Auth from issuing a token or revoke an existing token; login and protected
  backend routes must enforce the same active-state contract.
- The backend uses `service_role`, which bypasses RLS. Runtime paths must
  enforce profile/organization state and ignore inactive roles/permissions;
  those checks require separate runtime review.
- Organization lifecycle/delete behavior and role/permission retention should
  be confirmed against the deployment's retention policy before application.
- Confirm the proposed migration versions against the authoritative Supabase
  migration ledger before any future move into the active migration directory.

## Validation boundary

Only static SQL/dependency review is in scope. No database connection, SQL
execution, migration, Staging/Production change, or active-directory change
was made. If no local PostgreSQL parser is available, syntax validation must
remain pending until an approved parser or disposable local database is used.
