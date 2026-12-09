import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

const tenantA = {
  organization_id: "organization-a",
  role: "agent",
  userId: "agent-a",
};

const applicationA = "11111111-1111-4111-8111-111111111111";
const applicationUnlinked = "11111111-1111-4111-8111-111111111113";
const applicationB = "11111111-1111-4111-8111-111111111112";
const customerA = "22222222-2222-4222-8222-222222222221";
const customerA2 = "22222222-2222-4222-8222-222222222222";
const customerB = "22222222-2222-4222-8222-222222222223";

const parentRows = {
  applications: [
    { id: applicationA, organization_id: "organization-a", customer_id: customerA },
    { id: applicationUnlinked, organization_id: "organization-a", customer_id: null },
    { id: applicationB, organization_id: "organization-b", customer_id: customerB },
  ],
  customers: [
    { id: customerA, organization_id: "organization-a" },
    { id: customerA2, organization_id: "organization-a" },
    { id: customerB, organization_id: "organization-b" },
  ],
  organization_legacy_codes: [],
};

const matchesFilters = (row, searchParams) =>
  [...searchParams.entries()].every(([key, value]) => {
    if (value.startsWith("eq.")) {
      return String(row[key]) === value.slice(3);
    }
    if (value.startsWith("in.")) {
      const values = value.slice(4, -1).split(",").map((item) => item.replace(/^"|"$/g, ""));
      return values.includes(String(row[key]));
    }
    return true;
  });

const sendJson = (response, statusCode, payload, headers = {}) => {
  response.writeHead(statusCode, {
    "content-type": "application/json",
    ...headers,
  });
  response.end(JSON.stringify(payload));
};

test("Communications enforces authenticated tenant ownership", async (t) => {
  const messages = [
    {
      id: "message-a",
      organization_id: "organization-a",
      application_id: applicationA,
      customer_id: customerA,
      content: "Tenant A message",
      status: "queued",
    },
    {
      id: "message-b",
      organization_id: "organization-b",
      application_id: applicationB,
      customer_id: customerB,
      content: "Tenant B message",
      status: "queued",
    },
  ];
  const requests = [];
  let createdId = 0;

  const server = createServer(async (request, response) => {
    const requestUrl = new URL(request.url, "http://127.0.0.1");
    const record = {
      method: request.method,
      pathname: requestUrl.pathname,
      search: requestUrl.search,
      body: null,
    };
    requests.push(record);

    if (request.method === "GET") {
      const tableName = requestUrl.pathname.split("/").at(-1);
      if (tableName === "profiles") {
        const email = requestUrl.searchParams.get("email")?.slice(3);
        const organizationId = requestUrl.searchParams
          .get("organization_id")
          ?.slice(3);
        const profile =
          email === "recipient-a@example.test" &&
          organizationId === "organization-a"
            ? { id: "recipient-a", email }
            : null;
        sendJson(response, 200, profile);
        return;
      }

      const rows = tableName === "messages" ? messages : parentRows[tableName];
      if (!rows) {
        sendJson(response, 404, { message: "Unexpected table" });
        return;
      }

      const matched = rows.filter((row) =>
        matchesFilters(row, requestUrl.searchParams),
      );
      const isSingleRecordRead = requestUrl.searchParams
        .get("id")
        ?.startsWith("eq.");
      sendJson(
        response,
        200,
        isSingleRecordRead ? matched[0] ?? [] : matched,
        { "content-range": `0-${Math.max(matched.length - 1, 0)}/${matched.length}` },
      );
      return;
    }

    if (request.method === "POST" && requestUrl.pathname === "/rest/v1/messages") {
      let body = "";
      for await (const chunk of request) body += chunk;
      record.body = JSON.parse(body);
      const created = { id: `message-created-${++createdId}`, ...record.body };
      messages.push(created);
      sendJson(response, 201, created);
      return;
    }

    if (request.method === "PATCH" && requestUrl.pathname === "/rest/v1/messages") {
      let body = "";
      for await (const chunk of request) body += chunk;
      record.body = JSON.parse(body);
      const matched = messages.filter((row) =>
        matchesFilters(row, requestUrl.searchParams),
      );
      const updated = matched.map((row) => Object.assign(row, record.body));
      sendJson(response, 200, updated[0] ?? []);
      return;
    }

    sendJson(response, 404, { message: "Unexpected test request" });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  process.env.SUPABASE_URL = `http://127.0.0.1:${port}`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const service = await import("../src/modules/communication/communication.service.js");
  const routes = await import("../src/modules/communication/communication.routes.js");
  const controllers = await import("../src/modules/communication/communication.controller.js");

  const invokeController = (controller, req) => new Promise((resolve, reject) => {
    let statusCode = 200;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        resolve({ statusCode, body });
        return this;
      },
    };
    controller(req, res, reject);
  });

  const resetRequests = () => {
    requests.length = 0;
  };

  await t.test("create and update request schemas use an explicit field allowlist", () => {
    const validCreate = {
      application_id: "11111111-1111-4111-8111-111111111111",
      content: "Hello",
    };
    assert.equal(routes.messageCreateBodySchema.safeParse(validCreate).success, true);
    assert.equal(
      routes.messageCreateBodySchema.safeParse({
        application_id: validCreate.application_id,
        body: "Hello",
      }).success,
      true,
    );
    assert.equal(
      routes.messageCreateBodySchema.safeParse({
        application_id: validCreate.application_id,
      }).success,
      false,
    );
    assert.equal(
      routes.messageCreateBodySchema.safeParse({ ...validCreate, organization_id: "organization-b" }).success,
      false,
    );
    assert.equal(
      routes.messageCreateBodySchema.safeParse({ content: "Unlinked message" }).success,
      false,
    );
    assert.equal(routes.messageUpdateBodySchema.safeParse({ content: "Updated" }).success, true);
    assert.equal(
      routes.messageUpdateBodySchema.safeParse({ organization_id: "organization-b" }).success,
      false,
    );
    assert.equal(
      routes.messageCreateBodySchema.safeParse({ ...validCreate, sender_id: tenantA.userId }).success,
      false,
    );
    assert.equal(
      routes.messageUpdateBodySchema.safeParse({ content: "Updated", unexpected: true }).success,
      false,
    );
    assert.equal(
      routes.messageCreateBodySchema.safeParse({ applicationId: validCreate.application_id, content: "Hello" }).success,
      false,
    );
    assert.equal(
      routes.messageQuerySchema.safeParse({ organization_id: "organization-b" }).success,
      false,
    );
    assert.equal(
      routes.messageQuerySchema.safeParse({ page: 1, unknown: "field" }).success,
      false,
    );
  });

  await t.test("service rejects client ownership and unknown fields", async () => {
    resetRequests();
    await assert.rejects(
      service.createMessageRecord(
        { application_id: applicationA, content: "Blocked", organization_id: "organization-a" },
        tenantA,
      ),
      { statusCode: 400 },
    );
    await assert.rejects(
      service.updateMessageRecord("message-a", { content: "Updated", sender_id: "forged" }, tenantA),
      { statusCode: 400 },
    );
    assert.equal(requests.some((entry) => entry.method === "POST" || entry.method === "PATCH"), false);
  });

  await t.test("missing tenant context and missing parents fail before writes", async () => {
    resetRequests();
    await assert.rejects(
      service.getMessages({}, { role: "agent" }),
      { statusCode: 403 },
    );
    await assert.rejects(
      service.getMessages({}, { role: "admin" }),
      { statusCode: 403 },
    );
    await assert.rejects(
      service.createMessageRecord({ content: "Unlinked" }, tenantA),
      { statusCode: 403 },
    );
    assert.equal(requests.length, 0);
  });

  await t.test("reads and updates require authenticated actor identity", async () => {
    resetRequests();
    const tenantWithoutActor = { organization_id: "organization-a", role: "agent" };
    await assert.rejects(service.getMessages({}, tenantWithoutActor), { statusCode: 403 });
    await assert.rejects(service.getMessage("message-a", tenantWithoutActor), { statusCode: 403 });
    await assert.rejects(
      service.updateMessageRecord("message-a", { content: "Blocked" }, tenantWithoutActor),
      { statusCode: 403 },
    );
    assert.equal(requests.length, 0);
  });

  await t.test("create derives organization ownership from req.auth context", async () => {
    resetRequests();
    await assert.rejects(
      service.createMessageRecord(
        {
          application_id: applicationA,
          body: "Forged organization",
          organization_id: "organization-b",
        },
        tenantA,
      ),
      { statusCode: 400 },
    );
    const created = await service.createMessageRecord(
      {
        application_id: applicationA,
        body: "Created for tenant A",
      },
      tenantA,
    );

    const insert = requests.find((entry) => entry.method === "POST");
    assert.equal(created.organization_id, "organization-a");
    assert.equal(insert.body.organization_id, "organization-a");
    assert.equal(insert.body.application_id, applicationA);
    assert.equal(insert.body.content, "Created for tenant A");
    assert.equal(insert.body.sender_id, tenantA.userId);
    assert.ok(requests.some((entry) =>
      entry.pathname === "/rest/v1/applications" &&
      entry.search.includes("organization_id=eq.organization-a"),
    ));
  });

  await t.test("recipient addresses resolve only to profiles in the same organization", async () => {
    resetRequests();
    const created = await service.createMessageRecord(
      {
        application_id: applicationA,
        content: "Tenant-scoped recipient",
        recipient_email: "recipient-a@example.test",
      },
      tenantA,
    );
    const insert = requests.find((entry) => entry.method === "POST");
    assert.equal(insert.body.recipient_id, "recipient-a");
    assert.equal(created.organization_id, "organization-a");

    resetRequests();
    await assert.rejects(
      service.createMessageRecord(
        {
          application_id: applicationA,
          content: "Cross-tenant recipient",
          recipient_email: "recipient-b@example.test",
        },
        tenantA,
      ),
      { statusCode: 404 },
    );
    assert.equal(requests.some((entry) => entry.method === "POST"), false);
  });

  await t.test("create rejects foreign application and mismatched foreign customer parents", async () => {
    resetRequests();
    await assert.rejects(
      service.createMessageRecord({ application_id: applicationB, content: "Blocked" }, tenantA),
      { statusCode: 404 },
    );
    await assert.rejects(
      service.createMessageRecord(
        { application_id: applicationA, customer_id: customerB, content: "Blocked" },
        tenantA,
      ),
      { statusCode: 404 },
    );
    assert.equal(requests.some((entry) => entry.method === "POST"), false);
    assert.ok(requests.every((entry) =>
      !["applications", "customers"].includes(entry.pathname.split("/").at(-1)) ||
      entry.search.includes("organization_id=eq.organization-a"),
    ));
  });

  await t.test("create rejects different customers from the same organization", async () => {
    resetRequests();
    await assert.rejects(
      service.createMessageRecord(
        { application_id: applicationA, customer_id: customerA2, content: "Blocked" },
        tenantA,
      ),
      { statusCode: 403 },
    );
    assert.equal(requests.some((entry) => entry.method === "POST"), false);
  });

  await t.test("create fails closed when the application customer relationship is missing", async () => {
    resetRequests();
    await assert.rejects(
      service.createMessageRecord(
        { application_id: applicationUnlinked, customer_id: customerA, content: "Blocked" },
        tenantA,
      ),
      { statusCode: 403 },
    );
    assert.equal(requests.some((entry) => entry.method === "POST"), false);
  });

  await t.test("list and get are scoped to the authenticated organization", async () => {
    resetRequests();
    const result = await service.getMessages({}, tenantA);
    assert.ok(result.items.length > 0);
    assert.ok(result.items.every((message) => message.organization_id === "organization-a"));
    assert.ok(requests.some((entry) =>
      entry.method === "GET" && entry.pathname === "/rest/v1/messages" &&
      entry.search.includes("organization_id=eq.organization-a"),
    ));

    resetRequests();
    await assert.rejects(service.getMessage("message-b", tenantA), { statusCode: 404 });
    assert.ok(requests.some((entry) =>
      entry.method === "GET" && entry.pathname === "/rest/v1/messages" &&
      entry.search.includes("id=eq.message-b") &&
      entry.search.includes("organization_id=eq.organization-a"),
    ));
  });

  await t.test("updates reject cross-tenant relinking and scope successful writes", async () => {
    resetRequests();
    await assert.rejects(
      service.updateMessageRecord("message-a", { application_id: applicationB }, tenantA),
      { statusCode: 404 },
    );
    assert.equal(requests.some((entry) => entry.method === "PATCH"), false);

    resetRequests();
    await assert.rejects(
      service.updateMessageRecord(
        "message-a",
        { customer_id: customerA2 },
        tenantA,
      ),
      { statusCode: 403 },
    );
    assert.equal(requests.some((entry) => entry.method === "PATCH"), false);

    resetRequests();
    const updated = await service.updateMessageRecord(
      "message-a",
      { content: "Updated by tenant A" },
      tenantA,
    );
    const update = requests.find((entry) => entry.method === "PATCH");
    assert.equal(updated.content, "Updated by tenant A");
    assert.equal(updated.organization_id, "organization-a");
    assert.equal(update.body.organization_id, "organization-a");
    assert.ok(update.search.includes("id=eq.message-a"));
    assert.ok(update.search.includes("organization_id=eq.organization-a"));
  });

  await t.test("messages without a verifiable parent fail closed", async () => {
    const orphan = {
      id: "message-orphan",
      organization_id: "organization-a",
      application_id: null,
      customer_id: null,
      content: "Legacy unlinked row",
    };
    messages.push(orphan);
    resetRequests();

    await assert.rejects(service.getMessage(orphan.id, tenantA), { statusCode: 403 });
    await assert.rejects(service.getMessages({}, tenantA), { statusCode: 403 });
    messages.splice(messages.indexOf(orphan), 1);
  });

  await t.test("controllers pass req.auth through list, get, create and update", async () => {
    resetRequests();
    const listResponse = await invokeController(controllers.listMessagesController, {
      query: {},
      auth: tenantA,
    });
    assert.equal(listResponse.statusCode, 200);
    assert.ok(listResponse.body.data.items.every((message) => message.organization_id === "organization-a"));

    const getResponse = await invokeController(controllers.getMessageByIdController, {
      params: { id: "message-a" },
      auth: tenantA,
    });
    assert.equal(getResponse.statusCode, 200);
    assert.equal(getResponse.body.data.id, "message-a");

    const createResponse = await invokeController(controllers.createMessageController, {
      body: { application_id: applicationA, content: "Controller create" },
      auth: tenantA,
    });
    assert.equal(createResponse.statusCode, 201);
    assert.equal(createResponse.body.data.organization_id, "organization-a");

    const updateResponse = await invokeController(controllers.updateMessageController, {
      params: { id: "message-a" },
      body: { content: "Controller update" },
      auth: tenantA,
    });
    assert.equal(updateResponse.statusCode, 200);
    assert.equal(updateResponse.body.data.content, "Controller update");
  });
});
