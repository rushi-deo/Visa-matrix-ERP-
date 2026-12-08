# Multi-Tenant Security Report

**Status:** **Not proven in staging; release blocker.** A partial production metadata snapshot has been supplied by the user but was not independently queried. This report distinguishes that snapshot from local application checks and actual database enforcement.

## Local controls observed

- `tenantSecurity.js` rejects missing organization context for non-admin users and rejects resources with no organization ownership.
- Cross-organization resource access is denied by the helper; non-admin payloads cannot select a different organization.
- The customer creation path has focused tests for server-derived tenant ownership and rejection of forged ownership.
- The document service derives document organization from the authorized application during upload. Reads and signed URLs require both document ownership and an application with matching organization ownership.
- Document deletion checks document/application ownership, removes the stored file first, and does not proceed with database deletion when storage removal fails.
- Application, customer, document, and NEXUS service tests pass locally. These tests do not represent a complete staging cross-tenant matrix.

## Critical limitation: service-role access

Backend repositories use the server Supabase client. A service-role key bypasses ordinary RLS enforcement; therefore every service/repository path must enforce authentication, named permission, and organization scope before data access. RLS cannot compensate for a missing server-side check.

## Production metadata supplied (not independently verified)

- The supplied snapshot reports `profiles`, `customers`, `applications`, and `new_applications` present, and `leads`, `organizations`, and `organization_members` absent.
- It reports nullable `applications.user_id uuid`, `created_by uuid`, `organization_id text`, and `customer_id uuid`, but does not establish FK targets or trusted ownership semantics.
- It reports `customers.created_at` in selected ownership-column results but no owner field returned; this is not proof of absence unless that query was exhaustive.
- It reports `new_applications.customer_name`, `converted_to_customer`, and `created_at`; no owner/tenant column or relationship was supplied.

These facts do not prove staging state. They make production tenant isolation for Leads **unproven**: there is no reported organization table, no verified `new_applications` owner relation, and no production `leads` table for the frontend's direct CRUD.

## Entity-by-entity status

| Entity | Local evidence | Staging proof required |
|---|---|---|
| Customers | Tenant helper and create ownership tests; customer service paths reviewed | A/B list/get/create/update/delete tests and actual ownership column/constraint validation |
| Applications | Application module and parent-customer relations present in code; legacy/direct-client paths also exist. Production snapshot reports nullable owner-shaped columns, but no verified FK targets | Confirm authoritative owner derivation, direct Supabase RLS, child records, updates/deletes and ownership change protection |
| Documents | Application-scoped checks and signed URL generation in document service | Private bucket, object policies, A/B URL denial, expired URL, upload/delete negative cases |
| Invoices/quotations | Service/module paths exist; no complete tenant proof | Scope by verified parent owner, cross-tenant read/write/refund/PDF tests |
| Payments | Service/module paths exist; no provider transaction test | Tenant scope, immutable history, refund and duplicate/idempotency tests |
| Tasks/workflows | Organization scope needs verification across repositories and legacy implementations | A/B get/list/update/delete, assignment role and workflow execution tests |
| Leads (`new_applications`) | Backend/NEXUS point at the table; supplied production snapshot reports it exists with partial fields, but owner/tenant relation is unknown. The same snapshot reports `leads` absent | Obtain full schema, owner/FK/data evidence and effective policies; keep direct `leads` writes disabled and do not infer `converted_to_customer` semantics |
| HR/profiles/RBAC | Profile/org/role resolution exists; migration type drift | Cross-organization admin and employee management test; verify privilege escalation is denied |
| Reports/dashboard | Several aggregate queries read business tables | Ensure every aggregation applies organization scope and cannot leak counts or totals |

## Ownership and migration constraints

No default tenant or synthetic owner should be assigned to existing records. Ownership for a child record may only be derived from a verified parent foreign key and trustworthy data. Unresolved records should remain inaccessible until the data owner approves an explicit remediation.

The migration candidate `20261123_tenant_ownership_and_rls_repair.sql` is not approved by this audit. Actual columns, key relations, duplicate/orphan rows, and migration history must be captured on staging first.

## Acceptance criteria

1. Two synthetic organizations with distinct Admin/Employee users and no real customer data.
2. Positive in-tenant read/write operations for authorized roles.
3. Negative cross-tenant reads, search/list filters, updates, deletes, document downloads, invoice/payment lookups, tasks, and administrative operations.
4. Client attempts to forge/change organization ownership denied.
5. Missing owner and inactive account paths fail closed.
6. Verify same results through browser Supabase access, Express API, and NEXUS.
7. Record request IDs and sanitized outcomes without capturing customer documents or secrets.

**Current outcome:** Local helper tests pass. Staging isolation remains **NOT TESTED**; release is blocked.
