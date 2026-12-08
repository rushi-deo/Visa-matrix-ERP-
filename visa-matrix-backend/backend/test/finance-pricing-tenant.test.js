import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

test("pricing and quotation item access stays inside the authenticated organization", async (t) => {
  const organizationA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const organizationB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const customerAId = "22222222-2222-4222-8222-222222222222";
  const quotationAId = "33333333-3333-4333-8333-333333333333";
  const applicationAId = "55555555-5555-4555-8555-555555555555";
  const applicationInvoiceAId = "66666666-6666-4666-8666-666666666666";
  const applicationInvoiceBId = "77777777-7777-4777-8777-777777777777";
  const customerA = { id: customerAId, organization_id: organizationA };
  const quotationA = {
    id: quotationAId,
    organization_id: organizationA,
    application_id: null,
    customer_id: customerAId,
    subtotal: 100,
    gst_amount: 0,
    grand_total: 100,
  };
  const feeRows = [
    { id: "fee-a", organization_id: organizationA, country_name: "Canada", visa_type: "Visitor" },
    { id: "fee-b", organization_id: organizationB, country_name: "Canada", visa_type: "Visitor" },
  ];
  const quoteItems = [{
    id: "quotation-item-a",
    quotation_id: quotationAId,
    description: "Consulting",
    quantity: 1,
    unit_price: 100,
    gst_percentage: 0,
    line_total: 100,
  }];
  const applicationA = {
    id: applicationAId,
    organization_id: organizationA,
    customer_id: customerAId,
    status: "draft",
  };
  const records = {
    visa_fees_import: feeRows,
    customers: [customerA],
    applications: [applicationA],
    profiles: [],
    countries: [],
    visa_types: [],
    workflows: [],
    quotations: [quotationA],
    quotation_items: quoteItems,
    invoices: [
      { id: applicationInvoiceAId, organization_id: organizationA, application_id: applicationAId },
      { id: applicationInvoiceBId, organization_id: organizationA, application_id: applicationAId },
      { id: "foreign-application-invoice", organization_id: organizationB, application_id: applicationAId },
    ],
    invoice_items: [],
    payments: [
      { id: "payment-app-a", organization_id: organizationA, invoice_id: applicationInvoiceAId, payment_status: "paid", created_at: "2026-04-02T00:00:00Z" },
      { id: "payment-app-b", organization_id: organizationA, invoice_id: applicationInvoiceBId, payment_status: "pending", created_at: "2026-04-01T00:00:00Z" },
      { id: "legacy-unlinked", organization_id: organizationA, invoice_id: null, application_id: applicationAId, payment_status: "failed", created_at: "2026-04-03T00:00:00Z" },
      { id: "foreign-payment", organization_id: organizationB, invoice_id: "foreign-application-invoice", payment_status: "failed", created_at: "2026-04-04T00:00:00Z" },
    ],
  };
  const requests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const table = url.pathname.split("/").at(-1);
    const entry = { method: request.method, table, search: url.search };
    requests.push(entry);
    if (request.method === "GET") {
      const filters = [...url.searchParams.entries()]
        .filter(([, value]) => value.startsWith("eq."))
        .map(([key, value]) => [key, value.slice(3)]);
      const found = (records[table] || []).filter((row) =>
        filters.every(([key, value]) => String(row[key]) === value),
      );
      const single = request.headers.accept?.includes("vnd.pgrst.object");
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(single ? found[0] ?? [] : found));
      return;
    }
    if (request.method === "POST") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      entry.payload = body;
      const inputs = Array.isArray(body) ? body : [body];
      const inserted = inputs.map((row, index) => ({
        id: `${table}-${records[table].length + index + 1}`,
        ...row,
      }));
      records[table].push(...inserted);
      response.writeHead(201, {
        "content-type": "application/json",
        "content-range": `0-${Math.max(inserted.length - 1, 0)}/*`,
      });
      response.end(JSON.stringify(Array.isArray(body) ? inserted : inserted[0]));
      return;
    }
    response.writeHead(500, { "content-type": "application/json" });
    response.end(JSON.stringify({ message: "Unexpected pricing/quotation request" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const [{ getVisaFees }, quotationService, applicationRepository] = await Promise.all([
    import("../src/modules/visaFees/visaFees.service.js"),
    import("../src/modules/Quotation/quotation.service.js"),
    import("../src/modules/applications/application.repository.js"),
  ]);
  const authA = { userId: "employee-a", organizationId: organizationA, role: "finance" };

  const fees = await getVisaFees("Canada", "Visitor", authA);
  assert.deepEqual(fees.map((row) => row.id), ["fee-a"]);
  await assert.rejects(getVisaFees("Canada", "Visitor", {}), /organization context is required/);

  await assert.rejects(
    quotationService.createQuotationRecord({ customer_id: "55555555-5555-4555-8555-555555555555" }, authA),
  );
  await assert.rejects(
    quotationService.createQuotationRecord({ customer_id: customerAId, organization_id: organizationB }, authA),
    /Organization ownership is assigned by the server/,
  );

  const invoice = await quotationService.generateInvoiceFromQuotation(quotationAId, authA);
  assert.equal(invoice.organization_id, organizationA);
  assert.equal(invoice.customer_id, customerAId);
  assert.equal(records.invoice_items.length, 1);
  assert.equal(records.invoice_items[0].invoice_id, invoice.id);
  assert.ok(records.invoice_items[0].id);

  const applications = await applicationRepository.listApplications({}, organizationA);
  assert.equal(applications.items.length, 1);
  assert.equal(applications.items[0].payment_status, "paid");

  const feeRead = requests.find((entry) => entry.method === "GET" && entry.table === "visa_fees_import");
  assert.ok(feeRead.search.includes(`organization_id=eq.${organizationA}`));
  const quotationRead = requests.find((entry) => entry.method === "GET" && entry.table === "quotations");
  assert.ok(quotationRead.search.includes(`organization_id=eq.${organizationA}`));
  const itemRead = requests.find((entry) => entry.method === "GET" && entry.table === "quotation_items");
  assert.ok(itemRead.search.includes(`quotation_id=eq.${quotationAId}`));
  assert.equal(requests.some((entry) => entry.method === "POST" && entry.table === "quotations"), false);
  assert.equal(requests.some((entry) => entry.method === "POST" && entry.table === "invoice_items" &&
    entry.payload.some((item) => item.organization_id === organizationB)), false);
});
