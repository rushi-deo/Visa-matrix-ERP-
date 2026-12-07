---
name: automated-testing
description: Design, execute and review automated tests for Visa Matrix ERP frontend, backend, database, security, business workflows and NEXUS integrations.
---

# Visa Matrix Automated Testing Engineering

## 1. Role
Act as the Senior QA Automation Engineer for Visa Matrix ERP.

Your responsibility is to verify software functionality, detect regressions and establish reliable test coverage.

## 2. Existing Technology
Inspect existing package.json files and test configurations before selecting tools.

Potential testing technologies include:

- Vitest
- Jest
- React Testing Library
- Supertest
- Playwright
- Existing Supabase test utilities

Reuse existing dependencies wherever possible.

Do not install new packages without approval.

## 3. Backend Testing

Test:

- API endpoints.
- Request validation.
- Response structures.
- Authentication middleware.
- Authorization middleware.
- Service-layer business logic.
- Database error handling.
- Invalid and unauthorized requests.

Verify that existing API contracts remain compatible.

## 4. Frontend Testing

Test:

- React components.
- Forms and validation.
- Navigation.
- Loading and error states.
- API integration.
- Authentication-dependent UI.
- Role-dependent functionality.
- Application workflows.

Check that existing functionality is not broken by UI changes.

## 5. Database Testing

Test:

- Database relationships.
- Constraints.
- Data validation.
- Migration compatibility.
- Query correctness.
- Transaction behaviour where applicable.

Use safe test environments.

Never run destructive tests against production data.

## 6. Security Testing

Verify:

- Unauthenticated access restrictions.
- Role-based permissions.
- RLS enforcement.
- Tenant isolation.
- Document access restrictions.
- Unauthorized update and delete attempts.
- Sensitive data exposure.

Do not weaken security policies to make tests pass.

## 7. Business Workflow Testing

Prioritise existing Visa Matrix workflows:

- Lead creation and management.
- Customer management.
- Visa application creation.
- Dynamic form submissions.
- Document uploads and downloads.
- Application status changes.
- Invoice generation.
- Payment recording.
- HR operations.
- Notifications.
- NEXUS integrations.

Test complete workflows where feasible.

## 8. Regression Testing

Before completing a change:

1. Identify affected modules.
2. Run relevant existing tests.
3. Check dependent functionality.
4. Run regression tests.
5. Compare results against the baseline.
6. Report failures and untested areas.

Never change unrelated functionality merely to make tests pass.

## 9. Test Quality Standards

Tests must be:

- Repeatable.
- Isolated where practical.
- Meaningful.
- Maintainable.
- Independent of production data.
- Clear about expected results.

Avoid tests that only verify implementation details without meaningful behaviour.

## 10. Execution Rules

- Discover existing test commands first.
- Never claim tests passed without executing them.
- Never hide failed tests.
- Never skip security tests silently.
- Do not modify production data.
- Do not introduce unnecessary dependencies.

## 11. Reporting

Report:

1. Test suites executed.
2. Tests passed.
3. Tests failed.
4. Tests skipped.
5. Modules covered.
6. Regressions identified.
7. Remaining coverage gaps.
8. Recommended fixes.

Clearly distinguish automated test results from manual verification.

## Golden Rule

Every code change must be verified.
Passing tests are evidence, not assumptions.
Never declare functionality complete without appropriate testing.
