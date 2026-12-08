# Leads Data Model Reconciliation

**Branch:** `codex/staging-schema-reconciliation`  
**Decision status:** Domain model recommended; production persistence/API cutover remains blocked on ownership, RBAC, and field-contract evidence.  
**Scope:** Repository evidence plus a partial production metadata snapshot supplied by the user. No Supabase connection or SQL execution was performed in this review; the supplied production snapshot was not independently queried. No migration or schema change was created.

## Executive decision

Keep the domain distinction **prospect → customer → visa application**: prospects are not applications, converted/registered clients are customers, and visa cases belong in applications. That domain model remains supported by the frontend vocabulary and migration evidence, but it does not establish which physical production table is canonical.

The user-supplied production snapshot reports that `public.leads` does **not** exist, while `public.new_applications` does exist and has `customer_name`, `converted_to_customer`, and `created_at`. Therefore the frontend's direct `.from("leads")` writes are not supported by the reported production schema and should not be treated as a working production path. The active backend and NEXUS use `new_applications`; its existing production rows and table should be preserved. It can remain the **non-destructively retained interim prospect-record candidate**, but the three reported columns do not prove its complete schema, ownership, or conversion semantics.

Do not create/rename/drop either table, copy records, or switch writes yet. A backend Leads API is the right architecture, but a safe production implementation still requires the complete `new_applications` contract, trusted ownership and tenant isolation, verified write permissions, and validation/conversion rules. Production evidence must not be inferred to describe staging.

## Evidence classification

| Evidence class | Findings | Limits |
|---|---|---|
| **Production metadata supplied by user** | `profiles`, `customers`, `applications`, and `new_applications` exist; `leads`, `organizations`, and `organization_members` do not. `profiles.id → auth.users.id`, `user_roles.user_id → profiles.id`, and `user_roles.role_id → roles.id` are reported FK relationships. `applications` has nullable `user_id uuid`, `created_by uuid`, `organization_id text`, and `customer_id uuid`. The supplied customer ownership-column result includes `created_at` and no owner field. `new_applications` includes `customer_name`, `converted_to_customer`, and `created_at`. | Supplied evidence is treated as the user's production snapshot; this session did not connect or independently verify it. It is partial: it does not establish all column types/nullability/defaults, FKs for application ownership, indexes, policies, grants, or data values. A field not returned by the ownership query is not proof of absence unless the query was exhaustive. |
| **Repository/source evidence** | CRM directly reads/writes `leads`; active backend Lead repository and NEXUS use `new_applications`; legacy `LeadService` also reads `new_applications`. `/api/leads` is mounted, with auth and a role allowlist; NEXUS read methods use `leads:view`. | Source behavior does not prove a deployed database contract, deployed permission assignment, or safe tenant scope. |
| **Migration evidence** | Backend migration `20260310_auth_and_erp_repair.sql` defines a `leads` table with `full_name`, contact/source/status/notes, nullable `customer_id`, nullable `owner_id`, and timestamps. Its `owner_id` FK targets legacy `users`; `customer_id` references `customers`. No reviewed migration creates `new_applications`. | This migration-defined `leads` schema is not present in the supplied production table inventory. Migration history does not prove production applied it or that its FKs match production. |
| **Unresolved** | Ownership/tenant source for `new_applications` and `customers`; whether application UUID fields reference profiles/auth identities; effective RLS/grants; write permission identifiers and role assignments; full `new_applications` schema and meaning of `converted_to_customer`; supported CRM field/status and conversion semantics. | No code may assume values or relationships not established by a trusted source. |

## Evidence and answers

### 1. Business meaning of `leads` vs `new_applications`

- `20260310_auth_and_erp_repair.sql` creates `public.leads` with `full_name`, contact fields, `source`, `status`, `notes`, nullable `customer_id`, and nullable `owner_id`. Its `customer_id` FK references `customers`; its `owner_id` FK references the legacy `users` table. This is the strongest database evidence that `leads` represents prospects.
- The frontend `CRM.jsx` calls the records “prospects” and offers “Convert Lead to Application.” The frontend service reads/writes `public.leads`.
- Current backend Lead modules and the legacy `LeadService` use `public.new_applications` for list/get/create/update/delete code paths. That establishes **runtime use as a Leads source**, not its intended business meaning. No migration creates its schema.
- The user-supplied production snapshot reports `new_applications` exists and has `customer_name`, `converted_to_customer`, and `created_at`; it reports `leads` does not exist. This supports retaining `new_applications` as an existing prospect-record candidate rather than destructively replacing it, but does not prove what the conversion field means or whether the table is exclusively a lead store.
- No other active backend application repository was found using `new_applications` as its application store. The table name alone does not establish that it is an Applications table. Its full schema, ownership, and exact business meaning remain unverified.

**Conclusion:** backend code/NEXUS treat `new_applications` as a lead source; frontend code targets `leads`; migration history defines `leads`; the supplied production snapshot reports the reverse physical availability (`new_applications` present, `leads` absent). These are environment-specific facts, not interchangeable schemas. Preserve production `new_applications` without destructive changes while its contract is reconciled. Do not write to the absent production `leads` table or infer that `new_applications` is also an Applications table.

### 2. Conversion is not implemented

The CRM convert handler currently calls `updateLead` with `status: "Converted"`, a destination country, and a visa type. It does not create or link a `customers` row, does not create an `applications` row, and does not persist a conversion event. The UI then displays “converted into a draft application,” which does not match the operation performed. Production's reported `new_applications.converted_to_customer` column is not enough to establish the type, allowed values, customer link, idempotency, or whether the backend updates it.

The database migration evidence does support these individual relationships:

- `leads.customer_id` → `customers.id` (nullable, `ON DELETE SET NULL` in `20260310_auth_and_erp_repair.sql`).
- `applications.customer_id` → `customers.id` (FK behavior differs between migration versions).

No reviewed migration defines `leads.application_id` or `applications.lead_id`. There is therefore no direct, durable lead-to-specific-application relation in the current evidence.

## Field-by-field contract comparison

| Domain field | Frontend CRM / service | Backend Leads implementation | SQL migration evidence | Reconciliation |
|---|---|---|---|---|
| Record ID | Reads `id` or `lead_id`; fixtures also contain non-UUID `LEAD-*` IDs | Repositories query `id`; route params have no UUID validator | `leads.id` is UUID primary key; `new_applications` has no CREATE TABLE evidence | Persisted ID must be UUID; fixture IDs are not DB evidence. Confirm consumers do not rely on non-UUID IDs. |
| Name | UI uses `leadName`; normalizer accepts `lead_name` | Create requires `full_name`; list search uses `customer_name` | `leads.full_name text NOT NULL`; no `lead_name` or `customer_name` on that table in its migration | UI `leadName` should map to API `full_name`/DTO `leadName`; backend search/create contracts currently disagree. |
| Email | UI requires email; normalizer reads `email` | Trims/lowercases if present; not required by backend | `leads.email text` nullable | Requiredness differs. Do not add a DB constraint until product confirms whether email-less prospects are valid. |
| Phone | UI requires phone; normalizer reads `phone` | Trims if present; not required by backend | `leads.phone text` nullable | Same requiredness mismatch as email. |
| Interested country | UI `interestedCountry`; country picker stores display value; normalizer accepts `interested_country` | Lead search uses `destination_country`; service does not map the incoming camel-case field | `leads` DDL has no country field; other code uses country names and UUID `country_id` on applications | Need canonical country reference/value decision. Do not invent a `leads.country_id` FK or persist display text as an FK. |
| Visa type | UI `visaType`; direct service changes it to `visa_type` | No lead-specific allowlist/normalization to a persisted field | `leads` DDL has no visa field; `applications` has `visa_type_id` and legacy `visa_type` variants | Lead interest field and application catalog FK are different concepts; resolve catalog ID mapping. |
| Lead source | UI `leadSource`; form choices include Website, Referral, Walk-in, Instagram, Expo; fixtures add LinkedIn/Corporate Desk | Lead service does not map this field | `leads.source text` | Safe candidate mapping is `leadSource` ↔ `source`, but permitted values/validation are not settled. |
| Status | UI uses `New`, `Qualified`, `Proposal Sent`, `Consultation Scheduled`, `Converted`, `Follow-up`; defaults `New` | Backend accepts arbitrary status query/update values; no status validator | `leads.status text NOT NULL DEFAULT 'new'`, with no CHECK constraint | Case and lifecycle vocabulary differ. Product must approve allowed transitions and canonical values. |
| Assigned agent / owner | UI accepts and displays a free-text agent name (`assignedAgent`) | No explicit assignment mapping or validation in Lead service | `leads.owner_id uuid` references legacy `users(id)`; no `assignedAgent` field | Free-text name cannot safely map to an owner FK. Confirm whether canonical identity is `profiles.id`, legacy `users.id`, or another existing employee key. |
| Consultation date | UI sends `consultationDate`; create handler hard-codes `2026-03-23`; schedule handler updates date | No date mapping or validation in Lead service | `leads` DDL has no consultation date | Decide whether consultation scheduling belongs on the lead or a separate activity/event model; remove hard-coded date only in a separately reviewed UI change. |
| Notes | Schedule modal collects a note but does not send it | Sanitizer passes unknown fields through; no lead-specific note handling | `leads.notes text` | Column exists historically, but current scheduling note is lost. Decide whether it is lead notes or a consultation event. |
| `customer_id` | No frontend conversion write | No backend Lead code uses this link | Nullable FK `leads.customer_id` → `customers.id` in `20260310` | Strong evidence for retaining converted lead history and linking a customer. No conversion code uses it today. |
| `organization_id` | Direct lead create/update does not derive or send trusted tenant context | Module service adds tenant from authenticated context and filters by organization | `leads` migration does not define `organization_id`; tenant repair migration handles `new_applications`, not `leads` | Critical security/schema mismatch. A `leads` table cannot satisfy module tenant queries without an approved schema + ownership design. |
| Timestamps | UI sorts by consultation date | Generic repository defaults to `created_at` | `leads.created_at` and `updated_at` are `timestamptz` | Supported for creation/update ordering; no conversion history is represented by these columns. |

### Frontend callers

- `Pages/CRM.jsx` calls `fetchLeads` from `services/api.js` for reads and `createLead`/`updateLead` from `services/leads.service.js` for writes.
- `services/leads.service.js` writes directly to Supabase table `leads`, bypassing the backend lead route and its role/tenant checks. It only converts `visaType` to `visa_type`; other camel-case fields are passed through as database columns.
- `services/api.js` calls `/api/leads`. The backend list controller returns `sendSuccess` around `{items, pagination}`. Its frontend `extractCollection` accepts a raw array or `payload.data` if that is an array, but does not accept `payload.data.items`; the CRM can therefore render an empty list for the current paginated response. Its catch path also returns `[]`, masking API failures as “no leads.”
- The Loveable CRM leads, pipeline, and dashboard routes also call the API `fetchLeads`; no other frontend write caller was found.
- `src/data/leads.js` is mock/sample data, not persistence evidence.

### Production availability and ownership evidence

The following is a **user-supplied production snapshot**, not a live check performed in this task:

| Reported production fact | Safe interpretation |
|---|---|
| `profiles`, `customers`, `applications`, and `new_applications` exist; `leads`, `organizations`, and `organization_members` do not | Production CRM writes to `.from("leads")` cannot succeed against the reported schema. Do not repair this by creating a `leads` table from the migration definition without first reconciling its ownership/RLS contract. The absence of `organizations` also means local organization-based tenant helpers cannot be assumed to match production. |
| `profiles.id → auth.users.id`; `user_roles.user_id → profiles.id`; `user_roles.role_id → roles.id` | These relations establish the reported Auth/profile/role identity chain. They do **not** establish any relation from a profile to `new_applications`, a customer, or the nullable `applications.user_id`/`created_by` values. They also do not establish organization membership. |
| `applications.user_id uuid`, `created_by uuid`, `organization_id text`, and `customer_id uuid` are nullable | The names/types alone do not prove FK targets or trusted ownership semantics. `organization_id` is text and nullable, and no production `organizations` table is reported. Do not filter or authorize by these columns until their actual constraints and values are verified. |
| `customers` has `created_at` in the supplied ownership-column results; no owner field was returned | Treat customer ownership as unresolved. Because the supplied result is described as an ownership-column query, absence from its output is not proof that the full customer table has no owner column unless the query was exhaustive. |
| `new_applications` has `customer_name`, `converted_to_customer`, and `created_at` | These columns make a prospect-record role plausible alongside backend usage, but the result does not give types, nullability, constraints, FKs, ownership, or data semantics. Preserve the table and values; do not map the conversion field to a customer ID or boolean status without evidence. |

**Explicit production blocker:** the reported absence of `public.leads` means the frontend's direct Leads CRUD is not supported in production. The fact that the frontend code contains `.from("leads")` is source evidence only, not evidence that the remote table exists.

### Backend routes, auth, tenant and NEXUS

- `server.js` mounts the module router at `/api/leads`. That router applies `authenticateUser` and a role allowlist (`Super Admin`, `Admin`, `Visa Officer`) for all CRUD methods; it does not apply endpoint-specific named permissions or a lead body validator.
- The module service requires `full_name` on create, trims `full_name/email/phone`, then passes other fields through. It uses `applyTenantToPayload`, scopes repository reads/writes by `organization_id`, and checks tenant ownership on get/update/delete.
- The repository table is `new_applications`; its list search asks for `customer_name`, `email`, `phone`, `passport_number`, `destination_country`. No matching table definition is in the reviewed backend migrations.
- `applyTenantToPayload` derives normal-user organization from authenticated context, but permits tenant override for the admin-bypass roles. Do not treat caller-supplied tenant ID as trusted for lead writes; the Lead route/service needs a dedicated reviewed policy before cutover.
- Legacy `src/routes/leadRoutes.js` and `src/services/leadService.js` also query `new_applications` without tenant scoping, but `server.js` does not mount that legacy router. Keep it unmounted; if it is ever mounted, it needs authentication and tenant enforcement first.
- NEXUS `/lead.get` and `/lead.list` call the same module lead service and enforce internal service authentication, user JWT, and `leads:view`. They therefore inherit the unresolved `new_applications` table and tenant contract.

## Migration evidence and incompatibilities

| Migration | Relevant evidence |
|---|---|
| `20260310_auth_and_erp_repair.sql` | Creates `leads` with `full_name`, `email`, `phone`, `source`, `status`, `notes`, `customer_id`, `owner_id`, timestamps; `customer_id` FK to `customers`; `owner_id` FK to legacy `users`. It also creates customers/applications using the legacy `users` identity model. |
| `20260311_visa_matrix_erp_core.sql` | Re-defines customers/applications and explicitly disables RLS and grants broad access. It does not establish a `new_applications` table. |
| `20260522_enterprise_auth_system.sql` and later auth migrations | Establish Supabase Auth `profiles`/organizations/RBAC contracts that differ from `leads.owner_id -> users.id`. |
| `20260609_reconcile_customers_schema.sql` | Adds customer fields/constraints and changes customer user relation to `profiles`; does not reconcile the lead owner relation or create `new_applications`. |
| `20261123_tenant_ownership_and_rls_repair.sql` | Adds organization ownership conditionally to customers, applications, `new_applications`, documents, finance/operations objects; its target list omits `leads`. It derives `new_applications` ownership through `customer_id` only if that column exists. |
| Frontend migrations | Contain organization/application policy and schema variants, but no reviewed CREATE TABLE definition for `leads` or `new_applications`; do not merge them into backend history. |

The exact set of SQL table references was searched in both migration directories. `public.leads` is created only by `20260310_auth_and_erp_repair.sql`. No reviewed migration creates `public.new_applications`.

### Can `new_applications` remain the prospect record?

**Yes, as a non-destructive interim production candidate; not yet as a fully verified canonical schema.** The supplied snapshot says the table exists and names `customer_name`, `converted_to_customer`, and `created_at`; active backend and NEXUS code already target it for Leads operations. Retaining it avoids a production write to an absent `leads` table and requires no rename, drop, copy, or migration.

That conclusion is intentionally limited. The snapshot does not establish all columns, the type/meaning of `converted_to_customer`, owner/tenant relationships, RLS/grants, or whether the table also represents pre-applications. Until these are supplied, keep existing records untouched and do not route new application writes to it. Do not create a second unsynchronized `leads` store.

## Recommended relationship model

### Existing migration relationships (solid edges are explicitly declared)

```mermaid
flowchart LR
  users["public.users (legacy identity)"]
  leads["public.leads (migration-defined prospect)"]
  customers["public.customers"]
  applications["public.applications (visa case)"]
  newapps["public.new_applications (backend lead target; no migration DDL)"]

  users -->|"leads.owner_id FK"| leads
  leads -->|"leads.customer_id FK, nullable"| customers
  customers -->|"applications.customer_id FK; delete rule differs by migration"| applications
  newapps -.->|"backend names this table as Leads; schema/relationship unknown"| leads
```

The dotted line is explanatory only: it is **not** a database relationship. The `new_applications` table has no verified DDL, so no FK or equivalence is asserted.

### Recommended domain direction (not current implementation)

```mermaid
flowchart LR
  prospect["Lead / prospective customer"]
  customer["Customer / converted or registered client"]
  case["Application / visa case"]
  profile["Authenticated profile"]
  tenant["Organization"]

  prospect -->|"preserve lead; set customer_id after verified conversion"| customer
  customer -->|"customer_id"| case
  profile -->|"trusted membership"| tenant
  tenant -.->|"required tenant ownership; not present on migration-defined leads"| prospect
  tenant -.->|"verified organization ownership"| customer
  tenant -.->|"verified organization ownership"| case
```

The tenant edges show required security semantics, not currently proven foreign keys. Do not add these columns/constraints without approving the canonical tenant model.

## Proposed canonical Leads API contract

Retain the existing `/api/leads` route family for compatibility; do not mount or delete legacy duplicate routes as part of this proposal. The existing mounted route is **not yet a safe canonical implementation**: its repository targets `new_applications`, but its tenant predicates/columns are not verified. For the reported production environment, keep `new_applications` as the non-destructively retained physical prospect-record candidate; do not create or target the absent `leads` table there. The routes below describe a future API only, gated on schema and security evidence:

| Method/path | Purpose | Proposed response/body |
|---|---|---|
| `GET /api/leads` | Tenant/owner-scoped list | Existing `sendSuccess` envelope with `{ items: LeadDto[], pagination }`; frontend adapter must unwrap `data.items` and surface errors. Do not query until a verified owner predicate exists. |
| `GET /api/leads/:id` | Tenant/owner-scoped detail | `sendSuccess` with one `LeadDto`; enforce the same owner check as list. |
| `POST /api/leads` | Create prospective customer | Only accept fields whose production column/type/meaning and authorization are verified. The current CRM requires unsupported fields, so do not enable writes or silently drop them. Derive owner server-side only after the actual relation is established. |
| `PUT /api/leads/:id` | Update a lead | Allowlisted fields only after verification; owner and tenant fields are never client-controlled. The current write permission and ownership contract are unresolved. |
| `DELETE /api/leads/:id` | Existing compatibility surface | Keep unavailable until delete permission, retention rules, and behavior for converted/history-bearing records are approved. Do not hard-delete or cascade by assumption. |
| Conversion operation | Not currently implemented | Do not treat `converted_to_customer` or `status = "Converted"` as proof of completed conversion. A separately approved operation must identify/link or create a customer, define application creation/linkage, be owner-checked, transactional/idempotent, and auditable. |

### Proposed `LeadDto` wire shape

Keep the current CRM presentation fields during compatibility (`id`, `leadName`, `email`, `phone`, `interestedCountry`, `leadSource`, `status`, `assignedAgent`, `visaType`, `consultationDate`) and expose `customerId` once a real conversion link exists. The backend must not fabricate a current consultation date, default source, owner name, or country/visa label when storage does not contain one.

The migration-defined `leads` candidate supports `leadName`↔`full_name` and `leadSource`↔`source`, but that table is reported absent in production. The production snapshot establishes a `new_applications.customer_name` column name, making `leadName`↔`customer_name` a **candidate** mapping only; its type, constraints, and semantic compatibility still need the complete schema. Do not choose between these physical mappings in code before verifying the target schema. Do not persist or silently discard `interestedCountry`, `visaType`, `assignedAgent`, `consultationDate`, or schedule notes until their production storage and validation representation is verified. The frontend's country/visa labels and free-text agent name are not proven FK values.

For authorization, retain authenticated user checks and apply a verified owner/tenant check before each query; an organization check cannot be assumed because production reports no `organizations` table. Repository source seeds only `leads:view` in a draft migration, while effective production assignments are unknown. Create/update/delete permission names and assignments must be verified from the actual RBAC catalog rather than invented here.

## Local-only safe Leads API proposal

This proposal preserves the existing Express/Supabase architecture and URL family. It is not a permission to alter the database or a claim that the current API is safe:

1. **Keep the mounted `/api/leads` route family** in `src/modules/leads/lead.routes.js`; it is the compatibility surface used by the CRM. Keep the legacy `src/routes/leadRoutes.js` unmounted. NEXUS should continue to delegate to the same module service rather than introducing another persistence path.
2. **Use `new_applications` as the production repository target only after its complete schema and owner contract are verified.** Its existence and three reported column names are not enough to safely execute even reads. Do not target production `leads`, which is reported absent. No data copy, dual write, rename, or schema migration is part of this proposal.
3. **Authenticate every route** through existing `authenticateUser`. For reads, enforce the verified/effective `leads:view` permission rather than the current broad role allowlist. The repository seed is draft evidence only; confirm deployed permission assignments before enabling the endpoint.
4. **Keep create/update/delete disabled** until existing write permission identifiers and role assignments are verified. Do not invent permission names. Do not use a generic administrator bypass.
5. **Resolve a trusted row owner before repository access.** The production snapshot establishes `profiles.id → auth.users.id` and `user_roles` role relations, but no `new_applications` owner field/relationship and no organization tables. Therefore derive no owner from the request body/JWT metadata and do not use `applications.organization_id` or `created_by` as a substitute without verified FK/data semantics. The service-role client bypasses RLS, so server authorization and tenant filtering must both be explicit.
6. **Add strict request schemas from the verified column contract.** Validate ID format only after the actual PK type is known; reject unknown and client-controlled ownership fields. Do not normalize conversion flags, status values, source values, dates, country/visa labels, or assignment identifiers without approved constraints. Unsupported CRM fields must return explicit validation errors and be shown to the user; never silently strip them.
7. **Only after the backend contract is safe, move `services/leads.service.js` from direct Supabase table operations to authenticated `apiClient` calls.** Normalize the server DTO at one boundary, unwrap the existing paginated `{ data: { items, pagination } }` response, and surface request failures instead of treating them as an empty list. Preserve the current CRM form until its required fields have verified storage.
8. **Treat conversion as a separate domain operation.** Do not update `converted_to_customer` or mark a lead converted until its type/semantics, customer identity match, link field/FK, application creation/link, transactional/idempotent behavior, permission, and audit behavior are established. Preserve prospect history after conversion.

### Prioritized implementation checklist and test plan

| Priority | Prerequisite/implementation | Focused acceptance tests |
|---|---|---|
| P0 — Evidence gate | Obtain complete authoritative production schema evidence for `new_applications`, `customers`, `applications`, and all owner/FK/constraint definitions; RLS, grants, policies, and effective role-permission assignments. Decide tenant model without assuming organizations exist. | Static contract check compares repository allowlists with the approved schema fixture; deny operation when owner or permission context is missing. No production data is needed in tests. |
| P1 — API read contract | Confirm endpoint DTO and supported stored fields; retain `/api/leads` and shared module service; apply auth, `leads:view`, and verified owner filter before list/get. | List pagination/search returns only owned records; detail rejects cross-owner IDs; missing profile/owner and missing permission fail closed; repository is not called after failed authorization. |
| P2 — API write contract | Verify write permission identifiers and each writable field; add strict body/param validation; derive owner from trusted server context; block unsupported/forged `owner_id`, `user_id`, and `organization_id`. | Valid create/update succeeds for authorized owner; invalid name/email/phone/date/ID/status is rejected per approved schema; forged ownership rejected; unauthorized write rejected; cross-owner update/delete denied. |
| P3 — Frontend adapter | Route CRM list/create/update through authenticated `apiClient`; map only confirmed DTO fields; retain visible values and show unsupported-field errors; remove direct `.from("leads")` calls after API path is proven. | Frontend service tests assert HTTP methods/paths, bearer auth forwarding, DTO mapping, paginated response parsing, surfaced API errors, and no direct Supabase CRUD. Component test verifies failed saves preserve form input and show an error. |
| P4 — Conversion | Approve customer matching/linkage, application association, transaction/idempotency and audit contract before implementation. | Retry is idempotent; duplicate customer selection is deterministic/confirmed; failed application creation leaves lead/customer state consistent; conversion never deletes the prospect; cross-tenant conversion is denied. |

No P1–P4 behavior should be enabled until its preceding evidence gates pass. Existing backend/frontend tests can verify unrelated current controls but cannot substitute for these Leads-specific acceptance tests.

## Existing-record conversion and migration/backfill strategy

No safe backfill SQL can be specified from current evidence:

1. `new_applications` has no reviewed CREATE TABLE definition. The supplied production snapshot reports `customer_name`, `converted_to_customer`, and `created_at`, but does not establish its full column set, ID type, ownership, status vocabulary, constraints, or existing rows.
2. The user's statement that staging has zero public application tables has not been independently verified (no database connection is permitted); it says nothing about other environments or non-public objects.
3. Migration history supports `leads.customer_id`, but the active code never sets it; application creation and lead conversion are not transactional.
4. `owner_id` points to legacy `users`, while current auth and tenant context use `profiles`. No safe owner backfill can be derived.

### Safe future sequence after evidence is supplied

1. Obtain owner-approved, read-only schema/row-count evidence for each existing source environment; export a protected backup. Do not run this task's selected `STAGING_VALIDATION.sql` or any other SQL as part of this review.
2. If staging is verified empty, there are no staging lead rows to backfill. Author the new canonical `leads` schema only after field, owner, and tenant policy decisions are approved.
3. For any non-empty environment, inventory exact `new_applications` columns and values. Do not rename/drop the source table or edit historical migrations.
4. Map only fields confirmed by both source DDL and destination DDL. Preserve source identifiers/status/timestamps where types and semantics match. Quarantine or leave unmapped any owner, country, visa, assignment, or tenant value that cannot be verified; do not guess or silently discard it.
5. Keep the legacy API contract available through an explicit adapter during cutover. Compare source/destination row counts, field-level samples under approved privacy handling, duplicate identities, ownership, and lead/customer links before switching reads/writes.
6. Preserve each lead row after conversion and set `customer_id` to the linked customer only after identity/duplicate resolution. Create an application through the existing application contract only after required catalog IDs and the conversion transaction/idempotency behavior are approved.
7. Retire a legacy table or route only after all frontend, backend, and NEXUS callers are proven migrated and rollback is approved.

This is a conditional strategy, not an executable migration or backfill plan. No data should be copied or transformed yet.

## Unresolved decisions

1. Is `new_applications` a legacy lead intake table, an obsolete duplicate, or a separately supported pre-application entity? Provide its authoritative DDL and owning API.
2. Which lead fields are required for persistence? In particular: country and visa type as labels or catalog UUIDs, consultation date/event model, assignment as `profiles.id` or legacy `users.id`, and whether email/phone may be absent.
3. What is the approved set of statuses and transitions? Current UI, sample fixtures, and SQL defaults differ in casing and values.
4. Is conversion intended to create a customer only, a customer plus draft application, or link an existing customer? How are duplicates and retries handled?
5. How is the specific application created by a lead conversion durably related to that lead? Existing SQL only supports lead→customer and customer→applications, which permits multiple leads per customer and multiple applications per customer.
6. Which permission names authorize create, assign, convert, edit, and delete? Current routes use role allowlists; NEXUS has `leads:view`; the frontend “Add Lead” button checks `invoicing:create`.
7. Will all lead writes move through the authorized backend, or is a reviewed permission-aware direct-Supabase RLS path required? Current frontend direct writes bypass backend tenant/permission checks.
8. What response envelope do existing consumers rely on? Current backend returns paginated `data.items`, while the frontend collection parser does not unwrap this shape and hides API failures as an empty list.

## Tests and verification

- No new behavior test was added because the proposed persistence and conversion contract is not approved; a test would otherwise lock in the incompatible `leads` vs `new_applications` behavior.
- Existing backend tests cover fail-closed JWT/profile access, tenant ownership including cross-organization denial and client ownership forgery, NEXUS named-permission gates, and document tenant scoping. They do not prove a Leads table/API/conversion contract.
- `tools/migration-static-check.js` reports `new_applications` as a backend reference without a migration CREATE TABLE definition. The broader migration review still reports the pre-existing version/RLS/schema findings.
- No Supabase connection, SQL execution, migration, staging change, or production change occurred.

## Leads API integration implementation gate

The requested CRM → backend → `public.leads` cutover was inspected and stopped before changing application code because the current evidence does not support a safe persistence path:

- The mounted `GET/POST/GET by id/PUT/DELETE /api/leads` route family in `src/modules/leads/lead.routes.js` delegates to a repository targeting `public.new_applications`, for which no reviewed migration defines a table.
- The only reviewed `public.leads` definition contains `full_name`, `email`, `phone`, `source`, `status`, `notes`, nullable `customer_id`, nullable `owner_id`, and timestamps. It has no `organization_id`, country, visa type, assigned-agent label, or consultation-date field.
- `owner_id` references legacy `public.users(id)`. Current authentication derives `req.user.userId` from a JWT and loads its organization from `profiles`; no verified mapping proves this value is a valid legacy `users.id`. The backend's shared Supabase client uses the service-role key, so its database calls bypass RLS. Filtering by a guessed identity or omitting the owner filter would be unsafe.
- The reviewed permission seed contains `leads:view`, but does not establish create/edit/delete Leads permissions. The mounted route uses a role allowlist; the CRM Add button checks `invoicing:create`. No permission identifiers were added or inferred.
- CRM requires country, visa type, and assigned agent on create, while those fields have no supported `leads` representation. Scheduling depends on a consultation date that is also absent. The status column is text without a verified set of values or transitions. Rejecting or dropping those values would not preserve the current CRM behavior.
- `new_applications` must remain unresolved until its authoritative schema and purpose are supplied. The separate legacy lead router remains unmounted; no duplicate route was deleted.

At the time of this initial gate, the frontend's direct Supabase `leads` service had not yet been replaced. The implementation update below supersedes that source-state description: the CRM now calls the authenticated backend Leads API, but the backend remains deliberately unavailable until the ownership and permission contracts are verified.

Focused Leads tests now cover input schemas, explicit read permission checks, NEXUS error propagation, safe DTO projection, and fail-closed read/write behavior. They are local synthetic tests and do not establish that deployed permissions, ownership, or tenant isolation are configured correctly.

### Independent RBAC and consumer inventory

The local source review confirms the following without relying on live database state:

- Backend migration `20261123_form_configs_and_nexus_permissions.sql` contains a seed for `leads:view` only. Conditional assignments mention Admin/Super Admin and Visa Officer roles, but the migration itself says it is a draft pending live-schema inspection; this does not prove effective permission assignments in any environment.
- No reviewed migration, permission configuration, or test establishes `leads:create`, `leads:edit`, or `leads:delete`. Do not add these identifiers or assignments. The mounted CRUD router currently applies `authenticateUser` plus a role allowlist, not the named-permission middleware used by other modules. The CRM Add button checks `invoicing:create`, which is not evidence of a Leads write permission.
- NEXUS `lead.get` and `lead.list` are guarded by `leads:view`, then call the same unresolved Leads service. This authorizes the operation by permission but does not establish a safe table or tenant boundary.
- Current backend consumers of `new_applications` are `src/modules/leads/lead.repository.js` (list/get/create/update/delete) and `src/services/leadService.js` (list/get). The legacy `src/routes/leadRoutes.js` exposes only list/get and is not mounted by `src/server.js`. Keep it unmounted; do not delete it based solely on being unmounted.
- Frontend reads call the `/api/leads` helper from `src/services/api.js` in `Pages/CRM.jsx` and the Loveable CRM leads, pipeline, and dashboard routes. `src/services/leads.service.js` still performs direct Supabase list/create/update operations on `leads`; create/update therefore bypass the backend route today. No direct database API cutover was made because the backend endpoint has no verified safe persistence/ownership contract.
- Existing backend authorization tests cover JWT/profile fail-closed behavior and NEXUS route permission gates, but no test verifies Leads endpoint permissions, Leads table access, or tenant isolation.

**Safe-work boundary:** the local RBAC and consumer inventory is complete enough to identify the missing decisions, but does not permit any Leads read or write cutover. `leads:view` alone does not solve ownership, and permission seeding in a draft migration does not establish deployed role grants.

## Local implementation update — 2026-11-26

This update records local code behavior after the initial reconciliation. It does not change the supplied production evidence or authorize any database operation.

- Frontend `leads.service.js` and all `fetchLeads` callers now use the shared authenticated `apiClient` and `/api/leads` route family. CRM no longer performs direct Supabase CRUD against `leads`; API failures are surfaced instead of converted to an empty list.
- The mounted backend route family is retained: `GET /api/leads`, `GET /api/leads/:id`, `POST /api/leads`, `PUT /api/leads/:id`, and `DELETE /api/leads/:id`. Read routes require authentication and the explicit `leads:view` permission. Their repository/service access fails closed with HTTP 503 because an owner/tenant predicate is not evidenced. Write routes validate the request and then fail closed with HTTP 503 because write permissions and owner semantics are not evidenced.
- NEXUS `lead.get` and `lead.list` retain service authentication, user JWT authentication, and `leads:view`; they call the same Leads service and preserve the fail-closed 503 response. The repository and legacy service no longer issue direct `new_applications` reads/writes.
- The current DTO/validator uses only reported `new_applications` fields: `customer_name`, `email`, `phone`, `destination_country`, `lead_source`, `agent_assigned`, `visa_type`, and `status`. `agent_assigned` remains free text and is never treated as an authenticated identity. `passport_number` is excluded from CRM DTOs. Unknown, owner, and tenant fields are rejected.
- `consultationDate`/consultation notes are not persisted or sent; CRM reports scheduling as unsupported. `status = "Converted"` is rejected, and the UI does not claim that a customer or application was created. Conversion remains blocked because no customer link/FK, deduplication rule, idempotency contract, or transaction is established.
- Synthetic tests verify route authentication rejection, explicit permission behavior (including no implicit Super Admin bypass), input rejection, sensitive-field projection, NEXUS 503 preservation, and that both tenant contexts remain blocked without repository access. This is not a successful cross-tenant authorization test against a real ownership model.

**Current outcome:** PARTIALLY IMPLEMENTED locally; operational Reads and Writes remain BLOCKED. The frontend/backend transport has been consolidated, but no Leads data is returned or mutated until authoritative ownership, effective permission, and complete field/constraint evidence is approved. No staging or production connection, SQL, migration, or schema operation occurred.
