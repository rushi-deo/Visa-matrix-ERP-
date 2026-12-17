import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchDocuments } from "./documents.service.js";
import { loadDashboardSections } from "./dashboard.service.js";
import {
  createPayment,
  fetchPaymentRecords,
  fetchPayments,
  sumPaymentsByCurrency,
  updatePaymentStatus,
} from "./payments.service.js";
import { fetchNotifications } from "./notifications.service.js";
import { fetchOperationalReports } from "./reports.service.js";
import { fetchTasks } from "./tasks.service.js";
import { fetchWorkflows } from "./workflows.service.js";
import { formatCurrency, getPaymentReminderAlerts } from "./erpService.js";

const invoiceId = "11111111-1111-4111-8111-111111111111";

test("operational screens do not import mock API data", async () => {
  const screens = [
    "../Pages/Dashboard.jsx",
    "../Pages/Tasks.jsx",
    "../Pages/Workflow.jsx",
    "../Pages/Reports.jsx",
    "../Pages/Payments.jsx",
    "../Pages/AuditLogs.jsx",
    "../Pages/Communication.jsx",
    "../Pages/Documents.jsx",
    "../enhancements/components/RecentActivity.jsx",
    "../enhancements/components/EnhancedStatsCards.jsx",
    "../enhancements/components/WorkflowPipeline.jsx",
    "../loveable/routes/_app.dashboard.tsx",
    "../loveable/routes/_app.dashboard.finance.tsx",
    "../loveable/routes/_app.crm.tasks.tsx",
    "../loveable/routes/_app.finance.invoices.tsx",
    "../loveable/routes/_app.finance.payments.tsx",
    "../loveable/routes/_app.finance.transactions.tsx",
    "../loveable/routes/_app.reports.tsx",
    "../loveable/routes/_app.tasks.workflows.tsx",
    "../loveable/routes/_app.tasks.board.tsx",
    "../loveable/components/applicant-workspace/ApplicantPayments.tsx",
    "../loveable/components/applicant-workspace/ApplicantDocuments.tsx",
  ];
  for (const screen of screens) {
    const source = await readFile(new URL(screen, import.meta.url), "utf8");
    assert.doesNotMatch(source, /services\/mockApi/);
    assert.doesNotMatch(source, /lib\/mock-data/);
  }
});

test("operational collection services use registered APIs and reject malformed payloads", async () => {
  const calls = [];
  const client = {
    get: async (path, config) => {
      calls.push([path, config]);
      if (path === "/reports/applications") {
        return { data: { success: true, data: {
          total: 0,
          byStatus: {},
          byCountry: {},
          byCountryName: { Canada: 2 },
          byVisaType: {},
        } } };
      }
      if (path === "/reports/revenue") {
        return { data: { success: true, data: { totalPayments: 0, currencies: [] } } };
      }
      if (path === "/reports/agents") {
        return { data: { success: true, data: { agents: [] } } };
      }
      return { data: { success: true, data: { items: [] } } };
    },
  };

  assert.deepEqual(await fetchTasks(client), []);
  assert.deepEqual(await fetchWorkflows(client), []);
  assert.deepEqual(await fetchDocuments({}, client), []);
  assert.deepEqual(await fetchNotifications(client), []);
  const reports = await fetchOperationalReports(client);
  assert.deepEqual(reports.agents.agents, []);
  assert.deepEqual(reports.applications.byCountryName, { Canada: 2 });
  assert.deepEqual(calls.map(([path]) => path), [
    "/tasks",
    "/workflows",
    "/documents",
    "/notifications",
    "/reports/applications",
    "/reports/revenue",
    "/reports/agents",
  ]);
  await assert.rejects(fetchTasks({ get: async () => ({ data: { data: [] } }) }), /invalid collection response/);
});

test("document and notification request failures remain visible to callers", async () => {
  const failureClient = {
    get: async () => {
      throw new Error("backend unavailable");
    },
  };
  await assert.rejects(fetchDocuments({}, failureClient), /backend unavailable/);
  await assert.rejects(fetchNotifications(failureClient), /backend unavailable/);
});

test("dashboard sections retain successful data when independent APIs fail", async () => {
  const result = await loadDashboardSections({
    applications: async () => [{ id: "app-1" }],
    invoices: async () => {
      throw new Error("invoice endpoint unavailable");
    },
    documents: async () => [{ id: "doc-1" }],
  });

  assert.deepEqual(result.data, {
    applications: [{ id: "app-1" }],
    documents: [{ id: "doc-1" }],
  });
  assert.deepEqual(result.errors, {
    invoices: "invoice endpoint unavailable",
  });
});

test("payment recording uses the invoice-linked payments API, and invoice updates use its registered route", async () => {
  const calls = [];
  const client = {
    get: async (path, config) => {
      calls.push(["get", path, config]);
      return { data: { success: true, data: { items: [] } } };
    },
    post: async (path, body) => {
      calls.push(["post", path, body]);
      return { data: { success: true, data: { id: invoiceId, ...body } } };
    },
    put: async (path, body) => {
      calls.push(["put", path, body]);
      return { data: { success: true, data: { id: invoiceId, status: body.status } } };
    },
  };

  await fetchPayments(client);
  await fetchPaymentRecords(client);
  await createPayment({
    invoice_id: invoiceId,
    amount: 125,
    currency: "INR",
    payment_status: "paid",
    payment_method: "bank_transfer",
    provider_ref: "receipt-001",
  }, client);
  await updatePaymentStatus(invoiceId, "overdue", client);
  await assert.rejects(updatePaymentStatus(invoiceId, "paid", client), /Record a payment/);

  assert.deepEqual(calls, [
    ["get", "/invoices", { params: { page: 1, limit: 100 } }],
    ["get", "/payments", { params: { page: 1, limit: 100 } }],
    ["post", "/payments", {
      invoice_id: invoiceId,
      amount: 125,
      currency: "INR",
      payment_status: "paid",
      payment_method: "bank_transfer",
      provider_ref: "receipt-001",
    }],
    ["put", `/invoices/${invoiceId}`, { status: "overdue" }],
  ]);
});

test("finance collection services fetch every API page instead of truncating records", async () => {
  const calls = [];
  const client = {
    get: async (path, config) => {
      calls.push([path, config.params.page]);
      return {
        data: {
          success: true,
          data: {
            items: [{ id: `${path}-${config.params.page}` }],
            pagination: { totalPages: 2 },
          },
        },
      };
    },
  };

  assert.equal((await fetchPayments(client)).length, 2);
  assert.equal((await fetchPaymentRecords(client)).length, 2);
  assert.deepEqual(calls, [
    ["/invoices", 1],
    ["/invoices", 2],
    ["/payments", 1],
    ["/payments", 2],
  ]);
});

test("task collection service fetches every API page", async () => {
  const calls = [];
  const client = {
    get: async (path, config) => {
      calls.push(config.params.page);
      return {
        data: {
          success: true,
          data: {
            items: [{ id: `task-${config.params.page}` }],
            pagination: { totalPages: 2 },
          },
        },
      };
    },
  };

  assert.deepEqual(await fetchTasks(client), [{ id: "task-1" }, { id: "task-2" }]);
  assert.deepEqual(calls, [1, 2]);
});

test("payment summaries never combine different currencies", () => {
  const totals = sumPaymentsByCurrency([
    { amount: 10, currency: "USD" },
    { amount: 12, currency: "EUR" },
    { amount: 5, currency: "USD" },
  ]);
  assert.deepEqual([...totals], [
    ["USD", 15],
    ["EUR", 12],
  ]);
});

test("currency formatting preserves fractional amounts using currency minor units", () => {
  assert.match(formatCurrency(81.25, "USD"), /81\.25/);
  assert.doesNotMatch(formatCurrency(81.25, "JPY"), /\./);
});

test("payment reminders never display an invalid due-date calculation", () => {
  const alerts = getPaymentReminderAlerts([
    { invoiceId: "no-due-date", paymentStatus: "Pending" },
    { invoiceId: "invalid-date", paymentStatus: "Pending", dueDate: "not-a-date" },
    { invoiceId: "overdue", paymentStatus: "Overdue" },
  ]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, "payment-overdue");
  assert.doesNotMatch(alerts[0].description, /NaN/);
});
