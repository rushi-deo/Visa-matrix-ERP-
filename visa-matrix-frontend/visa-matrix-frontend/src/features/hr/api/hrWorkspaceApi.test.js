import assert from "node:assert/strict";
import test from "node:test";
import { createHrWorkspaceApi } from "./hrWorkspaceApi.js";

const employeeId = "11111111-1111-4111-8111-111111111111";

test("HR directory uses the registered authenticated employees route and surfaces route failures", async () => {
  const calls = [];
  const api = createHrWorkspaceApi({
    get: async (...args) => {
      calls.push(args);
      return {
        data: {
          success: true,
          data: [{
            id: employeeId,
            employeeId: "VM-1",
            fullName: "Synthetic Employee",
            employmentStatus: "pending",
          }],
          total: 1,
          page: 1,
          pageSize: 20,
        },
      };
    },
  });

  const result = await api.getEmployees({ department: "All", status: "All" });
  assert.equal(result.items[0].name, "Synthetic Employee");
  assert.deepEqual(calls, [["/employees", {
    params: {
      department: undefined,
      status: undefined,
    },
  }]]);

  const failingApi = createHrWorkspaceApi({
    get: async () => {
      const error = new Error("Not Found");
      error.response = { status: 404 };
      throw error;
    },
  });
  await assert.rejects(failingApi.getEmployees(), /Not Found/);
});

test("HR employee creation posts an invitation request without passwords and leaves the employee pending", async () => {
  const calls = [];
  const api = createHrWorkspaceApi({
    post: async (...args) => {
      calls.push(args);
      return {
        data: {
          success: true,
          data: {
            id: employeeId,
            employeeId: "VM-1",
            fullName: "Synthetic Employee",
            employmentStatus: "pending",
          },
        },
      };
    },
  });

  const employee = await api.createEmployee({
    email: "employee@example.test",
    fullName: "Synthetic Employee",
    roleId: "22222222-2222-4222-8222-222222222222",
    status: "active",
  });
  assert.equal(employee.status, "pending");
  assert.equal(calls[0][0], "/employees");
  assert.equal(calls[0][1].status, "pending");
  assert.equal("password" in calls[0][1], false);
});

test("unsupported HR operations fail explicitly instead of returning demo records", async () => {
  const api = createHrWorkspaceApi({});
  await assert.rejects(api.getPayrollLogs(), /not available from the authenticated backend API/);
});
