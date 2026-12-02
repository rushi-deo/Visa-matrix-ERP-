# Visa Matrix ERP Production Readiness

**Assessment date:** 2026-11-30
**Decision:** **BLOCKED — not production-ready and not accepted for staging deployment**
**Execution progress:** **40% (estimate of locally completed inspection, remediation, and verification; not a readiness score).**

The staging owner now reports no public tables, no ERP business tables in other application schemas, no ERP migration-history table visible, and the presence of Supabase infrastructure tables for `rsvlxzespfidejaqisng`. The raw export was not provided for independent review. Two earlier read-only migration-list attempts for that reference failed before returning data with `DbConfigIpv6Error`; the authoritative Supabase migration ledger therefore remains unverified. No production endpoint was contacted. No migration, database write, deployment, commit, or push was performed. No `.env` contents or secrets were displayed or modified; tests use placeholder values.

## Completion classification

- **COMPLETED:** Repository/worktree preservation; SHA-256 verification of all 23 backend migration backups; static migration inventory; local auth fail-closed correction; supported-Node project checks; remediation plan and post-remediation read-only validation SQL.
- **FAILED:** Migration static scan (69 review findings); historical migration source contains unsafe grants/RLS/storage definitions; production-readiness gate is not met.
- **BLOCKED:** Actual reason ERP tables are absent; applied/failed/pending migration ledger; canonical live schema and identity/tenant model; safe executable bootstrap DDL; effective staging security controls.
- **NOT TESTED:** Staging RLS/tenant/document/API behavior, complete synthetic ERP workflows, backup restore, and deployment/rollback.

## Phase status

| Phase | Status | Evidence / remaining gate |
|---|---|---|
| 1. Project preservation | **PASS** | Branch `codex/staging-schema-reconciliation`; initial worktree contained three pre-existing untracked backend review files. They were preserved. All 23 backend migration backups exist and match their sources by SHA-256. No files were staged. |
| 2. Migration reconciliation | **BLOCKED** | 23 backend migrations and 7 frontend migrations inventoried; five duplicate backend version prefixes and ordering/schema conflicts found. Owner reports no ERP business tables in any application schema and no ERP migration-history table visible; the raw export is absent, and the authoritative Supabase ledger remains unverified after the prior IPv6 failure. See [MIGRATION_RECONCILIATION_MAP.md](./MIGRATION_RECONCILIATION_MAP.md) and [MIGRATION_ORDER.md](./production-readiness/staging-bootstrap/MIGRATION_ORDER.md). |
| 3. Authentication and RBAC | **BLOCKED** | Local auth lookup failures now fail closed; 35 backend tests pass. Conflicting profile definitions, role-assignment behavior, and live role/permission data remain unverified. See [AUTHENTICATION_RBAC_REMEDIATION.md](./AUTHENTICATION_RBAC_REMEDIATION.md). |
| 4. Row-level security | **FAIL** | Historical migrations disable RLS and grant broad access; the tenant-repair draft lacks replacement policies. No effective remote policies or grants were inspected. See [RLS_SECURITY_IMPLEMENTATION.md](./RLS_SECURITY_IMPLEMENTATION.md). |
| 5. Document security | **FAIL** | Historical SQL creates a public visa-document bucket and unrestricted storage policies. A private-bucket draft exists but is unapplied; live bucket and policy state are unknown. See [DOCUMENT_SECURITY_REPORT.md](./DOCUMENT_SECURITY_REPORT.md). |
| 6. Tenant isolation | **BLOCKED** | Local helper/service tests pass, but complete cross-tenant API, database, and storage matrices have not run. Ownership columns and data are not verified remotely. See [TENANT_ISOLATION_TEST_REPORT.md](./TENANT_ISOLATION_TEST_REPORT.md). |
| 7. ERP functional testing | **NOT TESTED** | Focused local tests pass, but complete CRM, applications, forms, payments, invoices, quotations, HR, notifications, and audit workflows were not exercised end to end. |
| 8. NEXUS integration | **BLOCKED** | Local suite/build checks pass on Node 24.11.1. Staging connector, tenant, document, and deployed-runtime behavior are unverified; pnpm 11.18.0 ran while package metadata specifies 11.17.0. See [NEXUS_SECURITY_VALIDATION.md](./NEXUS_SECURITY_VALIDATION.md). |
| 9. Staging acceptance | **BLOCKED** | Owner-reported empty application schemas; no raw export, authoritative migration ledger, synthetic staging data, or access tests. The prior remote ledger query was blocked by IPv6 networking. See [STAGING_ACCEPTANCE_REPORT.md](./STAGING_ACCEPTANCE_REPORT.md). |
| 10. Production readiness | **BLOCKED** | Critical database-access, tenant, storage, deployment, and workflow gates remain open. See [PRODUCTION_BLOCKERS.md](./PRODUCTION_BLOCKERS.md). |

## Local verification performed

| Project | Result |
|---|---|
| Backend | Node 24.11.1; 37 tests passed; lint passed; build syntax-checked 245 JavaScript files. |
| Frontend | Node 24.11.1; 10 tests, lint, typecheck, and build passed. Vite emitted a large-chunk advisory; tests emitted missing public Vite config and module-type warnings. |
| NEXUS | Node 24.11.1; `pnpm test`: 200 passed; lint, typecheck, and build passed. pnpm 11.18.0 ran; package metadata specifies 11.17.0. |
| Migration static scan | **FAIL (expected findings):** 69 findings (59 backend, 10 historical frontend); no live schema claim. |

The frontend `pnpm test` attempt triggered an install because the existing dependency tree was managed by a different package manager; pnpm refused an unapproved `esbuild` build script. Its incidental lockfile rewrite was restored. The frontend suite and checks subsequently ran with `npm` without another install.

## Local code changes in this execution

- Authentication role, role-record, and permission lookup errors now propagate instead of being converted into fallback tokens/empty permissions.
- `/me` no longer replaces a failed profile lookup with JWT-derived profile data.
- Added a regression test covering role lookup, permission lookup, and profile lookup failures.
- No migration or database policy was edited or applied.
- Added a prioritized staging remediation plan, proposed staged migration order, read-only preflight and post-migration validation SQL, and automated package guards. No executable bootstrap DDL was prepared because schema/API contracts and the authoritative migration ledger remain unresolved.

The pre-existing untracked review files in `visa-matrix-backend/backend` were preserved.

## Critical findings

1. **Database exposure is unverified and historical SQL is unsafe:** business tables have broad `anon`/`authenticated` DML grants and RLS disablement in the migration source.
2. **Document privacy is unverified:** a public bucket and unrestricted object policies exist in historical SQL.
3. **Tenant boundaries are not proved:** ownership is missing or unresolved for multiple entities; service-role access bypasses ordinary RLS.
4. **Migration deployment is unsafe:** duplicate versions, missing prerequisites, conflicting table definitions, and multiple histories prevent declaring a safe executable chain.
5. **Auth schema is inconsistent:** profile identity/role models conflict across migrations. The runtime still has a profile-role fallback when no `user_roles` row exists; removing it requires a confirmed live canonical model and a validated registration/assignment flow.
6. **Production certification is incomplete:** staging, backup restore, payment-provider, deployment/rollback, and production-target runtime checks have not been performed.

## Required next action

Have the database owner provide the sanitized raw catalog and authoritative Supabase migration-ledger output (including schema names and applied/failed versions), obtained from an approved IPv4-capable environment and verified against `rsvlxzespfidejaqisng`. Do not send credentials or pooler URLs. Then resolve the explicit schema/API decisions in [MIGRATION_ORDER.md](./production-readiness/staging-bootstrap/MIGRATION_ORDER.md) before requesting executable DDL.
