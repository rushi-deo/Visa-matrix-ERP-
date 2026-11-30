# API-to-Database Mapping

**Status:** Static route/module map plus partial production metadata supplied by the user, not an independently verified live contract or a certification of every authorization path. The backend contains newer module routes and overlapping legacy route/service/controller code.

## Active route families

The server mounts module routes for authentication, users, customers, NEXUS integrations, leads, applications, countries/catalog, visa types/rules, documents, forms, invoices, payments, tasks, workflows, notifications, communication, reports, administration, employees, quotations, and departments. Additional legacy routes are mounted for applications and invoice/payment/quotation functions. Exact URL prefixes and mount points are defined in `visa-matrix-backend/backend/src/server.js`.

| API family | Route/controller layer | Service/repository/data access | Auth/authorization/validation evidence | Audit/tenant notes |
|---|---|---|---|---|
| Auth (`/api/auth`) | `modules/auth/auth.routes.js` | auth service/repository; `profiles`, Supabase Auth | Token middleware on protected current-user/logout routes; login/register flows require separate review | Actual profile schema/revocation not staging-tested |
| Customers (`/api/customers`) | customer routes/controllers | customer service/repository; `customers` | Module middleware and request validation present; verify every method against actual role permissions | Tenant helper is used in reviewed customer create/read paths; live ownership unverified |
| Applications (`/api/applications`, legacy `/api/application`) | module and legacy routes/controllers | application service/repository; `applications`, related customers/payments/workflows | Auth/permission gates in module route; legacy route needs independent review | Duplicate route surfaces; client direct Supabase create/update exists in frontend |
| Leads (`/api/leads`) | lead routes/controllers | lead service/repository; `new_applications` | `authenticateUser` plus a role allowlist; no Leads body validator; NEXUS reads use `leads:view` | User-supplied production snapshot reports `new_applications` exists with partial columns and `leads` absent. Tenant/owner relation and effective permission assignments remain unverified; frontend direct `leads` CRUD is unsupported by the reported production inventory |
| Documents (`/api/documents`, application nested document path) | document routes/controllers | document service/repository; `documents`, `storage.objects`/bucket | Auth, validation, application ownership, tenant checks and signed URL generation in reviewed path | RLS/bucket/policies are not verified; file content scanning absent |
| Forms (`/api/forms`) | forms routes/controllers | forms service/repository; canonical `form_configs` | Request validation and permissions in routes | Legacy migration history conflicts with `form_schemas`; response table use not established |
| Quotations (`/api/quotations` plus legacy route) | module and legacy routes/controllers | quotation service/repository; `quotations`, `applications`, `visa_fees_import` | Route gates require endpoint-by-endpoint verification | Pricing/GST/discount results not E2E-tested |
| Invoices (`/api/invoices` and legacy `/api`) | invoice routes/controllers | invoice service/repository; `invoices`, quotation/payment data, PDFs | Route gates exist in current module; legacy paths overlap | Balance, refund, PDF and audit history not E2E-tested |
| Payments (`/api/payments` and legacy root-mounted create route) | module and legacy route/controller | payment service/repository; `payments`, `invoices` | Route authorization differs across surfaces; verify before release | Transactions/provider/refunds not exercised |
| Tasks/workflows | `/api/tasks`, `/api/workflows` module routes; legacy services also exist | repositories; `tasks`, `workflows`, application relations | Permission middleware in module routes | Tenant filtering and duplicate implementations require full call-path validation |
| Users/admin/RBAC | user/admin routes/controllers | user/admin/role/permission repositories; `profiles`, `user_roles`, `roles`, `permissions`, `role_permissions` | Named permissions and role middleware used; actual seeded permissions/schema unverified | Do not add a generic administrator bypass |
| Reports/dashboard | reports module and legacy report routes/services | `applications`, `payments`, `tasks`, profile/employee data | Route-level permission coverage requires staging review | Aggregation tenant scoping must be proven |
| Countries/visa catalog/rules | module catalog, country, visa-type and rules routes; legacy routes also exist | countries, visa types/requirements/rules, `visa_fees_import` in legacy pricing | Some reference endpoints are intended read surfaces; inspect grants/policies before exposing | Public pricing/catalog behavior must preserve schema/data |
| NEXUS integration | `/api/integrations/nexus/*` | delegates to existing ERP services; customers, applications, documents, leads, forms, invoices, payments, tasks, workflows, catalog | Each route has internal service authentication, user JWT, named permission, and Zod body schema; covered by route tests | Audit logging exists but some failure writes are swallowed; see NEXUS report |
| HR/departments | employee/departments and frontend HR modules | profiles, organizations, roles, department/payroll/workflow objects | Several role/permission paths; deployed ID types differ in migration histories | Not end-to-end tested |
| Debug/health/public | health, public application/reference, debug-db, visa-fees, PDF test | Supabase reads; `visa_fees_import` for debug/pricing | Debug DB/test routes are mounted only when `!env.isProduction`; other public routes need independent review | Debug response includes raw query errors in non-production only; visa-fees route is public catalog data |

## Cross-cutting backend observations

- The backend uses Supabase service-role access in repository operations, so database RLS is not a substitute for application authorization and tenant filters.
- The user-supplied production snapshot reports no `organizations` or `organization_members` table; this is not independently verified and does not establish staging state. Existing organization-based code must not be assumed to provide production Leads ownership.
- Tenant checks should derive organization context from authenticated server-side identity and verified parent relationships. Client-supplied `organization_id`, record owner, or parent ID must not be trusted without validation.
- Several resources have repositories that filter by ID and optional organization scope; actual owner columns and all repository call sites need staging reconciliation.
- The existing route trees include module and legacy implementations, including applications and finance routes. Retain files until each path is proven unused and migration is approved; do not delete merely based on appearance.
- Transaction boundaries and audit persistence cannot be certified from route inventory alone. Payments/invoice/workflow flows need integration testing and evidence of rollback/idempotency behavior.

## Required follow-up for an exhaustive endpoint matrix

For each registered method+path, record controller, service, repository, table(s), auth middleware, permission name, tenant predicate, validation schema, error mapping, and audit event. Run negative tests with synthetic organizations A/B for each sensitive entity. This repository-only pass does not claim that exhaustive endpoint-by-endpoint review is complete.
