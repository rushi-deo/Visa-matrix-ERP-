import test from "node:test";
import assert from "node:assert/strict";

import { createNexusMemoryRepository } from "../src/modules/integrations/nexusMemory.repository.js";

const createMemoryDatabase = (initialRows = []) => {
  const rows = [...initialRows];
  return {
    rows,
    from(tableName) {
      assert.equal(tableName, "nexus_memories");
      let operation = "";
      let filters = [];
      let selectedFields = [];
      let limit;
      let sort;
      let values;

      const builder = {
        delete() {
          operation = "delete";
          return this;
        },
        select(fields) {
          operation = "select";
          selectedFields = fields.split(",").map((field) => field.trim());
          return this;
        },
        insert(row) {
          operation = "insert";
          values = row;
          return this;
        },
        eq(field, value) {
          filters.push((row) => row[field] === value);
          return this;
        },
        lt(field, value) {
          filters.push((row) => row[field] < value);
          return this;
        },
        lte(field, value) {
          filters.push((row) => row[field] <= value);
          return this;
        },
        gt(field, value) {
          filters.push((row) => row[field] > value);
          return this;
        },
        order(field, options) {
          sort = { field, ascending: options.ascending };
          return this;
        },
        limit(value) {
          limit = value;
          return this;
        },
        then(resolve, reject) {
          try {
            let result;
            if (operation === "insert") {
              const duplicate = rows.some((row) =>
                row.organization_id === values.organization_id &&
                row.user_id === values.user_id &&
                row.record_key === values.record_key,
              );
              if (duplicate) result = { error: new Error("duplicate key") };
              else {
                rows.push({ ...values, created_at: new Date().toISOString() });
                result = { error: null };
              }
            } else {
              const matches = (row) => filters.every((filter) => filter(row));
              if (operation === "delete") {
                for (let index = rows.length - 1; index >= 0; index -= 1) {
                  if (matches(rows[index])) rows.splice(index, 1);
                }
                result = { error: null };
              } else {
                let selected = rows.filter(matches);
                if (sort) {
                  selected = selected.sort((left, right) =>
                    (left[sort.field] < right[sort.field] ? -1 : 1) * (sort.ascending ? 1 : -1),
                  );
                }
                if (limit !== undefined) selected = selected.slice(0, limit);
                result = {
                  data: selected.map((row) =>
                    Object.fromEntries(selectedFields.map((field) => [field, row[field]])),
                  ),
                  error: null,
                };
              }
            }
            return Promise.resolve(result).then(resolve, reject);
          } catch (error) {
            return Promise.reject(error).then(resolve, reject);
          }
        },
      };
      return builder;
    },
  };
};

const ownerA = { userId: "user-a", organizationId: "org-a" };
const activeRow = {
  user_id: "user-a",
  organization_id: "org-a",
  record_key: "same-key",
  content: "authorized",
  tags: ["conversation"],
  created_at: "2026-12-10T00:00:00.000Z",
  expires_at: "2027-03-10T00:00:00.000Z",
};

test("NEXUS memory reads and retention cleanup remain scoped to both user and organization", async () => {
  const database = createMemoryDatabase([
    activeRow,
    { ...activeRow, record_key: "expired", expires_at: "2026-12-01T00:00:00.000Z" },
    { ...activeRow, record_key: "expires-at-cutoff", expires_at: "2026-12-10T00:00:00.000Z" },
    { ...activeRow, user_id: "user-b", record_key: "same-org-other-user" },
    { ...activeRow, organization_id: "org-b", record_key: "other-org-same-user" },
  ]);
  const repository = createNexusMemoryRepository(database);

  const rows = await repository.list(ownerA, "2026-12-10T00:00:00.000Z");

  assert.deepEqual(rows.map((row) => row.record_key), ["same-key"]);
  assert.equal(database.rows.some((row) => row.record_key === "expired"), false);
  assert.equal(database.rows.some((row) => row.record_key === "expires-at-cutoff"), false);
  assert.equal(database.rows.some((row) => row.record_key === "same-org-other-user"), true);
  assert.equal(database.rows.some((row) => row.record_key === "other-org-same-user"), true);
});

test("NEXUS memory writes and deletion cannot cross owner or organization boundaries", async () => {
  const database = createMemoryDatabase([
    activeRow,
    { ...activeRow, user_id: "user-b" },
    { ...activeRow, organization_id: "org-b" },
  ]);
  const repository = createNexusMemoryRepository(database);

  await repository.store(ownerA, {
    recordKey: "new-record",
    content: "private context",
    tags: [],
  }, "2027-03-10T00:00:00.000Z");
  await repository.delete(ownerA, "same-key");

  assert.equal(database.rows.some((row) => row.record_key === "new-record" && row.user_id === "user-a" && row.organization_id === "org-a"), true);
  assert.equal(database.rows.some((row) => row.record_key === "same-key" && row.user_id === "user-a" && row.organization_id === "org-a"), false);
  assert.equal(database.rows.some((row) => row.record_key === "same-key" && row.user_id === "user-b"), true);
  assert.equal(database.rows.some((row) => row.record_key === "same-key" && row.organization_id === "org-b"), true);
});

test("NEXUS memory writes use inserts and report duplicate owner keys instead of requiring update access", async () => {
  const database = createMemoryDatabase([activeRow]);
  const repository = createNexusMemoryRepository(database);

  await assert.rejects(
    repository.store(ownerA, {
      recordKey: "same-key",
      content: "replacement",
      tags: [],
    }, "2027-03-10T00:00:00.000Z"),
    /NEXUS memory write failed/,
  );
  assert.equal(database.rows[0].content, "authorized");
});
