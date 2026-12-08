import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

test("auth does not issue fallback access when profile or RBAC lookups fail", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const roleId = "22222222-2222-4222-8222-222222222222";
  const organizationId = "33333333-3333-4333-8333-333333333333";
  let failurePoint = "user_roles";

  const server = createServer((request, response) => {
    const requestUrl = new URL(request.url, "http://127.0.0.1");
    response.setHeader("content-type", "application/json");

    if (requestUrl.pathname === "/auth/v1/token") {
      response.writeHead(200);
      response.end(
        JSON.stringify({
          access_token: "test-access-token",
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: "test-refresh-token",
          user: {
            id: userId,
            aud: "authenticated",
            role: "authenticated",
            email: "employee@example.test",
            app_metadata: {},
            user_metadata: {},
            created_at: "2026-01-01T00:00:00.000Z",
          },
        }),
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/profiles") {
      if (failurePoint === "profile" && requestUrl.searchParams.has("id")) {
        response.writeHead(500);
        response.end(JSON.stringify({ message: "database unavailable" }));
        return;
      }

      response.writeHead(200);
      response.end(
        JSON.stringify({
          id: userId,
          email: "employee@example.test",
          organization_id: organizationId,
          role: "Employee",
        }),
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/user_roles") {
      if (failurePoint === "user_roles") {
        response.writeHead(500);
        response.end(JSON.stringify({ message: "database unavailable" }));
        return;
      }

      response.writeHead(200);
      response.end(
        JSON.stringify([
          {
            role_id: roleId,
            roles: {
              id: roleId,
              name: "Employee",
              organization_id: organizationId,
            },
          },
        ]),
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/roles") {
      response.writeHead(200);
      response.end(
        JSON.stringify({
          id: roleId,
          name: "Employee",
          description: null,
          created_at: null,
          organization_id: null,
          level: null,
          status: null,
        }),
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/role_permissions") {
      if (failurePoint === "role_permissions") {
        response.writeHead(500);
        response.end(JSON.stringify({ message: "database unavailable" }));
        return;
      }

      response.writeHead(200);
      response.end("[]");
      return;
    }

    response.writeHead(404);
    response.end(JSON.stringify({ message: "not found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  process.env.SUPABASE_URL = `http://127.0.0.1:${port}`;

  try {
    const { getCurrentUser, login } = await import(
      "../src/modules/auth/auth.service.js"
    );
    const credentials = {
      email: "employee@example.test",
      password: "valid-password",
    };

    await assert.rejects(login(credentials), /Failed to fetch user role/);

    failurePoint = "role_permissions";
    await assert.rejects(login(credentials), /Failed to fetch role permissions/);

    failurePoint = "profile";
    await assert.rejects(
      getCurrentUser({ userId, email: "employee@example.test" }),
      /Failed to fetch user profile/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
