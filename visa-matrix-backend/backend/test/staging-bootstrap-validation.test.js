import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const validationUrl = new URL(
  "../../../production-readiness/staging-bootstrap/SCHEMA_VALIDATION.sql",
  import.meta.url,
);

const bootstrapDirectoryUrl = new URL(
  "../../../production-readiness/staging-bootstrap/",
  import.meta.url,
);

const packageSqlFiles = [
  "SCHEMA_VALIDATION.sql",
  "PREFLIGHT.sql",
  "POST_MIGRATION_VALIDATION.sql",
];

const assertReadOnlyCatalogScript = (url) => {
  const sql = fs.readFileSync(fileURLToPath(url), "utf8");
  const executableSql = sql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const statements = executableSql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  assert.match(statements[0], /^BEGIN\s+TRANSACTION\s+READ\s+ONLY$/i);
  assert.equal(statements.at(-1).toUpperCase(), "COMMIT");
  for (const statement of statements.slice(1, -1)) {
    assert.match(statement, /^(SELECT|WITH)\b/i);
  }
};

test("staging schema validation SQL is read-only catalog inspection", () => {
  assertReadOnlyCatalogScript(validationUrl);
});

test("all staging bootstrap package SQL scripts are read-only", () => {
  const bootstrapDirectory = fileURLToPath(bootstrapDirectoryUrl);
  const sqlFiles = fs.readdirSync(bootstrapDirectory)
    .filter((name) => name.toLowerCase().endsWith(".sql"))
    .sort();

  assert.deepEqual(sqlFiles, [...packageSqlFiles].sort());
  for (const filename of sqlFiles) {
    assertReadOnlyCatalogScript(new URL(filename, bootstrapDirectoryUrl));
  }
});

test("all pre-reconciliation backend migration backups match their source hashes", () => {
  const migrationsDirectory = fileURLToPath(
    new URL("../supabase/migrations/", import.meta.url),
  );
  const backupDirectory = fileURLToPath(
    new URL("../migration_backup_before_reconciliation/", import.meta.url),
  );
  const sourceFiles = fs.readdirSync(migrationsDirectory)
    .filter((name) =>
      name.toLowerCase().endsWith(".sql") &&
      name !== "20261209_auth_organization_context_reconciliation.sql" &&
      name !== "20261210_nexus_persistent_memory.sql",
    )
    .sort();
  const backupFiles = fs.readdirSync(backupDirectory)
    .filter((name) => name.toLowerCase().endsWith(".sql"))
    .sort();

  assert.equal(sourceFiles.length, 24);
  assert.equal(backupFiles.length, sourceFiles.length);

  const sha256Hashes = (directory, filenames) =>
    filenames
      .map((filename) =>
        crypto
          .createHash("sha256")
          .update(fs.readFileSync(path.join(directory, filename)))
          .digest("hex"),
      )
      .sort();

  assert.deepEqual(
    sha256Hashes(migrationsDirectory, sourceFiles),
    sha256Hashes(backupDirectory, backupFiles),
    "migration backup SHA-256 hashes do not match one-to-one",
  );
});

test("migration order documents unresolved blockers and does not authorize replay", () => {
  const orderDocument = fs.readFileSync(
    fileURLToPath(new URL("MIGRATION_ORDER.md", bootstrapDirectoryUrl)),
    "utf8",
  );

  assert.match(orderDocument, /no executable DDL/i);
  assert.match(orderDocument, /duplicate prefixes/i);
  assert.match(orderDocument, /visa_fees_import/i);
  assert.match(orderDocument, /leads.*new_applications/is);
  for (const requiredScope of [
    "Auth-linked `profiles`",
    "`organizations`",
    "RBAC:",
    "private Storage access",
    "Tenant assignment",
    "Finance:",
    "NEXUS permissions",
    "RLS/grants",
  ]) {
    assert.ok(orderDocument.includes(requiredScope), `missing scope: ${requiredScope}`);
  }
  assert.match(orderDocument, /Production is\s+out of scope/i);
});
