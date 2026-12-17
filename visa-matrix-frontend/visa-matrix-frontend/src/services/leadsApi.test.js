import test from "node:test";
import assert from "node:assert/strict";
import { createLeadsApi } from "./leadsApi.js";

const leadId = "11111111-1111-4111-8111-111111111111";

const createClient = () => {
  const calls = [];
  return {
    calls,
    get: async (...args) => {
      calls.push(["get", ...args]);
      return { data: { success: true, data: { items: [] } } };
    },
    post: async (...args) => {
      calls.push(["post", ...args]);
      return {
        data: {
          success: true,
          data: { id: leadId, customer_name: "Synthetic Prospect" },
        },
      };
    },
    put: async (...args) => {
      calls.push(["put", ...args]);
      return {
        data: {
          success: true,
          data: { id: leadId, customer_name: "Synthetic Prospect", status: "New" },
        },
      };
    },
    delete: async (...args) => {
      calls.push(["delete", ...args]);
      return { data: { success: true, data: { id: 15 } } };
    },
  };
};

test("Leads service uses backend routes and maps the evidenced prospect DTO", async () => {
  const client = createClient();
  const leads = createLeadsApi(client);

  assert.deepEqual(await leads.fetchLeads({ search: "Synthetic" }), []);
  const created = await leads.createLead({
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    phone: "+10000000000",
    interestedCountry: "Canada",
    leadSource: "Referral",
    assignedAgentId: "22222222-2222-4222-8222-222222222222",
    visaType: "Visitor",
  });
  const updated = await leads.updateLead(leadId, { status: "New" });
  await leads.getLead(leadId);

  assert.equal(created.id, leadId);
  assert.equal(created.leadName, "Synthetic Prospect");
  assert.equal(updated.status, "New");
  assert.deepEqual(client.calls.map(([method, path]) => [method, path]), [
    ["get", "/leads"],
    ["post", "/leads"],
    ["put", `/leads/${leadId}`],
    ["get", `/leads/${leadId}`],
  ]);
  assert.equal("passportNumber" in created, false);
  await assert.rejects(leads.deleteLead(leadId), /disabled pending separate authorization/);
  assert.equal(client.calls.length, 4);
});

test("Leads service rejects unsupported scheduling, conversion, and ownership fields before requests", async () => {
  const client = createClient();
  const leads = createLeadsApi(client);
  const supported = { status: "New" };

  await assert.rejects(
    leads.updateLead(leadId, { consultationDate: "2026-03-23" }),
    /Consultation scheduling is unsupported/,
  );
  await assert.rejects(leads.updateLead(leadId, { status: "Converted" }), /cannot be marked converted/);
  await assert.rejects(
    leads.createLead({ ...supported, organizationId: "tenant-controlled" }),
    /Unsupported Leads field: organizationId/,
  );
  await assert.rejects(leads.getLead("not-a-uuid"), /must be a UUID/);
  assert.equal(client.calls.length, 0);
});

test("Leads service preserves backend errors instead of returning an empty collection", async () => {
  const client = createClient();
  client.get = async () => {
    const error = new Error("Request failed");
    error.response = { status: 503, data: { message: "Lead reads are disabled." } };
    throw error;
  };
  const leads = createLeadsApi(client);

  await assert.rejects(leads.fetchLeads(), (error) => {
    assert.equal(error.message, "Lead records are temporarily unavailable. Please try again later.");
    assert.equal(error.status, 503);
    assert.doesNotMatch(error.message, /ownership|tenant|permission/i);
    return true;
  });
});
