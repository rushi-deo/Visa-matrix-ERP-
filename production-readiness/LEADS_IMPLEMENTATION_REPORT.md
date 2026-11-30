# Leads Module Implementation Report

**Status: PARTIALLY IMPLEMENTED locally; Leads data access remains BLOCKED.**  
**Scope:** local application code and synthetic tests only. No Supabase connection, SQL execution, migration, staging/production change, commit, or deployment occurred.

## Summary

The Leads/CRM frontend now uses the authenticated backend API rather than direct Supabase CRUD against `public.leads`; the shared CRUD service wrappers use the API client, while unsupported UI write controls are disabled. The existing Express route family and NEXUS integration remain in place. The API deliberately fails closed before repository access because the supplied production snapshot does not establish a trusted owner/tenant relationship, effective write permissions, or a full deployed schema contract.

`new_applications` remains the supplied-production prospect-record candidate, not an independently verified canonical Leads table. No table was created, renamed, deleted, or copied.

## Feature status

| Feature | Status | Result |
|---|---|---|
| Authenticated frontend Leads transport | **IMPLEMENTED** | CRM, Loveable Leads/pipeline/dashboard readers, and create/update/delete service wrappers use the shared authenticated `apiClient`; direct Supabase Leads CRUD was removed. |
| Canonical `/api/leads` routing | **IMPLEMENTED** | Existing mounted route family is retained; the legacy Leads route is not mounted. Legacy Leads service/controller no longer query Supabase. |
| Server request validation | **IMPLEMENTED** | Strict field schemas, integer ID validation, unknown-field rejection, status `Converted` rejection, and evidence-based DTO mapping are present. |
| Leads list/detail read operations | **BLOCKED** | Authenticated reads require explicit `leads:view`, then return 503 before repository access because row ownership/tenant isolation is unverified. |
| Create/update/delete | **BLOCKED** | All write routes validate then return 503. No verified create/edit/delete Leads permissions or trusted ownership field exists. |
| CRM write controls | **IMPLEMENTED** | Add, Save, Schedule, and Convert submit paths are disabled or removed from the older CRM; the newer Leads list action is disabled and the Lead detail view is read-only. |
| Search/filter behavior | **PARTIALLY IMPLEMENTED** | Query validation exists; execution is unavailable until safe read access is established. |
| Status transitions | **PARTIALLY IMPLEMENTED** | `"Converted"` is rejected to prevent a false conversion. Other allowed values/transitions are not enumerated because no approved status contract exists; writes remain blocked. |
| Scheduling and notes | **BLOCKED** | CRM shows an explicit unsupported message; consultation date/notes are not sent or persisted. |
| Lead-to-customer/application conversion | **BLOCKED** | No verified customer link, duplicate resolution, idempotency, transaction, or lead/application relationship supports a safe conversion. |
| NEXUS Leads actions | **PARTIALLY IMPLEMENTED** | `lead.get`/`lead.list` retain service auth, user JWT, explicit `leads:view`, and the same Leads service; blocked reads preserve HTTP 503. |
| Durable Leads audit events | **BLOCKED** | Audit table/contract is unresolved. Existing request logging is not represented as a resource-level audit event. |
| Tenant isolation proof | **BLOCKED** | Tests assert both tenant contexts are denied before repository access; there is no verified owner relation against which to prove an allowed tenant and denied cross-tenant record. |

## Data contract in code

The validator/mapping boundary recognizes only the supplied `new_applications` fields:

| CRM/API field | Reported storage field | Notes |
|---|---|---|
| `leadName` | `customer_name` | DTO does not expose unrelated sensitive fields. |
| `email` | `email` | |
| `phone` | `phone` | |
| `interestedCountry` | `destination_country` | Text field per supplied schema; no country FK is assumed. |
| `leadSource` | `lead_source` | |
| `assignedAgent` | `agent_assigned` | Free text only; not an authenticated user identity or authorization input. |
| `visaType` | `visa_type` | No catalog relationship is assumed. |
| `status` | `status` | No enumerated lifecycle is assumed; `"Converted"` is rejected. |

`passport_number` is excluded from CRM DTOs. `consultationDate`, schedule notes, client-supplied identity/tenant fields, and conversion/customer-link fields are not supported by this API boundary.

## Security behavior

- Protected API routes use the established JWT authentication middleware.
- Read routes require the exact `leads:view` permission check; a role name such as Super Admin does not bypass this check.
- Writes fail closed; no create/edit/delete permission identifiers were invented.
- No request-body user/organization value is used as ownership.
- Leads service/repository methods throw a 503 before any Leads database operation.
- NEXUS calls the same Leads service and does not have a separate data-access path.
- The standard existing authentication middleware continues to load the profile and permissions using the backend's established server-side Supabase client. No Leads repository operation uses service-role access to read or mutate lead rows.
- UI-facing 503 errors use a generic temporary-unavailability message; they do not disclose owner, tenant, or permission implementation details.
- Newer Lead list/detail routes read through the authenticated Leads API and do not display mock Lead data after API failures. Simulated Lead detail actions were removed.

## Files created or modified for this Leads work

**Created**
- `production-readiness/LEADS_API_CONTRACT.md`
- `production-readiness/LEADS_IMPLEMENTATION_REPORT.md`
- `production-readiness/LEADS_SECURITY_TEST_REPORT.md`
- `visa-matrix-backend/backend/src/modules/leads/lead.access.js`
- `visa-matrix-backend/backend/src/modules/leads/lead.authorization.js`
- `visa-matrix-backend/backend/src/modules/leads/lead.validation.js`
- `visa-matrix-backend/backend/test/leads-api.test.js`
- `visa-matrix-frontend/visa-matrix-frontend/src/services/leadsApi.js`
- `visa-matrix-frontend/visa-matrix-frontend/src/services/leadsApi.test.js`
- `visa-matrix-frontend/visa-matrix-frontend/src/services/leads-ui.test.js`

**Modified**
- `production-readiness/LEADS_DATA_MODEL_DECISION.md`
- `production-readiness/REMEDIATION_TRACKER.md`
- `visa-matrix-backend/backend/src/controllers/leadController.js`
- `visa-matrix-backend/backend/src/modules/integrations/nexus.controller.js`
- `visa-matrix-backend/backend/src/modules/integrations/nexus.routes.js`
- `visa-matrix-backend/backend/src/modules/leads/lead.repository.js`
- `visa-matrix-backend/backend/src/modules/leads/lead.routes.js`
- `visa-matrix-backend/backend/src/modules/leads/lead.service.js`
- `visa-matrix-backend/backend/src/services/leadService.js`
- `visa-matrix-backend/backend/test/nexus-routes.test.js`
- `visa-matrix-frontend/visa-matrix-frontend/src/Pages/CRM.jsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/components/common/ModulePage.tsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/components/profiles/ProfileDetailPage.tsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/routes/_app.crm.leads.tsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/routes/_app.crm.pipeline.tsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/routes/_app.dashboard.tsx`
- `visa-matrix-frontend/visa-matrix-frontend/src/loveable/services/profile-detail.service.ts`
- `visa-matrix-frontend/visa-matrix-frontend/src/services/api.js`
- `visa-matrix-frontend/visa-matrix-frontend/src/services/leads.service.js`

Unrelated pre-existing worktree changes were not modified as part of this Leads implementation.

## Validation results

- Backend full tests: **33 passed, 0 failed**.
- Focused backend Leads/NEXUS tests: **10 passed, 0 failed**.
- Frontend focused Leads API/UI tests: **6 passed, 0 failed**.
- Frontend full tests: **10 passed, 0 failed**.
- Backend lint: **passed**.
- Backend build check: **passed**, syntax checked 245 JavaScript files.
- Frontend lint: **passed**.
- Frontend typecheck: **passed**.
- Frontend production build: **passed**, with the existing large-chunk warning (1,500.24 kB minified JS chunk).
- `git diff --check`: **passed**.
- Migration static checker: **exits 1 with 69 historical review findings** (59 backend, 10 frontend), including duplicate migration versions, broad grants/RLS/policy gaps, and unresolved local table definitions. No migration was generated or run.

Exact security-test scope and limitations are in [LEADS_SECURITY_TEST_REPORT.md](./LEADS_SECURITY_TEST_REPORT.md).

## Remaining blockers and next steps

1. Obtain approved, complete schema/constraint/RLS/grant evidence for the actual staging target; confirm the target project identity before any later database action. Supplied production metadata is not staging evidence.
2. Verify whether `new_applications` is the intended prospect store and establish a trusted owner/tenant relation through an existing, evidenced column or reviewed architecture decision.
3. Verify effective `leads:view` assignment and existing write permission identifiers; do not infer permissions from draft migration seeds.
4. Approve writable fields, requiredness, search/status values, and any assignment semantics.
5. Define an auditable, retry-safe conversion contract with customer lookup/linkage and any application creation in an established transaction boundary.
6. Only after those gates are met, implement owner-scoped repository operations and synthetic A/B tenant tests; validate against staging only with explicit human approval. Keep production untouched.
