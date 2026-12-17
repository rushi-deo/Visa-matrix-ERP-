import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";

const organizationA = "11111111-1111-4111-8111-111111111111";
const organizationB = "22222222-2222-4222-8222-222222222222";
const rbacUserId = "33333333-3333-4333-8333-333333333333";

const makeProfile = (id, organizationId, roleName = "Employee") => ({
  id,
  user_id: id,
  full_name: id,
  email: `${id}@example.test`,
  role: roleName,
  organization_id: organizationId,
  status: "active",
  is_active: true,
  is_locked: false,
  user_roles: [{
    role_id: `role-${organizationId}`,
    roles: {
      id: `role-${organizationId}`,
      name: roleName,
      description: null,
      organization_id: organizationId,
    },
  }],
});

const tables = {
  profiles: [
    makeProfile("employee-a", organizationA, "Admin"),
    makeProfile("agent-a", organizationA, "Agent"),
    makeProfile("employee-b", organizationB, "Admin"),
    {
      ...makeProfile(rbacUserId, organizationA, "Admin"),
      user_roles: [{ role_id: "role-employee", roles: { id: "role-employee", name: "Employee" } }],
    },
  ],
  roles: [
    { id: `role-${organizationA}`, name: "Admin", organization_id: organizationA, description: null, created_at: "2026-01-01T00:00:00Z", level: 40, status: "active" },
    { id: `super-role-${organizationA}`, name: "Super Admin", organization_id: organizationA, description: null, created_at: "2026-01-01T00:00:00Z", level: 50, status: "active" },
    { id: `role-${organizationB}`, name: "Admin", organization_id: organizationB, description: null, created_at: "2026-01-01T00:00:00Z", level: 40, status: "active" },
  ],
  departments: [
    { id: "department-a", name: "A Department", code: "A", organization_id: organizationA, status: "active", created_at: "2026-01-01T00:00:00Z" },
    { id: "department-b", name: "B Department", code: "B", organization_id: organizationB, status: "active", created_at: "2026-01-01T00:00:00Z" },
  ],
  branches: [],
  applications: [
    { id: "application-a", organization_id: organizationA, application_status: "approved", country_id: "us" },
    { id: "application-b", organization_id: organizationB, application_status: "rejected", country_id: "ca" },
  ],
  countries: [
    { id: "us", country_name: "United States" },
    { id: "ca", country_name: "Canada" },
  ],
  payments: [
    { id: "payment-a", organization_id: organizationA, application_id: "application-a", amount: 25, currency: "USD", payment_status: "paid" },
    { id: "payment-a2", organization_id: organizationA, application_id: "application-a", amount: 10, currency: "usd", payment_status: "paid" },
    { id: "payment-a3", organization_id: organizationA, application_id: "application-a", amount: 7, currency: "EUR", payment_status: "paid" },
    { id: "payment-b", organization_id: organizationB, application_id: "application-b", amount: 500, currency: "USD", payment_status: "failed" },
  ],
  tasks: [
    { id: "task-a", organization_id: organizationA, assigned_to: "agent-a", status: "completed" },
    { id: "task-b", organization_id: organizationB, assigned_to: "employee-b", status: "completed" },
  ],
  customers: [
    { id: "customer-a", organization_id: organizationA },
    { id: "customer-b", organization_id: organizationB },
  ],
  audit_logs: [
    { id: "audit-a", organization_id: organizationA, action: "updated", created_at: "2026-01-01T00:00:00Z" },
    { id: "audit-b", organization_id: organizationB, action: "updated", created_at: "2026-01-01T00:00:00Z" },
  ],
  user_roles: [],
  role_permissions: [],
  employee_permissions: [],
};

const requests = [];

const rowMatches = (row, params) => {
  for (const [key, value] of params.entries()) {
    if (["select", "order", "limit", "offset", "or"].includes(key)) continue;
    if (value.startsWith("eq.")) {
      if (String(row[key] ?? "") !== value.slice(3)) return false;
    } else if (value.startsWith("neq.")) {
      if (String(row[key] ?? "") === value.slice(4)) return false;
    } else if (value.startsWith("in.(")) {
      const values = value.slice(4, -1).split(",").map((item) => item.replace(/^"|"$/g, ""));
      if (!values.includes(String(row[key] ?? ""))) return false;
    }
  }
  return true;
};

const sendJson = (response, statusCode, value, headers = {}) => {
  response.writeHead(statusCode, {
    "content-type": "application/json",
    ...headers,
  });
  response.end(JSON.stringify(value));
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const tableName = url.pathname.split("/").at(-1);
  const logEntry = {
    method: request.method,
    table: tableName,
    search: url.search,
    body: null,
  };
  requests.push(logEntry);

  if (url.pathname === "/rest/v1/profiles" && request.method === "GET" && url.searchParams.get("select")?.includes("user_roles") && url.searchParams.get("id") === `eq.${rbacUserId}`) {
    const profile = tables.profiles.find((row) => row.id === url.searchParams.get("id")?.slice(3));
    if (!profile) {
      sendJson(response, 200, null);
      return;
    }
    sendJson(response, 200, {
      ...profile,
      user_roles: [{
        role_id: "role-employee",
        roles: { id: "role-employee", name: "Employee", description: null },
      }],
    });
    return;
  }

  const rows = tables[tableName];
  if (!rows) {
    sendJson(response, 404, { message: `Unexpected table ${tableName}` });
    return;
  }
  const matched = rows.filter((row) => rowMatches(row, url.searchParams));

  if (request.method === "HEAD") {
    response.writeHead(200, { "content-range": `0-${Math.max(matched.length - 1, 0)}/${matched.length}` });
    response.end();
    return;
  }
  if (request.method === "GET") {
    const result = url.searchParams.get("id")?.startsWith("eq.") ? matched[0] ?? null : matched;
    sendJson(response, 200, result, { "content-range": `0-${Math.max(matched.length - 1, 0)}/${matched.length}` });
    return;
  }

  if (request.method === "POST" || request.method === "PATCH") {
    let rawBody = "";
    for await (const chunk of request) rawBody += chunk;
    logEntry.body = rawBody ? JSON.parse(rawBody) : null;
    if (request.method === "POST") {
      const inserted = Array.isArray(logEntry.body) ? logEntry.body : [logEntry.body];
      rows.push(...inserted);
      sendJson(
        response,
        201,
        request.headers.accept?.includes("vnd.pgrst.object+json") && inserted.length === 1
          ? inserted[0]
          : inserted,
      );
      return;
    }
    const updated = matched.map((row) => Object.assign(row, logEntry.body));
    sendJson(response, 200, updated.length === 1 ? updated[0] : updated);
    return;
  }

  if (request.method === "DELETE") {
    const removed = new Set(matched);
    tables[tableName] = rows.filter((row) => !removed.has(row));
    sendJson(response, 200, matched.length === 1 ? matched[0] : matched);
    return;
  }

  sendJson(response, 405, { message: "Unexpected method" });
});

test("Phase 2 tenant isolation scopes Employees, Reports, Departments and Admin", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const [employeeService, employeeRoutes, reportService, departmentService, departmentRoutes, adminRepository, adminRoleRepository, adminPermissionRepository, adminService, adminController, adminRoutes, employeeRouter] = await Promise.all([
    import("../src/services/employeeService.js"),
    import("../src/routes/employeeRoutes.js"),
    import("../src/modules/reports/report.service.js"),
    import("../src/modules/departments/department.service.js"),
    import("../src/modules/departments/department.routes.js"),
    import("../src/modules/admin/admin.repository.js"),
    import("../src/modules/admin/role.repository.js"),
    import("../src/modules/admin/permission.repository.js"),
    import("../src/modules/admin/admin.service.js"),
    import("../src/modules/admin/admin.controller.js"),
    import("../src/modules/admin/admin.routes.js"),
    import("../src/routes/employeeRoutes.js"),
  ]);

  const actorA = { userId: "employee-a", role: "Admin", organization_id: organizationA };

  await t.test("strict schemas reject client tenant ownership fields", () => {
    assert.equal(employeeRoutes.createEmployeeSchema.safeParse({
      email: "new@example.test",
      fullName: "New User",
      organization_id: organizationB,
    }).success, false);
    assert.equal(employeeRoutes.updateEmployeeSchema.safeParse({ organization_id: organizationB }).success, false);
    assert.equal(departmentRoutes.bodySchema.safeParse({ name: "Owned", organization_id: organizationB }).success, false);
    assert.equal(adminRoutes.usersQuerySchema.safeParse({ organization_id: organizationB }).success, false);
    assert.equal(adminRoutes.userStatusUpdateSchema.safeParse({ isActive: false, organization_id: organizationB }).success, false);
    assert.equal(adminRoutes.userRoleUpdateSchema.safeParse({ roleId: `role-${organizationA}`, organization_id: organizationB }).success, false);
  });

  await t.test("missing organization fails closed even for an Admin role", async () => {
    const before = requests.length;
    await assert.rejects(employeeService.listEmployees({ userId: "employee-a", role: "Admin" }), { statusCode: 403 });
    await assert.rejects(departmentService.getDepartments({}, { role: "Admin" }), { statusCode: 403 });
    await assert.rejects(reportService.getApplicationsReport({ role: "Admin" }), { statusCode: 403 });
    await assert.rejects(adminRepository.listAdminUsers({}, undefined), { statusCode: 403 });
    assert.equal(requests.length, before);
  });

  await t.test("Employees list and detail cannot read another organization", async () => {
    requests.length = 0;
    const list = await employeeService.listEmployees(actorA, { page: 1, limit: 20 });
    assert.ok(list.items.every((profile) => profile.organizationId === organizationA));
    assert.ok(requests.some((entry) => entry.table === "profiles" && entry.search.includes(`organization_id=eq.${organizationA}`)));

    requests.length = 0;
    assert.equal(await employeeService.getEmployeeById(actorA, "employee-b"), null);
    assert.ok(requests.some((entry) => entry.table === "profiles" && entry.search.includes("id=eq.employee-b") && entry.search.includes(`organization_id=eq.${organizationA}`)));
  });

  await t.test("Employee writes stay tenant scoped, including tenant-local Admins", async () => {
    requests.length = 0;
    await assert.rejects(employeeService.updateEmployeeRecord(actorA, "employee-b", { fullName: "Injected" }), { statusCode: 404 });
    assert.equal(requests.some((entry) => entry.method === "PATCH" && entry.table === "profiles"), false);
    assert.ok(requests.some((entry) => entry.table === "profiles" && entry.search.includes("id=eq.employee-b") && entry.search.includes(`organization_id=eq.${organizationA}`)));
  });

  await t.test("HR authorization resolves from user_roles, not the JWT role claim", async () => {
    const app = express();
    app.use("/employees", employeeRouter.default);
    const token = jwt.sign({
      sub: rbacUserId,
      userId: rbacUserId,
      role: "Admin",
      permissions: ["*"],
      organization_id: organizationB,
    }, process.env.JWT_SECRET);
    requests.length = 0;
    const response = await request(app)
      .get("/employees/dashboard")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(response.status, 403);
    assert.ok(requests.some((entry) => entry.table === "profiles" && entry.search.includes(`id=eq.${rbacUserId}`)));
    assert.equal(requests.some((entry) => entry.table === "profiles" && entry.search.includes("status=neq.deleted")), false);
  });

  await t.test("Reports aggregate only organization A records", async () => {
    requests.length = 0;
    const applications = await reportService.getApplicationsReport(actorA);
    const revenue = await reportService.getRevenueReport(actorA);
    const agents = await reportService.getAgentsReport(actorA);
    assert.equal(applications.total, 1);
    assert.deepEqual(applications.byCountryName, { "United States": 1 });
    assert.equal(revenue.totalPayments, 3);
    assert.deepEqual(
      revenue.currencies.map(({ currency, paidAmount }) => [currency, paidAmount]),
      [["USD", 35], ["EUR", 7]],
    );
    assert.equal(agents.agents.length, 1);
    assert.equal(agents.agents[0].userId, "agent-a");
    for (const table of ["applications", "payments", "profiles", "tasks"]) {
      assert.ok(requests.some((entry) => entry.table === table && entry.search.includes(`organization_id=eq.${organizationA}`)), `${table} report must filter by organization`);
    }
    assert.ok(requests.some((entry) =>
      entry.table === "applications" &&
      entry.search.includes("id=in.") &&
      entry.search.includes(`organization_id=eq.${organizationA}`),
    ), "payment application relationships must be validated inside the organization");
  });

  await t.test("Departments scope reads, creates, updates and deletes", async () => {
    requests.length = 0;
    const list = await departmentService.getDepartments({}, actorA);
    assert.deepEqual(list.items.map((row) => row.id), ["department-a"]);
    await assert.rejects(departmentService.getDepartment("department-b", actorA), { statusCode: 404 });
    await assert.rejects(departmentService.updateDepartmentRecord("department-b", { name: "Changed" }, actorA), { statusCode: 404 });
    await assert.rejects(departmentService.deleteDepartmentRecord("department-b", actorA), { statusCode: 404 });
    const crossTenantDepartmentWrites = requests.filter((entry) =>
      ["PATCH", "DELETE"].includes(entry.method) && entry.table === "departments",
    );
    assert.equal(crossTenantDepartmentWrites.length, 2);
    assert.ok(crossTenantDepartmentWrites.every((entry) => entry.search.includes(`organization_id=eq.${organizationA}`)));
    assert.equal(tables.departments.find((row) => row.id === "department-b").name, "B Department");

    const created = await departmentService.createDepartmentRecord({ name: "New A", organization_id: organizationB }, actorA);
    const insert = requests.find((entry) => entry.method === "POST" && entry.table === "departments");
    assert.equal(created.organization_id, organizationA);
    assert.equal(insert.body.organization_id, organizationA);
    assert.ok(requests.filter((entry) => entry.table === "departments").every((entry) => !["GET", "PATCH", "DELETE"].includes(entry.method) || entry.search.includes(`organization_id=eq.${organizationA}`)));
  });

  await t.test("Admin users, roles, audit logs and statistics stay tenant scoped", async () => {
    requests.length = 0;
    const users = await adminRepository.listAdminUsers({}, organizationA);
    assert.ok(users.items.every((user) => user.organization_id === organizationA));
    await assert.rejects(adminRepository.updateAdminUserStatus("employee-b", false, organizationA), { statusCode: 404 });
    await assert.rejects(adminRepository.updateAdminUserRole("employee-b", `role-${organizationA}`, organizationA), { statusCode: 404 });
    await assert.rejects(adminRepository.updateAdminUserRole("employee-a", `role-${organizationB}`, organizationA), { statusCode: 404 });
    await assert.rejects(adminService.changeAdminUserRole("employee-a", `super-role-${organizationA}`, actorA), { statusCode: 403 });
    const roleRenameAttempt = new Promise((resolve, reject) => {
      adminController.updateRoleController({
        params: { id: `role-${organizationA}` },
        auth: actorA,
        body: { name: "Super Admin" },
      }, {}, reject);
    });
    await assert.rejects(roleRenameAttempt, { statusCode: 403 });
    const profileWriteAttempts = requests.filter((entry) => entry.method === "PATCH" && entry.table === "profiles");
    assert.ok(profileWriteAttempts.every((entry) => entry.search.includes(`organization_id=eq.${organizationA}`)));
    assert.equal(requests.some((entry) => ["DELETE", "POST"].includes(entry.method) && entry.table === "user_roles"), false);
    assert.equal(tables.profiles.find((row) => row.id === "employee-b").status, "active");

    const roles = await adminRoleRepository.getAllRoles(organizationA);
    assert.ok(roles.every((role) => role.organization_id === organizationA));
    assert.equal(await adminRoleRepository.getRoleById(`role-${organizationB}`, organizationA), null);
    await assert.rejects(adminPermissionRepository.getRolePermissions(`role-${organizationB}`, organizationA), { statusCode: 404 });

    const audits = await adminRepository.listAuditLogs({}, organizationA);
    assert.ok(audits.items.every((row) => row.organization_id === organizationA));
    const stats = await adminRepository.getSystemStats(organizationA);
    assert.equal(stats.users, 3);
    assert.equal(stats.customers, 1);
    assert.equal(stats.applications, 1);
    assert.equal(stats.payments, 3);
    assert.equal(stats.tasks, 1);
    assert.ok(requests.some((entry) => entry.table === "audit_logs" && entry.search.includes(`organization_id=eq.${organizationA}`)));
    for (const table of ["profiles", "customers", "applications", "payments", "tasks"]) {
      assert.ok(requests.some((entry) => entry.method === "HEAD" && entry.table === table && entry.search.includes(`organization_id=eq.${organizationA}`)), `${table} count must filter by organization`);
    }
  });
});
