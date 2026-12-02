# Tenant Isolation Test Report

**Status:** Local helper/service tests pass; complete tenant isolation is **NOT TESTED** in staging.

## Verified locally

Backend tests exercise:

- Allowing matching organization access and denying missing user/resource ownership.
- Denying cross-organization records and client-forged organization ownership.
- Assigning new customer ownership from server context.
- Preserving the explicit admin helper behavior.
- Document update/signing with caller tenant context.
- Blocking lead writes and tenant-dependent operations while owner evidence is unavailable.

Current backend suite: **37 passed, 0 failed** on Node 24.11.1. These unit/API tests do not prove every repository or direct Supabase policy.

## Unverified entity coverage

| Entity / path | Status | Missing evidence |
|---|---|---|
| Customers | **PARTIAL** | Full A/B list/get/create/update/delete endpoints against verified ownership columns. |
| Applications and children | **NOT TESTED** | Trusted owner FK, cross-tenant search/list/update/delete, invoices/payments/tasks/workflows. |
| Leads (`new_applications`) | **BLOCKED** | Verified owner relation and data mapping; current service fails closed when owner evidence is absent. |
| Documents | **PARTIAL** | Live bucket privacy, A/B object access, signed URL denial/expiry, browser API negative cases. |
| HR / payroll | **NOT TESTED** | Department/organization cross-tenant read/write matrix and direct client access. |
| Reports / dashboards | **NOT TESTED** | Aggregate values and counts scoped to organization. |
| NEXUS | **NOT TESTED** in staging | User organization propagation and cross-tenant behavior for each connector action. |
| RLS/PostgREST | **NOT TESTED** | Effective grants, policies, browser access, and anonymous denial. |

No real customer data or staging environment was accessed. Local service-role usage makes repository authorization checks mandatory even after RLS is enabled.

## Staging acceptance matrix

Create two synthetic organizations with Admin/Employee/customer identities. Verify positive in-tenant operations and negative cross-tenant reads, list/search, mutations, documents, payments/invoices, tasks, dashboards, and NEXUS calls. Also test forged owner IDs, missing owner records, inactive users, and anonymous requests. Retain sanitized outcomes and request IDs only.
