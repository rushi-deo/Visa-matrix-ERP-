# Staging Bootstrap Blockers

**Current review:** identity/RBAC decisions, current runtime contracts, and the
uniquely versioned comment-only baseline review are superseded by
[`staging-baseline-review/BASELINE_MIGRATION_PLAN.md`](./staging-baseline-review/BASELINE_MIGRATION_PLAN.md)
and [`staging-baseline-review/IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md`](./staging-baseline-review/IDENTITY_ORGANIZATION_RBAC_BLOCKERS.md).
This blocker table is retained as historical inventory; it is not the current
migration order or authorization decision.

These are repository-evidenced decisions that prevent a safe executable bootstrap. They are not reasons to guess at schema.

| ID | Blocker | Evidence | Required resolution |
|---|---|---|---|
| B-01 | Supabase version collisions | Five backend version prefixes are duplicated (`20260406`, `20260427`, `20260518`, `20260908`, `20261123`). | Obtain/confirm intended migration ledger and a human-approved ordering/renaming strategy. Do not rename historical files blindly. |
| B-02 | Competing identity systems | Early migrations define `public.users` with a password/role field; later auth uses Supabase `auth.users` and `public.profiles`. Runtime services still query both. | Decide canonical identity mapping and compatibility treatment for all active routes. |
| B-03 | Organization bootstrap and RBAC are not canonical | A one-organization seed exists; role definitions, role level/organization fields, permission uniqueness, and UUID/TEXT migration history differ. | Approve organization onboarding, role identifiers, permission catalog, and seed policy based on active authorization code. |
| B-04 | Customer/application definitions conflict | Multiple CREATE/ALTER histories differ in user/profile/customer relations, status columns, country/visa fields, and owner derivation. | Choose one contract based on active API/frontend use; confirm FK endpoints and status vocabulary. |
| B-05 | Lead source table mismatch | Migration creates `leads`; active backend lead repository targets `new_applications`. | Identify intended table and exact API-used columns; do not rename or fabricate a table. |
| B-06 | Catalog names/contracts diverge | `countries`, `visa_types`, `visa_requirements`, `visa_type`, and `requirements` have competing names and fields. | Select canonical catalog tables/columns without losing imported IDs or country/visa mappings. |
| B-07 | `visa_fees_import` schema absent | No authoritative CREATE TABLE or column-type definition exists; migrations add lookup fields conditionally and grant broad read. | Supply approved source/export schema and pricing data contract. Preserve original fee values and column types; no casts or discount logic. |
| B-08 | Finance child tables absent | Code reads/writes `quotations`, `quotation_items`, `invoices`, `invoice_items`, and `payments`; item table contracts are absent and quotation definitions are incomplete. | Document exact API payloads, price/tax/GST behavior, FKs, and payment/refund lifecycle before schema authoring. |
| B-09 | Workflow/event table mismatch | Runtime uses `workflow_steps` and `application_timeline`; migrations create `workflows`, `application_events`, and status history, with different field contracts. | Select the active workflow/event models and fix runtime/schema compatibility together. |
| B-10 | Form response contract unknown | Runtime uses canonical `form_configs`; no active backend references or migration definition for `form_responses` were found. | Confirm whether responses are supported and, if so, provide the existing API payload and privacy/ownership requirements. |
| B-11 | Audit log has incompatible contracts | `audit_logs` is defined with different actor, entity, before/after, status, and organization columns across migrations and runtime event services. | Select a durable audit record contract and align writes/reads before bootstrap. |
| B-12 | Tenant RLS policy model missing | Tenant repair draft adds `organization_id` and enables RLS but creates no per-table tenant policies; current identity/profile mapping is unresolved. | Verify trusted `auth.uid()` → profile → organization relation and define per-table `USING`/`WITH CHECK` policy ownership without client-supplied tenant IDs. |
| B-13 | Public grants and Storage history | Existing migrations disable RLS, grant broad access, and create public document access. | Decide and test least-privilege direct Supabase policies and private Storage access; reconcile all policies/grants before generating repair DDL. |
| B-14 | HR fields are not a single schema | `profiles`, `branches`, `departments`, employee permissions and role IDs differ across migrations; frontend migration history has TEXT/UUID variants. | Reconcile active HR module queries, identifier types, and organization/branch relationships. |
| B-15 | SQL parser unavailable | `psql` and `pg_format` are not installed; no migration is proposed. | Before an approved migration is authored, use a recognized local PostgreSQL parser/linter and document exact version/results. Do not execute SQL as a substitute. |

## Decision

Do not create or apply an executable bootstrap until blockers B-01 through B-14 are resolved with repository/API contract evidence and the database owner approves the canonical model. B-15 blocks any claim of SQL syntax validation until a candidate exists and a parser is available.
