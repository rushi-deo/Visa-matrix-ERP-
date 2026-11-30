import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const validationUrl = new URL(
  "../../../production-readiness/staging-bootstrap/SCHEMA_VALIDATION.sql",
  import.meta.url,
);

test("staging schema validation SQL is read-only catalog inspection", () => {
  const sql = fs.readFileSync(fileURLToPath(validationUrl), "utf8");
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
});
