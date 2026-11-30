import test from "node:test";
import assert from "node:assert/strict";

import { analyzeMigrationSet } from "../tools/migration-static-check.js";

test("migration audit detects duplicate versions, unsafe grants, RLS gaps, and unresolved tables", () => {
  const findings = analyzeMigrationSet(
    [
      {
        filename: "20261126_first.sql",
        sql: `
          CREATE TABLE public.customers (id uuid);
          ALTER TABLE public.customers DISABLE ROW LEVEL SECURITY;
          GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers TO anon, authenticated;
          GRANT SELECT ON TABLE public.customers TO PUBLIC;
          CREATE POLICY customer_public_read ON public.customers FOR SELECT USING (true);
        `,
      },
      {
        filename: "20261126_second.sql",
        sql: "SELECT 1;",
      },
    ],
    [
      {
        filename: "lead.repository.js",
        content: 'supabase.from("new_applications").select("*");',
      },
    ],
  );
  const codes = new Set(findings.map(({ code }) => code));

  assert.ok(codes.has("DUPLICATE_MIGRATION_VERSION"));
  assert.ok(codes.has("MIGRATION_ORDER_CONFLICT"));
  assert.ok(codes.has("RLS_DISABLED"));
  assert.ok(codes.has("ANON_AUTH_GRANT"));
  assert.ok(codes.has("UNSCOPED_POLICY"));
  assert.ok(codes.has("UNDEFINED_TABLE_REFERENCE"));
});

test("migration audit accepts a unique, tenant-scoped schema example", () => {
  const findings = analyzeMigrationSet([
    {
      filename: "20261126_bootstrap.sql",
      sql: `
        CREATE TABLE public.customers (id uuid, organization_id uuid);
        ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
        CREATE POLICY customers_tenant_read ON public.customers
          FOR SELECT USING (organization_id = auth.uid());
      `,
    },
  ]);

  assert.deepEqual(findings, []);
});

test("migration audit flags privileges granted to the SQL PUBLIC role", () => {
  const findings = analyzeMigrationSet([
    {
      filename: "20261126_bootstrap.sql",
      sql: "GRANT SELECT ON TABLE public.customers TO PUBLIC;",
    },
  ]);

  assert.ok(findings.some(({ code }) => code === "ANON_AUTH_GRANT"));
});
