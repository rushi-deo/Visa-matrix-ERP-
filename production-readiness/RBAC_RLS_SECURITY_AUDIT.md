# RBAC and RLS Security Audit

**Status:** Local source review completed for key auth/NEXUS paths; actual database state and all role workflows remain unverified.

## Latest repository-only remediation addendum

- The selected authorization source is `profiles` → tenant-scoped
  `user_roles` → `role_permissions`; profile role fields and
  `employee_permissions` do not expand authorization.
- `counselor`, `operations`, and `accountant` now map to the approved
  `visa_consultant`, `operations_manager`, and `finance` role keys.
- Organization context is mandatory, including for tenant-local Admin and
  Super Admin roles; no role-name-only cross-tenant bypass remains.
- Application/customer service paths now use authenticated backend APIs.
  Remaining frontend direct Supabase references include country and published
  form-config reads plus HR repositories that query employee, salary, role,
  and permission tables through the anon client. HR repositories also fall
  back to seeded in-memory records when Supabase operations return `null`;
  this path needs a separate tenant/auth remediation before staging.
- Finance request fields are explicitly allowlisted; communication recipient
  lookup and parent relationships are tenant-checked; document upload
  metadata failures trigger object cleanup. These are local code/test results,
  not proof of effective RLS or Storage policy.

The latest backend/frontend test, lint, typecheck/build and migration static
check results are in [TEST_RESULTS.md](./TEST_RESULTS.md). This addendum does
not change the release gate below: staging identity, database grants/RLS,
private Storage behavior, platform-wide authorization, and recovery remain
unverified.

## Authentication and authorization evidence

- The primary backend JWT authentication path resolves an access profile rather than trusting role/permission/organization claims alone.
- Backend tests pass for profile lookup failure being denied, unsupported signing algorithms being rejected, and NEXUS requests requiring both service authentication and a bearer user token.
- NEXUS endpoints also require an endpoint-specific permission name and strict request-body validation.
- Tenant helper tests cover matching/missing organization, missing resource ownership, cross-organization access, server-derived owner assignment, client-forged organization rejection, and normalized admin role behavior.
- User-scoped Supabase access test verifies it never falls back to the service-role key.
- These are local unit/API tests; no actual Supabase profile/role schema or staging user classes were exercised.

## Local migration evidence requiring reconciliation

| Evidence | Security consequence if applied | State |
|---|---|---|
| `20260311_visa_matrix_erp_core.sql` disables RLS for countries, visa types, customers, applications, documents, payments, workflows, tasks, and notifications | Direct Supabase/PostgREST access can bypass application tenant checks where grants exist | Historical migration source found; live state unknown |
| Same migration grants `anon` and `authenticated` broad DML over business/reference tables and a broad table grant | Excessive privilege exposure; do not reproduce or replay | Historical migration source found; live state unknown |
| `20260406_visa_fees_import_access.sql` grants SELECT to `anon`/`authenticated` and disables RLS | Public pricing-table access is not scoped by RLS | Historical migration source found; live state unknown |
| Frontend application policy migration uses authenticated `USING (true)` for application SELECT | Authenticated users may read all rows if that migration/policy remains effective | Local source evidence; live state unknown |
| Core migration creates public document storage policies/bucket behavior; a later private-storage draft removes known policies and changes privacy | Confidential document access risk if historical public configuration remains | Current bucket/policies unverified |
| RBAC histories include UUID/TEXT type divergence and permission naming variations | Incorrect joins or failed authorization depending on which history/seed set is deployed | Local migration history conflict |

No policy or grant was changed in this execution. Historical migrations were not edited because doing so would not repair an already-applied remote schema and could desynchronize migration history. No RLS was disabled by this execution.

## Local authorization logic reviewed

- NEXUS route order is service-secret middleware → JWT authentication → named permission middleware → Zod body validation → controller.
- Sensitive document read/update/delete paths load the document with tenant scope, assert ownership, verify the related application organization, and only then create a short-lived signed URL or delete.
- The NEXUS connector forwards the user bearer token and internal service token over the configured URL. Production configuration now rejects non-HTTPS connector URLs.
- A service-role Supabase client bypasses RLS; every repository route remains security-sensitive even if RLS is enabled.

## Open verification matrix

| Subject | Required evidence |
|---|---|
| Super Admin/Admin/Employee/customer/anonymous access | Synthetic staging users with expected role/permission rows; positive and negative API tests |
| Profiles and user_roles | Actual columns, PK/FK relationships, active/suspended/deleted behavior, role resolution and token revocation |
| Permission evaluation | Confirm exact seeded permission keys against route names; no role-based all-permissions fallback |
| All tenant-owned tables | Verified owner relation and read/write filters for every list/get/create/update/delete path |
| RLS and grants | Actual role privileges, policies, policy predicates, security-definer functions, views, and exposed schemas |
| Browser Supabase access | Confirm only intended public/authenticated access is available under effective grants and RLS |
| NEXUS service token | Rotation, TLS termination, secret storage, constant-time validation, rate limiting, and staging misuse tests |

## Release gate

Do not treat passing unit tests as a substitute for catalog evidence. Before staging acceptance, prove anon cannot access confidential resources, authenticated organization A cannot access organization B, and each user class receives only intended operations. Do not blanket-enable RLS or revoke permissions without mapping dependencies.
