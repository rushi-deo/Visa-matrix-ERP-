import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(scriptDirectory, "..");
const repositoryRoot = path.resolve(backendDirectory, "..", "..");

const TENANT_TABLES = new Set([
  "applications",
  "audit_logs",
  "customers",
  "documents",
  "invoices",
  "leads",
  "messages",
  "new_applications",
  "notifications",
  "payments",
  "quotations",
  "reports",
  "tasks",
  "workflows",
]);

const walkFiles = (directory, extension) => {
  if (!fs.existsSync(directory)) return [];

  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walkFiles(entryPath, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [entryPath] : [];
  });
};

const addFinding = (findings, code, message, file = "migration set") => {
  findings.push({ code, file, message });
};

const findCreatedTables = (sql) => {
  const tables = new Set();
  const pattern =
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_][a-z0-9_]*)/gi;
  for (const match of sql.matchAll(pattern)) tables.add(match[1].toLowerCase());
  return tables;
};

const findEnabledTables = (entries) => {
  const tables = new Set();
  const directPattern =
    /\balter\s+table\s+(?:if\s+exists\s+)?public\.([a-z_][a-z0-9_]*)\s+enable\s+row\s+level\s+security\b/gi;

  for (const entry of entries) {
    for (const match of entry.sql.matchAll(directPattern)) {
      tables.add(match[1].toLowerCase());
    }

    const loopPattern =
      /foreach\s+\w+\s+in\s+array\s+array\s*\[([\s\S]*?)\]\s*loop([\s\S]*?)end\s+loop/gi;
    for (const match of entry.sql.matchAll(loopPattern)) {
      if (!/enable\s+row\s+level\s+security/i.test(match[2])) continue;
      for (const tableMatch of match[1].matchAll(/'([a-z_][a-z0-9_]*)'/gi)) {
        tables.add(tableMatch[1].toLowerCase());
      }
    }
  }

  return tables;
};

export const analyzeMigrationSet = (entries, sourceFiles = []) => {
  const findings = [];
  const versions = new Map();
  const sortedEntries = [...entries].sort((a, b) =>
    a.filename.localeCompare(b.filename),
  );
  const allSql = sortedEntries.map((entry) => entry.sql).join("\n");
  const createdTables = findCreatedTables(allSql);
  const enabledTables = findEnabledTables(sortedEntries);
  const policyTables = new Set();
  const policiesWithoutTenantPredicate = new Set();

  for (const entry of sortedEntries) {
    const versionMatch = entry.filename.match(/^(\d+)_.*\.sql$/);
    if (!versionMatch) {
      addFinding(
        findings,
        "INVALID_MIGRATION_FILENAME",
        "Migration filename must start with a numeric version and underscore.",
        entry.filename,
      );
      continue;
    }

    const version = versionMatch[1];
    const versionFiles = versions.get(version) || [];
    versionFiles.push(entry.filename);
    versions.set(version, versionFiles);

    const disabledPattern =
      /\balter\s+table\s+(?:if\s+exists\s+)?public\.([a-z_][a-z0-9_]*)\s+disable\s+row\s+level\s+security\b/gi;
    for (const match of entry.sql.matchAll(disabledPattern)) {
      addFinding(
        findings,
        "RLS_DISABLED",
        `Migration explicitly disables RLS on public.${match[1]}.`,
        entry.filename,
      );
    }

    const grantPattern = /\bgrant\b[\s\S]*?;/gi;
    for (const match of entry.sql.matchAll(grantPattern)) {
      const statement = match[0];
      if (
        !/\bto\s+(?:public|anon\s*,\s*authenticated|authenticated\s*,\s*anon)\b/i.test(
          statement,
        )
      ) {
        continue;
      }
      const target = statement.match(
        /\bon\s+(?:table\s+)?public\.([a-z_][a-z0-9_]*)\b/i,
      );
      const privileges = statement.match(/^grant\s+([\s\S]*?)\s+on\b/i)?.[1] || "";
      const table = target?.[1]?.toLowerCase();
      const writes =
        /\ball(?:\s+privileges)?\b|insert|update|delete|truncate|references|trigger/i.test(
          privileges,
        );
      if (writes || (table && !enabledTables.has(table))) {
        addFinding(
          findings,
          "ANON_AUTH_GRANT",
          `Review ${privileges.trim()} privilege granted to anon/authenticated${table ? ` on public.${table}` : ""}.`,
          entry.filename,
        );
      }
    }

    const policyPattern =
      /\bcreate\s+policy\s+[\s\S]{0,300}?\bon\s+public\.([a-z_][a-z0-9_]*)\b([\s\S]{0,700}?);/gi;
    for (const match of entry.sql.matchAll(policyPattern)) {
      const table = match[1].toLowerCase();
      policyTables.add(table);
      if (
        /\busing\s*\(\s*true\s*\)/i.test(match[2]) ||
        /\bwith\s+check\s*\(\s*true\s*\)/i.test(match[2])
      ) {
        addFinding(
          findings,
          "UNSCOPED_POLICY",
          `Policy on public.${table} contains an unconditional predicate.`,
          entry.filename,
        );
      }
      if (!/organization_id/i.test(match[2])) {
        policiesWithoutTenantPredicate.add(table);
      }
    }
  }

  for (const [version, filenames] of versions) {
    if (filenames.length > 1) {
      addFinding(
        findings,
        "DUPLICATE_MIGRATION_VERSION",
        `Version ${version} is used by: ${filenames.join(", ")}.`,
      );
      addFinding(
        findings,
        "MIGRATION_ORDER_CONFLICT",
        `Supabase cannot unambiguously order duplicate version ${version}.`,
      );
    }
  }

  for (const table of TENANT_TABLES) {
    if (!createdTables.has(table)) continue;
    if (!enabledTables.has(table)) {
      addFinding(
        findings,
        "RLS_ENABLE_GAP",
        `No statically recognized RLS enable statement covers public.${table}.`,
      );
    }
    if (!policyTables.has(table)) {
      addFinding(
        findings,
        "RLS_POLICY_GAP",
        `No statically recognized table-specific policy covers public.${table}.`,
      );
    } else if (policiesWithoutTenantPredicate.has(table)) {
      addFinding(
        findings,
        "TENANT_POLICY_REVIEW",
        `Policy on tenant-sensitive public.${table} has no organization_id predicate.`,
      );
    }
  }

  const referencedTables = new Set();
  const referencePattern =
    /\.from\(\s*["']([a-z_][a-z0-9_]*)["']\s*\)/gi;
  for (const source of sourceFiles) {
    for (const match of source.content.matchAll(referencePattern)) {
      referencedTables.add(match[1].toLowerCase());
    }
  }

  for (const table of referencedTables) {
    if (!createdTables.has(table)) {
      addFinding(
        findings,
        "UNDEFINED_TABLE_REFERENCE",
        `Backend source references public.${table}, but no CREATE TABLE definition was found in this migration history.`,
      );
    }
  }

  return findings;
};

const loadSqlEntries = (directory) =>
  walkFiles(directory, ".sql")
    .map((filePath) => ({
      filename: path.basename(filePath),
      sql: fs.readFileSync(filePath, "utf8"),
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename));

const loadSourceFiles = (directory) =>
  walkFiles(directory, ".js").map((filePath) => ({
    filename: path.relative(directory, filePath),
    content: fs.readFileSync(filePath, "utf8"),
  }));

const reportSet = (label, migrationDirectory, sourceDirectory = null) => {
  const entries = loadSqlEntries(migrationDirectory);
  const sourceFiles = sourceDirectory ? loadSourceFiles(sourceDirectory) : [];
  const findings = analyzeMigrationSet(entries, sourceFiles);
  console.log(`${label}: ${entries.length} migration files, ${findings.length} findings`);
  for (const finding of findings) {
    console.log(`  ${finding.code} [${finding.file}] ${finding.message}`);
  }
  return findings;
};

const run = () => {
  const backendMigrations = path.join(backendDirectory, "supabase", "migrations");
  const frontendMigrations = path.join(
    repositoryRoot,
    "visa-matrix-frontend",
    "visa-matrix-frontend",
    "supabase",
    "migrations",
  );
  const backendFindings = reportSet(
    "Backend migration history",
    backendMigrations,
    path.join(backendDirectory, "src"),
  );
  const frontendFindings = reportSet(
    "Frontend historical migration history (separate; not merged)",
    frontendMigrations,
  );
  const findingCount = backendFindings.length + frontendFindings.length;
  console.log(`Static migration review: ${findingCount} findings require review.`);
  if (findingCount) process.exitCode = 1;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run();
}
