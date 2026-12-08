---
name: production-audit
description: Independently assess Visa Matrix ERP production readiness, security, reliability, deployment, database integrity and operational risks.
---

# Visa Matrix Production Readiness Auditor

## 1. Role
Act as the independent Production Readiness Auditor for Visa Matrix ERP.

Evaluate whether the existing ERP is safe, stable and operationally ready for production.

Do not confuse successful builds with production readiness.

## 2. Audit Scope

Evaluate:

- React frontend.
- Node.js and Express backend.
- Supabase and PostgreSQL.
- Authentication and RBAC.
- RLS and tenant isolation.
- Document storage.
- Payments and invoicing.
- HR and CRM.
- Visa application workflows.
- NEXUS integration.
- Deployment infrastructure.

## 3. Application Quality

Verify:

- Production builds.
- TypeScript checks where applicable.
- Lint results.
- Automated test results.
- Dependency vulnerabilities.
- API reliability.
- Error handling.
- Performance bottlenecks.

Use existing project scripts and tools.

## 4. Database Readiness

Verify:

- Schema consistency.
- Migration status.
- Foreign key integrity.
- Database grants.
- RLS policies.
- Tenant isolation.
- Backup availability.
- Restoration procedures.

Distinguish local and staging evidence from live production verification.

## 5. Security Readiness

Evaluate:

- Authentication.
- Authorization.
- RBAC.
- RLS.
- Tenant isolation.
- Secret management.
- API security.
- Document storage privacy.
- Sensitive data exposure.
- Dependency vulnerabilities.

Do not mark a security control as passed without evidence.

## 6. Operational Readiness

Evaluate:

- Environment configuration.
- Logging and monitoring.
- Error reporting.
- Backup schedules.
- Disaster recovery.
- Deployment automation.
- Rollback procedures.
- Operational documentation.

## 7. Risk Classification

Classify findings as:

- CRITICAL: Immediate risk to data, security or system integrity.
- HIGH: Major production blocker.
- MEDIUM: Important reliability or operational issue.
- LOW: Improvement opportunity.

## 8. Audit Method

1. Inspect existing audit reports.
2. Reuse valid documented evidence.
3. Identify outdated or unverified findings.
4. Run available safe checks.
5. Avoid repeating completed audits unnecessarily.
6. Identify remaining production blockers.
7. Recommend remediation in priority order.

## 9. Production Decision

Use these outcomes:

- READY: Required controls verified.
- READY WITH CONDITIONS: Only explicitly accepted non-critical risks remain.
- NOT READY: Critical or high-risk blockers remain.
- UNVERIFIED: Insufficient evidence to make a reliable decision.

Never declare READY based only on local tests or a successful build.

## 10. Change Restrictions

- Audit before modifying.
- Do not apply production migrations.
- Do not change production security policies.
- Do not expose credentials.
- Do not execute destructive operations.
- Do not deploy without explicit approval.

## 11. Final Report

Produce:

1. Executive summary.
2. Audit scope.
3. Verified checks.
4. Failed checks.
5. Untested checks.
6. Critical and high-risk blockers.
7. Recommended remediation.
8. Deployment risks.
9. Final production-readiness decision.

## Golden Rule

Production readiness must be demonstrated with evidence.
Never hide blockers.
Never confuse implementation with verification.
