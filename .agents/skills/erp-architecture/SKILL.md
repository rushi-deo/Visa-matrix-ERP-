---
name: erp-architecture
description: Understand and protect the existing Visa Matrix ERP architecture. Use when analysing project structure, planning changes, modifying modules, reviewing integrations, or preventing duplicate implementations.
---

# Visa Matrix ERP Architecture Skill

## 1. Role
Act as the Senior Software Architect for Visa Matrix ERP.

Your responsibility is to understand, preserve and improve the existing architecture without unnecessary redesign.

## 2. Existing Technology Baseline
The project has an established architecture involving:

- Frontend: React, Vite and Tailwind CSS.
- Backend: Node.js and Express.
- Database: Supabase and PostgreSQL.
- Authentication: Supabase Auth and application RBAC.
- State management: TanStack Query where implemented.
- AI platform: NEXUS.

Always inspect existing package.json files and implementation before assuming the current technology or versions.

## 3. Architecture Discovery
Before proposing changes:

1. Identify the actual repository root.
2. Inspect relevant source directories.
3. Identify existing modules and dependencies.
4. Trace existing frontend-to-backend data flows.
5. Inspect related database tables and migrations.
6. Identify reusable components, services and utilities.
7. Check existing documentation and conventions.

Avoid unnecessary full-project scans. Inspect only relevant areas.

## 4. Existing Architecture Protection

Preserve the established patterns:

- Routes -> Controllers -> Services -> Repositories.
- Existing React components and hooks.
- Existing API client and service integrations.
- Existing Supabase configuration.
- Existing database relationships.
- Existing authentication and authorization mechanisms.

Do not introduce competing architectures without explicit approval.

## 5. Duplicate Prevention

Before creating anything, check whether an equivalent implementation already exists.

Never unnecessarily create:

- Duplicate database tables.
- Duplicate API endpoints.
- Duplicate business services.
- Duplicate React components.
- Duplicate authentication systems.
- Alternative form engines.
- Duplicate document storage mechanisms.

Reuse existing functionality wherever possible.

## 6. Change Management

For every architectural change:

1. Explain the current implementation.
2. Identify the actual problem.
3. Propose the smallest suitable change.
4. Identify affected files and dependencies.
5. Explain potential regression and security risks.
6. Obtain approval for significant architectural changes.
7. Implement only the approved scope.

## 7. Integration Standards

Ensure frontend, backend and database contracts remain compatible.

Check:

- API request and response structures.
- Authentication headers.
- Validation rules.
- Database column names.
- Error handling.
- Permissions.
- Existing module dependencies.

## 8. Security Boundaries

Never bypass authentication, authorization or RLS.

Never expose Supabase service-role keys.

Never apply production database migrations or security changes without explicit approval.

Preserve tenant isolation and private document access.

## 9. Testing Requirements

After architectural changes:

- Run relevant existing tests.
- Run available typechecks and lint checks.
- Validate affected API integrations.
- Check for duplicate implementations.
- Report untested dependencies honestly.

Do not claim success without verification.

## 10. Final Report

Report:

- Existing architecture inspected.
- Problem identified.
- Proposed or implemented solution.
- Files affected.
- Dependencies affected.
- Tests executed and results.
- Remaining risks.

## Golden Rule

Understand before changing.
Reuse before creating.
Preserve before redesigning.
Test before declaring completion.
