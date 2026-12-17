import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

test("application reports resolve country and visa identifiers to reference names", async (t) => {
  const organizationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const countryId = "11111111-1111-4111-8111-111111111111";
  const visaTypeId = "22222222-2222-4222-8222-222222222222";
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const table = url.pathname.split("/").at(-1);
    const rows = table === "applications"
      ? [
          { country_id: countryId, visa_type_id: visaTypeId, status: "approved" },
          { country_id: countryId, visa_type_id: visaTypeId, status: "rejected" },
        ]
      : table === "countries"
        ? [{ id: countryId, country_name: "Canada" }]
        : table === "visa_types"
          ? [{ id: visaTypeId, visa_name: "Visitor" }]
          : [];
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(rows));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const { getApplicationsReport } = await import("../src/modules/reports/report.service.js");
  const report = await getApplicationsReport({ organization_id: organizationId });

  assert.deepEqual(report.byCountry, { [countryId]: 2 });
  assert.deepEqual(report.byCountryName, { Canada: 2 });
  assert.deepEqual(report.byVisaType, { Visitor: 2 });
  assert.deepEqual(report.byStatus, { approved: 1, rejected: 1 });
});
