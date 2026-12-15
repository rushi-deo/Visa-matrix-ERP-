import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";

const approvedUserId = "17e8a733-e4fd-48f3-ad4d-9c922be3ee8e";
const secondApprovedUserId = "403de9c9-c12f-42c4-adfc-ff4691672d8c";
const unapprovedUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const roleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const organizationId = "ORG-INTERNAL";

test("legacy login context is limited to approved users and database-backed roles", async (t) => {
  let currentUserId = approvedUserId;
  let includeNullOrganizationId = false;
  let roleAssignees = [approvedUserId];
  let rolePermissionSelect;
  const permissions = [{
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    name: "applications:view",
  }];

  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    response.setHeader("content-type", "application/json");

    if (url.pathname === "/auth/v1/token") {
      response.writeHead(200);
      response.end(JSON.stringify({
        access_token: "provider-token",
        refresh_token: "refresh-token",
        expires_in: 3600,
        user: {
          id: currentUserId,
          email: "employee@example.test",
          app_metadata: {},
          user_metadata: {},
        },
      }));
      return;
    }

    if (url.pathname === "/rest/v1/profiles") {
      const profile = {
        id: currentUserId,
        email: "employee@example.test",
        role: "Employee",
        is_active: true,
        status: "active",
      };
      if (includeNullOrganizationId) profile.organization_id = null;
      response.writeHead(200);
      response.end(JSON.stringify(profile));
      return;
    }

    if (url.pathname === "/rest/v1/user_roles") {
      const roleIdFilter = url.searchParams.get("role_id");
      if (roleIdFilter) {
        response.writeHead(200);
        response.end(JSON.stringify(
          roleAssignees.map((user_id) => ({ user_id })),
        ));
        return;
      }

      response.writeHead(200);
      response.end(JSON.stringify([{
        role_id: roleId,
        roles: {
          id: roleId,
          name: "Employee",
          description: "Employee access",
        },
      }]));
      return;
    }

    if (url.pathname === "/rest/v1/role_permissions") {
      rolePermissionSelect = url.searchParams.get("select");
      const selectedColumns = rolePermissionSelect
        ?.match(/^permissions\((.*)\)$/)?.[1]
        .split(",")
        .map((column) => column.trim());
      if (selectedColumns?.join(",") !== "id,name") {
        response.writeHead(400);
        response.end(JSON.stringify({
          code: "42703",
          message: "column permissions_1.module does not exist",
        }));
        return;
      }

      response.writeHead(200);
      response.end(JSON.stringify(
        permissions.map((permission) => ({ permissions: permission })),
      ));
      return;
    }

    response.writeHead(404);
    response.end(JSON.stringify({ message: "Unexpected test request" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const { login } = await import("../src/modules/auth/auth.service.js");
  const result = await login({
    email: "employee@example.test",
    password: "valid-password",
  });
  assert.equal(result.user.organization_id, organizationId);
  assert.equal(result.user.role, "Employee");
  assert.deepEqual(result.user.permissions, ["applications:view"]);
  assert.deepEqual(
    rolePermissionSelect
      ?.match(/^permissions\((.*)\)$/)?.[1]
      .split(",")
      .map((column) => column.trim()),
    ["id", "name"],
  );

  roleAssignees = [approvedUserId, secondApprovedUserId];
  const { getUserEffectivePermissions } = await import(
    "../src/modules/admin/permission.repository.js"
  );
  const sharedApprovedRole = await getUserEffectivePermissions(
    approvedUserId,
    organizationId,
  );
  assert.equal(sharedApprovedRole.role.name, "Employee");

  roleAssignees = [approvedUserId, unapprovedUserId];
  await assert.rejects(
    getUserEffectivePermissions(approvedUserId, organizationId),
    /unverified organization/,
  );

  currentUserId = unapprovedUserId;
  await assert.rejects(
    login({ email: "employee@example.test", password: "valid-password" }),
    /User organization context is required/,
  );

  currentUserId = approvedUserId;
  includeNullOrganizationId = true;
  await assert.rejects(
    login({ email: "employee@example.test", password: "valid-password" }),
    /User organization context is required/,
  );

  includeNullOrganizationId = false;
  roleAssignees = [approvedUserId];
  const { authenticateToken } = await import("../src/middleware/rbac.middleware.js");
  const app = express();
  app.get("/protected", authenticateToken, (req, res) => res.json(req.user));
  const token = jwt.sign({
    sub: approvedUserId,
    userId: approvedUserId,
    role: "Super Admin",
    permissions: ["*"],
    organization_id: "FORGED-ORGANIZATION",
  }, process.env.JWT_SECRET);
  const response = await request(app)
    .get("/protected")
    .set("Authorization", `Bearer ${token}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.organization_id, organizationId);
  assert.equal(response.body.role, "Employee");
  assert.deepEqual(response.body.permissions, ["applications:view"]);
});
