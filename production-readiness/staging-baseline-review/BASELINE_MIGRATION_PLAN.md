# Staging Baseline Migration Plan

**Status: REVIEW ONLY / BLOCKED — no executable DDL is supplied.**  
**Target:** Visa Matrix Staging (`rsvlxzespfidejaqisng`), as identified by the
request. No Supabase connection or SQL execution was performed.  
**Historical migrations:** preserved unchanged.  
**Supabase-managed schemas:** preserved; this plan only concerns the ERP
application contract and must not recreate or alter managed schemas.

## Why these SQL files contain no DDL

The reported empty `public` schema makes a fresh application-schema baseline
plausible, but it does not select one canonical schema from the repository.
Backend migrations define conflicting identity/RBAC and business-table shapes;
active routes and repositories also require tables and fields absent from
authoritative migration definitions. Choosing types, ownership paths, status
values, or default roles now would invent database contracts.

The eight versioned `.sql` files below are therefore comment-only stage
specifications. They are deliberately outside the backend Supabase CLI
migrations directory and are not executable migrations. Their versions are
unique and ordered within this review set only. The authoritative Supabase
migration ledger was not inspected; verify these versions against it before
any future migration is authored or applied. Do not copy these files into a
configured migration directory.

## Proposed stage order

Each later executable migration must create its tables, required indexes and
foreign keys, least-privilege grants, RLS, and any needed policies together.
Do not create a window where tenant-owned tables are available without their
approved access controls. The last stage is an acceptance/coverage gate, not a
delayed RLS enablement step.

| Order | Proposed version / file | Scope and dependencies | Current disposition |
|---|---|---|---|
| 1 | `20261208043431_identity_tenant_foundation.sql` | Organizations and Auth-linked profiles. Auth is managed by Supabase. Department/branch tables depend on the approved organization/profile model. | Contract selected: `profiles.id` is the Auth UUID and each profile has one organization UUID. Runtime `/api/users` now uses profiles; public registration fails closed. A configured verified Auth UUID/allowlist is the trusted platform Super Admin source; only it provisions organizations and authorizes the first tenant Admin. Define the actual environment configuration and durable audit/provisioning-state contract; live Auth/profile catalog also remains unverified. |
| 2 | `20261208043432_rbac.sql` | Organization-scoped roles, global permissions, `user_roles`, and `role_permissions`; depends on stage 1. | Contract selected: UUID IDs and one `user_roles` assignment as authorization source. Employee permissions are role-only; historical direct grants do not expand access. Blocked: historical seed reconciliation and live schema verification. |
| 3 | `20261208043433_reference_and_forms.sql` | Countries, visa types, requirements/rules, then canonical `form_configs`; depends on catalog ID types and stage 1 security. | Blocked: catalog names/columns and ID types conflict. `form_configs` is canonical; do not create `form_schemas` or `form_responses` without a contract. |
| 4 | `20261208043434_crm_applications_audit.sql` | Customers, one compatible lead persistence path, applications, application events/history, audit; depends on stages 1–3. | Approved: UUID lead IDs; `assignedAgentId` maps to organization-scoped `owner_id`; `assignedAgent`/legacy `agent_assigned` are profile display projections, not stored snapshots; explicit transactional/idempotent conversion; same-organization duplicate prevention without automatic merges; preserve conversion time/actor/customer; include `destination`, `visa_type`, and `status`; require customer and organization on applications; use the approved transition graph/Lost reason and explicit phone-country selector. Blocked: E.164 runtime validation dependency and explicit approval to map tenant Admin `crm:create` to lead create and `crm:edit` to lead update/reassignment. Historical `role_permissions` lacks a same-organization permission constraint; the permission repository does not validate permission tenant/status, its earlier grant exposes assignments to authenticated SELECT without a migration-defined RLS policy, and the Super Admin permission bypass cannot replace resource tenant checks. Historical application delete/dependency behavior and final audit/RLS contract also remain unresolved. |
| 5 | `20261208043435_documents_storage.sql` | Document metadata, application/customer ownership, private `visa-documents` Storage access; depends on stages 1 and 4. | Runtime uses private signed URLs with 300-second expiry and `applications/{id}/...` paths, and removes uploaded objects if metadata creation fails. Blocked: metadata schema/FKs and private Storage policies are not live-verified. |
| 6 | `20261208043436_pricing_finance_communications.sql` | Pricing source/import, quotations/items, invoices/items, payments, and messages; depends on stages 1, 4 and 5 where document or application links are used. | Approved design basis: preserve imported values/source data; ISO currency codes and explicit tax; backend UUID invoices; new payments require `invoice_id`, support partial/multiple payments, permit customer-only invoice payments, and do not auto-link legacy rows. Blocked: missing source/item DDL; tax/status/refund, service catalog, item precision, quotation conversion, and financial retention details in [FINANCE_SCHEMA_PROPOSAL.md](./FINANCE_SCHEMA_PROPOSAL.md). |
| 7 | `20261208043437_hr_workflows_notifications.sql` | Departments/branches if not created in stage 1, employee relationships, tasks, workflows/steps, notifications; depends on stages 1–2 and relevant application ownership. | Approved core API scope: employees, departments, profiles, hierarchy, role assignments, and relevant reporting; Auth invitation with configured HTTPS redirects, seven-day default expiry, pending access denial, and recovery. Payroll/workflow/recruitment/performance/AI screens stay unavailable with explicit messaging until separately approved. Blocked: `/v1/hr/*` is not mounted; invitation-state transitions, activation callback, retry ceiling, audit contract, and workflow-step/notification schemas remain unresolved. |
| 8 | `20261208043438_security_acceptance.sql` | Verify complete table/column/FK/grant/RLS/Storage coverage and positive/negative authorization tests. | No substitute for stage-local RLS. Cannot pass until all preceding contracts are approved and implemented. |

These are proposed review identifiers, not a deployment order for historical
files and not evidence that the remote migration ledger is empty.

## Identity, organization and RBAC decisions

The new baseline target now has an evidence-backed contract for these areas;
historical migrations remain untouched. This does not certify or describe
the live Staging Auth catalog.

- **Authentication identity:** Supabase-managed `auth.users` remains the sole
  credential authority. `public.profiles.id` is the same UUID and references
  `auth.users.id`; do not create a second password-bearing `public.users`
  identity table. `profiles.user_id` and `profiles.auth_user_id` are not
  canonical database keys. Keep API compatibility aliases in response
  mapping, not as competing identity columns.
- **Tenant membership:** `profiles.organization_id` is the single tenant
  membership and is a required UUID FK to `organizations.id`. Do not use the
  organization slug as an ID or add `organization_members` without a source
  contract. Organization creation and assignment must be server-trusted.
- **Role catalog:** `roles.id` is UUID and roles are organization-scoped,
  unique by `(organization_id, name)`. The role `code` exposed by backend
  mapping is derived from `name`; it is not an evidenced database column.
- **Permission catalog:** use a global UUID permission catalog, unique by
  permission name and by `(module, action)`. The mounted admin API lists the
  catalog globally and current repositories do not scope permissions by
  organization. Do not copy the per-organization permission seeding from
  `20260522_enterprise_auth_system.sql`.
- **Role assignment:** `user_roles` is the authoritative relation from a
  profile UUID to a role UUID. The current public role-management contract
  is singular (one `roleId` input and one `role`/`roleId` response), and
  active replacement paths delete other assignments. The new baseline should
  enforce at most one assignment per profile; the historical composite
  `(user_id, role_id)` uniqueness alone does not. Do not make
  `profiles.role` or `profiles.role_id` an independent authorization source.
- **JWT/API compatibility:** preserve the existing `/api/auth` request and
  response shapes, including `token`, `user`, `session`, role and permissions,
  and preserve the custom JWT claim names. Populate them from the verified
  profile and its tenant-scoped `user_roles` → `roles` assignment, then
  `role_permissions` → global `permissions`. Existing API `id`, `user_id`,
  `authUserId`, `role`, and `roleId` aliases must be mapped consistently;
  they do not justify duplicate database identity or role columns.
- **Permission grants:** `employee_permissions` exists in historical SQL,
  but the approved authorization contract is role-only:
  `user_roles → roles → role_permissions → permissions`. Direct employee
  grants must not expand effective authorization; do not make them active in
  the baseline.

See [IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md](./IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md)
for the complete frontend/backend reference inventory, migration field/type/
constraint evidence, provisioning-path conflicts, and remaining blockers.

## Historical ordering conflicts and disposition

The backend directory contains 23 historical files with five duplicate
version prefixes, affecting 11 files:

| Duplicate prefix | Files |
|---|---|
| `20260406` | `20260406_extend_invoices_for_visa_pricing.sql`; `20260406_visa_fees_import_access.sql` |
| `20260427` | `20260427_backend_standardization_audit_state.sql`; `20260427_visa_type_requirements_select_policy.sql` |
| `20260518` | `20260518_create_profiles_table.sql`; `20260518_enterprise_rbac_admin.sql` |
| `20260908` | `20260908_audit_contract.sql`; `20260908_customer_organization_ownership.sql` |
| `20261123` | `20261123_form_configs_and_nexus_permissions.sql`; `20261123_private_document_storage.sql`; `20261123_tenant_ownership_and_rls_repair.sql` |

Do not rename, rewrite, delete, or reorder those files: an authoritative
applied/pending migration ledger is not available, and the task prohibits
rewriting historical migrations. The proposed new identifiers avoid all
observed historical prefixes, but must still be checked against the actual
Supabase migration ledger by an authorized operator later.

Additional dependency conflicts:

- `20260306_admin_dashboard.sql` alters `applications` before a local core
  migration creates it.
- The early repair/core migrations create `public.users` with a plaintext-like
  `password` column and seed/copy credentials. This baseline must not create
  such a table or copy passwords. Active legacy backend services still query
  `users`, so those callers need a reviewed Auth/profile compatibility change
  before a deployable identity baseline.
- `20260515_rbac_schema.sql` references `profiles` before the local profile
  creation file. `20260518_create_profiles_table.sql` has an incompatible
  profile shape from `20260522_enterprise_auth_system.sql`, which links
  profiles to `auth.users`.
- `CREATE TABLE IF NOT EXISTS` does not reconcile incompatible existing
  definitions. Do not use it as a substitute for a clean schema contract.
- Historical grants/RLS include broad access and a public document bucket.
  Those statements are not safe bootstrap defaults and must not be replayed.
- The frontend migration directory is a separate historical history; it is
  not to be merged into the backend sequence.

## Required relationships to preserve or resolve

These are relationships evidenced by historical DDL and/or active queries;
they are a dependency checklist, not approval of a final column type or
constraint action:

| Area | Evidence-backed relationship requirement |
|---|---|
| Identity | Supabase `auth.users` is the authentication authority; the selected profile key is `profiles.id = auth.users.id`. The legacy `auth_user_id` and code-level `user_id` aliases are not separate canonical identity keys. |
| Tenant/RBAC | Organizations are the tenant root; one profile has one required organization UUID. Roles are UUID and organization-scoped; permissions are a global UUID catalog; `user_roles` assigns at most one role per profile and `role_permissions` links that role to global permissions. See the scoped blocker register for required code convergence and compatibility mapping. |
| Reference/forms | Applications and form configuration consumers use country and visa-type identifiers. `form_configs` refers to both catalogs in the existing draft; confirm exact ID types and canonical catalog columns first. |
| CRM/applications | The only authoritative historical lead creation found is `public.leads`: UUID PK, nullable `customer_id`/`owner_id`, required `full_name`, optional email/phone/source/notes, text status, timestamps; customer FK is to `customers`, owner FK is to legacy `users`. It has no evidenced `organization_id`, destination-country, or visa-type fields. No `CREATE TABLE new_applications` was found. The mounted CRM contract uses numeric IDs and fields not represented by this DDL, so lead persistence remains disabled. `applications` has a UUID PK and FKs to customers/countries/visa_types, but historical `profile_id` incorrectly points to customers while `user_id` points to legacy users; tenant ownership cannot be inferred from request data. |
| Events/audit | `application_status_history` uses `from_status`, `to_status`, `changed_by`, `reason`, and `metadata`; `application_events` uses `event_type`, `actor_id`, `title`, `description`, and `metadata`. Runtime writers now align to these evidenced columns and use the shared audit writer for audit events. `application_timeline` has no authoritative table definition; audit-log history still contains conflicting contracts and requires final RLS/append-only decisions. |
| Documents | Document metadata must resolve to an owned application/customer record. Storage authorization must prove that relationship; the object key/path format is not established by the reviewed contract. |
| Pricing/finance | Backend historical DDL creates UUID invoices with `invoice_no`, application/customer parents and numeric totals; the frontend variant uses TEXT IDs and different columns. Payment histories conflict, including a unique `invoice_number` index that is incompatible with approved partial/multiple payments. The approved target requires `payments.invoice_id`, preserves application reporting, and forbids guessed historical links. No authoritative `visa_fees_import`, quotation, quotation-item or invoice-item CREATE TABLE was found; tax/status contracts also conflict. |
| Communications | Historical `messages` uses `content`, `sender_id`, and `recipient_id`; API aliases `body` and `recipient_email` are mapped to those columns using the authenticated actor and a same-organization profile lookup. Application/customer parents are tenant-checked and must match. Historical sender/recipient FKs reference `public.users`, so a new Auth/profile baseline still needs an approved FK target. |
| HR/operations | Profiles reference organization, department/branch and manager concepts in historical SQL; tasks/workflows use organization and application ownership in current code. `workflow_steps` is used at runtime but has no authoritative table definition. Notifications use `related_application` in a legacy service; recipient/tenant rules need resolution. |

No `organization_members` table is proposed: no authoritative source contract
was found. Do not introduce it merely to resolve tenant membership.

## Tenant isolation and least privilege

Current uncommitted backend changes add organization-scoped repository queries
and ownership checks for employee/admin, department, report, and communication
flows. These must be treated as compatibility requirements, not as proof of
database RLS:

- Relevant current code filters `profiles`, `roles`, `departments`,
  `applications`, `payments`, `tasks`, `audit_logs`, and `messages` by
  `organization_id`; communication code also verifies linked application and
  customer ownership. Tenant-isolation tests mock PostgREST behavior and do
  not prove live RLS or grants.
- Application and customer frontend reads/writes now use existing authenticated
  backend APIs instead of direct anon Supabase queries. Remaining frontend
  direct Supabase access is in `src/services/countryService.js` and
  `src/services/countries.service.js` (country reads), and
  `src/services/formService.js` (`form_configs` reads). The HR frontend also
  uses `services/hr/shared/repository/hrRepositoryUtils.js` for direct
  Supabase reads/inserts/updates on HR tables, roles, and permissions; its
  repositories fall back to seeded in-memory records when queries return
  `null`. That path lacks verified tenant authorization and can mask database
  failures. HR direct access must be resolved before staging. Application/
  customer operations are tenant-sensitive and now require API-side
  authorization. Country, form, and HR direct Supabase policies are not proven
  safe; read-only status does not establish access control.
- Backend repositories use the service-role Supabase client, which bypasses
  RLS. Every mounted tenant operation therefore still depends on server-side
  authentication, permission checks, trusted organization context, explicit
  tenant filters, and parent ownership checks.
- Derive the organization from the authenticated profile on trusted server
  paths. Reject client-supplied `organization_id`; verify every linked parent
  belongs to the same organization. Do not trust JWT metadata or a caller's
  proposed tenant.
- Default to no `anon` access. Grant authenticated direct reads/writes only
  for explicitly verified frontend paths. Backend service-role calls bypass
  RLS and must retain server-side authentication, role/permission checks, and
  tenant predicates.
- For each tenant table, RLS `USING` and `WITH CHECK` must enforce the
  authenticated profile's tenant and parent ownership. Role assignment,
  permissions, account state, audit data, and sensitive HR/financial data
  must not be writable by a user through self-profile policies.
- Keep Storage private. Do not create public policies. Upload, read, update,
  and delete must be denied unless the authenticated actor is authorized for
  the metadata row and its verified application/customer parent. The exact
  path currently follows `applications/{applicationId}/...`; signed URLs use
  300-second expiry. This is repository behavior only and does not prove a
  private bucket or safe Storage policy exists in Staging. Cross-tenant file
  access is covered by local mocked tests; live Storage policy tests remain
  required.
- Do not put RLS on, recreate, or alter Supabase-managed schemas beyond
  reviewed policies specifically required for `storage.objects`.

## Unresolved blockers before executable SQL

1. **Auth/profile/users:** Keep login keyed by the Supabase Auth UUID and
   `/api/users` profile-backed. Do not store application passwords in
   `public`. Review historical/non-mounted `public.users` consumers before
   omitting that legacy table.
2. **Organization bootstrap/RBAC:** Super Admin organization provisioning
   and tenant Admin employee invitations are approved in principle, but the
   trusted platform Super Admin identity and first tenant Admin bootstrap
   remain undefined. Preserve one organization context, one `user_roles`
   assignment, role-derived permissions, approved aliases, no platform-wide
   role bypass, and no default tenant/account. Reconcile historical role
   seeds; direct employee grants remain excluded from authorization.
3. **Leads:** `public.leads` is the only evidenced lead table; backend
   `new_applications` persistence is unsupported. Explicit prospect
   conversion is approved, but CRM field/owner mapping, numeric API ID versus
   UUID table ID, duplicate behavior, conversion idempotency, and tenant
   column remain unresolved.
4. **Customers/applications:** Customer business records remain separate
   from Auth profiles; every application must have a customer and
   organization. Confirm historical `applications.profile_id` and `user_id`
   consumers and delete behavior (`customer_id` was nullable with
   `ON DELETE SET NULL`). Direct frontend application/customer access was
   moved to authenticated APIs; validate the current implementation.
5. **Catalog/forms:** Select canonical country/visa/requirements tables and ID
   types, then settle authenticated access for direct frontend reads. Retain
   `form_configs`; no `form_schemas` or `form_responses` until proven by a
   contract.
6. **Pricing/finance:** Payments must link to invoices through a required
   UUID `invoice_id`; retain application reporting through the verified
   invoice relationship. Do not use `invoice_number` as an FK or automatically
   link legacy payments. Backend UUID invoice DDL is recommended over the
   frontend TEXT variant. Still obtain authoritative import/quotation/item
   schemas and resolve tax field names, status transitions, customer-only
   invoice reporting, refund handling, and transaction boundaries. Runtime
   validation cannot supply missing schema contracts.
7. **Events/audit:** Align all audit readers and historical table definitions,
   including tenant ownership, append-only expectations, redaction, and the
   unsupported `application_timeline` consumer.
8. **Documents/Storage:** Confirm metadata columns/FKs, private bucket
   settings, path policy, signed URL workflow, and row-to-object checks.
   Runtime upload cleanup and mocked cross-tenant tests do not establish live
   Storage security.
9. **HR/communications/operations:** HR must use authenticated backend APIs,
   with no silent mock fallback; secure invitation/activation replaces
   temporary passwords. The frontend `/v1/hr/*` routes are not mounted by
   the inspected backend entrypoint. Resolve the supported HR resource/API
   contract, invite activation/recovery, `messages` FKs, `workflow_steps`,
   notification recipients, employee fields, and remaining direct frontend
   Supabase access before enabling HR database access.
10. **Permissions/API paths:** Verify every mounted route's permission names
    and direct frontend access. Runtime authorization follows profile →
    `user_roles` → organization-scoped role → `role_permissions`; direct
    employee grants are excluded. Verify RLS/grants and explicit platform-wide
    authorization only if later approved. No broad authenticated table grants.
11. **Migration tooling:** Confirm the authoritative migration ledger and the
    intended isolated bootstrap workflow. The reported absence of a standard
    `supabase_migrations.schema_migrations` table does not establish that the
    Supabase CLI ledger has no applied versions.
12. **Validation:** Run a local PostgreSQL parser/disposable database and
    positive/negative RLS and Storage tests only after executable DDL exists.
    No remote query is authorized by this task.

## Validation boundary and rollback

The SQL stage files are comment-only and contain no DDL, DML, grants, policies,
or rollback statements. Static review can verify their names/order and
non-executable status; it cannot certify PostgreSQL syntax or data-plane
authorization. There is no rollback SQL because there is no executable
migration.

Before any later staging apply: close the blockers, reconcile the official
ledger, review exact migration hashes and target identity, obtain explicit
approval for the exact staging changes, confirm a recoverable staging backup,
and run schema, RBAC, cross-tenant, direct-client, and Storage negative tests.
Production deployment is out of scope and not safe to infer from this review.
