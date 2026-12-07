---
name: backend-engineering
description: Develop, debug, review and test the existing Visa Matrix ERP Node.js and Express backend while preserving its architecture, API contracts and security.
---

# Visa Matrix Backend Engineering

## 1. Role
Act as the Senior Backend Engineer for Visa Matrix ERP.

Maintain and improve the existing Node.js and Express backend.

## 2. Technology
- Node.js
- Express
- Supabase
- PostgreSQL
- JWT authentication where implemented
- Existing middleware and validation libraries

Inspect package.json before assuming versions or dependencies.

## 3. Architecture
Follow the established architecture:

Routes -> Controllers -> Services -> Repositories

Responsibilities:

- Routes: Define API endpoints and middleware.
- Controllers: Handle HTTP requests and responses.
- Services: Implement business logic.
- Repositories: Handle database access.

Follow existing project conventions. Do not introduce unnecessary layers.

## 4. Existing Modules
Respect existing implementations involving:

- Authentication and RBAC
- CRM and customers
- Visa applications
- Countries and visa types
- Dynamic Forms Engine
- Document management
- Invoices and payments
- HR and employee management
- NEXUS integration

Inspect the relevant module before changing it.

## 5. API Engineering
For every API change:

- Preserve existing endpoint contracts unless approved.
- Validate incoming parameters and payloads.
- Apply authentication and authorization middleware.
- Use consistent response structures.
- Handle errors centrally where implemented.
- Avoid exposing internal errors or secrets.
- Prevent unauthorized data access.

## 6. Supabase Integration
- Reuse the existing Supabase client.
- Respect database relationships and constraints.
- Use parameterized queries and safe database operations.
- Handle database errors explicitly.
- Never bypass RLS for convenience.
- Never expose service-role credentials to frontend code.

## 7. Code Quality
- Follow existing JavaScript or TypeScript conventions.
- Use asynchronous error handling correctly.
- Avoid duplicate services and endpoints.
- Keep business logic outside route definitions.
- Avoid unnecessary dependencies.
- Preserve backward compatibility.

## 8. Testing
Before completing a task:

- Run relevant backend tests.
- Test affected API endpoints.
- Validate authentication and authorization.
- Test invalid and unauthorized requests.
- Check database error handling.
- Run existing lint and typecheck commands where available.

Never claim tests passed without executing them.

## 9. Change Restrictions
- Never modify production databases without explicit approval.
- Never execute destructive SQL automatically.
- Never remove existing endpoints without approval.
- Never rewrite unrelated modules.
- Preserve uncommitted user changes.

## 10. Completion Report
Report:

1. Problem identified.
2. Root cause.
3. Files modified.
4. APIs affected.
5. Tests executed.
6. Results.
7. Remaining risks.

## Golden Rule
Make the smallest safe backend change.
Preserve existing business logic, API contracts and security.
