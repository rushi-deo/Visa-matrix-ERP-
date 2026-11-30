import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import leadRoutes from "../src/modules/leads/lead.routes.js";
import {
  leadCreateBodySchema,
  leadUpdateBodySchema,
  toLeadDto,
  toNewApplicationLeadPayload,
  nexusLeadGetBodySchema,
} from "../src/modules/leads/lead.validation.js";
import { authorizeLeadsView } from "../src/modules/leads/lead.authorization.js";
import { rejectLeadWrites, LeadAccessUnavailableError } from "../src/modules/leads/lead.access.js";
import * as leadService from "../src/modules/leads/lead.service.js";
import * as leadRepository from "../src/modules/leads/lead.repository.js";
import { leadGetIntegrationController } from "../src/modules/integrations/nexus.controller.js";

const app = express();
app.use(express.json());
app.use("/leads", leadRoutes);

test("Leads routes reject unauthenticated requests without contacting Supabase", async () => {
  const response = await request(app).get("/leads");

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("Leads reads require the explicit leads:view permission", () => {
  const check = (user) => {
    let error = null;
    authorizeLeadsView({ user }, {}, (nextError) => {
      error = nextError ?? null;
    });
    return error;
  };

  assert.equal(check({ userId: "user-1", permissions: ["leads:view"] }), null);
  assert.equal(check({ userId: "admin-1", role: "Super Admin", permissions: [] }).statusCode, 403);
  assert.equal(check({ userId: "user-2", permissions: ["leads:create"] }).statusCode, 403);
  assert.equal(check(null).statusCode, 401);
});

test("lead input accepts only schema-backed CRM fields and rejects conversion", () => {
  const valid = {
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    phone: "+10000000000",
    interestedCountry: "Canada",
    leadSource: "Referral",
    assignedAgent: "Team A",
    visaType: "Visitor",
  };

  assert.equal(leadCreateBodySchema.safeParse(valid).success, true);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, userId: "untrusted-user" }).success, false);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, consultationDate: "2026-03-23" }).success, false);
  assert.equal(leadUpdateBodySchema.safeParse({ status: "Converted" }).success, false);
  assert.equal(leadUpdateBodySchema.safeParse({ status: "New" }).success, true);
  assert.equal(nexusLeadGetBodySchema.safeParse({ leadId: 7 }).success, true);
  assert.equal(nexusLeadGetBodySchema.safeParse({ leadId: "not-an-integer" }).success, false);
});

test("database payload mapping uses evidenced columns and does not add ownership fields", () => {
  const payload = toNewApplicationLeadPayload({
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    assignedAgent: "Team A",
  });

  assert.deepEqual(payload, {
    customer_name: "Synthetic Prospect",
    email: "prospect@example.test",
    agent_assigned: "Team A",
  });
  assert.throws(
    () => toNewApplicationLeadPayload({ leadName: "Prospect", userId: "untrusted-user" }),
    /Unsupported Leads field: userId/,
  );

  const dto = toLeadDto({
    id: 7,
    customer_name: "Synthetic Prospect",
    passport_number: "SENSITIVE",
    email: "prospect@example.test",
  });
  assert.equal(dto.id, 7);
  assert.equal("passport_number" in dto, false);
  assert.equal("passportNumber" in dto, false);
});

test("writes fail closed and report 503 before repository access", () => {
  let writeError = null;
  rejectLeadWrites({}, {}, (error) => {
    writeError = error;
  });
  assert.ok(writeError instanceof LeadAccessUnavailableError);
  assert.equal(writeError.statusCode, 503);
});

test("repository and tenant-dependent service operations remain blocked without owner evidence", async () => {
  const users = [
    { userId: "user-a", organization_id: "tenant-a" },
    { userId: "user-b", organization_id: "tenant-b" },
  ];

  for (const user of users) {
    await assert.rejects(leadService.getAllLeads({}, user), { statusCode: 503 });
    await assert.rejects(leadService.getLead(7, user), { statusCode: 503 });
  }

  assert.throws(leadRepository.listLeads, { statusCode: 503 });
  assert.throws(() => leadRepository.getLeadById(7), { statusCode: 503 });
  assert.throws(() => leadRepository.createLead({}), { statusCode: 503 });
  assert.throws(() => leadRepository.updateLead(7, {}), { statusCode: 503 });
  assert.throws(() => leadRepository.deleteLead(7), { statusCode: 503 });
});

test("NEXUS preserves the Leads 503 boundary instead of converting it to a generic 500", async () => {
  let responseError;
  await leadGetIntegrationController(
    {
      body: { leadId: 7 },
      user: { userId: "user-a", permissions: ["leads:view"] },
    },
    {},
    (error) => {
      responseError = error;
    },
  );

  assert.equal(responseError?.statusCode, 503);
  assert.match(responseError?.message, /ownership and tenant isolation/);
});
