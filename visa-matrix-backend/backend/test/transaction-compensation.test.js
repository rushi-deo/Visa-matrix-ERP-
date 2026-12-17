import assert from "node:assert/strict";
import test from "node:test";
import { createRollbackTransaction } from "../src/core/transaction.js";

test("compensation reports failed cleanup steps and continues earlier cleanup", async () => {
  const transaction = createRollbackTransaction();
  const completed = [];
  transaction.addRollback("remove-first", async () => completed.push("first"));
  transaction.addRollback("remove-second", async () => {
    throw new Error("database unavailable");
  });

  const failures = await transaction.rollback(new Error("creation failed"));

  assert.deepEqual(completed, ["first"]);
  assert.deepEqual(failures, [{
    step: "remove-second",
    message: "database unavailable",
  }]);
});
