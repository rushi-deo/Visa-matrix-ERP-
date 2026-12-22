import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";

const organizationA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const organizationB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const userA = "11111111-1111-4111-8111-111111111111";
const staffA = "22222222-2222-4222-8222-222222222222";
const staffB = "33333333-3333-4333-8333-333333333333";
const leadA = "44444444-4444-4444-8444-444444444444";
const leadB = "55555555-5555-4555-8555-555555555555";
const leadToConvert = "66666666-6666-4666-8666-666666666666";
const customerA = "77777777-7777-4777-8777-777777777777";
const customerB = "88888888-8888-4888-8888-888888888888";
const applicationA = "99999999-9999-4999-8999-999999999999";
const applicationB = "aaaaaaaa-0000-4000-8000-000000000001";
const applicationCrossCustomer = "aaaaaaaa-0000-4000-8000-000000000002";
const invoiceA = "aaaaaaaa-0000-4000-8000-000000000003";
const invoiceCrossTenant = "aaaaaaaa-0000-4000-8000-000000000004";
const countryA = "aaaaaaaa-0000-4000-8000-000000000005";
const visaTypeA = "aaaaaaaa-0000-4000-8000-000000000006";

const tables = {};
const requests = [];
let nextLeadId = 1;
let conversionHistory = [];
let failWrites = new Set();

const makeInitialTables = () => ({
  leads: [
    {
      id: leadA,
      organization_id: organizationA,
      full_name: "Existing A",
      email: "existing@example.test",
      phone: "(415) 555-0123",
      source: "Referral",
      destination_country: "Canada",
      visa_type: "Visitor",
      owner_id: staffA,
      status: "New",
      created_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: leadB,
      organization_id: organizationB,
      full_name: "Existing B",
      email: "existing@example.test",
      phone: "+14155550123",
      source: "Web",
      destination_country: "Canada",
      visa_type: "Visitor",
      owner_id: staffB,
      status: "New",
      created_at: "2026-01-02T00:00:00.000Z",
    },
    {
      id: leadToConvert,
      organization_id: organizationA,
      full_name: "Convert Me",
      email: "convert@example.test",
      phone: "555-0199",
      source: "Referral",
      destination_country: "Canada",
      visa_type: "Visitor",
      status: "Follow-up",
      created_at: "2026-01-03T00:00:00.000Z",
    },
  ],
  profiles: [
    { id: staffA, organization_id: organizationA, full_name: "Agent A", status: "active" },
    { id: staffB, organization_id: organizationB, full_name: "Agent B", status: "active" },
  ],
  customers: [
    { id: customerA, organization_id: organizationA, full_name: "Customer A" },
    { id: customerB, organization_id: organizationB, full_name: "Customer B" },
  ],
  invoices: [
    { id: invoiceA, application_id: applicationA, organization_id: organizationA, status: "paid" },
    { id: invoiceCrossTenant, application_id: applicationA, organization_id: organizationB, status: "paid" },
  ],
  applications: [
    {
      id: applicationA,
      organization_id: organizationA,
      customer_id: customerA,
      assigned_to: staffA,
      status: "draft",
      created_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: applicationB,
      organization_id: organizationB,
      customer_id: customerB,
      assigned_to: staffB,
      status: "draft",
      created_at: "2026-01-02T00:00:00.000Z",
    },
    {
      id: applicationCrossCustomer,
      organization_id: organizationA,
      customer_id: customerB,
      status: "draft",
      created_at: "2026-01-03T00:00:00.000Z",
    },
  ],
  countries: [{ id: countryA, country_name: "Canada", name: "Canada" }],
  visa_types: [{ id: visaTypeA, visa_name: "Visitor", name: "Visitor" }],
  visa_fees_import: [{
    id: "eeeeeeee-0000-4000-8000-000000000002",
    organization_id: organizationA,
    country_name: "Canada",
    visa_type: "Visitor",
    govt_fee: 25,
    service_fee: 50,
    consultation_fee: 0,
  }],
  quotations: [],
  application_status_history: [],
  application_events: [],
  audit_logs: [{
    id: "eeeeeeee-0000-4000-8000-000000000003",
    organization_id: organizationA,
    action: "previous_audit_event",
  }],
  workflow_steps: [],
  tasks: [],
  notifications: [],
  payments: [
    { id: "bbbbbbbb-0000-4000-8000-000000000001", invoice_id: invoiceA, organization_id: organizationA, payment_status: "paid", created_at: "2026-01-01T00:00:00.000Z" },
    { id: "bbbbbbbb-0000-4000-8000-000000000002", invoice_id: invoiceCrossTenant, organization_id: organizationA, payment_status: "paid", created_at: "2026-01-02T00:00:00.000Z" },
  ],
  workflows: [],
  organization_legacy_codes: [],
});

const matches = (row, params) => {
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

const sendJson = (response, status, value, headers = {}) => {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(value));
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const pathParts = url.pathname.split("/").filter(Boolean);
  const tableName = pathParts.at(-1);
  let rawBody = "";
  for await (const chunk of request) rawBody += chunk;
  const body = rawBody ? JSON.parse(rawBody) : null;
  const record = { method: request.method, path: url.pathname, table: tableName, search: url.search, body };
  requests.push(record);

  if (tableName === "convert_lead_to_customer" && request.method === "POST") {
    const lead = tables.leads.find((row) => row.id === body.p_lead_id && row.organization_id === body.p_organization_id);
    if (!lead) return sendJson(response, 404, { message: "Lead not found" });
    const alreadyConverted = lead.status === "Converted";
    if (lead.status !== "Converted") {
      const convertedAt = "2026-12-08T10:00:00.000Z";
      const customerId = "bbbbbbbb-0000-4000-8000-000000000001";
      lead.status = "Converted";
      lead.customer_id = customerId;
      lead.converted_at = convertedAt;
      lead.converted_by = body.p_actor_id;
      tables.customers.push({ id: customerId, organization_id: body.p_organization_id, full_name: lead.full_name });
      conversionHistory.push({ lead_id: lead.id, customer_id: customerId, actor_id: body.p_actor_id });
    }
    return sendJson(response, 200, {
      lead_id: lead.id,
      organization_id: lead.organization_id,
      customer_id: lead.customer_id,
      converted_at: lead.converted_at,
      converted_by: lead.converted_by,
      history_id: "cccccccc-0000-4000-8000-000000000001",
      idempotent: alreadyConverted,
    });
  }

  const rows = tables[tableName];
  if (!rows) return sendJson(response, 404, { message: `Unexpected table ${tableName}` });
  const matched = rows.filter((row) => matches(row, url.searchParams));

  if (request.method === "HEAD") {
    response.writeHead(200, { "content-range": `0-${Math.max(matched.length - 1, 0)}/${matched.length}` });
    return response.end();
  }
  if (request.method === "GET") {
    const isSingle = request.headers.accept?.includes("vnd.pgrst.object+json");
    const addPricingRelations = tableName === "applications" &&
      url.searchParams.get("select")?.includes("countries(name)");
    const related = addPricingRelations
      ? matched.map((application) => ({
          ...application,
          countries: tables.countries.find((country) => country.id === application.country_id) || null,
          visa_types: tables.visa_types.find((visaType) => visaType.id === application.visa_type_id) || null,
        }))
      : matched;
    const result = isSingle ? related[0] ?? null : related;
    return sendJson(response, 200, result, { "content-range": `0-${Math.max(matched.length - 1, 0)}/${matched.length}` });
  }
  if (request.method === "POST") {
    if (failWrites.has(`POST:${tableName}`)) {
      return sendJson(response, 500, { message: `Injected ${tableName} write failure` });
    }
    const inserted = (Array.isArray(body) ? body : [body]).map((item) => ({
      ...item,
      id: item.id || `dddddddd-0000-4000-8000-${String(nextLeadId++).padStart(12, "0")}`,
      created_at: item.created_at || "2026-12-08T10:00:00.000Z",
      updated_at: item.updated_at || "2026-12-08T10:00:00.000Z",
    }));
    rows.push(...inserted);
    const isSingle = request.headers.accept?.includes("vnd.pgrst.object+json");
    return sendJson(response, 201, isSingle ? inserted[0] : inserted);
  }
  if (request.method === "PATCH") {
    const updated = matched.map((row) => Object.assign(row, body));
    const isSingle = request.headers.accept?.includes("vnd.pgrst.object+json");
    return sendJson(response, 200, isSingle ? updated[0] ?? null : updated);
  }
  if (request.method === "DELETE") {
    if (failWrites.has(`DELETE:${tableName}`)) {
      return sendJson(response, 500, { message: `Injected ${tableName} cleanup failure` });
    }
    const removed = new Set(matched);
    tables[tableName] = rows.filter((row) => !removed.has(row));
    if (tableName === "applications") {
      const removedIds = new Set([...removed].map((row) => row.id));
      for (const childTable of ["application_status_history", "application_events", "tasks"]) {
        tables[childTable] = tables[childTable].filter(
          (row) => !removedIds.has(row.application_id),
        );
      }
    }
    const isSingle = request.headers.accept?.includes("vnd.pgrst.object+json");
    return sendJson(response, 200, isSingle ? matched[0] ?? null : matched);
  }
  return sendJson(response, 405, { message: "Unexpected method" });
});

let leadService;
let applicationService;
let legacyApplicationService;
let applicationRoutes;
let applicationRepo;
let leadRepository;
let assertLeadStatusTransition;
let schemas;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  [leadService, applicationService, legacyApplicationService, applicationRoutes, applicationRepo, schemas, leadRepository] = await Promise.all([
    import("../src/modules/leads/lead.service.js"),
    import("../src/modules/applications/application.service.js"),
    import("../src/services/applicationService.js"),
    import("../src/modules/applications/application.routes.js"),
    import("../src/modules/applications/application.repository.js"),
    import("../src/modules/leads/lead.validation.js"),
    import("../src/modules/leads/lead.repository.js"),
  ]);
  ({ assertLeadStatusTransition } = leadService);
});

beforeEach(() => {
  Object.assign(tables, makeInitialTables());
  requests.length = 0;
  conversionHistory = [];
  nextLeadId = 1;
  failWrites = new Set();
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

const actorA = {
  userId: userA,
  organization_id: organizationA,
  permissions: ["leads:view", "crm:create", "crm:edit"],
};
test("lead service operations remain fail-closed while staging schema readiness is unverified", async () => {
  const validLead = {
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    phone: "+10000000000",
    interestedCountry: "Canada",
    leadSource: "Referral",
    visaType: "Visitor",
  };
  const operations = [
    () => leadService.getAllLeads({}, actorA),
    () => leadService.getLead(leadA, actorA),
    () => leadService.createLeadRecord(validLead, actorA),
    () => leadService.updateLeadRecord(leadA, { email: "updated@example.test" }, actorA),
    () => leadService.deleteLeadRecord(leadA, actorA),
    () => leadService.convertLeadRecord(leadToConvert, actorA),
  ];

  for (const operation of operations) {
    await assert.rejects(operation, { statusCode: 503 });
  }
  assert.equal(requests.length, 0, "blocked service operations must not contact the database");
});

test("failed lead authorization never reaches the repository", async () => {
  const validLead = {
    leadName: "Synthetic Prospect",
    email: "prospect@example.test",
    phone: "+10000000000",
    interestedCountry: "Canada",
    leadSource: "Referral",
    visaType: "Visitor",
  };
  await assert.rejects(
    leadService.getAllLeads({}, { ...actorA, permissions: ["crm:create"] }),
    { statusCode: 403 },
  );
  await assert.rejects(
    leadService.createLeadRecord(validLead, { ...actorA, permissions: ["crm:edit"] }),
    { statusCode: 403 },
  );
  await assert.rejects(
    leadService.updateLeadRecord(leadA, { email: "updated@example.test" }, {
      ...actorA,
      permissions: ["crm:create"],
    }),
    { statusCode: 403 },
  );
  assert.equal(requests.length, 0);
});

test("lead repository blocks direct reads and writes before any database request", async () => {
  const operations = [
    () => leadRepository.listLeads({}, organizationA),
    () => leadRepository.getLeadById(leadA, organizationA),
    () => leadRepository.getLeadAssignment(staffA, organizationA),
    () => leadRepository.findLeadDuplicates({}, organizationA),
    () => leadRepository.createLead({ full_name: "Synthetic Prospect" }, organizationA),
    () => leadRepository.updateLead(leadA, { full_name: "Updated" }, organizationA),
    () => leadRepository.deleteLead(leadA, organizationA),
    () => leadRepository.convertLeadToCustomer(leadToConvert, organizationA, userA),
  ];

  for (const operation of operations) {
    await assert.rejects(operation, { statusCode: 503 });
  }
  assert.equal(requests.length, 0, "repository methods must fail before contacting the database");
});

test("cross-organization lead access stays fail-closed and does not expose a lookup result", async () => {
  await assert.rejects(
    leadService.getLead(leadB, actorA),
    { statusCode: 503 },
  );
  assert.equal(requests.length, 0);
});

test("lead status workflow allows only the next step or Lost and keeps terminal statuses closed", () => {
  assert.deepEqual(assertLeadStatusTransition("New", "Qualified"), {
    from: "New", to: "Qualified", changed: true,
  });
  assert.deepEqual(assertLeadStatusTransition("Follow-up", "Lost"), {
    from: "Follow-up", to: "Lost", changed: true,
  });
  assert.throws(() => assertLeadStatusTransition("New", "Proposal Sent"), { statusCode: 400 });
  assert.throws(() => assertLeadStatusTransition("Lost", "New"), { statusCode: 400 });
  assert.throws(() => assertLeadStatusTransition("Follow-up", "Converted"), { statusCode: 400 });
});

test("application list reads and all related ownership lookups stay inside the actor organization", async () => {
  tables.applications = tables.applications.filter((application) => application.id !== applicationCrossCustomer);
  const result = await applicationService.getApplications({}, actorA);
  assert.deepEqual(result.items.map((item) => item.id), [applicationA]);
  assert.equal(result.items[0].customer_name, "Customer A");
  assert.equal(result.items[0].payment_status, "paid");
  for (const table of ["applications", "customers", "profiles", "invoices", "payments", "workflows"]) {
    const calls = requests.filter((entry) => entry.table === table && entry.method === "GET");
    assert.ok(calls.length > 0, `${table} ownership lookup was expected`);
    assert.ok(calls.every((entry) => entry.search.includes(`organization_id=eq.${organizationA}`)), `${table} must be organization scoped`);
  }
});

test("backend application operations preserve legacy organization codes while enforcing UUID tenant scope", async () => {
  tables.organization_legacy_codes = [{
    legacy_code: "ORG-INTERNAL",
    organization_id: organizationA,
  }];
  tables.applications = tables.applications
    .filter((application) => application.id === applicationA)
    .map((application) => ({ ...application, organization_id: "ORG-INTERNAL" }));

  const listed = await applicationService.getApplications({}, actorA);
  assert.deepEqual(listed.items.map((application) => application.id), [applicationA]);
  assert.equal(listed.items[0].organization_id, organizationA);

  const fetched = await applicationRepo.getApplicationById(applicationA, organizationA);
  assert.equal(fetched.organization_id, organizationA);

  const created = await applicationRepo.createApplication({
    organization_id: organizationA,
    customer_id: customerA,
    status: "draft",
  });
  assert.equal(created.organization_id, organizationA);
  const insert = requests.find((entry) => entry.method === "POST" && entry.table === "applications");
  assert.equal(insert.body.organization_id, "ORG-INTERNAL");

  const updated = await applicationRepo.updateApplication(
    applicationA,
    { status: "review" },
    organizationA,
  );
  assert.equal(updated.organization_id, organizationA);
  assert.equal(
    tables.applications.find((application) => application.id === applicationA).organization_id,
    "ORG-INTERNAL",
  );

  const applicationReads = requests.filter(
    (entry) => entry.table === "applications" && ["GET", "PATCH"].includes(entry.method),
  );
  assert.ok(applicationReads.length > 0);
  assert.ok(applicationReads.every((entry) =>
    entry.search.includes("organization_id=eq.ORG-INTERNAL"),
  ));
});

test("applications reject cross-organization application and customer references on reads, creates, updates, and deletes", async () => {
  await assert.rejects(applicationService.getApplication(applicationB, actorA), { statusCode: 404 });
  await assert.rejects(applicationService.getApplication(applicationCrossCustomer, actorA), { statusCode: 403 });
  await assert.rejects(applicationService.createApplicationRecord({
    customer_id: customerB,
    country_id: countryA,
    visa_type_id: visaTypeA,
  }, actorA), { statusCode: 404 });
  await assert.rejects(applicationService.updateApplicationRecord(applicationA, { customer_id: customerB }, actorA), { statusCode: 404 });
  await assert.rejects(applicationService.deleteApplicationRecord(applicationB, actorA), { statusCode: 404 });

  assert.equal(requests.some((entry) => entry.method === "POST" && entry.table === "applications"), false);
  assert.equal(requests.some((entry) => entry.method === "PATCH" && entry.table === "applications"), false);
  assert.equal(requests.some((entry) => entry.method === "DELETE" && entry.table === "applications"), false);
});

test("applications reject cross-organization employee references and require a customer", async () => {
  await assert.rejects(applicationService.createApplicationRecord({
    customer_id: customerA,
    country_id: countryA,
    visa_type_id: visaTypeA,
    assigned_to: staffB,
  }, actorA), { statusCode: 403 });
  await assert.rejects(applicationService.updateApplicationRecord(applicationA, {
    assigned_to: staffB,
  }, actorA), { statusCode: 403 });
  await assert.rejects(applicationService.createApplicationRecord({}, actorA), { statusCode: 400 });
  assert.equal(applicationRoutes.applicationCreateBodySchema.safeParse({}).success, false);
  assert.equal(applicationRoutes.applicationCreateBodySchema.safeParse({
    customer_id: customerA,
    country_id: countryA,
    visa_type_id: visaTypeA,
  }).success, true);
});

test("application creation publishes only after workflow, status, event, and audit writes succeed", async () => {
  const originalInfo = console.info;
  const published = [];
  console.info = (message, metadata) => {
    if (message === "platform.event.publish") {
      published.push({
      metadata,
      completedTables: requests
        .filter((entry) => entry.method === "POST")
        .map((entry) => entry.table),
      });
    }
  };
  try {
    const created = await applicationService.createApplicationRecord({
      customer_id: customerA,
      country_id: countryA,
      visa_type_id: visaTypeA,
    }, actorA);

    assert.ok(created.quotation?.id);
    assert.ok(created.invoice?.id);
    assert.equal(published.length, 1);
    for (const table of [
      "quotations",
      "invoices",
      "tasks",
      "application_status_history",
      "application_events",
      "audit_logs",
    ]) {
      assert.ok(published[0].completedTables.includes(table), `${table} must complete before publish`);
    }
    assert.equal(published[0].metadata.eventId !== undefined, true);
  } finally {
    console.info = originalInfo;
  }
});

test("application creation compensation covers each persisted prerequisite without deleting audit history", async () => {
  for (const failedTable of [
    "quotations",
    "invoices",
    "tasks",
    "application_status_history",
    "application_events",
    "audit_logs",
  ]) {
    Object.assign(tables, makeInitialTables());
    requests.length = 0;
    failWrites = new Set([`POST:${failedTable}`]);
    const originalInfo = console.info;
    const published = [];
    console.info = (message, metadata) => {
      if (message === "platform.event.publish") published.push(metadata);
    };

    try {
      await assert.rejects(
        applicationService.createApplicationRecord({
          customer_id: customerA,
          country_id: countryA,
          visa_type_id: visaTypeA,
        }, actorA),
        (error) => error.statusCode === 500,
      );
      assert.equal(published.length, 0, `event must not publish after ${failedTable} failure`);
      assert.equal(tables.applications.length, 3, `application should be removed after ${failedTable} failure`);
      assert.equal(tables.quotations.length, 0);
      assert.equal(tables.invoices.length, 2);
      assert.equal(tables.tasks.length, 0);
      assert.equal(tables.notifications.length, 0);
      assert.equal(tables.audit_logs.length, 1);
      assert.equal(tables.audit_logs[0].action, "previous_audit_event");
    } finally {
      console.info = originalInfo;
    }
  }
  failWrites = new Set();
});

test("incomplete application compensation is returned with the failed cleanup step", async () => {
  failWrites = new Set(["POST:invoices", "DELETE:applications"]);
  const originalInfo = console.info;
  console.info = () => {};
  try {
    await assert.rejects(
      applicationService.createApplicationRecord({
        customer_id: customerA,
        country_id: countryA,
        visa_type_id: visaTypeA,
      }, actorA),
      (error) => error.statusCode === 500 &&
        error.details?.cleanupFailures?.some((failure) => failure.step === "delete_application"),
    );
    assert.equal(tables.applications.length, 4);
    assert.equal(tables.audit_logs.length, 1);
    assert.equal(tables.audit_logs[0].action, "previous_audit_event");
  } finally {
    console.info = originalInfo;
    failWrites = new Set();
  }
});

test("application repository creates with server-scoped organization and an owned customer", async () => {
  const created = await applicationRepo.createApplication({
    organization_id: organizationA,
    customer_id: customerA,
    status: "draft",
  });
  const insert = requests.find((entry) => entry.method === "POST" && entry.table === "applications");
  assert.equal(created.organization_id, organizationA);
  assert.equal(insert.body.organization_id, organizationA);
  assert.equal(insert.body.customer_id, customerA);
});

test("legacy singular application endpoints enforce the same tenant and parent checks", async () => {
  await assert.rejects(legacyApplicationService.getApplicationById(applicationB, actorA), { statusCode: 404 });
  await assert.rejects(legacyApplicationService.getApplicationById(applicationCrossCustomer, actorA), { statusCode: 403 });
  await assert.rejects(legacyApplicationService.createApplication({ customer_id: customerB }, actorA), { statusCode: 403 });
  await assert.rejects(legacyApplicationService.createApplication({
    customer_id: customerA,
    assigned_to: staffB,
  }, actorA), { statusCode: 403 });
  await assert.rejects(legacyApplicationService.createApplication({ organization_id: organizationA }, actorA), { statusCode: 400 });
  assert.equal(requests.some((entry) => entry.method === "POST" && entry.table === "applications"), false);
});

test("missing application tenant scope fails closed in the repository", async () => {
  await assert.rejects(applicationRepo.listApplications(), { statusCode: 403 });
  await assert.rejects(applicationRepo.getApplicationById(applicationA), { statusCode: 403 });
  const previousRequests = requests.length;
  await assert.rejects(leadService.getAllLeads({}, { userId: userA }), { statusCode: 403 });
  await assert.rejects(leadService.getAllLeads({}, {
    userId: userA,
    organization_id: organizationA,
    permissions: ["*"],
  }), { statusCode: 403 });
  await assert.rejects(applicationService.getApplications({}, { userId: userA }), { statusCode: 403 });
  assert.equal(requests.length, previousRequests);
});

test("Super Admin receives the established Leads permission wildcard and deletion remains disabled", async () => {
  const superAdmin = {
    userId: userA,
    organization_id: organizationA,
    role: "Super Admin",
    permissions: ["*"],
  };
  const result = await leadService.getAllLeads({}, superAdmin);
  assert.equal(result.items.every((lead) => lead.id !== leadB), true);

  const beforeDelete = requests.length;
  await assert.rejects(
    leadService.deleteLeadRecord(leadA, actorA),
    { statusCode: 403 },
  );
  assert.equal(
    requests.slice(beforeDelete).some((entry) => entry.method === "DELETE"),
    false,
  );
});

test("lead schemas reject numeric IDs and preserve input phone without country assumptions", () => {
  assert.equal(schemas.nexusLeadGetBodySchema.safeParse({ leadId: 42 }).success, false);
  assert.equal(schemas.leadCreateBodySchema.safeParse({
    leadName: "Prospect",
    email: "p@example.test",
    phone: "020 7946 0958",
    interestedCountry: "UK",
    leadSource: "Referral",
    visaType: "Visitor",
  }).success, true);
});
