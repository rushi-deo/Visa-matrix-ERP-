import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

const userId = "11111111-1111-4111-8111-111111111111";
const organizationId = "22222222-2222-4222-8222-222222222222";
const roleId = "33333333-3333-4333-8333-333333333333";
const calls = [];
let failProfileInsert = false;
let failAuthUserDeletion = false;

const sendJson = (response, status, value) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  let rawBody = "";
  for await (const chunk of request) rawBody += chunk;
  const body = rawBody ? JSON.parse(rawBody) : null;
  calls.push({ method: request.method, path: url.pathname, body });

  if (url.pathname === "/auth/v1/invite" && request.method === "POST") {
    return sendJson(response, 200, {
      id: userId,
      email: body.email,
      user_metadata: body.data,
      app_metadata: { provider: "email" },
    });
  }

  if (url.pathname === "/rest/v1/profiles" && request.method === "POST") {
    if (failProfileInsert) {
      return sendJson(response, 500, { message: "Profile insert failed" });
    }
    const profile = Array.isArray(body) ? body[0] : body;
    return sendJson(response, 201, {
      ...profile,
      user_roles: [],
      departments: null,
      branches: null,
      reporting_manager: null,
    });
  }

  if (url.pathname === "/rest/v1/profiles" && request.method === "GET") {
    return sendJson(response, 200, {
      id: userId,
      organization_id: organizationId,
      status: "pending",
      full_name: "Synthetic Employee",
    });
  }

  if (url.pathname === "/rest/v1/roles" && request.method === "GET") {
    return sendJson(response, 200, {
      id: roleId,
      organization_id: organizationId,
    });
  }

  if (url.pathname === "/rest/v1/user_roles" && request.method === "POST") {
    response.writeHead(201, { "content-type": "application/json" });
    return response.end(JSON.stringify(body));
  }

  if (url.pathname === "/rest/v1/audit_logs" && request.method === "POST") {
    return sendJson(response, 201, { ...(Array.isArray(body) ? body[0] : body) });
  }

  if (url.pathname === `/auth/v1/admin/users/${userId}`) {
    if (failAuthUserDeletion) {
      return sendJson(response, 500, { message: "Auth user deletion failed" });
    }
    return sendJson(response, 200, { id: userId });
  }

  if (
    ["/rest/v1/profiles", "/rest/v1/user_roles"].includes(url.pathname) &&
    request.method === "DELETE"
  ) {
    response.writeHead(204);
    return response.end();
  }

  return sendJson(response, 404, { message: `Unexpected request ${url.pathname}` });
});

let createEmployeeRecord;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  ({ createEmployeeRecord } = await import("../src/services/employeeService.js"));
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

test("employee creation sends an invitation and creates a tenant-scoped pending profile without a password", async () => {
  failProfileInsert = false;
  failAuthUserDeletion = false;
  calls.length = 0;
  const employee = await createEmployeeRecord(
    {
      userId: "33333333-3333-4333-8333-333333333333",
      organization_id: organizationId,
      role: "Admin",
    },
    {
      email: "employee@example.test",
      fullName: "Synthetic Employee",
      employeeCode: "VM-TEST-1",
      roleId,
      status: "active",
    },
  );

  const invitation = calls.find((call) => call.path === "/auth/v1/invite");
  const profileInsert = calls.find((call) => call.path === "/rest/v1/profiles");
  assert.ok(invitation);
  assert.equal(invitation.body.email, "employee@example.test");
  assert.equal(invitation.body.data.organization_id, organizationId);
  assert.equal("password" in invitation.body, false);
  assert.equal(profileInsert.body[0].organization_id, organizationId);
  assert.equal(profileInsert.body[0].status, "pending");
  assert.equal(employee.employmentStatus, "pending");
});

test("HR cannot activate an invited employee before confirmed sign-in", async () => {
  calls.length = 0;
  await assert.rejects(
    (async () => {
      const { updateEmployeeRecord } = await import("../src/services/employeeService.js");
      return updateEmployeeRecord(
        {
          userId: "44444444-4444-4444-8444-444444444444",
          organization_id: organizationId,
          role: "HR Manager",
        },
        userId,
        { status: "active" },
      );
    })(),
    { statusCode: 409 },
  );
  assert.equal(
    calls.some((call) => call.method === "PATCH" && call.path === "/rest/v1/profiles"),
    false,
  );
});

test("employee profile creation failure cleans up the invited Auth identity", async () => {
  calls.length = 0;
  failProfileInsert = true;
  failAuthUserDeletion = false;

  await assert.rejects(
    createEmployeeRecord(
      {
        userId: "33333333-3333-4333-8333-333333333333",
        organization_id: organizationId,
        role: "Admin",
      },
      {
        email: "failed-profile@example.test",
        fullName: "Synthetic Employee",
        roleId,
      },
    ),
  );

  assert.ok(calls.some((call) => call.path === `/auth/v1/admin/users/${userId}`));
  failProfileInsert = false;
});

test("failed Auth cleanup is surfaced with recoverable invitation details", async () => {
  calls.length = 0;
  failProfileInsert = true;
  failAuthUserDeletion = true;

  await assert.rejects(
    createEmployeeRecord(
      {
        userId: "33333333-3333-4333-8333-333333333333",
        organization_id: organizationId,
        role: "Admin",
      },
      {
        email: "cleanup-failure@example.test",
        fullName: "Synthetic Employee",
        roleId,
      },
    ),
    (error) => error.statusCode === 500 &&
      error.details?.cleanupFailures?.some((failure) => failure.step === "auth_invitation"),
  );

  failProfileInsert = false;
  failAuthUserDeletion = false;
});
