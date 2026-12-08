# Identity, Organization and RBAC Reconciliation

**Scope:** identity, organization ownership, roles, permissions and user-role
assignment only.  
**Status:** canonical identity/RBAC decisions approved; Phase 2 runtime paths
use Auth-linked profiles, tenant-scoped `user_roles`, and role-derived
permissions. Database state remains unverified and executable migrations
remain blocked.  
**Boundary:** repository code and migration review only. No Supabase
connection, catalog query, SQL execution, or historical migration edit was
made. Phase 2 runtime changes are summarized below.

## Latest approved provisioning direction (2026-12-08)

- Super Admin provisions organizations; authorized tenant Admins invite
  employees only within their organization.
- Employee onboarding uses secure Auth invitation/activation, not a
  generated temporary password.
- Invites may redirect only to explicitly configured HTTPS URLs; expiry is
  configurable with a seven-day default. Revoke/resend/retry must be
  idempotent. Pending profiles have no protected access or effective role
  permissions until invite acceptance and profile activation are verified.
- Provisioning must be auditable and recoverable after partial Auth/profile/
  role failure; never grant access to an orphaned or incompletely provisioned
  account.
- Platform organization provisioning and authorization of the first tenant
  Admin are restricted to a configured, verified Auth UUID/allowlist.
  Tenant Admin invitations remain within the actor's organization.
- A tenant-owned invitation/provisioning record is approved if no suitable
  authoritative table exists. It must track tenant, email, invited role,
  inviter, lifecycle/expiry, acceptance/revocation, retries, and sanitized
  provisioning errors. No `user_roles` grant or protected access is allowed
  before verified acceptance, Auth identity, profile linkage, and
  organization-scoped role assignment.
- Redirects must be configured HTTPS URLs; seven days is the approved
  default expiry. Exact lifecycle transitions, activation verification/
  callback, retry/backoff ceiling, provider expiry alignment, audit event
  contract, and deployment configuration values remain open.
- The approved role-only contract remains authoritative:
  `user_roles → roles → role_permissions → permissions`; direct
  `employee_permissions` grants do not expand authorization.

## 1. Reference map

### Backend

| Active or legacy path | Current references and behavior |
|---|---|
| [`src/server.js`](../../visa-matrix-backend/backend/src/server.js) | Mounts `modules/auth/auth.routes.js` at `${apiPrefix}/auth`, `modules/users/user.routes.js` at `/users`, and `modules/admin/admin.routes.js` at `/admin`. The older `src/routes/authRoutes.js` and `src/routes/adminRoutes.js` are not mounted here. |
| [`src/modules/auth/auth.repository.js`](../../visa-matrix-backend/backend/src/modules/auth/auth.repository.js) | Uses Supabase Auth admin and password sign-in, and looks up profiles by email/Auth UUID. The public registration endpoint is blocked before provisioning because the request has no trusted organization source; any future provisioning path must create `profiles.id = auth.users.id` and assign an authorized role. |
| [`src/modules/auth/auth.service.js`](../../visa-matrix-backend/backend/src/modules/auth/auth.service.js) | Public registration retains its API shape but fails closed because it has no trusted tenant source. Login reads the Auth-linked profile and signs the existing custom JWT from the profile's `user_roles` assignment and its role permissions. |
| [`src/modules/auth/auth.validation.js`](../../visa-matrix-backend/backend/src/modules/auth/auth.validation.js) | Registration accepts role strings `admin`, `agent`, `case_manager`, `accountant`; defaults to `agent`. It accepts no organization/invitation identifier. Login accepts email/password. |
| [`src/modules/auth/auth.controller.js`](../../visa-matrix-backend/backend/src/modules/auth/auth.controller.js) | Returns the existing common response envelope for registration/login/current-user; this and the JWT response are to remain API-compatible. |
| [`src/middleware/rbac.middleware.js`](../../visa-matrix-backend/backend/src/middleware/rbac.middleware.js) | Protected API path loads the Auth-linked profile and organization-scoped `user_roles → roles → role_permissions → permissions`; profile role columns and direct employee permission grants are not authorization sources. Missing organization context fails closed. |
| [`src/middleware/authenticationMiddleware.js`](../../visa-matrix-backend/backend/src/middleware/authenticationMiddleware.js) | Alternate legacy JWT middleware is not imported by the active `src` routes. It reads profile account-state fields and authorizes from JWT claims; do not treat it as an approved path for newly mounted tenant endpoints without review. |
| [`src/modules/admin/admin.repository.js`](../../visa-matrix-backend/backend/src/modules/admin/admin.repository.js) | Lists Auth-linked profiles by `organization_id`, maps the singular role from `user_roles → roles`, and replaces the profile's role assignment only after checking profile and role tenant ownership. API compatibility aliases are projections, not profile columns. |
| [`src/modules/admin/role.repository.js`](../../visa-matrix-backend/backend/src/modules/admin/role.repository.js) | Role list/ID lookup/update and role assignment are organization-scoped. Role resolution uses the assignment/role ID rather than an unscoped role-name lookup. The returned API `code` is synthesized from `name`. |
| [`src/modules/admin/permission.repository.js`](../../visa-matrix-backend/backend/src/modules/admin/permission.repository.js) | Effective authorization reads `user_roles → role_permissions → permissions`; permission catalog reads remain global. Historical `employee_permissions` rows are not merged into authorization. |
| [`src/middleware/permission.middleware.js`](../../visa-matrix-backend/backend/src/middleware/permission.middleware.js) | Uses the permissions attached by the authenticated request path; permission IDs/names and role aliases must continue to resolve to the existing permission-name API. |
| [`src/services/employeeService.js`](../../visa-matrix-backend/backend/src/services/employeeService.js) and [`src/utils/employeeHierarchy.js`](../../visa-matrix-backend/backend/src/utils/employeeHierarchy.js) | Employee provisioning uses Auth plus a profile with `id = auth user id` and the trusted actor's organization, and assigns roles through `user_roles`. Employee authorization does not use direct grants or profile role state. |
| [`src/modules/reports/report.repository.js`](../../visa-matrix-backend/backend/src/modules/reports/report.repository.js) | Reads tenant-scoped profiles and projects the role through `user_roles → roles`; it does not select the historical profile role column. |
| [`src/modules/users/user.repository.js`](../../visa-matrix-backend/backend/src/modules/users/user.repository.js), [`src/modules/users/user.service.js`](../../visa-matrix-backend/backend/src/modules/users/user.service.js), [`src/modules/users/user.routes.js`](../../visa-matrix-backend/backend/src/modules/users/user.routes.js) | Mounted `/api/users` is profile-backed and resolves role data through `user_roles`; response aliases remain for API compatibility. It does not query the legacy credential-bearing `users` table. |
| [`src/services/authService.js`](../../visa-matrix-backend/backend/src/services/authService.js), [`src/routes/authRoutes.js`](../../visa-matrix-backend/backend/src/routes/authRoutes.js), [`src/controllers/authController.js`](../../visa-matrix-backend/backend/src/controllers/authController.js), [`src/middleware/adminAuth.js`](../../visa-matrix-backend/backend/src/middleware/adminAuth.js) | Legacy authentication uses `public.users.password`, local password hashing, a hard-coded email allowlist, and a separate token flow. The legacy auth router is not mounted by `src/server.js`; do not use it as the new Auth contract. |
| [`src/config/rbac.js`](../../visa-matrix-backend/backend/src/config/rbac.js) | Canonical roles include `Visa Consultant` and `Operations Manager`; approved aliases map `counselor → visa_consultant`, `operations → operations_manager`, and `accountant → finance`. Backend and frontend use the same normalized keys. |
| [`src/routes/employeeRoutes.js`](../../visa-matrix-backend/backend/src/routes/employeeRoutes.js), [`src/modules/admin/admin.routes.js`](../../visa-matrix-backend/backend/src/modules/admin/admin.routes.js) | Role changes accept a single UUID `roleId`; role and permission IDs are validated as UUIDs. The client API therefore exposes a singular role even though historical `user_roles` supports many-to-many assignments. |

### Frontend

| Active or legacy path | Current references and behavior |
|---|---|
| [`src/services/authService.js`](../../visa-matrix-frontend/visa-matrix-frontend/src/services/authService.js) | Uses the backend `/auth/login`, `/auth/register`, `/auth/logout`, `/auth/me` API. It expects `{token,user,session}`; registration accepts role as a string. |
| [`src/context/AuthContext.jsx`](../../visa-matrix-frontend/visa-matrix-frontend/src/context/AuthContext.jsx) | Stores `user.id`, role, `roleId`, permissions and organization fields; calls current-profile and admin RBAC APIs. User identity aliases are retained for compatibility, but missing organization context is not replaced with a fabricated slug. Admin role assignment is singular. |
| [`src/services/adminService.js`](../../visa-matrix-frontend/visa-matrix-frontend/src/services/adminService.js), [`src/Pages/Admin.jsx`](../../visa-matrix-frontend/visa-matrix-frontend/src/Pages/Admin.jsx) | Calls `/admin/roles`, `/admin/permissions`, role-permission endpoints and `/admin/users/:id/role` with one `roleId`. These routes are the current database-backed RBAC interface. |
| [`src/data/accessControl.js`](../../visa-matrix-frontend/visa-matrix-frontend/src/data/accessControl.js) | Normalizes the approved role aliases for UI access. The newly mapped consultant/operations keys have no invented static permission grants; frontend visibility is not an authorization source. |
| [`src/loveable/lib/auth.tsx`](../../visa-matrix-frontend/visa-matrix-frontend/src/loveable/lib/auth.tsx) | Alternate frontend auth provider uses the same API auth service; normalizes user ID from `id`, `userId`, JWT `userId` or `sub`, and reads role/permission claims for display/access checks. |

No direct frontend Supabase `.from()` or `supabase.auth` calls against
`auth.users`, `profiles`, `users`, `organizations`, `roles`, `permissions`, or
`user_roles` were found under `src`; the active frontend uses backend APIs.
Legacy frontend migrations are separate historical inputs, not active code.

## 2. Schema evidence from historical migrations

These are repository definitions, not claims about the live Staging catalog.

| Object | Historical columns, types, keys and constraints | Conflict / contract conclusion |
|---|---|---|
| `auth.users` | Supabase-managed; no repository `CREATE TABLE`. Auth SDK calls use Auth user UUID `id`, email and Auth-managed password. `20260522` references `auth.users(id)`. | Preserve the managed schema. Never create or copy credentials into `public`. |
| `public.users` | `20260310`: `id uuid` PK/default `gen_random_uuid()`, `full_name text NOT NULL`, `email text NOT NULL UNIQUE`, `password text NOT NULL`, `role text NOT NULL DEFAULT 'customer'`, timestamps. FK `role → roles(name)`, but the same migration does not make `roles.name` unique, so that FK is not a sound fresh-install contract. `20260318` adds UUID `organization_id` and references `users` from application/notification records. | Legacy and credential-bearing; not canonical. Mounted user APIs still depend on it, which blocks dropping it until those APIs are adapted. |
| `profiles` (early) | `20260518_create_profiles_table.sql`: `id uuid` PK with no Auth FK; nullable `auth_user_id uuid`; `full_name text`, `email text UNIQUE`, `phone text`, `role text DEFAULT 'user'`, `is_active boolean DEFAULT true`, timestamps. | Does not establish Auth identity equality or tenant membership. |
| `profiles` (enterprise) | `20260522`: `id uuid` PK/FK to `auth.users(id) ON DELETE CASCADE`; `organization_id uuid NOT NULL` FK to organizations (cascade); `email text NOT NULL UNIQUE`; `full_name`, `first_name`, `last_name`, `avatar_url`, `phone` are `text`; `department_id`, `branch_id`, `reporting_manager_id`, `role_id` are `uuid`; `status text NOT NULL DEFAULT 'pending'` with a five-value check; `is_active boolean NOT NULL DEFAULT true`; `last_login_at`, `last_active_at`, `locked_until`, `password_changed_at`, `password_expires_at` are `timestamptz`; `login_count`, `failed_login_attempts` are `integer`; `is_locked`, `force_password_change` are `boolean`; `timezone`, `language` are `text`; `metadata jsonb`; `created_by uuid`; `created_at`, `updated_at timestamptz NOT NULL`. FKs exist for organization (cascade), department (set null), role (set null), reporting manager (set null); `branch_id` is declared here without its FK. `20260524` creates branches, adds `employee_code text`, `designation text`, `joining_date date`, a partial unique `(organization_id, employee_code)` index and `branch_id → branches(id)` FK. | Selected base for identity and tenant membership. It has no `user_id` or text `role` column; `role_id` duplicates role data also represented by `user_roles` and must not be a second authorization authority. |
| `organizations` | `20260518`: UUID PK/default, `name text NOT NULL UNIQUE`, `slug text UNIQUE`, status text default active, timestamps; profile FK in that migration uses `ON DELETE SET NULL` and seeds a fixed Visa Matrix organization. `20260522` adds `description text`, status check `active/inactive/suspended`, and timestamps while retaining UUID PK, unique name/slug. Frontend `20260318` instead has a generated slug, `is_external boolean`, and `created_at`; it is not the selected contract. | Select UUID ID, unique name and slug, enterprise status; don't seed a fixed organization. Deletion behavior remains unresolved because history conflicts and status-based deactivation is present. |
| `roles` | `20260310`: `id uuid` PK, `code text NOT NULL UNIQUE`, `name text NOT NULL` but not unique, description and timestamps; seeds role names. `20260522`: `id uuid` PK, `organization_id uuid NOT NULL` FK to organizations, name, description, `level integer` with 0–4 check, active/inactive status, `created_by uuid`, timestamps; unique `(organization_id,name)`. Frontend `20260318` has globally unique names and UUID IDs; frontend `20260325` uses text IDs. | Select the 20260522 organization-scoped UUID roles. Do not store `code` as a required column; backend derives API code from name. |
| `permissions` | `20260515`: `id uuid` PK, `name text NOT NULL UNIQUE`, description, `module/action text NOT NULL`, timestamps and unique `(module,action)` index. `20260522`: UUID ID, nullable `organization_id uuid` FK, name/description/module/action/status/timestamps and unique `(module,action,organization_id)`; it seeds permissions separately for a default organization. Frontend `20260325` uses text IDs. | Select a global UUID catalog because mounted permission APIs and repositories read permissions globally and use UUID IDs. New baseline does not use the per-organization seed shape. |
| `user_roles` | `20260515` and `20260522`: `id uuid` PK; `user_id uuid`, `role_id uuid`; FKs to `profiles(id)` and `roles(id)` with cascade; unique `(user_id,role_id)`. `20260522` also has `assigned_by uuid`, `assigned_at`, `created_at`, `updated_at`. This schema permits multiple roles per profile. | Current client/API performs single-role replacement and `.maybeSingle()` reads. New baseline selects one role assignment per profile, requiring a unique `user_id` invariant; this differs from the historical composite-only uniqueness. |
| `role_permissions` | UUID ID, UUID `role_id` FK to roles, UUID `permission_id` FK to permissions, unique `(role_id,permission_id)` in backend migrations. Frontend historical IDs/types and relation shape differ. | Select the backend UUID pair mapping to tenant-scoped roles and the global permission catalog. |
| `employee_permissions` | `20260522`: UUID ID, `employee_id uuid` FK to profiles, `permission_id uuid` FK to permissions, grantor/time/expiry fields, unique `(employee_id,permission_id)`. | Historical direct-grant table only. Approved runtime authorization is role-based; these rows do not expand permissions. Baseline retention/disposition remains a data-governance decision. |
| `departments` / `branches` | `20260522` departments use UUID ID and organization FK; organization/name unique index, with global unique `code`. `20260524` branches use UUID ID and organization FK, organization/name unique index; profiles have UUID department/branch references. | Keep these organization-owned references if the employee module remains in the baseline. Department code uniqueness scope and organization-delete behavior require review. |

## 3. Approved canonical identity/RBAC contract

1. Auth credentials stay exclusively in Supabase `auth.users`; application
   identity is a one-to-one profile keyed by the same UUID.
2. `profiles.organization_id` is the sole tenant membership and is required.
   All organization IDs in backend/API data are UUIDs; slugs are labels, not
   security identifiers.
3. Roles are UUID rows scoped by organization. A role is looked up by
   `role_id` within the actor/profile's organization; never resolve an
   authorization role by an unscoped name.
4. Permissions are a global UUID catalog. Authorization is based on
   `role_permissions`; employee-specific direct grants are excluded.
5. `user_roles` is the authoritative role assignment relation. The active
   user-management API is singular, so the baseline will enforce at most one
   assigned role per profile. `profiles.role` and `profiles.role_id` are not
   independent authorization sources; API fields are projected from the
   assignment relation.
6. Preserve current login/request/response/JWT contracts by deriving the
   existing role and permission claims from that verified assignment. All
   protected middleware must use the same tenant-scoped resolver; claims are
   compatibility outputs, not the database source of truth.

The single-role selection is intentional despite historical many-to-many
DDL: current admin/user APIs accept one role ID, map one role in responses,
replace assignments, and auth resolution calls `.maybeSingle()`. The
historical `employee_permissions` table remains schema evidence only; its
rows must not expand effective authorization.

## 4. Required baseline and database convergence (not performed)

- New baseline only; do not edit or reorder historical migrations. Define the
  Auth FK on `profiles.id`, the required organization FK, organization-scoped
  UUID roles, global UUID permissions, `user_roles` FKs and single-user
  uniqueness, and `role_permissions` FKs/unique pair. Do not create
  `public.users`, seed a tenant/admin/password, or recreate managed schemas.
- Replace role lookup by name with the verified profile's `user_roles.role_id`
  and organization-scoped role row. Validate role status and tenant
  equality; resolve permission IDs through `role_permissions`.
- Standardize profile provisioning: Auth user creation plus a trusted
  organization assignment and role assignment. The current public
  registration request has no trusted organization source and its profile
  insert does not provide canonical `id`/`organization_id`; no schema-only
  migration can safely fix this.
- Keep the new `/api/users` repository profile-backed and do not revive the
  local-password auth path. Review legacy `public.users` foreign keys and
  non-mounted consumers before omitting it from a future baseline.
- Do not add `profiles.role` or `profiles.role_id` as authorization sources
  to the baseline. Runtime employee role data is projected from
  `user_roles`; historical columns remain untouched.
- Preserve JWT field names (`sub`, `userId`, `authUserId`, `email`, `role`,
  `permissions`) and API envelopes while deriving their values consistently.
  Map `authUserId` to the Auth UUID, not a missing `profiles.user_id`.
- Keep the frontend free of a fabricated `"visa-matrix"` organization-ID
  fallback; require the actual tenant from a verified profile. Unknown role
  aliases remain unprivileged.
- Ensure profile self-service cannot update organization, role, account
  status, lock state, or other privileged fields. RLS/grants and cross-tenant
  role assignment checks must be designed with the final code paths.

## Phase 2 runtime behavior and organization provisioning

- Mounted `/api/users` reads and updates `profiles`, with profile `id` serving
  as the Supabase Auth UUID. Its existing `items`/`pagination` response and
  user aliases (`id`, `user_id`, `auth_user_id`, `role`, `roleId`) are
  projected from the profile and its single organization-scoped
  `user_roles` assignment. It no longer queries `public.users`.
- Login resolves the profile by the Auth session UUID. Protected request
  authorization, login JWT permissions, and employee permission listing use
  `user_roles` plus the global `permissions` catalog. `profiles.role` and
  `profiles.role_id` are not consulted for authorization.
- Employee permissions are role-based only; `employee_permissions` is not
  merged into effective permissions. `user_roles → role_permissions` is the
  authorization source used by login and protected request paths.
- Approved aliases recognized by backend and frontend include
  `counselor → visa_consultant`, `operations → operations_manager`, and
  `accountant → finance`, plus the existing supported role spellings.
  Consultant and operations roles receive no newly invented static UI grants.
- Public `/api/auth/register` retains its endpoint and request validation but
  returns a forbidden response until a trusted organization provisioning
  mechanism is approved. It does not create an Auth identity or profile with
  a guessed tenant.
- The existing employee provisioning path derives organization ownership
  from the authenticated actor and validates department, role, branch and
  reporting-manager references in that organization. It does not accept a
  client-supplied tenant as authority. It is not a public registration path.

### Safe provisioning direction (approved; implementation details remain open)

Keep unaffiliated public registration disabled. A future onboarding flow
must be initiated by the configured verified platform Super Admin for
organization/first-Admin provisioning, or by an authorized tenant Admin for
employee invitations inside that tenant. Derive organization and role from
trusted server-side records/context, never from a request-body organization
ID, email domain, user metadata, or an unverified JWT claim. Use Supabase
Auth invitation/activation and the approved tenant-owned provisioning record
when no authoritative equivalent exists. This direction does not yet define
the state-transition graph, retry limits, activation callback, or durable
audit event shape. No invitation schema was created by the Phase 2 runtime
changes.

## 5. Remaining blockers

| ID | Blocker | What must be decided or verified |
|---|---|---|
| IR-01 | Organization onboarding and registration | Authority is approved: configured verified Auth UUID/allowlist provisions organizations and authorizes the first tenant Admin; tenant Admins invite only inside their tenant. Configure the verified identity/HTTPS redirects and determine how any existing Auth users without profiles are handled; Staging Auth contents were not inspected. |
| IR-02 | Legacy users table retirement | Mounted `/api/users` is profile-backed, but historical `public.users` definitions and foreign keys remain untouched. Review all non-mounted consumers and baseline dependencies before omitting the legacy table. |
| IR-03 | Historical role seed reconciliation | Runtime aliases are approved, but historical role seeds and role permission grants must be reconciled to canonical organization-scoped roles without granting unapproved permissions. |
| IR-04 | Single-role acceptance | One role assignment per profile is approved for the new baseline. Historical `user_roles` permits multiple roles; verify any retained dataset before enforcing the uniqueness constraint. Staging's reported empty public schema does not verify Auth or historical data. |
| IR-05 | Historical direct-grant table | Runtime authorization ignores `employee_permissions`; baseline disposition and any data-retention requirement for historical rows must be reviewed before deployment. |
| IR-06 | Historical duplicate role state | Runtime authorization and employee role projection now use `user_roles`; historical `profiles.role`/`role_id` columns remain in migration history and are not rewritten. Remove them only in a future reviewed baseline/code transition. |
| IR-07 | Active/disabled state | Pending/incompletely provisioned profiles must have no protected access or effective role. Existing auth paths need consistent acceptance/profile-state enforcement; test login and every protected route before staging. |
| IR-08 | FK delete actions | Profile-to-organization historically uses both `ON DELETE SET NULL` and `ON DELETE CASCADE`; roles/departments cascade. Choose a safe organization lifecycle/delete policy (deactivation is already represented) before finalizing FK actions. |
| IR-09 | Tenant authorization enforcement | Runtime tenant paths fail closed without organization context and role assignment checks are tenant-scoped. Database-level grants/RLS and cross-tenant assignment denial remain unverified and need staging tests. |
| IR-10 | API/JWT alias verification | Preserve the existing `id`, `user_id`, `authUserId`, `role`, and `roleId` response/token fields as projections from Auth UUID, profile, and `user_roles`. Run contract tests against mounted login, `/api/users`, and role-management routes before staging. |

## Validation boundary

Repository/static review does not prove that the local schema was applied or
that Staging Auth contains no users. Existing tests can verify API behavior
with mocks but cannot prove FK, RLS or grant behavior. No executable SQL is
provided in this task; local PostgreSQL syntax/RLS tests remain pending until
the code and the blockers above are reconciled.
