# RLS Security Implementation Status

**Status:** **FAIL / BLOCKED** — historical unsafe policy/grant source exists; no complete live-safe replacement can be authored without the actual schema and access paths.

## Local migration evidence

- `20260311_visa_matrix_erp_core.sql` disables RLS on sensitive business tables and grants broad DML to `anon` and `authenticated`; it also includes broad table grants.
- Frontend `20260330_applications_insert_policy.sql` contains an authenticated all-row SELECT condition (`USING (true)`).
- `20260406_visa_fees_import_access.sql` grants public/authenticated SELECT and disables RLS.
- The enterprise auth migration enables RLS and adds selected profile/organization/RBAC policies, but does not cover every business table.
- `20261123_tenant_ownership_and_rls_repair.sql` is an unapplied draft that enables RLS/revokes selected direct grants but does not supply a complete replacement policy set.

These are source observations only. Effective staging/production grants and policies are **NOT TESTED**.

## Coverage matrix

| Surface | Required policy invariant | Status |
|---|---|---|
| Profiles / roles / departments | Own profile; organization and role scoped admin access; deny anonymous access | **BLOCKED** on actual keys/roles/grants |
| Customers / leads | Organization isolation; customer self-access only through verified identity | **BLOCKED**; lead owner relation unresolved |
| Applications | Customer/organization ownership; explicit read/write operation checks | **BLOCKED**; owner FK unverified |
| Documents / storage | Application owner and tenant match for metadata and objects | **FAIL** in historical public config; actual live state unknown |
| Payments / invoices / quotations | Parent owner, role, and operation-specific checks | **BLOCKED**; complete ownership graph unverified |
| HR / payroll | Organization and department access with least privilege | **BLOCKED**; overlapping migration schemas |
| Notifications / audit / workflows / tasks | Organization/user scoping and immutable audit semantics | **BLOCKED**; policy and write paths need live validation |
| Reference data | Explicitly approved public/authenticated read; no broad writes | **NOT TESTED** against effective grants |

## Why no full replacement SQL was prepared

RLS policies must match actual FK targets, user/profile identity, organization ownership, and whether browser clients access the database directly. Backend service-role clients bypass RLS and still require explicit application authorization. Guessing policy expressions or granting access to repair broken frontend paths would risk either lockout or cross-tenant exposure.

No RLS was disabled or changed by this execution; no SQL was applied. Next, capture staging catalog/policy/grant evidence, implement additive reviewed policies locally, and run allowed/denied tests with synthetic tenants before requesting write approval.
