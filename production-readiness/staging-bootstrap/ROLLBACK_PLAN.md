# Staging Bootstrap Rollback and Recovery Plan

**Current state: not applicable to an executable bootstrap.** No migration files or DDL have been generated, and no SQL has been run.

## Before any future approved staging apply

1. Confirm with the project owner that the target is staging reference `rsvlxzespfidejaqisng`. Do not connect during the current review. Never use production reference `hnanyyimuvdfxyjjgwbd`.
2. Confirm staging is empty using an owner-approved read-only catalog report, including schemas, extensions, auth configuration, Storage buckets/policies, and migration history. “Zero public application tables” does not prove that Supabase-managed objects or Storage state are empty.
3. Preserve a staging recovery point using the organization's approved Supabase backup/export procedure. Verify restore access before applying schema changes.
4. Review the exact versioned migration files, hash/review them, run local static checks and SQL parsing, then execute a staging-only dry run after explicit approval.
5. Record the target reference, migration versions, pre-apply recovery point, CLI version, reviewed diff, approver, and post-apply checks. Do not store credentials in the record.

## Recovery strategy for a future bootstrap

- Prefer a **forward corrective migration** for a schema defect. Do not delete migration history or silently edit an applied migration.
- Do not issue `DROP TABLE`, `DROP COLUMN`, broad `TRUNCATE`, or data-conversion rollback SQL without a separately reviewed impact analysis and explicit approval.
- On a failed transaction, inspect the reported failure and migration ledger before retrying. Do not assume every DDL statement was rolled back if a migration runner split execution or an operation ran outside a transaction.
- If an approved bootstrap partially applies, stop application traffic to the affected staging surface, preserve logs/catalog state, and restore only from the verified staging recovery point when forward repair is unsafe. Restoration or recreation is a separate human-approved operation.
- Never use production as a source or target for rollback testing.

## Data and access safeguards

- Never reset staging merely to make a migration pass.
- Never weaken RLS, widen grants, or publish the documents bucket as a recovery shortcut.
- Preserve `visa_fees_import` values and original text-compatible fee columns; no cast, normalization, or pricing rewrite is an approved rollback step.
- Do not promote staging changes to production as part of this procedure.

## Current decision

There is no SQL rollback script because there is no executable migration to reverse. The correct current action is to resolve `UNRESOLVED_BLOCKERS.md`, then produce and review a complete forward-only bootstrap and its specific recovery plan.
