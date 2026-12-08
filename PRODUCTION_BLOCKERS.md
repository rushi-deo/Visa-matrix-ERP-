# Production Blockers

**Release state: BLOCKED — do not deploy or apply database changes.**
**Assessment date:** 2026-11-30

## Critical blockers

1. **Effective database security is unknown.** Historical SQL disables RLS and grants broad anonymous/authenticated DML. No current staging/production grants or policies were queried.
2. **Document privacy is unknown.** Historical SQL creates a public `visa-documents` bucket and unrestricted storage policies. The local private-storage draft is unapplied.
3. **Tenant isolation is unproven.** Several tables lack verified owner relationships. No cross-organization staging matrix has run.
4. **Migration chain is not deployable as-is.** There are 23 backend and 7 frontend migrations, five duplicate backend version prefixes, prerequisite/order conflicts, and overlapping incompatible table definitions.
5. **Staging history has not been recovered.** User reports 41 infrastructure-table records and zero public tables, but the raw export is not in the workspace. An explicit read-only migration-list attempt failed before returning rows because IPv6 is unsupported on the current network.

## High-priority blockers

6. **Authentication schema/assignment contract is unresolved.** Local auth lookup failures now fail closed, but profiles and user-role assignment differ across migrations. The remaining no-assignment profile-role fallback needs a confirmed replacement.
7. **ERP acceptance is incomplete.** CRM, applications, forms, payments, invoices, quotations, HR, notifications, audit, and NEXUS have not passed full synthetic staging workflows.
8. **Operations are unverified.** No database/storage restore, monitoring, deployment, or rollback exercise is recorded.

## Required next action

Have the database owner retrieve the migration ledger and raw catalog export from an IPv4-capable approved environment, confirming the target is exactly `rsvlxzespfidejaqisng`. Reconcile actual columns, FK types, row ownership counts, grants, RLS policies, functions, and storage policies. Do not share a pooler URL or credentials in chat. Prepare and review local forward-only migration candidates only after that evidence; request separate explicit approval before any staging write.

## Current local checks

- Backend (Node 24.11.1): 37 tests passed; lint and syntax build-check passed.
- Frontend (Node 24.11.1): 10 tests, lint, typecheck, and build passed; Vite reports a large-chunk advisory.
- NEXUS (Node 24.11.1): 200 tests, lint, typecheck, and build passed. pnpm 11.18.0 ran although the manifest specifies 11.17.0.
- Migration static scan: 69 source findings (59 backend, 10 historical frontend); findings are not live-schema results.

No database write, migration, deployment, commit, or push was performed.
