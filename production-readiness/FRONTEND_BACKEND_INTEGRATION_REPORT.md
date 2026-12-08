# Frontend/Backend Integration Report

**Status:** Local build/tests pass; live integration and authorization contract remain unverified.

## Architecture and integration paths

- Frontend: React/Vite with TanStack Query available in project dependencies, module-level pages/services, and Supabase client access.
- Backend: Express routes under `/api`, with module route/service/repository architecture and a parallel legacy route/controller/service tree.
- Authentication: frontend `apiClient` adds a bearer token from local storage, rejects expired tokens, clears session on HTTP 401, and dispatches a session-expired event.
- Backend routing: server mounts both new module paths and legacy route surfaces. Current and legacy applications/finance routes may overlap; keep both until their callers and contracts are proven.
- Dynamic forms: frontend form service reads published `form_configs`; backend forms repository uses the same canonical table. Older migration comments identify `form_schemas`, so live schema remains a blocker.

## Observed integration risks

1. **Mixed database/API access.** Frontend services directly query Supabase for customers and directly create/update applications, while other application operations use the Express API. That creates two authorization/schema paths and depends on live RLS. Do not assume the API is the only access boundary.
2. **Response/schema compatibility.** Application and customer normalizers map several legacy field aliases. No staging contract test confirms these aliases against actual column names and API response shapes.
3. **Duplicated routes/services.** New module endpoints and legacy routes/services coexist. Similar paths include `/api/application` vs `/api/applications`, and multiple finance handlers. Determine canonical callers before removing or redirecting anything.
4. **Build size.** Frontend production build passes but emits a 1,500.69 kB minified JavaScript chunk (437.08 kB gzip), above Vite’s 500 kB advisory threshold.
5. **Session storage.** API token is stored in browser local storage. Backend authorization remains the security boundary, but XSS/CSP/session hardening needs a separate production review.
6. **Runtime environment.** Frontend tests ran without public Supabase URL/anon-key variables and logged that expected missing-env warning. No staging URLs or credentials were used.

Customer, lead, application, and document paths previously logged full records, request payloads, or response objects that can contain passport, contact, and document metadata. Those data-bearing logs were removed locally without changing API behavior.

## Modules inventoried

Dashboard; CRM/customers/leads; visa applications; dynamic forms; documents; payments; invoices; quotations; HR/payroll; tasks; workflows; reports; administration; employee/departments; visa catalog/rules; NEXUS integration.

## Validation

- Frontend tests: 4 passed, 0 failed.
- Lint and TypeScript check: passed.
- Vite production build: passed with large-chunk warning.
- No browser/staging end-to-end, request-contract, expired-token refresh, permission-visibility, or TanStack Query invalidation matrix was run.

## Required staging acceptance

- Configure staging base URL and public Supabase values from approved secret storage (never commit them).
- Validate login/logout/session expiry and all API Authorization headers.
- Exercise each module’s load/create/update/delete and error/loading states with synthetic records.
- Confirm mutations invalidate relevant React Query keys and server response mappings preserve established UX.
- Verify direct Supabase access is constrained by actual tenant RLS, or route writes through the existing API only after explicit compatibility design.
- Run applicant document permission tests without public bucket URLs.
- Capture browser console/network and backend request IDs with secrets and personal data redacted.
