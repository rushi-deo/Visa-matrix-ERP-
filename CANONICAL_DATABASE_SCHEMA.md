# Canonical Database Schema (Proposed)

**Status:** Local application/migration contract only. The live Supabase schema is **NOT TESTED**.

## Identity and authorization

| Entity | Intended relationship / contract |
|---|---|
| `auth.users` | Supabase authentication identity. |
| `profiles` | Application profile associated with an auth identity; organization, status, and profile metadata are expected. Conflicting migrations define generated IDs versus `auth.users`-linked IDs. |
| `organizations` | Tenant boundary for organizations and their profiles/business data. |
| `departments`, `branches` | Organization-scoped employee structures; profile fields reference these entities. |
| `roles`, `permissions` | Role catalog and permission catalog. |
| `user_roles` | User/profile-to-role assignments; the active RBAC middleware resolves roles through this relation. |
| `role_permissions` | Role-to-permission assignments; the active RBAC middleware reads permission names from this relation. |
| `employee_permissions` | Historical/direct employee permission assignment structure; interaction with role permissions needs confirmation. |

## Business data

- **Customers** are related to profiles and organizations in local migrations; local ownership migration quarantines records whose owner cannot be derived safely.
- **Applications** relate to customers and may carry creator/user/organization-shaped columns. The owner source and FK targets are not verified.
- **Documents, payments, invoices, workflows, and tasks** are expected to follow a validated parent application/customer owner. Several local definitions lack tenant ownership.
- **Leads** use `new_applications` in backend code; a verified organization owner is not present in the reviewed local contract.
- Countries, visa types/requirements, pricing, audit logs, and notifications are shared/reference or operational entities whose policy scope must be decided from actual consumers and live schema.
- Dynamic forms use **`form_configs` as the canonical table**. Do not introduce `form_schemas`.

## Schema conflicts requiring reconciliation

1. Multiple profile definitions disagree on ID generation, auth linkage, `user_id`, and role/organization columns.
2. RBAC migrations are split across separate histories; UUID and TEXT identifier types and permission naming differ.
3. Several `CREATE TABLE IF NOT EXISTS` statements leave earlier table shapes unchanged while later SQL assumes newer columns.
4. Business ownership columns are missing or nullable in local history; existing rows must not be assigned to a default tenant.
5. Frontend and backend histories overlap but are not one migration chain.

This document records the target contract to validate, not the current database. Do not infer the live schema from filenames or apply SQL based on this proposal alone.
