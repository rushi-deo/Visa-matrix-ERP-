import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

test("finance writes reject cross-tenant and inconsistent application/customer ownership", async (t) => {
  const organizationA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const organizationB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const applicationAId = "11111111-1111-4111-8111-111111111111";
  const customerAId = "22222222-2222-4222-8222-222222222222";
  const customerA2Id = "33333333-3333-4333-8333-333333333333";
  const customerBId = "44444444-4444-4444-8444-444444444444";
  const invoiceAId = "55555555-5555-4555-8555-555555555555";
  const customerOnlyInvoiceId = "66666666-6666-4666-8666-666666666666";
  const invoiceBId = "77777777-7777-4777-8777-777777777777";
  const applicationA = {
    id: applicationAId,
    organization_id: organizationA,
    customer_id: customerAId,
  };
  const invoiceA = {
    id: invoiceAId,
    organization_id: organizationA,
    application_id: applicationAId,
    customer_id: customerAId,
    total_amount: 100,
  };
  const customerOnlyInvoiceA = {
    id: customerOnlyInvoiceId,
    organization_id: organizationA,
    application_id: null,
    customer_id: customerAId,
    total_amount: 125,
    status: "unpaid",
  };
  const customers = [
    { id: customerAId, organization_id: organizationA },
    { id: customerA2Id, organization_id: organizationA },
    { id: customerBId, organization_id: organizationB },
  ];
  const requests = [];
  const rowsByTable = {
    applications: [applicationA],
    invoices: [invoiceA, customerOnlyInvoiceA],
    customers,
    payments: [],
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const requestRecord = {
      method: request.method,
      pathname: url.pathname,
      search: url.search,
    };
    requests.push(requestRecord);
    const table = url.pathname.split("/").at(-1);
    if (request.method === "GET") {
      const filters = [...url.searchParams.entries()]
        .filter(([, value]) => value.startsWith("eq."))
        .map(([key, value]) => [key, value.slice(3)]);
      const matches = (row) =>
        filters.every(([key, value]) => String(row[key]) === value);
      const rows = rowsByTable[table] || [];
      const found = rows.filter(matches);
      response.writeHead(200, { "content-type": "application/json" });
      const expectsRows = url.searchParams.has("limit") ||
        url.searchParams.has("offset") ||
        [...url.searchParams.values()].some((value) => value.startsWith("in."));
      response.end(JSON.stringify(expectsRows ? found : found[0] ?? []));
      return;
    }

    if (request.method === "POST" && ["invoices", "payments"].includes(table)) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const inserted = {
        id: `${table}-${rowsByTable[table].length + 1}`,
        ...payload,
      };
      rowsByTable[table].push(inserted);
      requestRecord.payload = payload;
      response.writeHead(201, {
        "content-type": "application/json",
        "content-range": "0-0/*",
      });
      response.end(JSON.stringify(inserted));
      return;
    }

    response.writeHead(500, { "content-type": "application/json" });
    response.end(JSON.stringify({ message: "Unexpected finance write" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const [invoiceService, paymentService] = await Promise.all([
    import("../src/modules/invoices/invoice.service.js"),
    import("../src/modules/payments/payment.service.js"),
  ]);
  const authA = {
    userId: "employee-a",
    organizationId: organizationA,
    role: "finance",
  };

  await assert.rejects(
    invoiceService.createInvoiceRecord(
      {
        application_id: applicationAId,
        customer_id: customerA2Id,
        total_amount: 100,
      },
      authA,
    ),
    /must match its application customer/,
  );
  await assert.rejects(
    invoiceService.createInvoiceRecord(
      {
        application_id: applicationAId,
        customer_id: customerBId,
        total_amount: 100,
      },
      authA,
    ),
  );
  await assert.rejects(
    invoiceService.updateInvoiceRecord(
      invoiceAId,
      { customer_id: customerA2Id },
      authA,
    ),
    /must match its application customer/,
  );
  await assert.rejects(
    paymentService.createPaymentRecord(
      {
        application_id: "88888888-8888-4888-8888-888888888888",
        amount: 100,
        currency: "USD",
      },
      authA,
    ),
  );

  const customerOnlyInvoice = await invoiceService.createInvoiceRecord({
    customer_id: customerAId,
    subtotal: 125,
    total_amount: 125,
  }, authA);
  assert.equal(customerOnlyInvoice.organization_id, organizationA);
  assert.equal(customerOnlyInvoice.customer_id, customerAId);
  assert.equal(customerOnlyInvoice.application_id, undefined);

  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: invoiceBId,
      amount: 25,
      currency: "USD",
    }, authA),
  );

  const paymentOne = await paymentService.createPaymentRecord({
    invoice_id: customerOnlyInvoice.id,
    amount: 40,
    currency: "USD",
    payment_status: "paid",
    payment_method: "bank_transfer",
  }, authA);
  const paymentTwo = await paymentService.createPaymentRecord({
    invoice_id: customerOnlyInvoice.id,
    amount: 60,
    currency: "USD",
    payment_status: "paid",
    payment_method: "bank_transfer",
  }, authA);
  assert.equal(paymentOne.invoice_id, customerOnlyInvoice.id);
  assert.equal(paymentTwo.invoice_id, customerOnlyInvoice.id);
  assert.equal(paymentOne.amount, 40);
  assert.equal(paymentTwo.amount, 60);
  assert.equal(rowsByTable.payments.length, 2);
  assert.ok(rowsByTable.payments.every((payment) => payment.organization_id === organizationA));
  assert.ok(
    requests.every(
      ({ method, pathname, search }) =>
        !["invoices", "customers", "applications", "payments"].includes(
          pathname.split("/").at(-1),
        ) ||
        method === "POST" || search.includes(`organization_id=eq.${organizationA}`),
    ),
  );

  assert.equal(
    requests.some(({ method, pathname }) =>
      method === "PATCH" && pathname.endsWith("/invoices")),
    false,
  );
});
