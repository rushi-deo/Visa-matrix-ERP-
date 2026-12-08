# Database Schema and Relationship Map

**Status:** Provisional source map only; **not a canonical live schema**.  
**Canonical dynamic form table:** `form_configs`.

## Evidence boundary

The repository contains two migration histories: 23 backend SQL files and 7 frontend SQL files. The histories overlap conceptually and are not established as one authoritative applied sequence. The tracked repository contains no full production/staging catalog export or remote migration ledger. The user has supplied a **partial production metadata snapshot** (table presence, selected relationships, and selected columns) which has not been independently queried in this review; it is not staging evidence. The SQL files describe intended or historical changes, not necessarily deployed state.

Consequently, this document does not certify a complete live schema, column types beyond those supplied, constraints beyond the supplied FK assertions, indexes, triggers, grants, RLS, or data ownership. No migration is approved by this map. The root `STAGING_VALIDATION.sql` is read-only and has not been executed.

## Application-to-table map (repository evidence)

| Table | Application use found | Local migration/schema evidence | Reconciliation status |
|---|---|---|---|
| `organizations` | Employee/admin/auth profile and tenant context paths | Multiple backend auth/RBAC migrations; organization relation details differ across migration eras | User-supplied production table query reports absent; staging existence, profile tenant relation, and tenant model remain unverified |
| `organization_members` | No verified active repository contract found in the focused review | No authoritative local schema contract | User-supplied production table query reports absent; do not assume it exists in staging |
| `profiles` | JWT access/profile lookup, user/admin/employee services | More than one profile/auth migration; middleware expects identity, role, organization and account-state fields | User-supplied production evidence reports `profiles.id → auth.users.id`; other columns and staging state remain unverified |
| `user_roles` | User role and admin access repositories | UUID-oriented backend RBAC history; separate overlapping migration history | User-supplied production evidence reports `user_roles.user_id → profiles.id` and `role_id → roles.id`; cardinality, permission assignments, and staging state remain unverified |
| `roles`, `permissions`, `role_permissions` | RBAC and permission evaluation | Backend and frontend histories include UUID/TEXT identifier drift and permission naming variants | Do not merge/replay until live types and seed data are captured |
| `customers` | Customer module, legacy services, reporting, NEXUS | Core migration plus organization-ownership draft | User-supplied production evidence reports table present and `created_at` in selected ownership-column results; no owner field was returned. Full columns, constraints, owner relation, and staging state remain unverified |
| `applications` | Application module, legacy services, reports, direct frontend service, NEXUS | Core schema, frontend select/insert policy, and ownership draft; frontend policy source includes `USING (true)` for authenticated reads | User-supplied production evidence reports nullable `user_id uuid`, `created_by uuid`, `organization_id text`, `customer_id uuid`; FK targets, values, effective policies, and staging state remain unverified |
| `leads` | Frontend CRM Leads service | `20260310_auth_and_erp_repair.sql` defines a legacy table with `owner_id → users.id`, `customer_id → customers.id` | User-supplied production table query reports absent; frontend direct `.from("leads")` writes are not supported by that reported production inventory |
| `new_applications` | Active Lead repository/services and NEXUS Leads calls | No reviewed migration in the canonical backend history proves its full definition | User-supplied production evidence reports table present with `customer_name`, `converted_to_customer`, and `created_at`; full schema, field semantics, ownership, and staging state remain unverified |
| `documents` | Document repository/service and storage metadata | Core migration and policy history; private-storage change is a draft | DB ownership, bucket privacy, and object policy state unverified |
| `payments` | Payment services/module and reporting | Core schema and service references | Ownership, payment provider state, and transactional consistency unverified |
| `invoices` | Invoice services/controllers, PDFs, NEXUS | Core/extension migration history | Ownership, pricing/amount columns, uniqueness, and history unverified |
| `quotations` | Quotation services/module and invoice conversion | Local references and migrations | Schema/ownership and calculations require staging verification |
| `tasks` | Task module and reporting | Core migration and ownership draft | Organization ownership and role restrictions unverified |
| `workflows` | Workflow module and reporting | Core migration and ownership draft | Organization ownership and execution transaction boundaries unverified |
| `form_configs` | Frontend form service and backend forms repository/service | Canonical table is created/validated by an unapplied draft; older migration comments name `form_schemas` | Canonical live table and existing rows not reconciled |
| `form_responses` | No active source reference found in the focused application/migration search | No verified definition captured | Existence and intended API contract unverified |
| `visa_fees_import` | Pricing/quotation services, invoice controller, visa-fee and debug routes | Historical migration grants SELECT to `anon`/`authenticated` and disables RLS; later migration adds relational lookup fields/FKs/indexes | **High/critical gate:** actual state and column compatibility unknown; preserve all existing data |

Other related objects referenced or present in migrations include `countries`, `visa_types`, `visa_type`, `requirements`, `departments`, `notifications`, `application_status_history`, `application_events`, `audit_logs`, storage objects/buckets, and HR/payroll/workflow tables. A complete live catalog map remains a prerequisite.

## Relationships described by application code (not live-verified)

- Documents are expected to reference an application; reviewed document services fetch the application and compare its organization to the document organization before issuing a signed URL.
- Applications use customer references in module repositories and reports.
- Payments and workflows are associated with applications in application module data assembly.
- Quotations use applications and visa-fee pricing data; invoices use quotation/payment data in service flows.
- Tasks may carry an application association.
- Tenant ownership should follow verified organization ownership from the authentic parent relation; no missing owner should be fabricated or defaulted.

These are application expectations, not certified foreign keys.

## Known migration drift and unsafe source statements

- Backend and frontend migration directories are separate histories; matching names do not establish which history ran remotely.
- Role identifiers are UUID in portions of backend/early RBAC history but TEXT in later frontend HR history.
- Profile definitions and selected required fields vary across backend migrations.
- Legacy form migration comments identify `form_schemas`, while the requested/current application contract is `form_configs`. Do not copy or drop legacy rows without comparing live records and duplicates.
- `20260311_visa_matrix_erp_core.sql` disables RLS on several tables and grants broad DML to `anon` and `authenticated`; it also grants broad table access. `20260406_visa_fees_import_access.sql` grants public/authenticated SELECT and disables RLS. These statements are local history evidence, **not verified live state**.
- The core migration history creates public document storage policies; a later private-storage repair exists only as a draft.
- `20261123_*` backend migrations are candidate drafts; this audit did not execute them or certify their preconditions.

## Safe reconciliation sequence

1. Use only a verified staging connection; confirm project reference is `rsvlxzespfidejaqisng` before any database operation. Never use production.
2. Have the database owner capture the read-only outputs in `STAGING_VALIDATION.sql`, including migration ledger, columns, keys, grants, policies, storage bucket settings, views, and security-definer functions.
3. Compare each actual object to both migration histories and backend/frontend references. Resolve which history is authoritative.
4. Reconcile `visa_fees_import` columns and data first; retain rows and compatibility. No schema conversion or data rewrite without explicit approval.
5. Establish each entity’s actual owner relation from existing FK/data evidence; keep unowned records inaccessible until explicitly resolved.
6. Only then author an additive, preconditioned, reviewed staging migration and rollback plan. Obtain human approval before applying it.

## Canonical status

A canonical live schema cannot responsibly be produced from this partial, user-supplied production snapshot. Production table presence and selected relationships/columns are recorded above with their evidence boundary; full production constraints, access controls, and ownership remain unverified, and no staging catalog evidence was supplied. The map intentionally marks uncertainty instead of inventing schema.
