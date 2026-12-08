# Staging Deployment Plan

**Status:** Preparation only; **no staging database operation or deployment performed**.

## Hard gates

1. Production project `hnanyyimuvdfxyjjgwbd` remains untouched.
2. Staging project `rsvlxzespfidejaqisng` has not been contacted; identity is not verified by this run.
3. Before any database operation, use an approved connection and independently confirm the active project reference is exactly `rsvlxzespfidejaqisng`. Stop if it differs or is ambiguous.
4. Obtain explicit human approval before executing any staging migration.
5. Do not use production credentials, service-role keys, database passwords, or real applicant data in test reports.
6. Never replay the frontend and backend migration directories together without reconciling the remote ledger.

## Current migration disposition

- Root `STAGING_DATABASE_MIGRATIONS.sql` is a deliberate fail-closed gate, not a bootstrap migration; it raises an exception.
- Root `STAGING_VALIDATION.sql` is read-only catalog inspection inside a read-only transaction. It has not been run.
- Backend `20261123_form_configs_and_nexus_permissions.sql`, `20261123_private_document_storage.sql`, and `20261123_tenant_ownership_and_rls_repair.sql` are drafts only. This audit does not approve their applicability or execution.
- No canonical bootstrap SQL, additive migration, or schema conversion is supplied because the current schema and migration ledger are unknown.

## Required pre-deployment process

### A. Reconcile schema and migration history

1. Database owner confirms staging project identity.
2. Run the read-only validation SQL against staging only and capture sanitized catalog output.
3. Compare all table columns/types/keys/constraints/indexes/triggers/functions/views, grants, RLS policies, storage bucket settings, and migration ledger against both local histories.
4. Review the named priority tables in `DATABASE_SCHEMA_MAP.md`, especially `visa_fees_import`, `form_configs`, ownership relationships, and role/permission types.
5. Quantify orphan/unowned/duplicate records without modifying them. Preserve customer, application, payment, invoice, and visa-fee data.
6. Have the database owner approve the canonical schema/ownership map.

### B. Prepare a reviewed staging change

1. Create a unique migration version only after reconciliation.
2. Use additive and preconditioned changes; avoid destructive DDL/DML, blanket grants, broad RLS policies, or fabricated tenant ownership.
3. Include assertions, before/after counts, postcondition queries, explicit object policy names, and a reviewed rollback or forward-recovery procedure.
4. Ensure storage is private before handling confidential documents; test signed-link policy separately.
5. Have an independent reviewer and database owner approve the exact SQL and expected effect.

### C. Apply and validate

1. Reconfirm project identity immediately before execution.
2. Obtain explicit staging-migration approval; apply only to staging.
3. Run catalog/postcondition checks and retain sanitized output.
4. Use synthetic Organization A/B data to run role, cross-tenant, document, application, invoice, payment, task, workflow, and NEXUS negative tests.
5. Run all local checks on supported Node versions, then staging browser/API smoke tests.
6. Stop and rollback/forward-recover if any unexpected rows, policies, grants, or behavior appear. Do not adapt by disabling RLS or granting broad access.

## Environment checklist (names only; store values in secret manager)

| Component | Required configuration category |
|---|---|
| Backend | staging Supabase URL, least-privilege/service-role key in server secret store, JWT configuration, storage bucket name, CORS allowlist, rate-limit settings, log/health configuration |
| Frontend | staging API base URL, public Supabase URL and anon key only |
| NEXUS | `NODE_ENV=production` where production semantics apply, HTTPS ERP base URL, internal shared secret in secret manager, supported Node >=24, timeout and provider settings |
| CI/CD | non-production environment binding, protected approvals, dependency audit, lint/typecheck/test/build gates, artifact provenance |

Do not put secret values in this document, source control, build logs, or browser-visible configuration except intentionally public Supabase values.

## Staging acceptance checklist

- [ ] Correct staging project reference verified and recorded (not production).
- [ ] Schema, migration ledger, grants, policies, functions, views, storage config reconciled.
- [ ] Data counts and `visa_fees_import` compatibility preserved.
- [ ] Auth login/logout/expiry/disabled-user and role/permission tests pass.
- [ ] Organization A/B isolation passes for all sensitive entities and admin paths.
- [ ] `form_configs` create/publish/read and response behavior match canonical schema.
- [ ] Private document upload/download/delete and expired/unauthorized signed URL tests pass.
- [ ] Quotation → invoice → payment → balance/PDF/refund lifecycle passes with synthetic data.
- [ ] NEXUS HTTPS, service/user auth, named permissions, tenant scope, timeouts, audit, rate limit, and health pass.
- [ ] Frontend contract, loading/error/permission UI, and query invalidation checks pass.
- [ ] Backup restore and storage recovery are demonstrated.
- [ ] Deployment health checks and rollback/forward-recovery are tested.

## Rollback and recovery

No staging migration is approved yet, so there is no executable rollback. The eventual migration must document whether rollback is safe, how schema changes preserve data, validation counts, and forward-recovery steps. Back up staging and verify restore before applying. Do not promise rollback of irreversible data changes.

## Current readiness

**Not ready to apply migrations or deploy staging.** The next required action is database-owner-backed, read-only staging catalog reconciliation followed by explicit review/approval—not a migration run.
