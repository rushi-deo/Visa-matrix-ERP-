# Test Results

## Phase 2–7 repository-only remediation

**Scope:** local source/tests and static migration review only. No Supabase
connection, SQL execution, migration application, or deployment was performed.

| Project | Check | Result |
|---|---|---|
| Backend | `npm test` | **PASS** — 73 tests, 0 failures |
| Backend | `npm run lint` | **PASS** |
| Backend | `npm run build` | **PASS** — syntax checked 245 JavaScript files; not a bundled build |
| Frontend | `npm test` | **PASS** — 12 tests, 0 failures |
| Frontend | `npm run lint` | **PASS** |
| Frontend | `npm run typecheck` | **PASS** |
| Frontend | `npm run build` | **PASS with advisory** — 1,411.65 kB minified JavaScript chunk exceeds Vite's 500 kB warning threshold |
| Migration review | Static file/order check | **PASS** — 8 unique ascending `20261208043431`–`20261208043438` files; all comment-only; historical migration tree unchanged |
| Worktree hygiene | `git diff --check` plus untracked whitespace scan | **PASS** |

Focused regression tests cover role-only permissions, two-organization access,
finance allowlists, application ownership fields, communication parent and
recipient scoping, document upload cleanup/cross-tenant denial, and audit/event
column contracts. PostgreSQL syntax, live RLS, Storage policies and Staging
data-plane behavior remain **untested** because no executable DDL or remote
connection was permitted. NEXUS and dependency audits were not rerun in this
remediation.

## Latest local verification

**Run date:** 2026-11-30
**Environment:** Windows; Node v24.11.1 for project checks; pnpm 11.18.0 (NEXUS package metadata specifies 11.17.0).

| Project | Check | Result |
|---|---|---|
| Backend | Tests | **PASS** — 37 tests, 0 failures |
| Backend | Lint and syntax build-check | **PASS** — syntax checked 245 JavaScript files; not a bundled build |
| Frontend | Tests | **PASS** — 10 tests, 0 failures |
| Frontend | Lint, typecheck, build | **PASS with advisory** — Vite reports a large chunk |
| NEXUS | Tests | **PASS** — 60 files, 200 tests |
| NEXUS | Lint, typecheck, build | **PASS** |
| Migration source scan | Static scan | **FAIL** — 69 findings (59 backend, 10 frontend); source review findings, not live-schema results |
| Post-remediation validation SQL | Repository structural test | **PASS** — read-only SQL shape enforced; PostgreSQL parser/runtime validation not available |

These are local checks only. The staging migration ledger could not be retrieved because the CLI failed before returning rows (`DbConfigIpv6Error`). No database migration or write was performed. See [STAGING_ACCEPTANCE_REPORT.md](../STAGING_ACCEPTANCE_REPORT.md) and [PRODUCTION_READINESS_MASTER_REPORT.md](../PRODUCTION_READINESS_MASTER_REPORT.md) for evidence and remaining gates.

## Earlier baseline

**Run date:** 2026-11-26  
**Environment:** Windows; Node v22.23.1, npm 10.9.2, pnpm 11.18.0. NEXUS declares Node >=24, so its successful checks here do not certify its supported runtime.

## Current local checks

| Project | Command | Result |
|---|---|---|
| Backend | `npm test` | **PASS** — 22 tests, 0 failures |
| Backend | `npm run lint` | **PASS** |
| Backend | `npm run build` | **PASS** — syntax checked 241 backend JavaScript files; this is not a bundled build |
| Frontend | `npm test` | **PASS** — 4 tests, 0 failures |
| Frontend | `npm run lint` | **PASS** |
| Frontend | `npm run typecheck` | **PASS** |
| Frontend | `npm run build` | **PASS with warning** — 2,876 modules; JS bundle 1,500.69 kB minified / 437.08 kB gzip |
| NEXUS | `pnpm exec vitest run tests/config.test.ts` | **PASS** — 4 tests after HTTPS change |
| NEXUS | `pnpm test` | **PASS** — 60 files, 200 tests |
| NEXUS | `pnpm lint` | **PASS** |
| NEXUS | `pnpm typecheck` | **PASS** |
| NEXUS | `pnpm build` | **PASS** |
| NEXUS | `pnpm exec eslint src/config/validation.ts tests/config.test.ts` | **PASS** |
| Backend | `npm audit --audit-level=low` | **PASS** — 0 vulnerabilities |
| Frontend | `npm audit --audit-level=low` | **PASS** — 0 vulnerabilities |
| NEXUS | `pnpm audit --audit-level low` | **PASS** — no known vulnerabilities |

## Warnings and validation limits

- Frontend tests emitted the expected missing `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` diagnostic because no runtime values were configured. No credentials were supplied.
- Frontend Node tests emitted non-fatal module-type performance warnings in three HR test files.
- Frontend bundle exceeds Vite’s advisory 500 kB warning threshold.
- pnpm warned NEXUS package engine `>=24` does not match Node v22.23.1. Run the entire NEXUS suite on Node >=24 before release.
- Dependency audits passed locally with zero reported vulnerabilities. Protected CI must repeat audits against the exact release lockfiles before deployment.
- No live database, staging API, browser E2E, payment provider, storage privacy, tenant-isolation, backup restore, or deploy/rollback checks ran.

## Security tests covered locally

Backend tests include fail-closed authentication/profile loading, JWT algorithm restrictions, no service-role fallback for user-scoped access, tenant helper boundaries and forged-owner denial, upload extension/MIME allowlist, signed document access path, document storage failure handling, NEXUS dual authentication/permission gates, and audit field redaction.

The NEXUS test added here validates that HTTP is rejected only in production while HTTPS production and HTTP development remain valid.

## Earlier baseline result

Earlier baseline commands passed; no test failures were suppressed. Passing local tests do not close the live schema/RLS/tenant/storage or deployment gates.
