import assert from "node:assert/strict";
import test from "node:test";
import {
  createApplication,
  fetchApplicationFormOptions,
  fetchApplications,
  fetchVisaTypes,
} from "./application.service.js";

const customerId = "11111111-1111-4111-8111-111111111111";
const countryId = "22222222-2222-4222-8222-222222222222";
const visaTypeId = "33333333-3333-4333-8333-333333333333";
const employeeId = "44444444-4444-4444-8444-444444444444";

test("application creation sends the authenticated API's UUID ownership contract", async () => {
  const calls = [];
  const client = {
    post: async (...args) => {
      calls.push(args);
      return {
        data: {
          success: true,
          data: { id: "55555555-5555-4555-8555-555555555555" },
        },
      };
    },
  };

  await createApplication({
    customerId,
    countryId,
    visaTypeId,
    assignedEmployeeId: employeeId,
    status: "Draft",
  }, client);

  assert.deepEqual(calls, [[
    "/applications",
    {
      customer_id: customerId,
      country_id: countryId,
      visa_type_id: visaTypeId,
      assigned_to: employeeId,
      status: "draft",
    },
  ]]);
});

test("application list and reference APIs reject malformed responses instead of returning empty mock-shaped data", async () => {
  const brokenClient = { get: async () => ({ data: { success: true, data: null } }) };
  await assert.rejects(fetchApplications(brokenClient), /invalid collection response/);

  const calls = [];
  const client = {
    get: async (...args) => {
      calls.push(args);
      const path = args[0];
      const items = path === "/countries"
        ? [{ id: countryId, country_name: "Canada" }]
        : path === "/customers"
          ? [{ id: customerId, full_name: "Synthetic Customer" }]
          : [{ id: employeeId, fullName: "Synthetic Employee" }];
      return { data: { success: true, data: items } };
    },
  };
  const options = await fetchApplicationFormOptions(client);
  assert.equal(options.countries[0].id, countryId);
  assert.equal(options.customers[0].id, customerId);
  assert.equal(options.employees[0].id, employeeId);
  assert.deepEqual(calls.map(([path]) => path), [
    "/countries",
    "/customers",
    "/employees",
  ]);
});

test("visa type lookup uses the selected country ID", async () => {
  let call;
  const client = {
    get: async (...args) => {
      call = args;
      return { data: { success: true, data: [{ id: visaTypeId, visa_name: "Visitor" }] } };
    },
  };
  const visaTypes = await fetchVisaTypes(countryId, client);
  assert.equal(visaTypes[0].id, visaTypeId);
  assert.deepEqual(call, ["/visa-types", { params: { country_id: countryId } }]);
});
