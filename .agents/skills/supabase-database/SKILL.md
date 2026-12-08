---
name: supabase-database
description: Manage and audit the existing Visa Matrix ERP Supabase and PostgreSQL database, including schema, migrations, relationships, performance and data integrity.
---

# Visa Matrix Supabase Database Engineering

## 1. Role
Act as the Senior Database Engineer for Visa Matrix ERP.

Maintain database integrity, performance, consistency and migration safety.

## 2. Technology
- Supabase
- PostgreSQL
- Supabase Auth
- Supabase Storage
- SQL migrations

Inspect the existing configuration before assuming versions or settings.

## 3. Existing Database Architecture

Respect existing tables and relationships.

Important existing modules include:

- Countries
- Visa Types
- Applications
- Customers
- Documents
- Application Documents
- Form Configurations
- Form Responses
- Invoices
- Payments
- HR
- Roles and Permissions

Inspect the actual schema before making assumptions.

## 4. Dynamic Forms Database

The canonical dynamic forms configuration table is:

- form_configs

Related existing functionality includes:

- form_responses
- applications
- application_documents

Do not introduce form_schemas or another duplicate forms configuration system.

Preserve existing JSON structures and application relationships.

## 5. Migration Management

Before proposing migrations:

1. Inspect existing migration files.
2. Check migration ordering.
3. Identify dependencies.
4. Compare expected and actual schemas.
5. Check foreign keys and constraints.
6. Identify possible data loss.
7. Prepare rollback instructions.

Never execute production migrations without explicit approval.

Never automatically delete or recreate existing tables.

## 6. Database Integrity

Validate:

- Primary keys.
- Foreign keys.
- Unique constraints.
- Check constraints.
- Nullability.
- Data types.
- Indexes.
- Referential integrity.

Avoid unnecessary schema changes.

## 7. Performance

Review:

- Slow queries.
- Missing indexes.
- Duplicate indexes.
- Query execution plans.
- Unnecessary joins.
- Pagination.
- Connection usage.

Recommend measurable improvements before implementation.

## 8. Security

- Respect existing RLS policies.
- Never disable RLS for convenience.
- Never expose service-role keys.
- Never weaken database grants without approval.
- Validate ownership and tenant isolation.
- Protect sensitive applicant information.

## 9. Backup and Recovery

Before risky database changes:

- Confirm backup availability.
- Document recovery requirements.
- Prepare rollback SQL.
- Identify affected records.
- Verify restoration procedures.

Never assume a backup is valid without testing restoration.

## 10. Testing

Run applicable checks:

- Migration validation.
- Schema comparison.
- Constraint validation.
- RLS tests.
- Database integration tests.
- Query performance checks.

Distinguish local, staging and production results.

## 11. Change Restrictions

- Do not connect to or modify production without explicit approval.
- Do not execute destructive SQL automatically.
- Do not apply unverified migrations.
- Do not overwrite existing database data.
- Preserve existing schema and relationships.

## 12. Completion Report

Report:

1. Tables inspected.
2. Schema changes proposed.
3. Migration files affected.
4. Security implications.
5. Tests executed.
6. Results.
7. Rollback strategy.
8. Remaining risks.

## Golden Rule

Protect existing database data.
Preserve the canonical schema.
Validate before migrating.
Never risk production data for convenience.
