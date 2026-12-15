import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261210_nexus_persistent_memory.sql",
    import.meta.url,
  ),
  "utf8",
);
const profileSchema = readFileSync(
  new URL(
    "../supabase/migrations/20260522_enterprise_auth_system.sql",
    import.meta.url,
  ),
  "utf8",
);
const profileTenantSchema = readFileSync(
  new URL(
    "../supabase/migrations/20261208_phase5_document_ownership_storage_security.sql",
    import.meta.url,
  ),
  "utf8",
);

test("NEXUS memory migration checks the existing UUID ownership schema", () => {
  assert.match(migration, /table_name = 'profiles'[\s\S]*?column_name = 'id'[\s\S]*?data_type = 'uuid'/);
  assert.match(migration, /table_name = 'profiles'[\s\S]*?column_name = 'organization_id'[\s\S]*?data_type = 'uuid'/);
  assert.match(migration, /table_name = 'organizations'[\s\S]*?column_name = 'id'[\s\S]*?data_type = 'uuid'/);
  assert.match(migration, /profiles_id_organization_id_phase5_uidx/);
  assert.match(
    migration,
    /FOREIGN KEY \(user_id, organization_id\)\s+REFERENCES public\.profiles\(id, organization_id\)/,
  );
  assert.match(
    migration,
    /organization_id uuid NOT NULL REFERENCES public\.organizations\(id\) ON DELETE CASCADE/,
  );
  assert.match(
    profileSchema,
    /id UUID PRIMARY KEY REFERENCES auth\.users\(id\) ON DELETE CASCADE/,
  );
  assert.match(
    profileSchema,
    /CREATE POLICY "Users can read own profile" ON public\.profiles\s+FOR SELECT USING \(auth\.uid\(\) = id\)/,
  );
  assert.match(
    profileTenantSchema,
    /CREATE UNIQUE INDEX IF NOT EXISTS profiles_id_organization_id_phase5_uidx\s+ON public\.profiles \(id, organization_id\)/,
  );
});

test("NEXUS memory RLS scopes reads, inserts, and deletes to the authenticated profile tenant", () => {
  assert.match(migration, /ALTER TABLE public\.nexus_memories ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /ALTER TABLE public\.nexus_memories FORCE ROW LEVEL SECURITY/);

  for (const operation of ["SELECT", "INSERT", "DELETE"]) {
    const policyStart = migration.indexOf(
      `CREATE POLICY nexus_memories_${operation.toLowerCase()}_own`,
    );
    const policyEnd = migration.indexOf(";", policyStart);
    const policy = policyStart < 0 || policyEnd < 0
      ? ""
      : migration.slice(policyStart, policyEnd);
    assert.ok(policy, `${operation} policy exists`);
    assert.match(policy, /user_id = \(SELECT auth\.uid\(\)\)/);
    assert.match(policy, /profile\.organization_id/);
  }

  assert.doesNotMatch(migration, /CREATE POLICY nexus_memories_update/i);
  assert.doesNotMatch(migration, /GRANT[^;]*UPDATE[^;]*nexus_memories/i);
  assert.match(migration, /expires_at <= now\(\) \+ interval '90 days'/);
  assert.match(migration, /expires_at > now\(\)/);
});

test("NEXUS memory migration is additive and grants only repository-required operations", () => {
  assert.match(migration, /CREATE TABLE public\.nexus_memories/);
  assert.doesNotMatch(migration, /ALTER TABLE public\.(?!nexus_memories)/i);
  assert.doesNotMatch(migration, /DROP POLICY|DISABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /GRANT SELECT, INSERT, DELETE ON TABLE public\.nexus_memories TO authenticated/);
  assert.match(migration, /GRANT SELECT, INSERT, DELETE ON TABLE public\.nexus_memories TO service_role/);
  assert.match(migration, /UNIQUE \(organization_id, user_id, record_key\)/);
  assert.match(migration, /nexus_memories_owner_expiry_idx/);
});
