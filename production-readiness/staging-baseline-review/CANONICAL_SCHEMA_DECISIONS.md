# Canonical Schema Decisions — Staging Baseline Review

**Status:** Review and decision proposal only. This review makes no schema or
runtime changes; no migration was changed. No Supabase connection or SQL
execution occurred.
**Scope:** Leads/customers/applications; communications; pricing/finance;
HR data access and fallback; trusted organization and employee onboarding.

This document uses repository migrations and runtime contracts as evidence,
not as proof of the live Staging catalog. The Staging snapshot supplied for
this work says `public` has no tables/views; the snapshot was not independently
verified. Production findings in other readiness documents must not be
transferred to Staging.

## Executive recommendation

Use one tenant-owned CRM/application graph, with Supabase Auth profiles as
staff identity, and do not authorize persistence against a table whose
contract is unsupported:

```text
auth.users.id ── profiles.id ── profiles.organization_id ── organizations.id
                                       │
                                       ├── customers.organization_id
                                       ├── leads.organization_id
                                       ├── applications.organization_id
                                       └── messages.organization_id

customers.id ── applications.customer_id
customers.id ── leads.customer_id (set only by explicit prospect conversion)
profiles.id ── leads.owner_id (recommended replacement for legacy users.id)
profiles.id ── messages.sender_id / messages.recipient_id
applications.id ── messages.application_id
customers.id ── messages.customer_id
applications.id ── payments.application_id (nullable reporting copy,
  validated against the linked invoice)
invoices.id ── payments.invoice_id (approved relationship; API mapping unresolved)
applications.id and/or customers.id ── quotations/invoices (same-tenant parents)
quotations.id ── quotation_items.quotation_id
invoices.id ── invoice_items.invoice_id
```

The diagram is the recommended target shape, not a claim that every edge is
present in current DDL. The user has approved explicit lead conversion,
separation of customers from Auth profiles, required application customer and
organization ownership, and payment-to-invoice linkage. The physical mapping
and related field/lifecycle contracts remain unresolved below.

## Latest user-approved decisions (2026-12-08)

- Leads remain prospects until an explicit conversion links them to a customer.
- Lead IDs are UUIDs; `assignedAgentId` is the UUID write value mapped to
  `owner_id`, while `assignedAgent` remains a display-name API field.
- Lead statuses are New, Qualified, Proposal Sent, Consultation Scheduled,
  Follow-up, Converted, and Lost. The documented transition graph is
  approved; Converted/Lost are terminal and Lost requires a reason.
- Normalize phone numbers to E.164 only with an explicitly selected phone
  country or verified calling code; preserve raw input and never infer it
  from the destination country.
- The lead UI uses an explicit phone-country selector for local-format input.
- Customer business records remain separate from Supabase Auth profiles; a
  customer-to-profile link is not tenant ownership.
- Every application must belong to a customer and an organization.
- A payment must link to an invoice while retaining its application-level
  reporting relationship.
- HR uses authenticated backend APIs; silent mock-data fallback is not
  permitted.
- Super Admin provisions organizations; authorized tenant Admins invite
  employees within their organization.
- Employee onboarding uses secure invitation/activation, not a
  `Math.random()` password.

### Additional approved implementation requirements

- Lead rows must preserve `agent_assigned`, `destination`, `visa_type`, and
  `status` API fields where compatible with the canonical storage model;
  `agent_assigned`/`assignedAgent` is projected from `owner_id` to the profile
  display name, not stored as a duplicate snapshot. Lead ownership is a
  profile UUID in the actor's organization; tenant Admins may assign only to
  employees in that organization when an existing authorization rule allows
  it.
- Lead duplicate checks use normalized email and phone within the
  organization, warn and prevent accidental duplicates, and never merge
  records automatically. Conversion is transactional/idempotent; a retry
  returns the existing customer. Preserve lead history and record conversion
  time, actor, and resulting customer.
- Payments require an authoritative `invoice_id` FK. `invoice_number` is a
  business identifier, not the relationship. Keep multiple invoices per
  application and multiple partial payments per invoice. Do not assign
  historical payments to invoices unless verified; unresolved records need
  manual reconciliation.
- Preserve the existing pricing source and its original values/source
  information. Use ISO currency codes and explicit tax fields; do not invent
  exchange rates, tax rates, or status transitions. Conflicting finance
  definitions must be documented with a canonical recommendation for review.
- HR production data must use authenticated backend APIs only. Implement or
  align endpoints for employees, departments, profiles, hierarchy, role
  assignments, and relevant reporting; return explicit errors rather than
  mock data. Keep employee authorization role-only.
- Platform Super Admin trust comes from an explicitly configured, verified
  Auth UUID/allowlist. Only that principal provisions organizations and
  authorizes the first tenant Admin; tenant Admins invite employees only in
  their own organization. Fail closed and audit provisioning.
- Employee invitations use Supabase Auth, only environment-configured HTTPS
  redirects, a configurable seven-day default expiry, revocation/retry, and
  idempotent processing. Pending employees receive no protected access or
  active role permissions until acceptance and profile activation are
  verified. Partial provisioning must be recoverable without orphaned active
  accounts.

These approvals settle direction and several lifecycle requirements, but
not every physical/API contract. The verified lead-ID/assignee contract,
status transition graph, phone normalization algorithm, missing finance
schemas, audit/provisioning-state persistence, and full HR endpoint mapping
still need evidence or a decision. No executable migration or dependent
runtime change is safe until those gates are resolved.

## Evidence and recommended target

### 1. Leads, customers, profiles, and applications

#### Confirmed repository evidence

- The reviewed [20260310 migration](../../visa-matrix-backend/backend/supabase/migrations/20260310_auth_and_erp_repair.sql)
  creates `leads.id uuid`, nullable `customer_id uuid`, nullable `owner_id
  uuid`, `full_name`, `email`, `phone`, `source`, `status`, `notes`, and
  timestamps. It links `customer_id` to `customers.id`, but links `owner_id`
  to legacy `users.id`.
- That migration creates `customers.id uuid`, `user_id uuid`, contact/name
  fields, `country_id uuid`, and status. The
  [20260609 customer migration](../../visa-matrix-backend/backend/supabase/migrations/20260609_reconcile_customers_schema.sql)
  later makes `customers.user_id` a nullable unique FK to `profiles.id`.
  The [20260908 ownership migration](../../visa-matrix-backend/backend/supabase/migrations/20260908_customer_organization_ownership.sql)
  backfills customer organization from that profile link. The purpose of
  `customers.user_id` (customer login vs. record owner) is not established by
  the current mounted customer API.
- The same 20260310 migration creates `applications.id uuid` and nullable
  `customer_id`, `user_id`, and `profile_id`. It links `customer_id` to
  `customers.id`, `user_id` to legacy `users.id`, and—incorrectly for its
  name—`profile_id` to `customers.id`. It also links `country_id` and
  `visa_type_id` to their catalogs.
- The current mounted
  [application routes](../../visa-matrix-backend/backend/src/modules/applications/application.routes.js)
  accept `customer_id`, `country_id`, `visa_type_id`, travel date, status, and
  notes. The
  [application service](../../visa-matrix-backend/backend/src/modules/applications/application.service.js)
  derives `organization_id` from authenticated context, verifies customer
  organization, and does not use `profile_id` or `user_id` as the owner.
  Application creation also generates a quotation and invoice.
- The mounted
  [customer routes](../../visa-matrix-backend/backend/src/modules/customers/customer.routes.js)
  accept customer name/contact/passport/nationality fields, not `user_id` or
  an organization ID. The
  [customer service](../../visa-matrix-backend/backend/src/modules/customers/customer.service.js)
  derives tenant ownership from the authenticated actor and rejects missing
  tenant context.
- The current mounted
  [lead repository](../../visa-matrix-backend/backend/src/modules/leads/lead.repository.js)
  and [lead service](../../visa-matrix-backend/backend/src/modules/leads/lead.service.js)
  deliberately fail closed. They do not currently persist to either
  `leads` or `new_applications`. The `/api/leads` route family is retained.
  The CRM DTO has prospect fields not represented by the historical `leads`
  DDL, including destination/visa labels and free-text `agent_assigned`.
- The existing
  [lead decision report](../LEADS_DATA_MODEL_DECISION.md) contains a partial
  Production snapshot that reports `new_applications` but not `leads`; this
  is not Staging evidence. Its earlier description of active
  `new_applications` persistence is superseded by the current fail-closed
  repository. No reviewed migration creates `new_applications`.
- The existing frontend
  [lead API](../../visa-matrix-frontend/visa-matrix-frontend/src/services/leadsApi.js)
  validates numeric IDs and accepts `assignedAgent` as a string. Historical
  `leads.id` is UUID and `owner_id` references legacy `users`. The approved
  owner is an organization-scoped profile UUID, so request/display mapping
  must not select employees by ambiguous names.
- Existing UI examples in
  [leads.js](../../visa-matrix-frontend/visa-matrix-frontend/src/data/leads.js)
  use `New`, `Qualified`, `Proposal Sent`, `Consultation Scheduled`,
  `Follow-up`, and `Converted`. The current validator accepts arbitrary
  non-`Converted` status text; no valid-transition graph is evidenced.
  Existing phone examples are international-looking strings, but there is no
  canonical phone-normalization utility or country/region contract.

#### Recommended target contract

| Entity | Recommended Staging contract | Current conflict or limit |
|---|---|---|
| Auth/profile | Keep Supabase-managed `auth.users`; `profiles.id` is the same UUID and `profiles.organization_id` is the required tenant FK. Profiles are the authenticated staff identity. | Auth/profile identity is selected in the existing identity decision document; the live catalog remains unverified. |
| Customer | `customers.id uuid`; a required organization owner; existing customer fields used by the mounted API; `country_id` references the country catalog where retained. Do not trust a client-supplied organization or link the customer record to an Auth profile. | Historical `user_id` is not canonical identity or tenant ownership and is excluded from the approved target unless a separately evidenced consumer is found. |
| Lead | Treat a lead as a prospect, distinct from a customer and visa application. Use UUID IDs, `customer_id → customers.id` only after explicit conversion, `owner_id → profiles.id` for the canonical assignee, and required tenant ownership. Preserve `assignedAgent`/legacy `agent_assigned` as a profile display projection. Use the approved status graph, terminal Converted/Lost states, required Lost reason, and explicit phone-country selector. | The historical DDL lacks `organization_id` and the canonical profile owner. Resolve assignment authorization, duplicate constraints, conversion transaction and the runtime E.164 implementation dependency before implementation; do not add a redundant physical display snapshot. |
| Application | Keep `applications.id uuid`; require `customer_id → customers.id` and organization ownership derived server-side; validate the customer belongs to that organization. Do not use historical `profile_id` or `user_id` links as ownership. | The approved required-customer rule conflicts with historical nullable `customer_id` and `ON DELETE SET NULL`; confirm legacy dependencies and deletion behavior before defining the FK. |

For tenant enforcement, each lead/customer/application row must have a
non-null organization identifier derived from trusted authenticated context.
Application/customer and lead/customer links must be within that organization.
The profile-to-customer relationship is not an alternate ownership source.
If the database must enforce same-tenant parent links, choose a constraint
design only after confirming the precise keys and nullability; do not add
unreviewed columns or composite keys in this review.

#### API compatibility impact

Keep `/api/leads`, customer routes, and application routes and their current
response envelopes. Do not enable lead writes until the canonical schema,
write-authorization mapping, and tenant predicates are enforced. The current
backend wraps reads, updates, and deletes in `sendSuccess` and
create in `sendCreated`; preserve those shapes. Today, mounted lead writes
fail closed with HTTP 503, reads require `leads:view`, and the backend lead
ID validator and frontend API helper expect numeric IDs. The write validator
accepts free-text `assignedAgent`; writes have no active authorization rule
because they are disabled. `leads:view` is the only lead-specific permission
seeded and enforced. Generic `crm:create`/`crm:edit` permissions exist, but
no lead route maps them to lead create, update, or assignment.

The approved UUID ID and assignment contract therefore needs a coordinated
backend/frontend update: stop numeric coercion, retain the existing
`assignedAgent` display response, submit the new UUID `assignedAgentId` for
writes, and reject display-name-only assignment writes rather than guessing
identity. Keep the existing route and response envelopes. Do not re-enable writes until organization scope and an approved mapping to
an existing write permission are enforced. Do not infer that mapping from
role names or `leads:view`.
Application creation must reject a missing customer, while lead conversion
must remain a distinct explicit operation. The current fail-closed response
is safer than writing to an unverified table.

#### Lead authorization evidence

The backend role catalog in
[`rbac.js`](../../visa-matrix-backend/backend/src/config/rbac.js) recognizes
`Super Admin`, `Admin`, `HR Manager`, `Finance Manager`, `Visa Consultant`,
`Operations Manager`, `Visa Officer`, `Employee`, and `Guest`. Historical
[`20260522_enterprise_auth_system.sql`](../../visa-matrix-backend/backend/supabase/migrations/20260522_enterprise_auth_system.sql)
also seeds `Branch Manager` and generic `crm:create`/`crm:edit` permissions;
its organization-scoped seed grants all permissions to the `Super Admin`
role and non-delete permissions, including `crm:create` and `crm:edit`, to
the `Admin` role in the `visa-matrix` seed organization. This is generic CRM
seed intent, not an explicit mapping to lead create/update/assignment, and
does not prove current Staging assignments.

The later
[`20261123_form_configs_and_nexus_permissions.sql`](../../visa-matrix-backend/backend/supabase/migrations/20261123_form_configs_and_nexus_permissions.sql)
seeds the lead-specific `leads:view` permission and assigns it to `Admin`,
`Super Admin`, and `Visa Officer`. It defines no lead-specific write
permission. The `20260522` `role_permissions` table has only `role_id` and
`permission_id` FKs plus pair uniqueness; it does not enforce that a
permission's `organization_id` matches the role's organization. Its seed
query does join permissions to roles within the same organization, but that
seed condition is not a database constraint. The inspected migration does
not enable RLS on `role_permissions`; the earlier RBAC migration grants
authenticated users `SELECT` on it and defines no table policy.

The current permission repository checks the authenticated profile's
organization and the assigned role's organization before loading role
permissions. However, permission lookup does not verify the permission's
organization or active status, and permission assignment checks the role's
organization but not the permission's organization. Role status is also not
validated on the effective-permission lookup path. The generic RBAC
middleware treats the `Super Admin` role as a wildcard permission bypass.
These behaviors do not establish safe tenant-bound lead authorization by
themselves; a role name is not proof of organization scope. The mounted
[`lead.routes.js`](../../visa-matrix-backend/backend/src/modules/leads/lead.routes.js)
uses `authorizeLeadsView` only on GET routes; POST/PUT/DELETE pass through
`rejectLeadWrites`, which always returns 503. No middleware currently maps
`crm:create` or `crm:edit` to lead writes.

**Recommendation:** the existing permissions are plausible candidates, but
cannot safely authorize lead operations as currently mapped or enforced.
Keep every lead write fail-closed. The exact approval needed is whether
tenant `Admin`'s existing `crm:create` may authorize lead creation and
`crm:edit` may authorize lead updates, including reassignment of `owner_id`.
If assignment is not included in `crm:edit`, it remains unavailable; do not
create a new permission. Any approved use requires the lead, acting profile,
role, and assignee to be verified in the same organization, with
the permission's active state and global/tenant scope verified against the
approved catalog contract. Do not apply a global `Super Admin` bypass: the
platform provisioning allowlist is separate, and tenant access still
requires verified profile/role organization scope. Do not grant the
organization-scoped `Super Admin` role lead access by name alone; any such
access requires verified same-organization membership and explicit operation
authorization, neither of which the current lead routes establish.
Staging's reported empty `public` schema and uninspected Auth state mean
these migration seeds do not prove live role assignments.
Application creation currently also generates pricing records; that coupling
is covered under Finance below.

#### Lead field mapping and approved lifecycle

Use the historical UUID `leads.id` as the API identifier; accept UUIDs rather
than coercing IDs to numbers. Preserve the existing response keys:
`leadName` ← `full_name`, `leadSource` ← `source`,
`interestedCountry` ← `destination`, `visaType` ← `visa_type`,
`assignedAgent` ← the assigned profile's display name, and `status` ← the
canonical status value. Use `assignedAgentId` (UUID) for writes and map it to
the historical `owner_id` FK. This respects the approved identity contract
and avoids resolving an assignee by a non-unique name.

The approved choice is a projection from `owner_id` to the assigned profile's
display name. Preserve the existing `assignedAgent` response field (and any
legacy `agent_assigned` alias at the API boundary), but do not add a physical
display snapshot that can drift from profile data. No historical UUID is
converted or recreated.

Proposed additional lead fields are `organization_id uuid` (required),
`destination text`, `visa_type text`, `phone_e164 text` (normalized value;
retain the original entered `phone`), `converted_at timestamptz`,
`converted_by uuid` (profile), `customer_id uuid` set only by conversion,
and `lost_reason text` required for a `Lost` status. Use the organization's
profile UUID as canonical `owner_id`; validate any Admin assignment within
that organization. Duplicate checks should compare normalized email and
phone only within the organization, return a conflict/warning without
merging, and use database uniqueness or equivalent protection against races.

The UI's `interestedCountry` is a destination, not a verified phone region.
Use the approved explicit phone-country selector for local-format input; do
not infer calling code from destination country. Preserve the original
`phone`; store/use an E.164 value only when the selected calling code and
number are validated. If no existing E.164 library is available, resolve
that runtime dependency rather than implementing phone parsing by guesswork.

The approved status names and transition graph are:

```text
New -> Qualified -> Proposal Sent -> Consultation Scheduled -> Follow-up
New -> Lost
Qualified -> Consultation Scheduled | Follow-up | Lost
Proposal Sent -> Qualified | Follow-up | Lost
Consultation Scheduled -> Qualified | Follow-up | Lost
Follow-up -> Qualified | Proposal Sent | Consultation Scheduled | Lost
Any non-terminal status -> Converted only through the transactional
  conversion operation
Converted and Lost -> terminal
```

`Lost` requires a reason. `Converted` records the actor/time/customer and
retries return the already linked customer. No transition may silently
rewrite historical statuses. Preserve source values and reject invalid
transitions; the separate lead-write authorization mapping remains unresolved.

### 2. Communications ownership and foreign keys

#### Confirmed repository evidence

- The historical `messages` definition in the
  [20260310 migration](../../visa-matrix-backend/backend/supabase/migrations/20260310_auth_and_erp_repair.sql)
  has UUID IDs and nullable `application_id`, `customer_id`, `sender_id`, and
  `recipient_id`; `content` is required. Application/customer FKs target
  their respective records. Sender and recipient FKs target legacy
  `users.id`. The historic parent and user delete actions use `SET NULL`.
- The current
  [communication routes](../../visa-matrix-backend/backend/src/modules/communication/communication.routes.js)
  accept an application or customer link and `content` or API alias `body`;
  `recipient_email` is supported.
- The
  [communication service](../../visa-matrix-backend/backend/src/modules/communication/communication.service.js)
  derives `sender_id` from the authenticated user, maps `body` to
  `content`, resolves `recipient_email` only to a profile in the same
  organization, and checks that application/customer parents share a tenant
  and, when both are given, belong to the same customer.
- The
  [communication repository](../../visa-matrix-backend/backend/src/modules/communication/communication.repository.js)
  scopes reads/writes by `organization_id`. The reviewed historical
  `messages` DDL does not include that column, and the tenant-repair migration
  does not add it to its dynamic table list.

#### Recommended target contract

- Make a message tenant-owned; `organization_id` is required and is derived
  from the authenticated profile.
- `sender_id` references `profiles.id` and is server-derived. `recipient_id`
  references `profiles.id` when present. `recipient_email` remains an API
  input alias resolved to a profile in the same organization; it is not an
  independently trusted identity.
- Retain the existing `application_id → applications.id` and
  `customer_id → customers.id` parents. At least one parent is required by
  the API. If both are present, they must refer to the same customer and
  organization.
- Preserve `content` as the stored text field and `body` as an API alias.

This does not settle whether messages to external, non-profile recipients are
supported or what deletion should do to a message whose parent/user is
removed. Those decisions affect nullability, retention, and FK delete actions
and require approval; do not carry forward `SET NULL` automatically if it
would create unowned messages.

### 3. Pricing, quotations, invoices, and payments

The detailed target-contract basis, repository evidence, finance
relationships, indexes, and remaining field-level blockers are in
[FINANCE_SCHEMA_PROPOSAL.md](./FINANCE_SCHEMA_PROPOSAL.md). Its design basis
is approved, but it is not executable DDL and its listed source/tax/status/
item/retention decisions must be resolved before finance migrations.

#### Confirmed repository evidence

- The 20260310 migration creates `payments` with UUID ID, nullable
  `application_id`, `amount numeric(12,2)`, `currency text`, `payment_status
  text`, `payment_method`, and `provider_ref`; it links payments to
  applications with `ON DELETE CASCADE`. It does not define the
  `organization_id` or `invoice_number` consumed by current payment code.
- The same migration creates `invoices` with UUID ID, nullable
  `application_id` and `customer_id`, globally unique `invoice_no text`,
  subtotal/tax/total `numeric(12,2)`, status, due date, and paid timestamp.
  The invoice FKs point to applications/customers with `SET NULL`.
  The separate frontend
  [20260318 invoice migration](../../visa-matrix-frontend/visa-matrix-frontend/supabase/migrations/20260318_rbac_multi_org.sql)
  instead defines text invoice/application IDs, a text customer, `amount`,
  currency, `payment_status`, and dates. The backend UUID invoice contract is
  the stronger candidate for the new backend/Supabase baseline; the frontend
  text-ID shape must not be combined with it.
  [20260406 invoice pricing changes](../../visa-matrix-backend/backend/supabase/migrations/20260406_extend_invoices_for_visa_pricing.sql)
  add country/visa text, fee amounts, and GST fields with numeric precision.
- The reviewed
  [visa-fee access migration](../../visa-matrix-backend/backend/supabase/migrations/20260406_visa_fees_import_access.sql)
  only grants broad access and disables RLS; it does not define
  `visa_fees_import`. Current pricing code reads `country_name`, `visa_type`,
  `govt_fee`, `service_fee`, and `consultation_fee`, but their source types
  and complete table contract are unverified.
- No reviewed migration defines `quotations`, `quotation_items`, or
  `invoice_items`. Runtime code uses quotation fields including
  `application_id`, `organization_id`, country/visa labels, fee components,
  `total_amount`, and status. Conversion code reads
  `quotation_items(quotation_id, service_id, description, quantity,
  unit_price, gst_percentage, line_total)` and writes invoice items using
  `invoice_id`, `service_id`, `label`, `quantity`, `unit_price`,
  `gst_percentage`, and `amount`. These are code references, not verified DDL
  column types or constraints.
- A targeted search of backend and frontend migration directories found no
  `CREATE TABLE` definition for `visa_fees_import`, `quotations`,
  `quotation_items`, or `invoice_items`. The relational pricing migration
  assumes `visa_fees_import` already exists and adds catalog IDs/labels, but
  does not establish its original columns, types, currency, or source keys.
- The mounted
  [quotation routes](../../visa-matrix-backend/backend/src/modules/Quotation/quotation.routes.js)
  expose list/get/create/update/delete and generate-invoice operations.
  Create/update currently pass request bodies without a strict schema. The
  [quotation service](../../visa-matrix-backend/backend/src/modules/Quotation/quotation.service.js)
  checks application/customer organization when supplied but passes other
  payload fields through to persistence.
- The mounted
  [invoice routes](../../visa-matrix-backend/backend/src/modules/invoices/invoice.routes.js)
  accept `invoice_no` and existing invoice amount/status fields on update.
  The [invoice service](../../visa-matrix-backend/backend/src/modules/invoices/invoice.service.js)
  uses an allowlist and checks invoice/application/customer ownership, but
  the create schema's `amount`/`customer_name` fields do not match that
  service's persisted-field allowlist.
- The mounted
  [payment routes](../../visa-matrix-backend/backend/src/modules/payments/payment.routes.js)
  accept `application_id`, `invoice_number`, amount, currency, status, and
  method. The [payment service](../../visa-matrix-backend/backend/src/modules/payments/payment.service.js)
  derives organization from the application and verifies application
  ownership, but does not establish a durable invoice FK.
- A second mounted legacy payment-create route accepts `invoiceId` or
  `invoice_id`, but does not require UUID validation or verify the invoice
  relationship. The 20260311 historical payment definition adds
  `invoice_number` and creates a unique index on it, which conflicts with the
  approved multiple-payments-per-invoice/partial-payment model. It also
  generates invoice-number-like values during historical data repair; that
  behavior must not be reused to invent invoice relationships.
- Current application creation invokes
  [quotation generation](../../visa-matrix-backend/backend/src/services/quotation.service.js)
  and [invoice creation](../../visa-matrix-backend/backend/src/services/invoice.service.js).
  There is also an explicit quotation-to-invoice route. The invoice creation
  code attempts payload variants including `quotation_id`, `amount`,
  `country`, and `visa_type`; these are not all in the reviewed invoice DDL.
  Fee parsing also converts invalid/missing numbers to zero.

#### Recommended target contract for review (not executable approval)

1. Keep `visa_fees_import` as an imported/read-only source; do not create it
   from inferred columns or alter imported values/source information. No
   reviewed migration defines it. The source schema/export is still required
   before an executable table/import contract can be written.
2. Prefer the backend historical UUID `invoices` shape over the frontend
   text-ID invoice variant: `id uuid`, `invoice_no` unique, UUID
   application/customer parents, numeric subtotal/tax/total, status, due
   date, and paid timestamp. Preserve API aliases at the service boundary.
   This is a recommended starting point only: organization ownership,
   tax-field reconciliation, status vocabulary, and FK delete actions still
   need resolution.
3. Keep `quotations`, `quotation_items`, and `invoice_items` parent-owned
   and tenant-consistent. The existing mounted conversion service is the
   best available field evidence, but no authoritative table DDL or types
   exist; do not create these tables until the model is approved.
4. Require `payments.invoice_id → invoices.id`. Derive the application and
   organization from the linked invoice and its verified parents; if the
   caller supplies an application ID, verify exact equality. Do not add a
   unique constraint on a payment's invoice relationship; multiple partial
   payments per invoice and multiple invoices per application are approved.
   Keep `invoice_number` as a business/display value, never the FK.
5. Preserve old payments but do not infer `invoice_id`. Any legacy row without
   a verified invoice relationship remains available for manual reconciliation.
   A clean baseline may require `invoice_id` for new payments; any upgrade
   path must leave legacy links unresolved rather than fabricate them.
6. Preserve ISO 4217 currency values and explicit tax fields without
   conversion or invented rates. Historical currency defaults conflict
   (INR/USD), as do generic `tax_amount` and GST-specific `gst_percent` /
   `gst_amount`; choose one documented physical contract before DDL. Existing
   payment statuses include `pending`, `paid`, and `failed`; refund states
   and invoice/quotation transitions are not authoritatively defined.

Do not treat invoice status strings (`draft`, `pending`, `unpaid`, `paid`),
GST/tax behavior, refunds, repeated invoice generation, or payment
allocation as equivalent business rules. Their current code/migration
vocabularies differ.

#### API compatibility impact

Keep the mounted `/api/quotations`, `/api/invoices`, and `/api/payments`
route families and their response envelopes. Resolve the invoice create
schema/service mismatch without silently dropping accepted values. Decide
whether `invoice_number` is display-only, an invoice lookup key, or an
allocation reference before persisting it. Preserve current
application-created quotation/invoice behavior only after idempotency and
failure atomicity are specified; otherwise one application request can
produce partial or duplicate financial records.

### 4. HR direct Supabase access and fallback behavior

#### Confirmed repository evidence

- The primary Express employee implementation uses `profiles`, with
  organization-scoped department/role/branch/manager references and
  `user_roles`. See
  [employeeService.js](../../visa-matrix-backend/backend/src/services/employeeService.js)
  and [employeeRoutes.js](../../visa-matrix-backend/backend/src/routes/employeeRoutes.js).
  Its profile fields align with the backend
  [employee hierarchy migration](../../visa-matrix-backend/backend/supabase/migrations/20260524_employee_identity_hierarchy.sql).
- A separate React-side
  [HR repository utility](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/shared/repository/hrRepositoryUtils.js)
  directly calls the configured frontend Supabase client. Its `safeQuery`
  catches every error and returns `null`. The
  [HR core repository](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/hr-core-service/repository/index.js)
  then falls back to local seeded records and also uses an `employees` table.
  The [seed store](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/shared/repository/hrStore.js)
  includes fake IDs and the `ORG-INTERNAL` tenant. The frontend HR migration
  defines `employees` and related IDs/organization IDs as `text`, conflicting
  with backend UUID profiles and organization IDs.
- The React workspaces use
  [hrWorkspaceApi.js](../../visa-matrix-frontend/visa-matrix-frontend/src/features/hr/api/hrWorkspaceApi.js),
  which calls `/v1/hr/*` and catches failures for reads and writes, returning
  or mutating seeded `mockHrData`. This includes employee creation and
  payroll/workflow operations; a failed network/auth/database write can
  therefore appear successful but is not persisted.
- The default frontend API base is `/api` in
  [apiClient.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/apiClient.js).
  The inspected backend [server entrypoint](../../visa-matrix-backend/backend/src/server.js)
  defaults to `/api` and mounts `/employees` and `/departments`, not
  `/v1/hr`. No `/v1/hr` mount was found in that entrypoint. An environment
  override or other deployment entrypoint was not inspected.
- The frontend HR migration
  [20260323_hr_core_module.sql](../../visa-matrix-frontend/visa-matrix-frontend/supabase/migrations/20260323_hr_core_module.sql)
  defines separate text-ID `employees`; the
  [20260325 HR service-layer migration](../../visa-matrix-frontend/visa-matrix-frontend/supabase/migrations/20260325_hr_enterprise_service_layer.sql)
  also defines text-ID HR roles/permissions. These conflict with the approved
  Auth UUID/profile and `user_roles` contract.

#### Recommended target contract

- Treat `profiles` as the canonical employee record; do not create a
  competing `employees` identity table. Use organization-scoped profile
  fields already evidenced in backend migrations, with departments and
  branches referencing their backend UUID rows. Use `user_roles` for role
  authorization; direct employee permission grants do not expand access.
- Route database-backed HR operations through authenticated Express APIs
  with tenant checks. Reuse mounted `/api/employees` and `/api/departments`
  for supported operations. Other HR areas must use an existing verified
  backend contract or remain explicitly unavailable until their schema,
  authorization, and API are approved.
- Remove implicit production fallback on any transport/auth/database failure.
  Return and display explicit errors for persisted HR actions. If mock/demo
  mode is retained, require an explicit development-only opt-in and label
  the data as non-persistent; do not let it catch authorization or write
  failures.
- Do not rely on client-side organization filters or anon-key access for
  sensitive employee, salary, or payroll records. Direct browser operations
  require a separately approved RLS/grant design and tenant denial tests.

#### API compatibility impact

Keep existing HR UI operations and response shapes where backed APIs exist;
adapt them at the frontend service boundary rather than exposing database
tables. The current `/v1/hr/*` workspace paths must either be explicitly
mounted and authorized by the backend or changed to existing routes. Mock
fallback must not impersonate a successful backend write. No HR table
DDL should be authored until the required module scope and fields are
confirmed.

### 5. Trusted organization provisioning and employee onboarding

#### Confirmed repository evidence

- The [auth validation](../../visa-matrix-backend/backend/src/modules/auth/auth.validation.js)
  accepts public registration fields including a role string, but no
  organization/invitation authority. The [auth service](../../visa-matrix-backend/backend/src/modules/auth/auth.service.js)
  now rejects public self-registration and requires an Auth-linked profile,
  organization context, and valid `user_roles` assignment for login.
- The [employee route](../../visa-matrix-backend/backend/src/routes/employeeRoutes.js)
  is authenticated and role-gated. Its strict request has department,
  role, branch, and manager IDs, but no client organization ID.
- The backend [employee service](../../visa-matrix-backend/backend/src/services/employeeService.js)
  derives organization from the authenticated actor, validates those
  references within that organization, creates a Supabase Auth user, inserts
  a profile with the same UUID and pending status, and then assigns a role
  through `user_roles`. Its role ID is optional in the request although
  login requires a valid role assignment. It currently generates a temporary
  password using `Math.random()` and sets `email_confirm: true`; no approved
  invite/activation contract is documented. The login path validates role
  assignment but does not establish a pending-profile activation policy.
- The historical
  [enterprise auth migration](../../visa-matrix-backend/backend/supabase/migrations/20260522_enterprise_auth_system.sql)
  seeds a fixed Visa Matrix organization. That seed is not a trusted
  organization-onboarding policy and must not be copied into a fresh baseline.
- The identity blocker document already proposes server-trusted
  provisioning, rejects request-body organization IDs/email-domain inference,
  and records unresolved authority and activation decisions.

#### Recommended target flow

1. Keep public self-registration disabled. Do not accept organization,
   role, or owner authority from a public request, email domain, user
   metadata, or unverified JWT claim.
2. A configured, verified Auth UUID/allowlist identifies the platform Super
   Admin. Only that principal provisions organizations and authorizes the
   first tenant Admin. No default organization or seed account is created.
3. An authorized tenant Admin invites an employee within their own
   organization. The server validates department, branch,
   role, and reporting manager against that same organization, creates the
   Auth identity, creates `profiles.id = auth.users.id`, and assigns
   authorization only through `user_roles`.
4. Secure Auth invitation/activation is approved; do not use the current
   `Math.random()` password or send/expose generated passwords. Only
   configured HTTPS redirects are permitted; expiry is configurable with a
   seven-day default. Revoke/resend/retry must be idempotent. Do not grant
   `user_roles` or protected access until invitation acceptance, verified Auth
   identity, profile linkage, and organization-scoped role assignment are
   complete.
5. Users without an organization or valid role fail closed. Organization
   deletion/deactivation must follow an approved lifecycle policy; historical
   organization/profile FK delete actions conflict.

#### Proposed invitation/provisioning record (review only)

Repository search found no authoritative employee-invitation or provisioning
table. The user approved a tenant-owned record if no suitable table exists.
Candidate fields are:

| Field | Proposed use | Evidence/status |
|---|---|---|
| `id uuid` | Invitation/provisioning record key. | New table proposal; not historical schema. |
| `organization_id uuid` | Tenant owner. | Required by approved tenant-isolation rule. |
| `email text` | Invitation destination, normalized for duplicate detection. | Required by Auth invitation API; normalization policy needs implementation review. |
| `role_id uuid` | Requested organization-scoped role, not an active grant. | Role is stored here before acceptance; `user_roles` is assigned only after verification. |
| `invited_by uuid` | Authenticated tenant Admin who initiated the invite. | Must be profile-backed and same-organization. |
| `auth_user_id uuid NULL` | Auth identity created by Supabase invitation. | Must match `profiles.id` after activation; do not create an alternate identity. |
| `status text` | Provisioning lifecycle and reconciliation state. | Candidate states: `provisioning`, `pending`, `accepted`, `profile_linked`, `active`, `revoked`, `expired`, `failed`, `reconciliation_required`. Exact transitions need review. |
| `expires_at timestamptz` | Enforce configurable expiry, default seven days. | Approved policy; configure provider expiry consistently. |
| `accepted_at`, `revoked_at timestamptz NULL` | Record acceptance/revocation times. | Explicitly requested; exact lifecycle transition review remains. |
| `retry_attempts integer` | Retry/recovery count. | Explicitly requested; retry ceiling/backoff not supplied. |
| `last_attempt_at timestamptz NULL` | Recovery scheduling/diagnostics. | Proposed operational field. |
| `provisioning_error_code text NULL` | Store a sanitized failure code without raw secrets or provider payloads. | Explicit error tracking; retention/redaction policy needs review. |
| `created_at`, `updated_at timestamptz` | Record state changes. | Standard timestamp proposal; update mechanism to be reviewed. |

Proposed integrity/access rules: one active invite per normalized
`(organization_id, email)`; invited role and inviter must belong to that same
organization; `auth_user_id` must equal the linked profile ID after profile
creation; no `user_roles` row until acceptance and verification complete;
`active` only after profile and role assignment succeed. Keep transitions
tenant-scoped and auditable. Exact unique-index predicate, FK/delete actions,
RLS/grants, provider confirmation semantics, and audit event contract require
review before executable DDL.

## Remaining design inputs before implementation

| Area | Approved direction | Still required before executable DDL/runtime changes |
|---|---|---|
| Leads | Leads remain prospects until explicit, transactional, idempotent conversion; record conversion timestamp, actor, and customer. Use UUID IDs; `assignedAgentId` writes to `owner_id`; project `assignedAgent` from the assigned profile. The status graph, terminal Converted/Lost behavior, Lost reason, and explicit phone-country selector are approved. | The existing role/permission contract does not explicitly authorize lead writes; resolve whether existing generic `crm:create`/`crm:edit` apply. Resolve duplicate constraints, conversion transaction details, and an E.164 runtime library/validation strategy. |
| Customers and profiles | Customer business records are separate from Auth profiles; omit `customers.user_id` from the canonical baseline and never use a customer/profile edge for tenant ownership. | Inventory any unmounted consumer of historical `customers.user_id` and adapt it rather than restoring the identity relationship. |
| Applications | Every application belongs to a customer and an organization; derive organization server-side and verify matching ownership. | Confirm consumers of historical `profile_id`/`user_id`; decide FK delete action because historical `ON DELETE SET NULL` conflicts with required `customer_id`. Align create validation to require customer. |
| Communications | Preserve authenticated sender and same-tenant parent checks. | Decide external recipient support and message/profile/parent deletion and retention; historical sender/recipient FKs target legacy `users`. |
| Pricing | Preserve original `visa_fees_import` values and source information; use ISO currency codes and explicit tax fields. Do not invent conversions or rates. | No migration defines the imported table. Source column types/currency and exact tax-field names are absent; inspect source/export or review a proposed model before DDL. |
| Quotations and invoices | Preserve current API route families and existing supported fields/statuses; use one canonical model. | No migrations define quotations or item tables. Runtime payloads disagree on totals/tax fields; source/API contracts, transaction boundaries, repeat-generation behavior, and exact lifecycle/status transitions are missing. |
| Payments | Every new payment requires an authoritative invoice UUID FK; `invoice_number` remains a business identifier. `application_id` is nullable reporting data validated/derived only through its linked invoice. Allow customer-only invoice payments, multiple invoices per application, and multiple partial payments per invoice. Keep unresolved legacy records for manual reconciliation. | Align both mounted payment request paths to require `invoice_id` while retaining compatible aliases. Do not invent historical links. |
| HR API | Use authenticated backend APIs and do not silently fall back to mock data. Approved core scope: employees, departments, profiles, hierarchy, role assignments, and relevant reporting. | The frontend calls `/v1/hr/*`, not mounted by the inspected Express entrypoint. Map core API paths/contracts. Keep payroll, workflow, recruitment, performance, and AI screens explicitly unavailable until separate schemas/contracts are approved. |
| Organization provisioning | A configured, verified Auth UUID/allowlist identifies platform Super Admin; only that principal provisions organizations and authorizes the first tenant Admin. Tenant Admins invite only within their organization. Fail closed and audit. | Specify the deployment environment configuration and durable audit event contract; current roles are organization-scoped and the audit table contract is still conflicted. |
| Employee invitation | Use a tenant-owned provisioning record if no suitable table exists; track organization, email, invited role, inviter, status, expiry, acceptance/revocation, retries, and sanitized provisioning errors. No `user_roles` grant/access until verified acceptance, Auth identity, profile, and role are complete. | Proposed state names/transition graph, retry ceiling/backoff, activation verification/callback, RLS/grants, provider expiry alignment, and durable audit event contract need review. The verified-ID allowlist and HTTPS redirects must be explicitly configured at deployment. |
| Role cardinality | The approved identity/RBAC contract uses one role assignment per profile, sourced from `user_roles`; direct employee grants do not expand authorization. | Reconcile historical multi-role data only if it exists in a non-empty target; Staging was reported empty but not independently verified. |

## Ordered migration dependencies

This is a dependency order for a future Staging baseline, aligned with the
existing review sequence. The versioned SQL files remain comment-only and
must not be treated as executable:

1. **Organization/Auth profile foundation** — organization and profile
   contract; preserve Supabase-managed Auth. Implement the configured
   verified-Auth-UUID/allowlist gate and first-tenant-Admin flow with a
   durable audit/provisioning-state contract before provisioning.
2. **RBAC and employee references** — roles, permissions, `user_roles`,
   departments/branches and profile employee references; depends on
   organizations/profiles. Resolve singular-role and historical seed
   decisions.
3. **Reference catalogs** — countries and visa types before application
   catalog FKs. Preserve the existing canonical `form_configs`.
4. **Customers, leads, applications, audit/events** — depends on stages
   1–3. Applications require customer and organization ownership; leads
   remain prospects until explicit transactional conversion. UUID IDs,
   `assignedAgentId` → `owner_id`, profile-projected display, explicit
   phone-country input, and the status/reason graph are approved. Historical
   dependencies, assignment permission, and audit contract remain blocked.
5. **Documents and private Storage** — depends on applications/customers
   and their approved tenant ownership.
6. **Pricing, quotations/items, invoices/items, payments, communications** —
   depends on organization/RBAC and the relevant customer/application/profile
   parents. New payments require `invoice_id`, with application reporting
   derived through the verified invoice relationship. Resolve the missing
   imported-fee/quotation/item schemas, tax/status contracts, and
   customer-only invoice behavior before authoring finance tables. Messages
   require profile and CRM parents.
7. **Remaining HR/workflows/notifications** — depends on profile/RBAC and
   relevant application parents. The approved HR core scope uses
   authenticated APIs with no silent mock fallback. Align the existing
   employee/department/profile/hierarchy/role/reporting calls; resolve the
   mock-only payroll/workflow/recruitment/performance/AI screens as
   explicitly unavailable until their schemas/contracts are approved.
8. **Security acceptance** — verify grants, RLS, Storage and positive/negative
   two-organization access only after each preceding table and policy is
   defined. RLS/grants must be introduced with each tenant table, not delayed
   to this final stage.

These dependencies correspond to
[BASELINE_MIGRATION_PLAN.md](./BASELINE_MIGRATION_PLAN.md). They do not
resolve historical duplicate migration versions or establish the remote
migration ledger.

## Cross-document inconsistencies to reconcile

- The approved identity/RBAC contract is role-only: `user_roles` and
  `role_permissions` determine authorization; direct employee grants do not
  expand access. Keep
  [BASELINE_MIGRATION_PLAN.md](./BASELINE_MIGRATION_PLAN.md) consistent with
  [IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md](./IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md).
- [LEADS_DATA_MODEL_DECISION.md](../LEADS_DATA_MODEL_DECISION.md) contains
  Production-only snapshot details and older source descriptions. They are
  not Staging findings and do not override the current fail-closed lead
  modules or the Staging baseline's migration evidence.
- The frontend `hrWorkspaceApi` calls `/v1/hr/*` and falls back to mock
  state, whereas the inspected backend entrypoint mounts `/employees` and
  `/departments`. Verify any alternate deployment entrypoint before treating
  the HR API as implemented.

## Remaining blockers

1. Approval of the exact existing-permission mapping for lead create and
   update/reassignment (`crm:create` and `crm:edit`) for tenant Admins.
   Until approved and enforced with same-organization checks, keep writes
   disabled. Also finalize E.164 validation and duplicate/conversion
   constraints.
2. Historical customer/application identity-field dependency inventory,
   required-customer API validation, and application/customer deletion
   behavior.
3. Message tenant/FK contract, external-recipient decision, and
   deletion/retention policy.
4. No authoritative `visa_fees_import`, quotation, quotation-item, or
   invoice-item DDL exists in reviewed migrations. The design basis in
   [FINANCE_SCHEMA_PROPOSAL.md](./FINANCE_SCHEMA_PROPOSAL.md) is approved;
   settle tax
   field names, invoice/quotation status transitions, refund handling,
   `service_id`, and item precision. `invoice_id` is approved for new
   payments; customer-only payments keep nullable application reporting;
   never auto-link historical rows.
5. Map authenticated HR core endpoints because `/v1/hr/*` is not mounted.
   The approved core scope is employees, departments, profiles, hierarchy,
   role assignments, and relevant reporting. Keep payroll, workflow,
   recruitment, performance, and AI screens explicitly unavailable until
   separately approved schemas/contracts exist.
6. Approve invitation/provisioning-state transitions, activation
   verification/callback, retry policy, and audit event persistence.
   Configure the verified Auth UUID/allowlist and HTTPS redirect values at
   deployment; all such paths must fail closed when configuration is absent.
7. Live Staging migration ledger, grants/RLS, and Storage behavior remain
   unverified; this repository-only review cannot authorize execution.

## Key affected repository paths

These files are cited to identify contracts that a future approved schema
change must preserve or reconcile; they were not modified for this review:

- Backend CRM/application: [lead.routes.js](../../visa-matrix-backend/backend/src/modules/leads/lead.routes.js),
  [lead.validation.js](../../visa-matrix-backend/backend/src/modules/leads/lead.validation.js),
  [customer.routes.js](../../visa-matrix-backend/backend/src/modules/customers/customer.routes.js),
  [customer.service.js](../../visa-matrix-backend/backend/src/modules/customers/customer.service.js),
  [application.routes.js](../../visa-matrix-backend/backend/src/modules/applications/application.routes.js),
  [application.service.js](../../visa-matrix-backend/backend/src/modules/applications/application.service.js).
- Backend communications/finance: [communication.routes.js](../../visa-matrix-backend/backend/src/modules/communication/communication.routes.js),
  [communication.service.js](../../visa-matrix-backend/backend/src/modules/communication/communication.service.js),
  [quotation.routes.js](../../visa-matrix-backend/backend/src/modules/Quotation/quotation.routes.js),
  [quotation.service.js](../../visa-matrix-backend/backend/src/modules/Quotation/quotation.service.js),
  [invoice.routes.js](../../visa-matrix-backend/backend/src/modules/invoices/invoice.routes.js),
  [invoice.service.js](../../visa-matrix-backend/backend/src/modules/invoices/invoice.service.js),
  [payment.routes.js](../../visa-matrix-backend/backend/src/modules/payments/payment.routes.js),
  [payment.service.js](../../visa-matrix-backend/backend/src/modules/payments/payment.service.js),
  [quotation.service.js](../../visa-matrix-backend/backend/src/services/quotation.service.js),
  [invoice.service.js](../../visa-matrix-backend/backend/src/services/invoice.service.js).
- Backend HR/provisioning/API mounts: [auth.routes.js](../../visa-matrix-backend/backend/src/modules/auth/auth.routes.js),
  [auth.validation.js](../../visa-matrix-backend/backend/src/modules/auth/auth.validation.js),
  [auth.service.js](../../visa-matrix-backend/backend/src/modules/auth/auth.service.js),
  [employeeRoutes.js](../../visa-matrix-backend/backend/src/routes/employeeRoutes.js),
  [employeeService.js](../../visa-matrix-backend/backend/src/services/employeeService.js),
  [server.js](../../visa-matrix-backend/backend/src/server.js).
- Frontend lead/application/customer/HR: [leads.service.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/leads.service.js),
  [application.service.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/application.service.js),
  [customers.service.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/customers.service.js),
  [hrWorkspaceApi.js](../../visa-matrix-frontend/visa-matrix-frontend/src/features/hr/api/hrWorkspaceApi.js),
  [hrRepositoryUtils.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/shared/repository/hrRepositoryUtils.js),
  [hrStore.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/shared/repository/hrStore.js),
  [repository/index.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/hr/hr-core-service/repository/index.js),
  [apiClient.js](../../visa-matrix-frontend/visa-matrix-frontend/src/services/apiClient.js).
- Relevant existing schema evidence: [20260310_auth_and_erp_repair.sql](../../visa-matrix-backend/backend/supabase/migrations/20260310_auth_and_erp_repair.sql),
  [20260609_reconcile_customers_schema.sql](../../visa-matrix-backend/backend/supabase/migrations/20260609_reconcile_customers_schema.sql),
  [20260908_customer_organization_ownership.sql](../../visa-matrix-backend/backend/supabase/migrations/20260908_customer_organization_ownership.sql),
  [20260522_enterprise_auth_system.sql](../../visa-matrix-backend/backend/supabase/migrations/20260522_enterprise_auth_system.sql),
  [20260524_employee_identity_hierarchy.sql](../../visa-matrix-backend/backend/supabase/migrations/20260524_employee_identity_hierarchy.sql),
  [20260406_extend_invoices_for_visa_pricing.sql](../../visa-matrix-backend/backend/supabase/migrations/20260406_extend_invoices_for_visa_pricing.sql),
  [20260406_visa_fees_import_access.sql](../../visa-matrix-backend/backend/supabase/migrations/20260406_visa_fees_import_access.sql),
  [20261123_tenant_ownership_and_rls_repair.sql](../../visa-matrix-backend/backend/supabase/migrations/20261123_tenant_ownership_and_rls_repair.sql),
  [20260323_hr_core_module.sql](../../visa-matrix-frontend/visa-matrix-frontend/supabase/migrations/20260323_hr_core_module.sql),
  [20260325_hr_enterprise_service_layer.sql](../../visa-matrix-frontend/visa-matrix-frontend/supabase/migrations/20260325_hr_enterprise_service_layer.sql).

## Completion boundary

This document proposes a canonical target and isolates the approvals needed
before executable DDL. It does not alter source, historical migrations,
Staging, or Production. No SQL syntax, live tenant isolation, or database
relationship has been verified against a connected database.
