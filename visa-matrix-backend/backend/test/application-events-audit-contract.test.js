import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

const applicationId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const organizationId = "33333333-3333-4333-8333-333333333333";
const records = [];
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  let rawBody = "";
  for await (const chunk of request) rawBody += chunk;
  const body = rawBody ? JSON.parse(rawBody) : null;
  records.push({ table: url.pathname.split("/").at(-1), body });
  response.writeHead(201, { "content-type": "application/json" });
  response.end(
    JSON.stringify({
      ...(Array.isArray(body) ? body[0] : body),
      id: "44444444-4444-4444-8444-444444444444",
      created_at: "2026-01-01T00:00:00.000Z",
    }),
  );
});

let auditWriters;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  auditWriters = await import("../src/modules/applications/application.events.js");
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

test("application lifecycle writers use the evidenced event/history contracts", async () => {
  records.length = 0;
  await auditWriters.recordApplicationStatusHistory({
    applicationId,
    fromStatus: "draft",
    toStatus: "submitted",
    changedBy: actorId,
    reason: "submitted by customer",
    metadata: { source: "api" },
  });
  await auditWriters.recordApplicationEvent({
    applicationId,
    eventType: "status_changed",
    actorId,
    title: "Application status changed",
    description: "draft to submitted",
    metadata: { source: "api" },
  });

  assert.deepEqual(records.map(({ table }) => table), [
    "application_status_history",
    "application_events",
  ]);
  assert.deepEqual(records[0].body, [{
    application_id: applicationId,
    from_status: "draft",
    to_status: "submitted",
    changed_by: actorId,
    reason: "submitted by customer",
    metadata: { source: "api" },
  }]);
  assert.deepEqual(records[1].body, [{
    application_id: applicationId,
    event_type: "status_changed",
    actor_id: actorId,
    title: "Application status changed",
    description: "draft to submitted",
    metadata: { source: "api" },
  }]);
});

test("application audit writes use the shared tenant-aware audit contract", async () => {
  records.length = 0;
  await auditWriters.recordAuditLog({
    actorId,
    action: "update",
    entityType: "application",
    entityId: applicationId,
    organizationId,
    before: { status: "draft" },
    after: { status: "submitted" },
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].table, "audit_logs");
  assert.equal(records[0].body.organization_id, organizationId);
  assert.equal(records[0].body.actor_id, actorId);
  assert.equal(records[0].body.entity_id, applicationId);
  assert.equal(records[0].body.resource_type, "application");
  assert.deepEqual(records[0].body.old_values, { status: "draft" });
  assert.deepEqual(records[0].body.new_values, { status: "submitted" });
});
