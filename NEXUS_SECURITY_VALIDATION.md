# NEXUS Security Validation

**Status:** Local checks pass on the supported Node runtime; ERP staging authorization and deployed-runtime acceptance are **BLOCKED**.

## Locally verified

- Backend NEXUS routes require internal service auth, user JWT auth, and an endpoint-specific permission.
- NEXUS tests cover missing internal auth, missing user bearer, and required named permission gates.
- Connector actions are allowlisted and request payloads validated. The connector forwards user bearer context and internal service auth.
- Local NEXUS suite: **60 files / 200 tests passed on Node 24.11.1**.
- NEXUS lint, typecheck, and build passed.
- pnpm 11.18.0 ran; the package metadata specifies pnpm 11.17.0.

## Blockers and gaps

- No deployed image, TLS termination, production health, rate-limit, timeout, or secret-rotation test was run.
- No staging proof that connector actions enforce tenant ownership or document access at every existing ERP service.
- Permission names and assignments have not been compared with live RBAC data.
- Audit-write failure handling needs an explicit policy and staging verification.

## Acceptance tests required

With synthetic users in two organizations, prove service-token-only and user-token-only calls are denied, missing permissions are denied, organization context is propagated, cross-tenant reads/documents are denied, errors are safe, audit events are recorded, and HTTPS is used end to end. Run the full suite on Node >=24 and validate the actual deployed runtime before release.
