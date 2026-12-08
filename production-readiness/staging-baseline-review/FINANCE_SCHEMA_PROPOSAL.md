# Finance Schema Proposal — Review Only

**Status:** Design basis approved for further review; not approved executable DDL.
**Scope:** `visa_fees_import`, quotations/items, invoices/items, and payments.
**Safety:** No Supabase connection, SQL execution, migration, or code change was
performed. Do not copy this proposal into an apply path. Final production SQL
must wait for review and approval of the open decisions below.

## 1. Decisions already approved

- Preserve existing finance APIs and supported fields where possible.
- Use ISO currency codes and explicit tax fields. Do not invent fee values,
  tax rates, exchange rates, or undocumented status transitions.
- Preserve imported fee values and source information.
- New payments require `invoice_id`; `invoice_number` is a business/display
  identifier, not a relationship.
- Keep multiple invoices per application and multiple partial payments per
  invoice. Customer-only invoices may also receive payments.
- `payments.application_id` is nullable and may be populated/reported only
  when the linked invoice has a verified application relationship.
- Never infer invoice links for legacy payments. Preserve unresolved records
  for manual reconciliation.
- Identify conflicts and review a canonical proposal before executable SQL.

## 2. Repository evidence

### `visa_fees_import`

- No reviewed backend or frontend migration creates this table.
- `20260406_visa_fees_import_access.sql` grants access to the presumed table
  and disables RLS, but provides no column or type definition.
- `20260415_relational_pricing_lookup.sql` assumes the table exists and adds
  `country_id uuid`, `visa_type_id uuid`, `country_name text`, and
  `visa_type text`; it does not define the original import contract.
- Runtime pricing reads `country_name`, `visa_type`, `govt_fee`,
  `service_fee`, and `consultation_fee`, and treats their values as numeric.
  Their exact types, currency, import source, source-row key, and provenance
  columns are not established.

### Quotations and item tables

- No reviewed migration creates `quotations`, `quotation_items`, or
  `invoice_items`.
- The application quotation service reads a matching fee row and inserts
  `application_id`, `organization_id`, `country_name`, `visa_type`,
  `govt_fee`, `service_fee`, `consultation_fee`, `total_amount`, and
  `status: "generated"`.
- The mounted quotation module accepts unvalidated request bodies, supports
  optional application/customer parents, and reads item fields
  `quotation_id`, `service_id`, `description`, `quantity`, `unit_price`,
  `gst_percentage`, and `line_total`.
- Quotation-to-invoice code also expects quotation fields `subtotal`,
  `gst_amount`, and `grand_total`, then copies items into `invoice_items`
  using `invoice_id`, `service_id`, `label`, `quantity`, `unit_price`,
  `gst_percentage`, and `amount`.
- These fields are runtime observations, not proof of existing table
  columns, types, keys, or business rules. No authoritative `services`
  catalog was found to support a `service_id` FK.

### Invoices

Two incompatible historical definitions exist:

| Source | Evidence |
|---|---|
| Backend `20260310_auth_and_erp_repair.sql` | UUID `id`; nullable UUID `application_id` and `customer_id`; globally unique text `invoice_no`; `subtotal`, `tax_amount`, `total_amount` as `numeric(12,2)`; text `status` defaulting to `draft`; `due_date`; `paid_at`; timestamps. Parent FKs use `ON DELETE SET NULL`. |
| Frontend `20260318_rbac_multi_org.sql` | Text `id` and `application_id`; `organization_id uuid`; required text `customer`; `amount numeric(12,2)`; currency default `INR`; title-case `payment_status`; invoice/due dates. |
| Backend `20260406_extend_invoices_for_visa_pricing.sql` | Adds country/visa labels, fee components, `gst_percent numeric(12,2)`, and `gst_amount numeric(12,2)` to invoices, without resolving the generic `tax_amount` field. |

The backend UUID definition is the recommended starting point for the
backend/Supabase baseline because mounted backend routes use UUID invoice IDs
and related UUID entities. Do not merge the frontend text-ID contract into
that model. This recommendation does not decide the physical tax fields,
status values, ownership constraints, or FK delete actions.

### Payments

| Source | Evidence |
|---|---|
| Backend `20260310_auth_and_erp_repair.sql` | UUID `id`; nullable `application_id`; amount `numeric(12,2)` default zero; currency default `INR`; text `payment_status` default `pending`; method and provider reference. No invoice FK. |
| Backend `20260311_visa_matrix_erp_core.sql` | Adds `invoice_number`, uses `USD` as currency default, checks `pending/paid/failed`, and creates a unique index on `invoice_number`. The unique index prevents multiple payments for an invoice and conflicts with approved partial payments. |
| Backend routes | The mounted module accepts `application_id` and optional `invoice_number`; a second mounted create path accepts optional `invoiceId`/`invoice_id` without UUID validation. |

## 3. Approved design basis and proposed physical contracts

The user approved this design basis, not the exact physical DDL. The
recommendations below remain blocked on the source/schema and business-rule
decisions listed in sections 5 and 6.

### `visa_fees_import`

- Keep the source/import as the authoritative pricing input; do not recreate
  or transform the original imported values.
- Retain the evidenced catalog references and labels only where the actual
  source permits them: `country_id`, `visa_type_id`, `country_name`,
  `visa_type`.
- Keep fee fields consumed by runtime: `govt_fee`, `service_fee`,
  `consultation_fee`.
- Required before defining exact columns/types: authoritative source
  export/data dictionary, stable source-row identifier, source/provenance
  fields, source currency representation, numeric precision, and whether
  each fee row has one currency. No currency default or conversion is
  proposed.

### `quotations`

- Use a tenant-owned UUID record linked to the application when generated
  from an application. Keep an optional customer parent only if customer-only
  quotation creation is confirmed; if both parents exist, they must refer to
  the same customer and organization.
- Preserve currently observed fee fields and API aliases at the service
  boundary. Candidate runtime fields are `country_name`, `visa_type`,
  `govt_fee`, `service_fee`, `consultation_fee`, and total/tax fields.
- One canonical subtotal/tax/total field contract and one status vocabulary
  must be selected. Runtime currently mixes `total_amount`, `grand_total`,
  `gst_amount`, and `status: "generated"`; do not persist duplicate totals
  solely to make incompatible callers succeed.
- Decide whether application creation must generate a quotation, whether
  retries are idempotent, and whether quotation-to-invoice generation is
  atomic before defining uniqueness or transaction constraints.

### `quotation_items`

- Recommended relationship: required `quotation_id` FK to
  `quotations.id`; tenant ownership is inherited through the parent.
- Runtime-observed fields: `service_id`, `description`, `quantity`,
  `unit_price`, `gst_percentage`, and `line_total`.
- `service_id` has no verified catalog target. Do not add a foreign key until
  its source is identified. Confirm quantity/amount precision, item ordering,
  tax representation, and delete/retention behavior.

### `invoices`

- Recommended identity and core fields: UUID `id`, tenant organization,
  optional UUID `application_id` and `customer_id`, unique `invoice_no`,
  `subtotal`, tax, `total_amount`, status, `due_date`, `paid_at`, and
  timestamps, based on the backend historical contract.
- Keep customer-only invoices valid. If both application and customer are
  set, they must match and share the organization.
- Preserve API aliases such as `invoice_number`, `invoice_code`, `amount`,
  and `grand_total` only through deliberate service mapping; do not add
  duplicate physical columns without a reviewed contract.
- Resolve generic `tax_amount` versus `gst_percent`/`gst_amount`, exact
  status vocabulary/transitions, currency field, and FK deletion behavior.
  Do not calculate tax or invent rates in this proposal.

### `invoice_items`

- Recommended relationship: required `invoice_id` FK to `invoices.id`;
  tenant ownership is inherited through the parent.
- Runtime-observed fields: `service_id`, `label`, `quantity`, `unit_price`,
  `gst_percentage`, and `amount`.
- Resolve item precision, tax aliases, item ordering, `service_id` source,
  and financial-record retention before defining constraints or delete
  actions.

### `payments`

- Required UUID `invoice_id` FK to `invoices.id`; this is the only invoice
  relationship. Do not use a unique invoice number as a payment key.
- Retain UUID `application_id` as nullable reporting compatibility data,
  populated only from the linked invoice's verified application. If a
  caller supplies an application ID, verify exact equality. Customer-only
  invoices produce customer-level payments with no application assignment.
- Require positive payment amount, ISO currency code, and an existing
  payment status. The backend migration supports `pending`, `paid`, and
  `failed`; refund states/flows are not present in the reviewed API or DDL.
- Allow one invoice to have many payments and one application to have many
  invoices. Outstanding balances should be derived from the invoice total
  and verified successful payment amounts, subject to a reviewed status and
  refund contract.
- Remove the historical unique-payment-invoice-number assumption from the
  new baseline. Keep invoice number in responses by joining the linked
  invoice; do not trust a caller-supplied number as the FK.
- For any upgrade path, leave `invoice_id` unresolved for legacy payments
  until manually verified. A fresh baseline may require `invoice_id` on all
  newly created payments.

## 4. Index and integrity recommendations

- Index tenant and parent lookup paths: organization/application/customer
  parents on invoices and quotations; `quotation_id` and `invoice_id` on
  item tables; `invoice_id`, nullable `application_id`, and organization on
  payments.
- Preserve uniqueness of `invoices.invoice_no` if the backend UUID model is
  approved.
- Enforce tenant and parent consistency for linked application/customer/
  invoice/quotation records. Choose delete actions only after financial
  retention is approved; do not cascade-delete paid financial history.
- Do not add uniqueness on `payments.invoice_id`; multiple partial payments
  are required.
- Currency should be an ISO 4217 code with no guessed default. The precise
  database validation strategy and supported-code source need approval.

## 5. Migration dependencies and blockers

Recommended order:

1. Organizations, Auth-linked profiles, RBAC, and tenant-scoped permissions.
2. Reference country/visa catalogs and canonical `form_configs`.
3. Customers and required-ownership applications.
4. The verified read-only pricing import/source contract.
5. Quotations and quotation items.
6. Invoices and invoice items.
7. Payments with required `invoice_id`, after invoices exist.
8. Tenant RLS/grants, API contract tests, and reconciliation/rollback review.

Still blocking executable finance SQL:

1. The source schema/export for `visa_fees_import`, including currency,
   provenance, and source-row identity.
2. A review-approved physical quotation/item schema and whether
   customer-only quotations are supported.
3. One tax field representation and exact invoice/quotation status
   transitions. Refund handling has no existing implementation; approve
   whether refunds are out of scope or require a separate model.
4. Whether invoices must retain a quotation FK and how retries/partial
   quotation-to-invoice conversion are made atomic and idempotent.
5. `service_id` target, item precision, and financial parent delete/retention
   behavior.
6. A verified migration ledger and a non-executing local PostgreSQL syntax
   validation step after SQL is approved and authored.
