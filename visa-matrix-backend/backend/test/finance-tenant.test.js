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
  const reconciliationFailureInvoiceId = "99999999-9999-4999-8999-999999999999";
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
    status: "unpaid",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const customerOnlyInvoiceA = {
    id: customerOnlyInvoiceId,
    organization_id: organizationA,
    application_id: null,
    customer_id: customerAId,
    total_amount: 125,
    status: "unpaid",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const reconciliationFailureInvoice = {
    id: reconciliationFailureInvoiceId,
    organization_id: organizationA,
    application_id: null,
    customer_id: customerAId,
    total_amount: 100,
    status: "unpaid",
    updated_at: "2026-01-02T00:00:00.000Z",
  };
  const customers = [
    { id: customerAId, organization_id: organizationA },
    { id: customerA2Id, organization_id: organizationA },
    { id: customerBId, organization_id: organizationB },
  ];
  const requests = [];
  const rowsByTable = {
    applications: [applicationA],
    invoices: [invoiceA, customerOnlyInvoiceA, reconciliationFailureInvoice],
    customers,
    payments: [],
  };
  let failInvoiceReconciliation = false;
  let failPaymentCleanup = false;
  let failDuplicatePaymentInsert = false;
  let simulateInvoicePaymentRace = false;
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
        .filter(([, value]) => value.startsWith("eq.") || value.startsWith("is."))
        .map(([key, value]) => [key, value.startsWith("eq.") ? "eq" : "is", value.slice(3)]);
      const matches = (row) =>
        filters.every(([key, operator, value]) =>
          operator === "eq"
            ? String(row[key]) === value
            : value === "null" && (row[key] === null || row[key] === undefined),
        );
      const rows = rowsByTable[table] || [];
      const found = rows.filter(matches);
      response.writeHead(200, { "content-type": "application/json" });
      const expectsRows = url.searchParams.has("limit") ||
        url.searchParams.has("offset") ||
        [...url.searchParams.values()].some((value) => value.startsWith("in.")) ||
        (table === "payments" && url.searchParams.get("select")?.includes("provider_ref"));
      const expectsSingle = request.headers.accept?.includes("vnd.pgrst.object+json");
      response.end(JSON.stringify(expectsRows ? found : expectsSingle ? found[0] ?? null : found));
      return;
    }

    if (request.method === "POST" && ["invoices", "payments"].includes(table)) {
      if (table === "payments" && failDuplicatePaymentInsert) {
        failDuplicatePaymentInsert = false;
        response.writeHead(409, { "content-type": "application/json" });
        response.end(JSON.stringify({
          code: "23505",
          message: "Duplicate organization payment reference",
        }));
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const inserted = {
        id: `${table}-${rowsByTable[table].length + 1}`,
        created_at: "2026-01-03T00:00:00.000Z",
        updated_at: "2026-01-03T00:00:00.000Z",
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

    if (request.method === "PATCH" && table === "invoices") {
      if (failInvoiceReconciliation) {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: "Invoice update failed" }));
        return;
      }
      if (simulateInvoicePaymentRace) {
        simulateInvoicePaymentRace = false;
        const invoiceId = url.searchParams.get("id")?.replace(/^eq\./, "");
        const invoice = rowsByTable.invoices.find((row) => row.id === invoiceId);
        Object.assign(invoice, {
          status: "paid",
          updated_at: "2026-01-05T00:00:00.000Z",
        });
        rowsByTable.payments.push({
          id: "concurrent-payment",
          invoice_id: invoiceId,
          organization_id: organizationA,
          payment_status: "paid",
          amount: 100,
          currency: "USD",
        });
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const filters = [...url.searchParams.entries()]
        .filter(([, value]) => value.startsWith("eq.") || value.startsWith("is."))
        .map(([key, value]) => [key, value.startsWith("eq.") ? "eq" : "is", value.slice(3)]);
      const invoice = rowsByTable.invoices.find((row) =>
        filters.every(([key, operator, value]) =>
          operator === "eq"
            ? String(row[key]) === value
            : value === "null" && (row[key] === null || row[key] === undefined),
        ),
      );
      if (!invoice) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end("[]");
        return;
      }
      Object.assign(invoice, payload, { updated_at: "2026-01-04T00:00:00.000Z" });
      requestRecord.payload = payload;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(invoice));
      return;
    }

    if (request.method === "DELETE" && table === "payments") {
      if (failPaymentCleanup) {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: "Payment cleanup failed" }));
        return;
      }
      const filters = [...url.searchParams.entries()]
        .filter(([, value]) => value.startsWith("eq."))
        .map(([key, value]) => [key, value.slice(3)]);
      const index = rowsByTable.payments.findIndex((row) =>
        filters.every(([key, value]) => String(row[key]) === value),
      );
      const removed = index < 0 ? null : rowsByTable.payments.splice(index, 1)[0];
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(removed ? { id: removed.id } : []));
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
  const { createInvoice: createInvoiceController } = await import(
    "../src/modules/invoices/invoice.controller.js"
  );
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
    invoiceService.updateInvoiceRecord(invoiceAId, { status: "paid" }, authA),
    { statusCode: 400 },
  );
  await assert.rejects(
    invoiceService.createInvoiceRecord({
      customer_id: customerAId,
      subtotal: 100,
      total_amount: 100,
      status: "paid",
    }, authA),
    { statusCode: 400 },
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

  let invoiceResponse;
  const invoiceResponseAdapter = {
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(payload) {
      invoiceResponse = { statusCode: this.statusCode, payload };
      return this;
    },
  };
  await createInvoiceController({
    body: {
      customer_id: customerAId,
      amount: 81.25,
    },
    auth: authA,
  }, invoiceResponseAdapter);
  assert.equal(invoiceResponse.statusCode, 201);
  assert.equal(invoiceResponse.payload.data.subtotal, 81.25);
  assert.equal(invoiceResponse.payload.data.tax_amount, 0);
  assert.equal(invoiceResponse.payload.data.total_amount, 81.25);
  assert.equal(
    rowsByTable.invoices.at(-1).total_amount,
    81.25,
    "the submitted amount must be persisted as the invoice total",
  );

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
    provider_ref: "receipt-40",
  }, authA);
  assert.equal(rowsByTable.invoices.find((invoice) => invoice.id === customerOnlyInvoice.id).status, "partially_paid");
  assert.equal(paymentOne.invoice_status, "partially_paid");
  await assert.rejects(
    invoiceService.updateInvoiceRecord(
      customerOnlyInvoice.id,
      { total_amount: 150 },
      authA,
    ),
    /cannot be edited after confirmed payments/,
  );
  await assert.rejects(
    invoiceService.updateInvoiceRecord(
      customerOnlyInvoice.id,
      { status: "overdue" },
      authA,
    ),
    /cannot be edited after confirmed payments/,
  );
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: customerOnlyInvoice.id,
      amount: 40,
      currency: "USD",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-40",
    }, authA),
    { statusCode: 409 },
  );
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: customerOnlyInvoice.id,
      amount: 86,
      currency: "USD",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-over",
    }, authA),
    { statusCode: 400 },
  );
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: customerOnlyInvoice.id,
      amount: 1,
      currency: "EUR",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-mixed-currency",
    }, authA),
    { statusCode: 400 },
  );
  const paymentTwo = await paymentService.createPaymentRecord({
    invoice_id: customerOnlyInvoice.id,
    amount: 60,
    currency: "USD",
    payment_status: "paid",
    payment_method: "bank_transfer",
    provider_ref: "receipt-60",
  }, authA);
  assert.equal(rowsByTable.invoices.find((invoice) => invoice.id === customerOnlyInvoice.id).status, "partially_paid");
  const paymentThree = await paymentService.createPaymentRecord({
    invoice_id: customerOnlyInvoice.id,
    amount: 25,
    currency: "USD",
    payment_status: "paid",
    payment_method: "bank_transfer",
    provider_ref: "receipt-25",
  }, authA);
  assert.equal(rowsByTable.invoices.find((invoice) => invoice.id === customerOnlyInvoice.id).status, "paid");
  assert.equal(paymentThree.invoice_status, "paid");
  assert.equal(paymentOne.invoice_id, customerOnlyInvoice.id);
  assert.equal(paymentTwo.invoice_id, customerOnlyInvoice.id);
  assert.equal(paymentOne.amount, 40);
  assert.equal(paymentTwo.amount, 60);
  assert.equal(rowsByTable.payments.length, 3);
  assert.ok(rowsByTable.payments.every((payment) => payment.organization_id === organizationA));
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: customerOnlyInvoice.id,
      amount: 1,
      currency: "USD",
      payment_status: "pending",
    }, authA),
    { statusCode: 409 },
  );
  assert.ok(
    requests.every(
      ({ method, pathname, search }) =>
        !["invoices", "customers", "applications", "payments"].includes(
          pathname.split("/").at(-1),
        ) ||
        method === "POST" || search.includes(`organization_id=eq.${organizationA}`),
    ),
  );

  await invoiceService.updateInvoiceRecord(
    reconciliationFailureInvoiceId,
    { status: "cancelled" },
    authA,
  );
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: reconciliationFailureInvoiceId,
      amount: 25,
      currency: "USD",
      payment_status: "paid",
      provider_ref: "receipt-cancelled-invoice",
    }, authA),
    { statusCode: 409 },
  );
  await invoiceService.updateInvoiceRecord(
    reconciliationFailureInvoiceId,
    { status: "unpaid" },
    authA,
  );

  assert.ok(requests.some(({ method, pathname }) =>
    method === "PATCH" && pathname.endsWith("/invoices"),
  ));

  failInvoiceReconciliation = true;
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: reconciliationFailureInvoiceId,
      amount: 25,
      currency: "USD",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-reconciliation-failure",
    }, authA),
  );
  failInvoiceReconciliation = false;
  assert.equal(
    rowsByTable.payments.some((payment) => payment.provider_ref === "receipt-reconciliation-failure"),
    false,
    "failed invoice reconciliation must remove the uncommitted payment",
  );

  failInvoiceReconciliation = true;
  failPaymentCleanup = true;
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: reconciliationFailureInvoiceId,
      amount: 25,
      currency: "USD",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-cleanup-failure",
    }, authA),
    (error) => error.statusCode === 500 &&
      error.details?.cleanupFailures?.some((failure) => failure.step === "delete_unreconciled_payment"),
  );
  assert.ok(
    rowsByTable.payments.some((payment) => payment.provider_ref === "receipt-cleanup-failure"),
    "a failed compensation must leave an explicit recoverable payment record",
  );

  failDuplicatePaymentInsert = true;
  await assert.rejects(
    paymentService.createPaymentRecord({
      invoice_id: reconciliationFailureInvoiceId,
      amount: 25,
      currency: "USD",
      payment_status: "paid",
      provider_ref: "receipt-db-race",
    }, authA),
    { statusCode: 409 },
  );
  assert.equal(
    rowsByTable.payments.some((payment) => payment.provider_ref === "receipt-db-race"),
    false,
  );

  failInvoiceReconciliation = false;
  failPaymentCleanup = false;
  simulateInvoicePaymentRace = true;
  await assert.rejects(
    invoiceService.updateInvoiceRecord(
      invoiceAId,
      { total_amount: 150 },
      authA,
    ),
    { statusCode: 409 },
  );
  assert.equal(rowsByTable.invoices.find((invoice) => invoice.id === invoiceAId).total_amount, 100);
  assert.equal(rowsByTable.invoices.find((invoice) => invoice.id === invoiceAId).status, "paid");
});
