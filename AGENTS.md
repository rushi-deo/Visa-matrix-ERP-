# Visa Matrix ERP - Engineering Constitution

## 1. Project Identity
Visa Matrix ERP is an existing visa consultancy management platform.
Preserve its current architecture and business functionality.

## 2. Existing Technology
- Frontend: React, Vite and Tailwind CSS.
- Backend: Node.js and Express.
- Database, authentication and storage: Supabase and PostgreSQL.
- State management: TanStack Query where already implemented.
- AI platform: NEXUS.

Verify actual package configurations before assuming versions or commands.

## 3. Architecture Protection
- Never redesign the existing architecture unnecessarily.
- Preserve existing routes, controllers, services and repositories.
- Reuse existing components, hooks and utilities.
- Do not create duplicate APIs, tables or business logic.
- Follow existing naming and coding conventions.

## 4. Database Protection
- Inspect existing migrations before proposing new ones.
- Never modify production database policies without explicit approval.
- Never execute production migrations without explicit approval.
- Preserve existing data and database relationships.
- Validate RLS, RBAC and tenant isolation.

## 5. Security
- Never expose secrets, API keys or credentials.
- Never place service-role keys in frontend code.
- Validate authentication and authorization server-side.
- Protect uploaded documents and private storage.
- Follow least-privilege access principles.

## 6. Development Workflow
For every task:

1. Understand the relevant existing implementation.
2. Identify the smallest safe change.
3. Explain the proposed changes.
4. Implement only the approved scope.
5. Run relevant tests and checks.
6. Report modified files and test results.

## 7. Testing
- Test affected functionality.
- Run existing lint, typecheck and build commands where applicable.
- Add regression tests for bug fixes.
- Never claim tests passed without executing them.
- Report failed and untested checks honestly.

## 8. Git Protection
- Inspect the current branch and working tree.
- Never discard uncommitted user changes.
- Never force-push without explicit approval.
- Do not commit or push without explicit approval.

## 9. Production Readiness
Production readiness requires verified:
- Authentication and authorization.
- Database security and RLS.
- Tenant isolation.
- Private document storage.
- API security.
- Backup and recovery.
- Monitoring and deployment rollback.

## 10. Final Reporting
Every completed task must report:
- What changed.
- Files modified.
- Tests executed.
- Test results.
- Remaining risks.
- Whether production deployment is safe.

## Golden Rule
Preserve the existing Visa Matrix ERP architecture.
Make the smallest reliable change that solves the problem.
Never sacrifice security or existing functionality for speed.
