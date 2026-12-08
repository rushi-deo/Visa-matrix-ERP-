import test from "node:test";
import assert from "node:assert/strict";

import {
  hasModulePermission,
  normalizeRoleKey,
} from "./accessControl.js";

test("frontend role aliases match the canonical backend role vocabulary", () => {
  assert.equal(normalizeRoleKey("Finance"), "finance");
  assert.equal(normalizeRoleKey("Finance Manager"), "finance");
  assert.equal(normalizeRoleKey("accountant"), "finance");
  assert.equal(normalizeRoleKey("counselor"), "visa_consultant");
  assert.equal(normalizeRoleKey("operations"), "operations_manager");
  assert.equal(normalizeRoleKey("hr_manager"), "hr_manager");
  assert.equal(normalizeRoleKey("case_manager"), "visa_officer");
  assert.equal(normalizeRoleKey("manager"), "admin");
});

test("approved roles without configured grants do not inherit static permissions", () => {
  assert.equal(hasModulePermission("operations", "applications", "view"), false);
  assert.equal(hasModulePermission("counselor", "customers", "view"), false);
  assert.equal(hasModulePermission("accountant", "invoicing", "view"), true);
});
