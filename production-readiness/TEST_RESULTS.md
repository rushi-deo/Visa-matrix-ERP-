# Test Results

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

## Result

All commands executed in this session passed; no test failures were suppressed. Passing local tests do not close the live schema/RLS/tenant/storage or deployment gates.
