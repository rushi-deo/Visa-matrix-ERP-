import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import leadRoutes from "../src/modules/leads/lead.routes.js";
import {
  leadCreateBodySchema,
  leadUpdateBodySchema,
  nexusLeadGetBodySchema,
} from "../src/modules/leads/lead.validation.js";
import {
  authorizeLeadsCreate,
  authorizeLeadsEdit,
  authorizeLeadsView,
} from "../src/modules/leads/lead.authorization.js";

const app = express();
app.use(express.json());
app.use("/leads", leadRoutes);

test("Leads routes reject unauthenticated requests without contacting Supabase", async () => {
  const response = await request(app).get("/leads");
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("Leads reads require exact leads:view permission and tenant scope", () => {
  const check = (middleware, user) => {
    let error = null;
    middleware({ user }, {}, (nextError) => {
      error = nextError ?? null;
    });
    return error;
  };

  assert.equal(check(authorizeLeadsView, {
    userId: "user-1",
    organization_id: "org-a",
    permissions: ["leads:view"],
  }), null);
  assert.equal(check(authorizeLeadsView, {
    userId: "admin-1",
    organization_id: "org-a",
    role: "Super Admin",
    permissions: ["*"],
  }).statusCode, 403);
  assert.equal(check(authorizeLeadsView, {
    userId: "admin-2",
    role: "Super Admin",
    permissions: ["*"],
  }).statusCode, 403);
  assert.equal(check(authorizeLeadsView, {
    userId: "user-2",
    organization_id: "org-a",
    permissions: ["crm:create"],
  }).statusCode, 403);
  assert.equal(check(authorizeLeadsView, {
    userId: "user-3",
    permissions: ["leads:view"],
  }).statusCode, 403);
});

test("Lead create and update require their approved exact CRM permissions", () => {
  const check = (middleware, user) => {
    let error = null;
    middleware({ user }, {}, (nextError) => {
      error = nextError ?? null;
    });
    return error;
  };

  assert.equal(check(authorizeLeadsCreate, {
    userId: "user-a",
    organization_id: "org-a",
    permissions: ["crm:create"],
  }), null);
  assert.equal(check(authorizeLeadsEdit, {
    userId: "user-a",
    organization_id: "org-a",
    permissions: ["crm:edit"],
  }), null);
  assert.equal(check(authorizeLeadsCreate, {
    userId: "user-a",
    organization_id: "org-a",
    permissions: ["crm:edit"],
  }).statusCode, 403);
  assert.equal(check(authorizeLeadsEdit, {
    userId: "user-a",
    organization_id: "org-a",
    permissions: ["crm:create"],
  }).statusCode, 403);
  assert.equal(check(authorizeLeadsCreate, {
    userId: "admin-a",
    organization_id: "org-a",
    role: "Super Admin",
    permissions: ["*"],
  }).statusCode, 403);

  const routeLayers = leadRoutes.stack.filter((layer) => layer.route);
  const createRoute = routeLayers.find((layer) => layer.route.path === "/" && layer.route.methods.post);
  const updateRoute = routeLayers.find((layer) => layer.route.path === "/:id" && layer.route.methods.put);
  assert.ok(createRoute.route.stack.some(({ handle }) => handle === authorizeLeadsCreate));
  assert.ok(updateRoute.route.stack.some(({ handle }) => handle === authorizeLeadsEdit));
});

test("lead input uses UUID identifiers and rejects client conversion and ownership fields", () => {
  const valid = {
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    phone: "+10000000000",
    interestedCountry: "Canada",
    leadSource: "Referral",
    assignedAgentId: "11111111-1111-4111-8111-111111111111",
    visaType: "Visitor",
  };

  assert.equal(leadCreateBodySchema.safeParse(valid).success, true);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, id: 1 }).success, false);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, organization_id: "org-b" }).success, false);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, organizationId: "org-b" }).success, false);
  assert.equal(leadUpdateBodySchema.safeParse({ email: "prospect@example.test", organization_id: "org-b" }).success, false);
  assert.equal(leadCreateBodySchema.safeParse({ ...valid, status: "Converted" }).success, false);
  assert.equal(leadUpdateBodySchema.safeParse({ status: "Converted" }).success, false);
  assert.equal(leadUpdateBodySchema.safeParse({ status: "New" }).success, true);
  assert.equal(nexusLeadGetBodySchema.safeParse({ leadId: valid.assignedAgentId }).success, true);
  assert.equal(nexusLeadGetBodySchema.safeParse({ leadId: 7 }).success, false);
});

test("delete and conversion routes remain disabled without treating crm:edit as authorization", () => {
  const routes = leadRoutes.stack.filter((layer) => layer.route);
  const deleteRoute = routes.find((layer) => layer.route.methods.delete);
  const conversionRoute = routes.find((layer) => layer.route.path === "/:id/convert");

  for (const route of [deleteRoute, conversionRoute]) {
    assert.ok(route.route.stack.some(({ handle }) => handle.name === "rejectLeadAccess"));
    assert.ok(!route.route.stack.some(({ handle }) => handle === authorizeLeadsEdit));
  }
});
