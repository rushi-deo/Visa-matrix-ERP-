# Staging RLS and Policy Matrix

**Status: policy requirements only; no policies are executable or approved.**  
RLS must be applied only after each object's canonical columns and tenant parent relationships are established.

A partial production snapshot supplied by the user is recorded in `production-readiness/LEADS_DATA_MODEL_DECISION.md`; it is not independently verified and must not be treated as staging catalog evidence.

## Identity and platform roles

| Object group | `anon` | `authenticated` | `service_role` | Tenant/authorization rule | Status |
|---|---|---|---|---|---|
| `organizations` | No access | Read only the caller's own organization if required by a verified UI path; no writes | Backend use only | Organization membership comes from the authenticated user's `profiles` row, never request metadata | Profile/organization provisioning unresolved |
| `profiles` | No access | Read own profile; no direct role, status, organization, or account-security updates | Backend use only | Identity must be `profiles.id = auth.uid()`; self-profile row cannot change tenant or roles | Base table exists in `20260522` migration, but other profile definitions conflict |
| `roles`, `permissions`, `role_permissions`, `user_roles`, `employee_permissions` | No access | No direct table writes; expose only minimal verified role/permission information if required by a specific UI | Backend only | `user_roles → role_permissions` is the authorization source; employee permissions are role-only and direct grants do not expand access. Do not implement a generic platform-wide bypass. | Runtime contract selected; seed and uniqueness contracts conflict |
| `departments`, `branches`, HR records | No access | Same-organization, named permission per operation; sensitive fields require narrower access | Backend only | Parent organization must match caller; manager relationships must be verified | HR frontend repositories currently query tables with the anon Supabase client and fall back to seeded in-memory records on query failure; access/tenant behavior is unverified and blocks staging |

## Tenant-owned ERP objects

| Object group | Required authenticated policy | Insert/update/delete constraints | Status |
|---|---|---|---|
| `customers` | `organization_id` equals the tenant derived from the authenticated profile | `WITH CHECK` enforces the same tenant; frontend list operations now use the authenticated backend API, where tenant context is server-derived. Never accept arbitrary client ownership. | Customer columns have multiple migration contracts; live RLS remains unverified |
| `leads` / `new_applications` | Tenant-scoped reads only | Create/update/delete require confirmed lead table and named permission; frontend writes `leads`, backend writes `new_applications` | **Blocked: incompatible table contracts** |
| `applications` | Tenant-scoped read and writes; any linked customer must have same tenant | Verify linked customer ownership and derive organization server-side; frontend application reads/writes now use the authenticated backend API | **Blocked: application schema/owner FK conflicts; direct-client paths elsewhere remain under review** |
| `documents` | Same-organization row access and verified application parent ownership | Inserted metadata tenant and application must match; download/delete must validate metadata and private Storage object path | **Blocked: exact metadata/path contract and storage policies unresolved** |
| `payments`, `invoices`, `quotations`, item tables | Tenant-scoped reads; writes require finance-specific permission | Customer/application/quotation/invoice parents must all resolve to the same organization; no cross-tenant reassignment | **Blocked: finance table/relationship and amount contracts incomplete** |
| `tasks`, `workflows`, `workflow_steps`, `notifications` | Tenant-scoped rows; recipient-specific notification access | Parent application and assignment ownership must match; create/update actions require named permission | **Blocked: workflow step schema absent and notification access model unclear** |
| `audit_logs`, application event tables | No broad user reads; access only to authorized organization audit surfaces | Inserts are backend-only, append-only where supported; never expose tokens or secrets | **Blocked: audit/event table definitions and runtime writes conflict** |
| `form_configs` | Anonymous/authenticated `SELECT` only for `published` forms if anonymous form use is confirmed; authenticated reads may be scoped by catalog | Writes are backend/admin-permission only; country and visa references must be canonical | Canonical table name confirmed; catalog schema and policy actor remain unresolved |
| `visa_fees_import` | No direct table access to `anon` or `authenticated` | Backend/API read only under verified catalog/pricing authorization; preserve original text values | **Blocked: authoritative table definition unavailable** |
| `countries`, `visa_types`, `visa_requirements`, `visa_rules` | Only verified public reference reads; never anonymous writes | Catalog management requires explicit named permission and validated references | **Blocked: competing object names and field contracts** |

## Storage

| Surface | Required behavior | Status |
|---|---|---|
| `storage.buckets` | `visa-documents` must be private; no public bucket flag | Historical migration marks it public; later draft makes it private |
| `storage.objects` | No public `SELECT`, `INSERT`, `UPDATE`, or `DELETE`; signed URLs only after document row + tenant + parent validation | Runtime uses `applications/{id}/...` paths and 300-second signed URLs; actual bucket visibility and effective policies are unverified |

## Common policy requirements

1. Resolve tenant through trusted `auth.uid()` → `profiles.id` → `profiles.organization_id`. Do not use JWT metadata, query/body `organization_id`, or an unverified `created_by` value as the authority.
2. For child objects, additionally prove the linked customer/application/parent belongs to the same organization; matching only the child row's tenant value is insufficient.
3. `USING` must scope reads and target rows; `WITH CHECK` must scope inserts and post-update values.
4. No `USING (true)` / `WITH CHECK (true)` on business or confidential objects. No catch-all administrator bypass.
5. Grant only the operations required for a documented direct-client path. Backend service-role use bypasses RLS, so every backend route still needs its own authentication, permission, and tenant checks.
6. If SQL cannot express a safe named-permission rule from an established RBAC contract, deny direct table writes and route the operation through an authorized backend service until a reviewed design exists.

## Gate

Do not convert this matrix into SQL until `UNRESOLVED_BLOCKERS.md` is resolved and cross-organization negative tests cover each resource and storage operation.
