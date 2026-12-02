# Staging Database Recovery Investigation

**Assessment date:** 2026-11-30  
**Staging project:** `rsvlxzespfidejaqisng`  
**Known production project:** `hnanyyimuvdfxyjjgwbd`  
**Status:** Recovery source and restore point are not yet confirmed. No database was accessed or changed.

## 1. Intended source project

The intended source is **most likely the existing production ERP project,
`hnanyyimuvdfxyjjgwbd`**, based on the user's confirmation that staging was
supposed to contain a copy of the existing ERP database and the supplied
production reference. This is an inference, not a confirmed repository
deployment mapping: no repository file explicitly binds the staging project to
that source or records a completed clone.

The only tracked local Supabase reference inspected,
[`supabase/.temp/project-ref`](./supabase/.temp/project-ref), contains the
production reference. The backend
[`config.jsonc`](./visa-matrix-backend/backend/supabase/config.jsonc) has
`project_id: "backend"`, a local CLI project identifier, not a remote project
reference. No staging-specific Supabase configuration was found. The
production-linked metadata was not used to connect to any project.

**Owner confirmation is still required** that production was the intended
source, and whether staging requires an exact production copy or a sanitized
test copy. Existing
[`STAGING_MIGRATION_PLAN.md`](./STAGING_MIGRATION_PLAN.md) and
[`STAGING_ROLLBACK_PLAN.md`](./STAGING_ROLLBACK_PLAN.md) say not to copy
production customer data and to use synthetic data. That conflicts with the
newly stated copy requirement and must be explicitly resolved before recovery.

## 2. Current staging evidence and history

The user reports that the verified staging project currently has:

- No tables in `public`.
- No ERP business tables visible in other application schemas.
- No ERP migration-history table visible.
- Supabase infrastructure tables.

The earlier catalog summary reported 41 infrastructure-table records and zero
`public` tables. The raw catalog export is not in this repository; this review
records the evidence supplied by the user and did not connect to staging.

The missing ERP tables do **not** establish when or how they disappeared. The
repository has no before/after staging catalog, incident timestamp, restore
record, or successful staging migration output. Earlier read-only CLI attempts
to list staging migrations failed before returning rows with
`DbConfigIpv6Error`. A missing custom ERP history table also does not by itself
establish the state of Supabase's authoritative migration ledger.

Git history contains backend migration development and code-backup commits but
no identifiable staging database deployment, clone, or restore record. The
existing deployment/rollback plans are prospective checklists; they state that
no restore had been tested in those earlier assessments. Repository history
cannot rule out manual Dashboard operations.

## 3. Local database backup inventory

**No actual database dump or database snapshot was found in the repository.**
The inspected workspace has no identified PostgreSQL `.dump`, `.backup`,
`.sql.gz`, or equivalent database export.

| Local artifact | Finding | Is it a database backup? |
|---|---|---|
| [`migration_backup_before_reconciliation/`](./visa-matrix-backend/backend/migration_backup_before_reconciliation) | Contains 23 SQL migration copies. Automated SHA-256 comparison confirmed every same-named copy matches its source migration. | **No.** Schema-change source files only; no database rows or point-in-time state. |
| `MIGRATION_SOURCE_REVIEW.zip` | Archive listing contains those 23 migration SQL files only. | **No.** Migration source archive, not a data dump. |
| `.nexus-integration-work/backup-20260922-115319/` | Empty directory. | **No.** |
| `NEXUS/platform/.nexus-integration-work/backups/` | Contains NEXUS source/test files such as TypeScript pipelines and API tests. | **No.** Application-code backups only. |
| `.nexus-integration-work/* .bak` files | Small controller/route source-code backups. | **No.** |
| `.vs/slnx.sqlite` | Visual Studio solution metadata database. | **No.** Not a Supabase/PostgreSQL dump. |
| `STAGING_DATABASE_MIGRATIONS.sql` | A fail-closed SQL gate that raises an exception; it does not create schema or contain copied data. | **No.** |
| `production-readiness/20261126_staging_bootstrap_v1.sql` | Comment-only blocked review artifact. | **No.** |

Migration files and migration backups must not be mistaken for a backup of
business data, Auth records, Storage objects, or a recoverable database
snapshot.

## 4. Recovery options

Availability of each option is **unknown** until the project owner checks the
Supabase Dashboard. No backup inventory, PITR window, database connection, or
restore operation was requested or performed.

### A. Restore staging from its own managed daily backup

If staging was previously populated and has a daily backup from before it
became empty, restoring that point to staging is the most direct recovery of
the original staging state. First preserve the current staging state using an
approved recovery point and validate the selected timestamp.

Supabase documents daily backups for Pro, Team, and Enterprise projects, with
currently documented retention of 7 days for Pro, 14 for Team, and up to 30
for Enterprise. Restoring replaces the current database and makes the project
unavailable during the restore. Daily backups omit passwords for custom
PostgreSQL login roles, which must be reset after restoration. Database
backups do not contain Storage API object binaries; they contain Storage
metadata only. See
[Supabase Database Backups](https://supabase.com/docs/guides/platform/backups).

**Prerequisites:** Confirm the staging backup predates the loss, retention is
still active, its database/project identity, and whether required Storage
objects have a separate recoverable copy.

**Risks:** All database changes after the selected snapshot are lost.
Database-level restore is not a substitute for restoring Storage object files,
project settings, API keys, or Edge Functions.

### B. Restore staging using PITR

If PITR was enabled for staging and its recovery window includes the last
known-good state, choose a point immediately before the disappearance. Supabase
documents PITR as a paid add-on and warns that restoring to an earlier point
replaces the current database. Availability, retention, and the loss time are
not known here.

Prefer a restore-to-new-project rehearsal when available, then validate the
result before any approved staging replacement. See the [Supabase backup and
PITR documentation](https://supabase.com/docs/guides/platform/backups).

**Prerequisites:** Confirm PITR was enabled, the target timestamp is within the
displayed recovery window, and the original staging state was present at that
time.

**Risks:** Changes after the chosen point are excluded; restoring in place
overwrites the current staging database and causes downtime. Storage object
binaries still need separate recovery.

### C. Clone a production managed backup to a new project

If staging had no prior data/backup and production is confirmed as the intended
source, Supabase's **Restore to a New Project** can create an isolated database
copy from a production physical backup or PITR point, subject to plan and
physical-backup eligibility. It does not modify the source production database
and creates a **new project**, not the existing staging reference. See
[Supabase Restore to a New Project](https://supabase.com/docs/guides/platform/clone-project).

The clone includes database schema/data and Auth database records. It does not
copy Storage object files (only metadata), Auth settings/API keys, Edge
Functions, Realtime settings, integrations, or all project settings. Supabase
also warns that extension-driven external jobs can start immediately after a
binary restore, without a pre-restore pause step.

**Prerequisites:** Confirm production as the source, select an approved
timestamp, verify paid-plan/physical-backup eligibility, region and cost,
establish a private recovery project, and plan storage/configuration transfer.
Before exposing it to users or external services, isolate integrations and
resolve production-data sanitization requirements.

**Risks:** This copies real customer, identity, financial, and Auth data into a
new environment. Auth records include password hashes; secrets/settings are
not all transferred, but encrypted database content and its encryption-root
key behavior require careful review. The new project reference means staging
application configuration and deployment bindings would need an approved
cutover if that project is adopted.

### D. Restore an existing off-site logical dump

No such dump was found locally. A database owner may have a protected external
dump; verify its source project, capture time, integrity, PostgreSQL version,
extensions, roles, Auth/Storage customizations, migration history, and separate
Storage object backup before considering it.

Supabase's documented logical migration workflow uses separate roles, schema,
and data dumps, and manual restore to a project. It can provide more inspection
and filtering control than a binary clone but requires database connections,
careful Auth/managed-schema handling, and an approved write to the destination.
See [Supabase Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

**Prerequisites:** A verified, protected dump from the confirmed source;
compatible extensions/PostgreSQL version; a clean, isolated destination; and a
reviewed restore manifest. Do not place dumps containing personal data in this
repository.

**Risks:** Incomplete exports can omit Auth, migration history, custom managed
schema objects, or Storage files. A bad or partial restore can leave the
destination inconsistent. Restoring directly into existing staging overwrites
its current database and requires explicit approval.

### E. Rebuild from reconciled migrations

This is a **last resort for schema recreation, not data recovery**. It cannot
recover ERP records, Auth history, Storage objects, or the database state that
was intended to be copied. The repository has duplicate migration prefixes,
conflicting table definitions, missing prerequisites and definitions, and
historical broad grants/RLS disablement. The current migration set is not a
safe clean-install sequence.

**Prerequisites:** Establish the canonical schema from verified source
contracts, reconcile a unique migration history, resolve ownership/auth/storage
contracts, and validate the complete sequence locally. No new bootstrap
migration was prepared in this investigation.

**Risks:** Rebuilding may produce a schema different from the original ERP and
leave live application contracts or permissions broken. It loses all business
data unless separately restored.

## 5. Recommendation

1. **First check staging's own managed backups and PITR history.** If a
   pre-disappearance staging recovery point exists, rehearse restoring it to a
   separate project; this is the strongest candidate for recovering the
   original staging copy without sourcing new production data.
2. If there is no usable staging recovery point, confirm production as the
   intended source. Prefer a managed restore-to-new-project from an approved
   production backup/PITR timestamp for a non-destructive rehearsal, then
   validate and sanitize it before deciding whether to adopt its new project
   reference or perform a separately approved logical restore into the
   existing staging project.
3. Use a protected external logical dump only if managed recovery is
   unavailable or cannot satisfy the required destination/cutover. Do not
   rebuild from migrations while a data copy is required.
4. Recover Storage object files and reconfigure Auth, API keys, Edge Functions,
   Realtime, integrations, and external jobs as separate workstreams.

This recommendation is conditional: the source project, snapshot timestamps,
PITR availability, and sanitization requirement are not yet confirmed.

## 6. Exact next action requiring approval

Ask the Supabase project owner/database administrator to provide a **sanitized,
read-only backup inventory** for both `rsvlxzespfidejaqisng` and
`hnanyyimuvdfxyjjgwbd`, showing available daily-backup timestamps, PITR
recovery windows, plan/eligibility, region, and whether staging has any
pre-disappearance recovery point. Do not provide credentials, connection
strings, raw database dumps, or customer data. Also confirm:

- Whether production is the intended source.
- Approximate last-known-good and first-known-empty timestamps.
- Whether staging should be an exact copy or sanitized, and which real
  customer/Auth/financial data may be present.
- Whether the existing staging project reference must be retained.

**No restore is authorized by this report.** Before any restore, require
separate explicit written approval naming the source project, selected restore
timestamp, destination project, restore method, expected data replacement,
Storage/Auth/configuration handling, verified pre-restore recovery point,
operator, and maintenance window. No production connection, SQL, restore,
reset, database write, or deployment occurred during this investigation.

