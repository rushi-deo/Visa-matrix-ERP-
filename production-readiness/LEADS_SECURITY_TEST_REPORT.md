# Leads Security Test Report

**Scope:** local synthetic tests only. No Supabase, staging, or production connection was used. This report distinguishes tested fail-closed behavior from security properties that cannot be proven without an approved ownership schema.

## Tests and results

| Area | Test evidence | Result |
|---|---|---|
| Unauthenticated access | GET `/leads` without a bearer token returns 401 before profile lookup | **PASS** |
| Read permission | `authorizeLeadsView` accepts explicit `leads:view`; missing permission and a Super Admin role without the named permission return 403 | **PASS** |
| Input validation | Strict CRM fields, numeric lead IDs, unknown ownership fields, scheduling fields, invalid IDs, and `"Converted"` status are tested | **PASS** |
| Sensitive fields | Lead DTO omits `passport_number` and does not expose a passport alias | **PASS** |
| Write denial | Write middleware returns 503 before a service/repository call | **PASS** |
| Repository/service boundary | Read/write/delete repository entry points throw 503; service calls for two distinct synthetic tenant contexts both fail closed | **PASS** |
| NEXUS | Lead actions use internal service auth, user JWT, and explicit `leads:view`; the controller preserves a blocked Leads 503 | **PASS** |
| Frontend API | Synthetic client verifies GET/POST/PUT/DELETE paths, DTO mapping, numeric IDs, unsupported scheduling/conversion/tenant data rejection, and surfaced 503 errors | **PASS** |
| Cross-tenant record access | No tenant-owned row can be read or changed because no verified owner relation exists | **BLOCKED**; tests confirm denial before repository access, not successful owner scoping against a real schema. |
| Effective production/staging permission grants | Not available from local source or user-supplied snapshot | **BLOCKED** |
| Customer/application conversion and audit persistence | Required FK, transaction, idempotency, and audit schema are unresolved | **BLOCKED** |

### Counts

- Focused backend Leads/NEXUS tests: **10/10 passed**.
- Full backend test suite: **33/33 passed**.
- Focused frontend Leads service tests: **3/3 passed**.
- Full frontend test suite: **7/7 passed**.
- Backend lint/build and frontend lint/typecheck/build: **passed**.

The backend tests use the repository test environment and synthetic/local test fixtures. An unauthenticated route test exits before profile lookup; there is no Leads test pointed at a hosted Supabase project.

## Security controls implemented

1. All mounted `/api/leads` routes require the existing JWT authentication middleware.
2. List/detail require exact `leads:view` membership in the authenticated permission set; a role label alone is insufficient.
3. Unknown body fields are rejected, including client-supplied ownership identifiers.
4. Lead IDs are validated as positive integers, matching the supplied production `new_applications.id` type.
5. Reads and all writes stop before repository access with an explicit 503 until owner/tenant and permission contracts exist.
6. NEXUS delegates to the same module service and preserves the 503 boundary.
7. DTO output excludes passport data; the frontend does not log personal lead payloads.
8. The Loveable Leads and pipeline pages surface load failures, and dashboard aggregation handles a Leads failure separately instead of disguising it as a successful empty result.

## Residual risk and limits

- The supplied production metadata has not been independently queried and is not staging evidence.
- The `leads:view` identifier is present in repository permission evidence, but effective production/staging role assignments remain unverified.
- There are no evidenced Leads create/edit/delete permission identifiers.
- `new_applications` has no owner/tenant FK in the supplied evidence; `agent_assigned` is free text and cannot be used for access control.
- The Leads repository intentionally performs no Supabase data operation. Standard existing auth middleware still loads profile/role permission data using the existing server-side client; this is separate from Leads row access.
- No persistent Leads resource audit event is written while operations are blocked. Existing HTTP/request logs are not equivalent to an audit record.
- Synthetic tenant A/B tests prove both requests remain blocked; they do not prove working multi-tenant isolation after a future enablement.

## Required gate before enabling access

Obtain approved schema/constraint and effective permission evidence; define a trusted owner/tenant derivation and approved per-operation permission set; approve audit and conversion semantics; then add tests that create/list/update/delete synthetic tenant A rows while proving tenant B cannot observe or mutate them. Only an explicitly authorized staging run may validate staging behavior. Production must remain untouched.
