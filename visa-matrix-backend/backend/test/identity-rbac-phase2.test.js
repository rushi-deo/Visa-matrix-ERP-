import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { resolveEnterpriseRole } from "../src/config/rbac.js";

const userId = "11111111-1111-4111-8111-111111111111";
const otherUserId = "22222222-2222-4222-8222-222222222222";
const organizationId = "33333333-3333-4333-8333-333333333333";
const otherOrganizationId = "44444444-4444-4444-8444-444444444444";
const roleId = "55555555-5555-4555-8555-555555555555";
const permissionId = "66666666-6666-4666-8666-666666666666";
const directPermissionId = "77777777-7777-4777-8777-777777777777";
const expiredPermissionId = "88888888-8888-4888-8888-888888888888";

const state = {
  authRoleName: "Finance",
  authRoleOrganizationId: organizationId,
  authProfileOrganizationId: organizationId,
  authProfileStatus: "active",
  authEmailConfirmedAt: null,
  authFailure: null,
  failEmployeeActivation: false,
  userListProfiles: [],
  employeeProfileOrganizationId: organizationId,
  captured: [],
};

const profile = (id, orgId, fullName, assignedRole = null) => ({
  id,
  organization_id: orgId,
  email: id === userId ? "auth-user@example.test" : `${id.slice(0, 8)}@example.test`,
  full_name: fullName,
  phone: null,
  avatar_url: null,
  timezone: "UTC",
  status: id === userId ? state.authProfileStatus : "active",
  is_active: true,
  role: "Admin",
  created_at: "2026-01-01T00:00:00.000Z",
  user_roles: assignedRole
    ? [
        {
          role_id: roleId,
          roles: {
            id: roleId,
            name: assignedRole,
            organization_id: orgId,
          },
        },
      ]
    : [],
});

const sendJson = (response, status, data, headers = {}) => {
  response.writeHead(status, {
    "content-type": "application/json",
    ...headers,
  });
  response.end(JSON.stringify(data));
};

const restServer = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  state.captured.push({ method: req.method, pathname: url.pathname, search: url.searchParams });

  if (url.pathname === "/auth/v1/token") {
    if (state.authFailure) {
      return sendJson(res, 400, {
        code: "invalid_credentials",
        message: "Invalid login credentials",
      });
    }
    return sendJson(res, 200, {
      access_token: "supabase-access-token",
      token_type: "bearer",
      expires_in: 3600,
      refresh_token: "supabase-refresh-token",
      user: {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        email: "auth-user@example.test",
        email_confirmed_at: state.authEmailConfirmedAt,
        confirmed_at: state.authEmailConfirmedAt,
        app_metadata: {},
        user_metadata: {},
        created_at: "2026-01-01T00:00:00.000Z",
      },
    });
  }

  if (url.pathname === "/rest/v1/profiles") {
    if (req.method === "PATCH") {
      if (state.failEmployeeActivation) {
        return sendJson(res, 500, { message: "Profile activation failed" });
      }
      if (
        state.authProfileStatus !== "pending" ||
        url.searchParams.get("id") !== `eq.${userId}` ||
        url.searchParams.get("organization_id") !== `eq.${organizationId}` ||
        url.searchParams.get("status") !== "eq.pending"
      ) {
        return sendJson(res, 200, null);
      }
      state.authProfileStatus = "active";
      const current = {
        ...profile(userId, state.authProfileOrganizationId, "Auth User", state.authRoleName),
        status: "active",
        force_password_change: false,
      };
      return sendJson(res, 200, current);
    }
    const requestedId = url.searchParams.get("id")?.replace(/^eq\./, "");
    const requestedOrganization = url.searchParams
      .get("organization_id")
      ?.replace(/^eq\./, "");

    if (requestedId) {
      const current =
        requestedId === userId
          ? profile(userId, state.authProfileOrganizationId, "Auth User", state.authRoleName)
          : requestedId === otherUserId
            ? profile(otherUserId, state.employeeProfileOrganizationId, "Target User", "Employee")
            : null;
      if (!current || (requestedOrganization && current.organization_id !== requestedOrganization)) {
        return sendJson(res, 200, null);
      }
      return sendJson(res, 200, current);
    }

    const rows = state.userListProfiles.filter(
      (row) => row.organization_id === requestedOrganization,
    );
    const range = req.headers.range || "0-19";
    const [from, to] = range.split("-").map(Number);
    return sendJson(
      res,
      200,
      rows.slice(from, to + 1),
      { "content-range": `${from}-${Math.min(to, rows.length - 1)}/${rows.length}` },
    );
  }

  if (url.pathname === "/rest/v1/user_roles") {
    const requestedUser = url.searchParams.get("user_id")?.replace(/^eq\./, "");
    const targetRoleName =
      requestedUser === otherUserId
        ? "Employee"
        : state.authRoleName;
    const targetOrganization =
      requestedUser === otherUserId
        ? state.employeeProfileOrganizationId
        : state.authRoleOrganizationId;
    if (!targetRoleName) return sendJson(res, 200, []);
    return sendJson(res, 200, [
      {
        role_id: roleId,
        roles: {
          id: roleId,
          name: targetRoleName,
          description: null,
          organization_id: targetOrganization,
        },
      },
    ]);
  }

  if (url.pathname === "/rest/v1/roles") {
    const requestedRole = url.searchParams.get("name")?.replace(/^eq\./, "");
    const requestedOrganization = url.searchParams
      .get("organization_id")
      ?.replace(/^eq\./, "");
    if (
      requestedRole === "Finance Manager" &&
      requestedOrganization === organizationId
    ) {
      return sendJson(res, 200, {
        id: roleId,
        name: requestedRole,
        description: null,
        created_at: null,
        organization_id: organizationId,
        level: 2,
        status: "active",
      });
    }
    return sendJson(res, 200, null);
  }

  if (url.pathname === "/rest/v1/role_permissions") {
    const assignedPermission =
      state.authRoleName === "Admin"
        ? {
            id: permissionId,
            name: "users:manage",
            description: null,
            module: "users",
            action: "manage",
          }
        : {
            id: permissionId,
            name: "reports:view",
            description: null,
            module: "reports",
            action: "view",
          };
    return sendJson(res, 200, [
      {
        permissions: assignedPermission,
      },
    ]);
  }

  if (url.pathname === "/rest/v1/employee_permissions") {
    const now = Date.now();
    return sendJson(
      res,
      200,
      [
        {
          expires_at: new Date(now + 60_000).toISOString(),
          permissions: {
            id: directPermissionId,
            name: "users:view",
            description: null,
            module: "users",
            action: "view",
          },
        },
        {
          expires_at: new Date(now - 60_000).toISOString(),
          permissions: {
            id: expiredPermissionId,
            name: "users:delete",
            description: null,
            module: "users",
            action: "delete",
          },
        },
      ],
    );
  }

  res.writeHead(404);
  res.end();
});

let authService;
let employeeService;
let userRoutes;
let authenticateToken;

before(async () => {
  await new Promise((resolve) => restServer.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${restServer.address().port}`;

  const [authModule, employeeModule, userModule, rbacModule] = await Promise.all([
    import("../src/modules/auth/auth.service.js"),
    import("../src/services/employeeService.js"),
    import("../src/modules/users/user.routes.js"),
    import("../src/middleware/rbac.middleware.js"),
  ]);
  authService = authModule;
  employeeService = employeeModule;
  userRoutes = userModule.default;
  authenticateToken = rbacModule.authenticateToken;
});

after(async () => {
  restServer.closeAllConnections();
  await new Promise((resolve, reject) =>
    restServer.close((error) => (error ? reject(error) : resolve())),
  );
});

const applicationToken = () =>
  jwt.sign({ sub: userId, userId, role: "Super Admin", permissions: ["*"] }, process.env.JWT_SECRET);

test("login resolves Auth identity, tenant role, and effective permissions from canonical rows", async () => {
  state.authRoleName = "Finance";
  state.authRoleOrganizationId = organizationId;
  state.authProfileOrganizationId = organizationId;
  state.authProfileStatus = "active";
  state.authEmailConfirmedAt = null;
  state.authFailure = null;
  state.failEmployeeActivation = false;
  state.captured.length = 0;

  const result = await authService.login({
    email: "auth-user@example.test",
    password: "valid-password",
  });

  test("accepted employee invitations activate only after a confirmed identity signs in", async () => {
    state.authRoleName = "Finance";
    state.authRoleOrganizationId = organizationId;
    state.authProfileOrganizationId = organizationId;
    state.authProfileStatus = "pending";
    state.authEmailConfirmedAt = "2026-12-17T10:00:00.000Z";
    state.authFailure = null;
    state.failEmployeeActivation = false;
    state.captured.length = 0;

    const result = await authService.login({
      email: "auth-user@example.test",
      password: "user-selected-password",
    });

    assert.ok(result.token);
    assert.equal(state.authProfileStatus, "active");
    assert.ok(state.captured.some(({ method, pathname, search }) =>
      method === "PATCH" &&
      pathname === "/rest/v1/profiles" &&
      search.get("organization_id") === `eq.${organizationId}` &&
      search.get("status") === "eq.pending",
    ));
  });

  test("invitation activation rejects a role assignment from another organization", async () => {
    state.authRoleOrganizationId = "44444444-4444-4444-8444-444444444444";
    state.authProfileOrganizationId = organizationId;
    state.authProfileStatus = "pending";
    state.authEmailConfirmedAt = "2026-12-17T10:00:00.000Z";
    state.authFailure = null;
    state.failEmployeeActivation = false;
    state.captured.length = 0;

    await assert.rejects(
      authService.login({
        email: "auth-user@example.test",
        password: "user-selected-password",
      }),
      { statusCode: 403 },
    );
    assert.equal(state.authProfileStatus, "pending");
    assert.equal(
      state.captured.some(({ method, pathname }) =>
        method === "PATCH" && pathname === "/rest/v1/profiles",
      ),
      false,
    );

    state.authRoleOrganizationId = organizationId;
  });

  test("invalid or expired employee invitations remain pending", async () => {
    for (const reason of ["invalid credentials", "expired invitation"]) {
      state.authProfileStatus = "pending";
      state.authEmailConfirmedAt = null;
      state.authFailure = reason;
      await assert.rejects(
        authService.login({
          email: "auth-user@example.test",
          password: "invalid-password",
        }),
        { statusCode: 401 },
      );
      assert.equal(state.authProfileStatus, "pending");
    }
    state.authFailure = null;
  });

  test("failed tenant-scoped employee activation does not issue a session or change pending state", async () => {
    state.authProfileStatus = "pending";
    state.authEmailConfirmedAt = "2026-12-17T10:00:00.000Z";
    state.authFailure = null;
    state.failEmployeeActivation = true;

    await assert.rejects(
      authService.login({
        email: "auth-user@example.test",
        password: "user-selected-password",
      }),
      { statusCode: 500 },
    );
    assert.equal(state.authProfileStatus, "pending");
    state.failEmployeeActivation = false;
  });

  test("pending employee profiles are denied protected API access", async () => {
    state.authProfileStatus = "pending";
    state.authRoleName = "Finance";
    state.authRoleOrganizationId = organizationId;
    state.authProfileOrganizationId = organizationId;

    const app = express();
    app.get("/protected", authenticateToken, (_req, res) => res.sendStatus(204));
    const response = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${applicationToken()}`);

    assert.equal(response.status, 403);
    assert.equal(response.body.message, "User account is inactive");
    state.authProfileStatus = "active";
  });
  const claims = jwt.verify(result.token, process.env.JWT_SECRET);

  assert.equal(result.user.id, userId);
  assert.equal(result.user.role, "Finance Manager");
  assert.equal(result.user.roleId, roleId);
  assert.equal(result.user.organization_id, organizationId);
  assert.deepEqual(result.user.permissions, ["reports:view"]);
  assert.equal(claims.sub, userId);
  assert.equal(claims.userId, userId);
  assert.equal(claims.authUserId, userId);
  assert.equal(claims.role, "Finance Manager");
  assert.ok(
    state.captured.every(
      ({ pathname }) => pathname !== "/rest/v1/employee_permissions",
    ),
  );
  assert.ok(
    state.captured.every(({ pathname }) => pathname !== "/rest/v1/users"),
  );
});

test("public registration fails closed until trusted organization provisioning exists", async () => {
  state.captured.length = 0;
  await assert.rejects(
    authService.register({
      email: "new@example.test",
      password: "not-a-real-password",
      fullName: "New User",
      role: "agent",
    }),
    /trusted organization provisioning/,
  );
  assert.equal(state.captured.length, 0);
});

test("backend aliases resolve the approved role identifiers", () => {
  assert.equal(resolveEnterpriseRole("Finance"), "Finance Manager");
  assert.equal(resolveEnterpriseRole("hr_manager"), "HR Manager");
  assert.equal(resolveEnterpriseRole("case_manager"), "Visa Officer");
  assert.equal(resolveEnterpriseRole("accountant"), "Finance Manager");
  assert.equal(resolveEnterpriseRole("counselor"), "Visa Consultant");
  assert.equal(resolveEnterpriseRole("operations"), "Operations Manager");
  assert.equal(resolveEnterpriseRole("visa_consultant"), "Visa Consultant");
  assert.equal(resolveEnterpriseRole("manager"), "Admin");
});

test("role repository resolves aliases only within the supplied organization", async () => {
  const { getRoleByName } = await import("../src/modules/admin/role.repository.js");
  state.captured.length = 0;

  const role = await getRoleByName("finance", organizationId);
  assert.equal(role.id, roleId);
  assert.equal(role.code, "finance");
  assert.ok(
    state.captured.some(
      ({ pathname, search }) =>
        pathname === "/rest/v1/roles" &&
        search.get("organization_id") === `eq.${organizationId}`,
    ),
  );

  state.captured.length = 0;
  const accountantRole = await getRoleByName("accountant", organizationId);
  assert.equal(accountantRole.id, roleId);
  assert.ok(state.captured.length > 0);
});

test("login rejects Auth profiles without trusted organization context", async () => {
  state.authProfileOrganizationId = null;
  await assert.rejects(
    authService.login({
      email: "auth-user@example.test",
      password: "valid-password",
    }),
    /organization context is required/,
  );
  state.authProfileOrganizationId = organizationId;
});

test("login rejects a role assignment from another organization", async () => {
  state.authProfileOrganizationId = organizationId;
  state.authRoleOrganizationId = otherOrganizationId;

  try {
    await assert.rejects(
      authService.login({
        email: "auth-user@example.test",
        password: "valid-password",
      }),
      /User role belongs to another organization/,
    );
  } finally {
    state.authRoleOrganizationId = organizationId;
  }
});

test("mounted /api/users lists Auth-linked profiles only within the caller organization", async () => {
  state.authRoleName = "Admin";
  state.authRoleOrganizationId = organizationId;
  state.authProfileOrganizationId = organizationId;
  state.userListProfiles = [
    profile(otherUserId, organizationId, "Same Tenant User", "Visa Officer"),
    profile("99999999-9999-4999-8999-999999999999", otherOrganizationId, "Other Tenant User", "Admin"),
  ];
  state.captured.length = 0;

  const app = express();
  app.use("/api/users", userRoutes);
  const response = await request(app)
    .get("/api/users?page=1&limit=2")
    .set("Authorization", `Bearer ${applicationToken()}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.items.length, 1);
  assert.equal(response.body.data.items[0].id, otherUserId);
  assert.equal(response.body.data.items[0].user_id, otherUserId);
  assert.equal(response.body.data.items[0].auth_user_id, otherUserId);
  assert.equal(response.body.data.items[0].role, "Visa Officer");
  assert.equal(response.body.data.items[0].organization_id, organizationId);
  assert.deepEqual(response.body.data.pagination, {
    total: 1,
    page: 1,
    limit: 2,
    totalPages: 1,
  });
  assert.ok(
    state.captured.some(
      ({ pathname, search }) =>
        pathname === "/rest/v1/profiles" &&
        search.get("organization_id") === `eq.${organizationId}`,
    ),
  );
  assert.ok(
    state.captured.every(({ pathname }) => pathname !== "/rest/v1/users"),
  );
});

test("employee permissions are limited to tenant-validated role assignments", async () => {
  state.authRoleName = "Finance Manager";
  state.authRoleOrganizationId = organizationId;
  state.employeeProfileOrganizationId = organizationId;
  state.captured.length = 0;

  const permissions = await employeeService.getEmployeePermissions(
    { userId, organization_id: organizationId },
    otherUserId,
  );

  assert.deepEqual(
    permissions.map(({ name }) => name).sort(),
    ["reports:view"],
  );
  assert.ok(
    state.captured.every(
      ({ pathname }) => pathname !== "/rest/v1/employee_permissions",
    ),
  );
});

test("authentication rejects cross-organization role assignments and missing tenants", async () => {
  state.authProfileOrganizationId = organizationId;
  state.authRoleOrganizationId = otherOrganizationId;
  const app = express();
  app.get("/protected", authenticateToken, (_req, res) => res.sendStatus(204));

  const crossTenantResponse = await request(app)
    .get("/protected")
    .set("Authorization", `Bearer ${applicationToken()}`);
  assert.equal(crossTenantResponse.status, 403);

  state.authProfileOrganizationId = null;
  state.authRoleOrganizationId = organizationId;
  const missingTenantResponse = await request(app)
    .get("/protected")
    .set("Authorization", `Bearer ${applicationToken()}`);
  assert.equal(missingTenantResponse.status, 403);
});

test("employee permission lookup cannot read another organization's profile grants", async () => {
  state.employeeProfileOrganizationId = otherOrganizationId;
  state.captured.length = 0;

  await assert.rejects(
    employeeService.getEmployeePermissions(
      { userId, organization_id: organizationId },
      otherUserId,
    ),
    /User not found in this organization/,
  );
  assert.ok(
    state.captured.every(
      ({ pathname }) => pathname !== "/rest/v1/employee_permissions",
    ),
  );
  state.employeeProfileOrganizationId = organizationId;
});
