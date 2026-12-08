# Production Readiness Assessment

**Assessment date:** 2026-11-26  
**Decision:** **NOT PRODUCTION-READY**  
**Staging decision:** **Not ready for migration/deployment** until schema reconciliation and approval gates pass.

## Approved-design implementation gate (2026-12-08)

The latest approved directions are recorded in
[CANONICAL_SCHEMA_DECISIONS.md](./staging-baseline-review/CANONICAL_SCHEMA_DECISIONS.md)
and reflected in the
[baseline migration plan](./staging-baseline-review/BASELINE_MIGRATION_PLAN.md):
UUID lead IDs and profile-backed assignment/display mapping; explicit lead
conversion and the approved status lifecycle; customers separate from Auth
profiles; required customer and organization ownership for applications;
invoice-linked payments that retain application reporting; authenticated HR
APIs without silent mock fallback; Super Admin organization provisioning;
tenant Admin employee invitations; and secure Auth invitation/activation.

Executable migrations and dependent runtime changes remain **blocked** by
the lead write-authorization contract; application delete/dependency
decisions; absent authoritative pricing and quotation/item schemas; tax,
status, refund, item, source and retention decisions (documented in
[FINANCE_SCHEMA_PROPOSAL.md](./staging-baseline-review/FINANCE_SCHEMA_PROPOSAL.md)),
the unmounted `/v1/hr/*` contract and mock-only screen
scope, invitation/provisioning-state and audit persistence, and unverified
RLS/Storage/migration-ledger state. Payment FK intent is approved as required
`invoice_id`; customer-only invoice payments may have no application link, and
legacy rows must not be auto-linked. This lead-authorization review was
documentation-only: no runtime code or migration was changed, and no
database connection or SQL/migration execution occurred.
Documentation-only checks do not validate PostgreSQL syntax or runtime
behavior.

**Staging remains BLOCKED; production remains NOT READY.** Resume schema and
runtime implementation only after the remaining specifications are supplied
and reviewed. Do not treat this repository review as deployment approval.

## Latest repository-only remediation addendum

The Phase 2–7 review preserved the NOT READY decision. Repository changes
align Auth-linked profiles and `user_roles` authorization, approve the stated
role aliases, remove role-only cross-tenant bypasses and direct employee
permission expansion, route application/customer service operations through
authenticated APIs, validate finance request allowlists, align communication
fields/parents, and clean up uploaded objects when metadata creation fails.
Leads remain fail-closed. Historical seeds grant generic `crm:create` and
`crm:edit` to Admin/Super Admin roles, but no lead route maps those
permissions to create/update/assignment; only `leads:view` is explicitly
used for lead reads. The role-permission relation and current permission
repository do not establish organization-consistent, active permission
assignments. Historical migrations grant authenticated SELECT on
`role_permissions` without enabling RLS on that table; the live Staging
grant/policy state was not queried. The Super Admin wildcard cannot replace
a lead tenant predicate. See the lead authorization evidence in
[CANONICAL_SCHEMA_DECISIONS.md](./staging-baseline-review/CANONICAL_SCHEMA_DECISIONS.md).

**Approval gate:** confirm whether the tenant-scoped `Admin` role's existing
`crm:create` may authorize `POST /api/leads` and whether `crm:edit` includes
`PUT` updates and `owner_id` reassignment. Until this mapping is explicitly
approved and enforced with same-organization checks for the actor, lead,
role, and assignee, plus validation of the permission's active state and
global/tenant scope, all lead writes must remain HTTP 503. The platform
Super Admin allowlist does not provide a cross-tenant lead bypass, and the
organization-scoped `Super Admin` role is not implicitly authorized for
leads by its name.

Latest local checks are recorded in [TEST_RESULTS.md](./TEST_RESULTS.md):
backend tests (73), lint and syntax check pass; frontend tests (12), lint,
typecheck and build pass, with the existing large-chunk advisory. Static
review confirms the eight baseline review files are uniquely ordered and
comment-only. No SQL, Supabase connection, migration, Staging/Production
change, backup restore, live RLS test, Storage policy test, or deployment was
performed.

**Current staging decision: BLOCKED.** The review set does not contain
executable DDL. It must not be copied into an apply path until the listed
schema, role-seed, direct-client, finance, audit, Storage, migration-ledger,
and recovery blockers are resolved. Production readiness remains **NOT
READY** pending live verification and operational recovery evidence.

## Severity summary

| Severity | Finding | Status |
|---|---|---|
| Critical | Historical migrations disable RLS and grant broad anon/authenticated access to business tables; actual deployed state is unknown | Open; must reconcile staging catalog before release |
| Critical | Tenant isolation cannot be proven across service-role repositories, data ownership, and browser Supabase paths | Open; no cross-tenant staging suite |
| High | Historical document storage configuration is public/unrestricted; live bucket/policies and signed URL denial are unverified | Open |
| High | Backend/frontend migration histories and actual schema/ledger are unreconciled; priority table/column compatibility unknown | Open |
| High | Full auth role workflows, payments/invoicing/business E2E, backup restore, monitoring, and deployment rollback were not run | Open |
| High | NEXUS deployment/runtime/container health and Node >=24 certification are unverified | Open; local HTTPS guard fixed |
| Medium | NEXUS audit write errors are swallowed in some sensitive controller paths | Open |
| Medium | Remaining frontend direct Supabase country/form and legacy HR access lacks verified RLS; HR also has seeded-data fallback | Open |
| Medium | Frontend bundle emits >500 kB warning; module-splitting not addressed | Open |
| Medium | Upload allowlist checks extension/MIME metadata but does not inspect file signatures or malware | Open |
| Low | Duplicate legacy/module route/service surfaces increase contract drift risk | Inventory only; do not remove without usage evidence |

## Readiness dimensions

| Dimension | Assessment |
|---|---|
| Database integrity | **Blocked** — current columns/types/keys/data constraints are unknown; migration histories conflict |
| Security/RLS/grants | **Blocked** — local history contains unsafe policies/grants; deployed state unverified |
| Authentication | **Partial** — focused local checks pass; real Supabase profile/role schema and account-state behavior untested |
| Authorization/RBAC | **Partial** — named permissions and local negative tests exist; actual permission rows and all user classes untested |
| Multi-tenant isolation | **Blocked** — owner map incomplete; no staging A/B API/RLS proof |
| Backend stability | **Partial** — 22 tests, lint, and syntax check pass; no staging integration or full transaction/error-path tests |
| Frontend integration | **Partial** — 4 tests, lint, typecheck, build pass; mixed API/direct-Supabase routes and staging contracts unverified |
| NEXUS | **Partial** — 200 tests, lint/typecheck/build pass; production HTTPS guard fixed; unsupported local Node version and deployed behavior unresolved |
| Document security | **Blocked** — signed URL checks in code; actual private bucket and object policies unverified |
| Payments/invoicing | **Not verified** — no complete pricing/payment/refund/PDF workflow in staging |
| Performance | **Partial** — frontend chunk warning; load/query/index performance not measured |
| Logging/monitoring | **Partial** — request/correlation/audit infrastructure exists; audit persistence and production alerting not verified |
| Backup/recovery | **Blocked** — no restore test |
| Deployment/rollback | **Blocked** — target provider, health readiness, deployment and rollback not validated |

## Completed local remediation

- Production NEXUS ERP connector configuration rejects HTTP URLs. HTTPS production and HTTP development cases are covered by tests.
- All backend, frontend, and NEXUS local tests/lint/build checks run in this session passed (see `TEST_RESULTS.md`).
- No historical migration was modified; no new executable migration was produced.

## Conditions to change the decision

1. Database owner validates staging project identity and supplies sanitized catalog/migration history.
2. Reconcile both local migration trees, table columns/relationships/permissions, and preserve existing visa-fee/customer/application/payment/invoice records.
3. Approve an additive staging migration only after data ownership is verified.
4. Pass anonymous/authenticated/RBAC and organization A/B negative access tests across API, Supabase, documents, NEXUS, and administration.
5. Prove private document storage, signed link expiry, and unauthorized denial.
6. Run synthetic end-to-end CRM/application/forms/quotation/invoice/payment/refund/tasks/workflow/HR workflows.
7. Run NEXUS full checks on Node >=24 and prove deployed image/startup/health/TLS/audit behavior.
8. Perform staging backup restore and deployment rollback/forward-recovery test.
9. Repeat dependency audits in protected CI and resolve any new findings.

**Release gate:** Do not deploy to production while any critical or high security/data-integrity finding is unresolved. No production action was taken in this assessment.
