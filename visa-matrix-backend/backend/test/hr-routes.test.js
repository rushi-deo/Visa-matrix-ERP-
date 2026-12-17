import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createServerApp } from "../src/server.js";
import { createEmployeeSchema } from "../src/routes/employeeRoutes.js";

const app = createServerApp();

test("HR employee API is authenticated at the registered backend route", async () => {
  const registeredRoute = await request(app).get("/api/employees");
  assert.equal(registeredRoute.status, 401);
});

test("employee creation accepts invitation-pending status only", () => {
  const base = {
    email: "employee@example.test",
    fullName: "Synthetic Employee",
    roleId: "11111111-1111-4111-8111-111111111111",
  };
  assert.equal(createEmployeeSchema.safeParse(base).success, true);
  assert.equal(createEmployeeSchema.safeParse({
    email: base.email,
    fullName: base.fullName,
  }).success, false);
  assert.equal(
    createEmployeeSchema.safeParse({ ...base, status: "pending" }).success,
    true,
  );
  assert.equal(
    createEmployeeSchema.safeParse({ ...base, status: "active" }).success,
    false,
  );
});
