import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

test("finance writes reject cross-tenant and inconsistent application/customer ownership", async (t) => {
  const organizationA = "organization-a";
  const organizationB = "organization-b";
  const applicationA = {
    id: "application-a",
    organization_id: organizationA,
    customer_id: "customer-a",
  };
  const invoiceA = {
    id: "invoice-a",
    organization_id: organizationA,
    application_id: "application-a",
    customer_id: "customer-a",
    total_amount: 100,
  };
  const customers = [
    { id: "customer-a", organization_id: organizationA },
    { id: "customer-a2", organization_id: organizationA },
    { id: "customer-b", organization_id: organizationB },
  ];
  const requests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    requests.push({ method: request.method, pathname: url.pathname, search: url.search });
    const table = url.pathname.split("/").at(-1);
    if (request.method === "GET") {
      const filters = [...url.searchParams.entries()]
        .filter(([, value]) => value.startsWith("eq."))
        .map(([key, value]) => [key, value.slice(3)]);
      const matches = (row) =>
        filters.every(([key, value]) => String(row[key]) === value);
      let rows = [];
      if (table === "applications") rows = [applicationA];
      if (table === "invoices") rows = [invoiceA];
      if (table === "customers") rows = customers;
      const found = rows.find(matches) ?? null;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(found ?? []));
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
        application_id: "application-a",
        customer_id: "customer-a2",
        total_amount: 100,
      },
      authA,
    ),
    /must match its application customer/,
  );
  await assert.rejects(
    invoiceService.createInvoiceRecord(
      {
        application_id: "application-a",
        customer_id: "customer-b",
        total_amount: 100,
      },
      authA,
    ),
  );
  await assert.rejects(
    invoiceService.updateInvoiceRecord(
      "invoice-a",
      { customer_id: "customer-a2" },
      authA,
    ),
    /must match its application customer/,
  );
  await assert.rejects(
    paymentService.createPaymentRecord(
      {
        application_id: "application-b",
        amount: 100,
        currency: "USD",
      },
      authA,
    ),
  );

  assert.equal(
    requests.some(({ method }) => method === "POST" || method === "PATCH"),
    false,
  );
  assert.ok(
    requests.every(
      ({ pathname, search }) =>
        !["applications", "customers", "invoices"].includes(
          pathname.split("/").at(-1),
        ) ||
        search.includes(`organization_id=eq.${organizationA}`),
    ),
  );
});
