# Staging Remediation Plan

**Assessment date:** 2026-11-30  
**Target:** user-supplied staging reference `rsvlxzespfidejaqisng`  
**Status:** **BLOCKED — remediation DDL is not safe to author or apply yet.**

## Evidence and limits

- The staging owner now reports verifying no tables in `public`, no ERP business tables in other application schemas, no ERP migration-history table visible, and Supabase infrastructure tables present for `rsvlxzespfidejaqisng`. The earlier catalog summary had 41 infrastructure-table records and zero `public` tables. The raw export is not present, so the evidence is owner-supplied and not independently reviewed here.
- Existing repository artifacts include read-only catalog SQL and migration planning reports, but no saved staging migration-ledger output.
- Two earlier read-only `supabase migration list --remote=rsvlxzespfidejaqisng` attempts, from the backend work directory (default and HTTPS DNS resolver), failed before returning a ledger with `DbConfigIpv6Error` (IPv6 unsupported on the current network). No pooler URL/password was supplied or requested. A missing ERP history table does not establish Supabase's authoritative CLI migration state.
- Static repository inventory: 23 backend migrations, 7 frontend historical migrations, 5 duplicate backend version prefixes, conflicting table definitions and known access-control defects. The 23 backend backups match their sources by SHA-256.

## What the staging evidence establishes

The owner-reported inspection establishes that ERP application tables are not visible in the reviewed application schemas. It does **not** establish whether migrations were applied, failed, were rolled back, or were applied to a different project/schema. The authoritative migration ledger could not be retrieved, so the specific cause is **BLOCKED / NOT DETERMINED**.

Repository evidence shows plausible failure paths, not proof of what happened on staging:

1. The earliest backend migration alters `public.applications` before a later migration creates it.
2. The RBAC migration references `profiles` before the local profile migration.
3. Duplicate version prefixes and incompatible `CREATE TABLE IF NOT EXISTS` definitions can prevent a deterministic replay.
4. The frontend migration history is separate and must not be blindly applied to compensate.
5. A failed migration may have stopped before application tables were created; alternatively, none may have been attempted or the wrong target/schema may have been inspected. Only the authoritative ledger and project/schema identity can distinguish these.

**Do not infer “no migrations applied” from an empty application schema or missing ERP history table.** Confirm the authoritative Supabase migration ledger independently.

## Consolidated remediation priorities

### Critical blockers

- Obtain an authoritative staging migration ledger and raw sanitized catalog output. Confirm project identity independently; do not use production-linked settings.
- Establish one replayable backend schema contract from the active API and frontend consumers. Do not replay the 23 historical files unchanged or combine the 7 frontend migrations.
- Remove historical broad `anon`/`authenticated` DML and RLS disablement from any newly prepared sequence; never reproduce public CRUD for documents.
- Define and verify `auth.users` → `profiles` → organization/role ownership and customer/application parent relationships before creating tenant data or policies.
- Keep document storage private and prove authenticated tenant/application authorization before enabling uploads.

### High-priority issues

- Resolve profile, roles, permissions, `user_roles`, and `role_permissions` UUID/TEXT and organization-scope conflicts.
- Reconcile active tables absent from migration DDL, including `new_applications`, workflow steps/timeline, finance item tables, and `visa_fees_import`.
- Add least-privilege RLS/grants alongside each approved table definition; service-role backend paths still require explicit tenant and permission checks.
- Verify NEXUS service + user authentication, named permission assignments, tenant context, document access, and audit behavior.
- Validate current auth changes and role assignment against the actual staging schema.

### Medium-priority issues

- Assign new unique migration versions only after confirming the remote ledger; never rename historical files to hide collisions.
- Confirm function, trigger, index, extension, and seed dependencies and repeatability.
- Test browser/API contract compatibility, synthetic CRM/application/finance/HR/form workflows, monitoring, and restore/rollback.
- Certify all project checks on supported Node versions and lockfile/package-manager versions.

## Candidate migration order (planning only)

The package now contains a detailed proposed authoring order, read-only preflight/post-migration SQL, rollback guidance, and automated guards. No executable migration script is justified until the authoritative ledger and canonical table/API contracts are confirmed. If those gates pass, use new additive backend migrations in the proposed order; preserve all historical files and existing version IDs. See [MIGRATION_ORDER.md](production-readiness/staging-bootstrap/MIGRATION_ORDER.md).

| Order | Candidate scope | Preconditions |
|---|---|---|
| 0 | Read-only baseline and ledger reconciliation; **not a migration** | Verified staging reference; catalog, schema, constraints, effective grants/policies, storage settings, and migration history. |
| 1 | Identity/tenant/RBAC foundation: organizations, profiles, roles, permissions, role assignments | Approved auth identity mapping, profile key type, role assignment lifecycle, organization bootstrap/admin provisioning. |
| 2 | Shared catalogs, customers, CRM/leads, applications, application events | Exact active API columns and owner FKs; verified lead table choice; no guessed ownership/backfills. |
| 3 | Documents metadata and private Storage access | Application/document ownership contract, bucket/object policy inventory, signed URL path and expiry. |
| 4 | Payments, invoices, quotations, tasks, workflows, HR and notifications | Verified finance lifecycle/money fields, HR identifier types, workflow consumers, and parent ownership. |
| 5 | Canonical `form_configs`, audit contract, NEXUS permission seeds | Keep `form_configs`; no `form_schemas`; audited actor/tenant contract and route permission map. |
| 6 | Final security closure and acceptance | Per-table least-privilege grants and RLS `USING`/`WITH CHECK`; synthetic positive/negative tests for each user class and tenant. Prefer defining policies with each table in earlier steps, not leaving new tables exposed between migrations. |

These are not executable scripts or approval to create them. If a scope has no verified contract, defer that scope rather than creating speculative tables.

## Transaction and rollback requirements for future scripts

Each approved transactional migration must:

1. Use a single explicit transaction where all contained operations support transactions; set bounded `lock_timeout` and `statement_timeout` with `SET LOCAL`.
2. Check schema/version preconditions before changes and raise an exception on an unexpected existing object, column type, constraint, or migration state. Do not silently accept incompatible objects with `IF NOT EXISTS`.
3. Apply only additive, reviewed DDL/data transforms; include row-count and FK/owner validation before constraints become enforced.
4. Define least-privilege grants, RLS policies, and safe defaults as part of the same approved stage; never temporarily disable RLS as a workaround.
5. Be run only by an operator who has verified the staging reference and obtained explicit approval for that exact script.

On any precondition/test failure, abort and roll back the open transaction; do not retry blindly or edit migration history. After a committed change, use a reviewed forward correction or an explicitly approved staging restore. Do not prepare generic destructive down-migrations for ownership, customer, or audit data.

## Read-only validation

[STAGING_POST_REMEDIATION_VALIDATION.sql](./STAGING_POST_REMEDIATION_VALIDATION.sql) is prepared to report object presence, RLS/policy coverage, effective grants, Storage bucket visibility, ownership-related columns, and migration-ledger candidate relations. It was **not run**. Run it only on confirmed staging after approved migrations; it does not replace a staging migration-list result or synthetic access tests.

## Exact next action

Have the staging/database owner provide the sanitized migration-ledger output and raw catalog export (including schema names, not only the 41-row total), or run the read-only migration-list/catalog inspection from an IPv4-capable approved environment. Do not send passwords, pooler URLs, access tokens, or service-role keys in chat. Once the ledger and schema are verified, approve the canonical schema/API contract before asking for executable DDL.
