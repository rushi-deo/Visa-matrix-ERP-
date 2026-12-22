import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import nexusRoutes from "../src/modules/integrations/nexus.routes.js";
import { leadListIntegrationController } from "../src/modules/integrations/nexus.controller.js";

const app = express();
app.use(express.json());
app.use("/integrations/nexus", nexusRoutes);

const serviceToken = "test-nexus-internal-token";

test("NEXUS integration routes reject missing internal service authentication", async () => {
  const response = await request(app)
    .post("/integrations/nexus/customer.list")
    .send({});

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, "Unauthorized");
});

test("NEXUS integration routes require a bearer user token after service authentication", async () => {
  const response = await request(app)
    .post("/integrations/nexus/customer.list")
    .set("x-nexus-internal-token", serviceToken)
    .send({});

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, "Missing or invalid authorization header");
});

test("every NEXUS route applies service auth, user auth, and action authorization", () => {
  const routes = nexusRoutes.stack.filter((layer) => layer.route);
  assert.equal(routes.length, 29);

  for (const layer of routes) {
    const middleware = layer.route.stack.map((entry) => entry.handle);
    assert.equal(middleware[0].name, "authenticateNexusService", `${layer.route.path} must require service auth first`);
    assert.equal(middleware[1].name, "authenticateToken", `${layer.route.path} must require bearer user auth`);
    if (["/identity.get", "/memory.list", "/memory.store", "/memory.delete"].includes(layer.route.path)) {
      assert.match(middleware[2].toString(), /parseWithSchema/, `${layer.route.path} must validate its body`);
      continue;
    }
    if (["/lead.get", "/lead.list"].includes(layer.route.path)) {
      assert.equal(middleware[2].name, "authorizeLeadsView");
    } else {
      assert.match(middleware[2].toString(), /hasPermissionAccess/, `${layer.route.path} must enforce a permission`);
    }
  }
});

test("NEXUS lead reads fail closed while Leads schema readiness is unverified", async () => {
  const errors = [];
  await leadListIntegrationController({
    body: {},
    user: {
      userId: "user-a",
      organization_id: "org-a",
      permissions: ["leads:view"],
    },
  }, {}, (error) => errors.push(error));

  assert.equal(errors.length, 1);
  assert.equal(errors[0].statusCode, 503);
});
