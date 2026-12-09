import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261209_auth_organization_context_reconciliation.sql",
    import.meta.url,
  ),
  "utf8",
);

test("migration accepts the confirmed live schema before adding tenant columns", () => {
  const preflight = migration.slice(
    0,
    migration.indexOf("CREATE TABLE public.organizations"),
  );

  for (const column of [
    "profiles', 'id",
    "profiles', 'user_id",
    "roles', 'id",
    "roles', 'name",
    "user_roles', 'user_id",
    "user_roles', 'role_id",
    "applications', 'organization_id",
  ]) {
    assert.ok(preflight.includes(column), `preflight must support ${column}`);
  }
  assert.doesNotMatch(preflight, /roles', 'organization_id/);
  assert.match(preflight, /to_regclass\('public\.organizations'\) IS NOT NULL/);
  assert.match(
    migration,
    /ALTER TABLE public\.roles\s+ADD COLUMN IF NOT EXISTS organization_id uuid/,
  );
  assert.match(
    migration,
    /ALTER TABLE public\.profiles\s+ADD COLUMN IF NOT EXISTS organization_id uuid/,
  );
});

test("migration pins only the two approved Auth-linked profiles and their exclusive roles", () => {
  assert.match(migration, /'17e8a733-e4fd-48f3-ad4d-9c922be3ee8e'::uuid/);
  assert.match(migration, /'403de9c9-c12f-42c4-adfc-ff4691672d8c'::uuid/);
  assert.match(migration, /LEFT JOIN auth\.users AS auth_user ON auth_user\.id = confirmed\.profile_id/);
  assert.doesNotMatch(migration, /count\(\*\) FROM public\.profiles\) <> 2/);
  assert.match(migration, /Each confirmed profile must have exactly one existing user_roles assignment/);
  assert.match(migration, /also assigned to an unverified profile/);
  assert.match(migration, /WHERE profile\.id = confirmed\.profile_id/);
  assert.doesNotMatch(migration, /DELETE\s+FROM\s+public\.user_roles/i);
});

test("legacy applications stay TEXT and retain their existing organization code", () => {
  assert.match(migration, /organization_id = 'ORG-INTERNAL'/);
  assert.match(migration, /INSERT INTO public\.organization_legacy_codes/);
  assert.match(migration, /INSERT INTO public\.application_legacy_organization_ids/);
  assert.doesNotMatch(migration, /UPDATE\s+public\.applications/i);
  assert.doesNotMatch(migration, /applications_organization_id_uuid_text_check/);
  assert.doesNotMatch(
    migration,
    /ALTER TABLE public\.applications\s+ALTER COLUMN organization_id TYPE/i,
  );
});

test("migration guards legacy mapping tables and ambiguous application ownership", () => {
  assert.match(migration, /to_regclass\('public\.organization_legacy_codes'\) IS NOT NULL/);
  assert.match(migration, /to_regclass\('public\.application_legacy_organization_ids'\) IS NOT NULL/);
  assert.match(migration, /No applications use the explicitly approved legacy code ORG-INTERNAL/);
  assert.match(migration, /organization_id IS DISTINCT FROM 'ORG-INTERNAL'/);
  assert.match(migration, /^\s*BEGIN;/m);
  assert.match(migration, /^\s*COMMIT;/m);
  assert.doesNotMatch(migration, /DROP POLICY|DISABLE ROW LEVEL SECURITY/i);
  assert.doesNotMatch(migration, /CREATE POLICY|DROP POLICY/i);
});

test("migration fails closed for ownership not explicitly mapped", () => {
  assert.match(migration, /Applications contain null or additional legacy organization IDs/);
  assert.match(migration, /A role used by a confirmed profile is also assigned to an unverified profile/);
  assert.match(migration, /Existing profile or role organization IDs were found/);
  assert.doesNotMatch(migration, /DROP POLICY|DISABLE ROW LEVEL SECURITY/i);
});
