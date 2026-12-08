# Authentication and RBAC Remediation

**Status:** Local code remediation implemented; database-backed acceptance **BLOCKED**.

## Runtime model observed

- Supabase Auth validates credentials.
- Backend `rbac.middleware.js` verifies HS256 JWTs, then loads `profiles`, `user_roles`, `roles`, and `role_permissions` from Supabase for current role/permission and organization context.
- NEXUS routes require internal service authentication, user JWT authentication, and a named permission.
- Some legacy middleware/routes coexist and require separate inventory before declaring one authorization path canonical.

## Local defect corrected

Before this change, auth service token signing caught role/permission lookup failures and signed a fallback JWT; repository helpers converted role errors to `null` and permission errors to `[]`. `/me` also converted profile lookup errors into a response based on JWT claims.

Role and permission lookup methods now propagate Supabase errors instead of returning empty results, token signing no longer catches them to issue a fallback token, and `/me` no longer falls back to claims after profile lookup failure. This also makes admin role-permission reads surface database failures instead of returning an empty permission list. A regression test uses a local mock Supabase HTTP server and checks role, permission, and profile lookup failures.

**Validation:** backend test suite 37/37 passed on Node 24.11.1; lint and syntax build-check passed.

## Remaining model decisions

- `signToken` still uses `profiles.role` when no `user_roles` row is returned. This fallback was not removed because migrations conflict on profile shape and registration/role assignment semantics; the live replacement must be confirmed first.
- Registration currently writes profile-shaped data but the reviewed migrations do not establish one consistent automatic `user_roles` assignment flow.
- Local migrations disagree on whether `profiles.id` is generated or linked directly to `auth.users.id`, and whether a separate `user_id` exists.
- Super Admin elevation must be based on a validated, active, organization-scoped role assignment, not user metadata or unverified profile fallback.
- Role alias normalization and permission strings must be reconciled with actual seeded database rows.

## Required before acceptance

1. Confirm live `profiles`, `roles`, `user_roles`, `permissions`, and `role_permissions` columns, constraints, and ID types.
2. Verify registration and administrator provisioning create exactly the intended profile and role assignment.
3. Test active, inactive, suspended, missing-role, and database-unavailable cases using synthetic staging users.
4. Verify super-admin assignment and removal, tenant-scoped permissions, and each legacy route's middleware.
5. Only then remove any compatibility fallback that would break a confirmed deployment contract.
