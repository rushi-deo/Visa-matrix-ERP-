import React from "react";
import { useEffect, useMemo, useState } from "react";
import DataTable from "../components/DataTable";
import PageLayout from "../components/PageLayout";
import SectionCard from "../components/SectionCard";
import StatCard from "../components/StatCard";
import StatusPill from "../components/StatusPill";
import { useAuth } from "../context/AuthContext";
import { loadDashboardSections } from "../services/dashboard.service";
import { formatCurrency, getPaymentReminderAlerts } from "../services/erpService";

const initialData = { applications: [], payments: [], documents: [] };

export default function Dashboard() {
  const { currentUser } = useAuth();
  const [data, setData] = useState(initialData);
  const [sectionErrors, setSectionErrors] = useState({});
  const [loadedSections, setLoadedSections] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    loadDashboardSections()
      .then(({ data: loadedData, errors }) => {
        if (!active) return;
        setData((current) => ({ ...current, ...loadedData }));
        setSectionErrors(errors);
        setLoadedSections({
          applications: Object.hasOwn(loadedData, "applications"),
          invoices: Object.hasOwn(loadedData, "invoices"),
          documents: Object.hasOwn(loadedData, "documents"),
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const recentApplications = useMemo(
    () => [...data.applications].sort((a, b) =>
      String(b.createdAt ?? b.created_at ?? "").localeCompare(
        String(a.createdAt ?? a.created_at ?? ""),
      ),
    ),
    [data.applications],
  );
  const recentPayments = useMemo(
    () => [...data.payments].sort((a, b) =>
      String(b.invoiceDate ?? "").localeCompare(String(a.invoiceDate ?? "")),
    ),
    [data.payments],
  );
  const paymentAlerts = useMemo(
    () => getPaymentReminderAlerts(data.payments),
    [data.payments],
  );
  const openApplications = data.applications.filter(
    (application) => !["approved", "rejected", "withdrawn", "closed"].includes(
      String(application.status).toLowerCase(),
    ),
  ).length;
  const pendingInvoices = data.payments.filter(
    (invoice) => String(invoice.paymentStatus).toLowerCase() !== "paid",
  ).length;

  return (
    <PageLayout
      title="Home"
      description="Live organization-scoped application, invoice, and document activity."
      eyebrow="SaaS ERP Overview"
    >
      {loading ? <p role="status">Loading dashboard data...</p> : null}

      <SectionCard
        title="Workspace snapshot"
        description="Operational records are loaded from authenticated backend APIs."
      >
        <p className="text-sm text-gray-500">
          Signed in as {currentUser?.name} from {currentUser?.organization_name}.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <article className="rounded-lg border p-4">
            <span className="text-sm text-gray-500">Pending Invoices</span>
            {sectionErrors.invoices
              ? <p className="form-error" role="alert">{sectionErrors.invoices}</p>
              : loadedSections.invoices
                ? <strong className="mt-1 block text-2xl font-semibold">{pendingInvoices}</strong>
                : <p role="status">Loading invoices...</p>}
          </article>
          <article className="rounded-lg border p-4">
            <span className="text-sm text-gray-500">Uploaded Documents</span>
            {sectionErrors.documents
              ? <p className="form-error" role="alert">{sectionErrors.documents}</p>
              : loadedSections.documents
                ? <strong className="mt-1 block text-2xl font-semibold">{data.documents.length}</strong>
                : <p role="status">Loading documents...</p>}
          </article>
          <article className="rounded-lg border p-4">
            <span className="text-sm text-gray-500">Payment Reminders</span>
            {sectionErrors.invoices
              ? <p className="form-error" role="alert">{sectionErrors.invoices}</p>
              : loadedSections.invoices
                ? <strong className="mt-1 block text-2xl font-semibold">{paymentAlerts.length}</strong>
                : <p role="status">Loading invoices...</p>}
          </article>
        </div>
      </SectionCard>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        {loadedSections.applications ? (
          <>
            <StatCard title="Total Applications" value={data.applications.length} icon="TA" color="#2563EB" />
            <StatCard title="Open Applications" value={openApplications} icon="OA" color="#F59E0B" />
            <StatCard
              title="Approved Visas"
              value={data.applications.filter((application) => String(application.status).toLowerCase() === "approved").length}
              icon="AV"
              color="#22C55E"
            />
          </>
        ) : sectionErrors.applications ? (
          <p className="form-error" role="alert">Applications: {sectionErrors.applications}</p>
        ) : null}
        {loadedSections.invoices ? (
          <StatCard title="Invoices" value={data.payments.length} icon="IV" color="#0F172A" />
        ) : null}
        {loadedSections.documents ? (
          <StatCard title="Documents" value={data.documents.length} icon="DC" color="#F97316" />
        ) : null}
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SectionCard title="Recent Applications" description="Latest persisted application records.">
          {sectionErrors.applications
            ? <p className="form-error" role="alert">{sectionErrors.applications}</p>
            : null}
          <DataTable
            caption="Recent applications"
            columns={[
              { key: "id", label: "Application ID" },
              { key: "customerName", label: "Customer" },
              { key: "destinationCountry", label: "Destination" },
              { key: "visaType", label: "Visa Type" },
              { key: "status", label: "Status", render: (row) => <StatusPill label={row.status} /> },
            ]}
            emptyMessage={loading && !loadedSections.applications
              ? "Loading applications..."
              : sectionErrors.applications
                ? "Applications could not be loaded."
                : "No applications are available."}
            rows={recentApplications.slice(0, 5)}
          />
        </SectionCard>

        <SectionCard title="Payment Reminders" description="Reminders derived from live invoice due dates.">
          {sectionErrors.invoices
            ? <p className="form-error" role="alert">{sectionErrors.invoices}</p>
            : null}
          <div className="space-y-3">
            {paymentAlerts.map((alert) => (
              <article key={alert.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
                  {alert.title}
                </span>
                <p className="mt-1 text-sm text-slate-600">{alert.description}</p>
              </article>
            ))}
            {!loading && loadedSections.invoices && !sectionErrors.invoices && paymentAlerts.length === 0 ? (
              <p className="empty-state">No payment reminders are due.</p>
            ) : null}
          </div>
        </SectionCard>
      </section>

      <SectionCard title="Recent Invoices" description="Latest invoice records from the finance API.">
        {sectionErrors.invoices
          ? <p className="form-error" role="alert">{sectionErrors.invoices}</p>
          : null}
        <DataTable
          caption="Recent invoices"
          columns={[
            { key: "invoiceNo", label: "Invoice ID" },
            { key: "customer", label: "Customer" },
            { key: "application", label: "Application" },
            { key: "amount", label: "Amount", render: (row) => row.currency
              ? formatCurrency(row.amount, row.currency)
              : `${Number(row.amount || 0).toLocaleString("en-IN")} (currency not recorded)` },
            { key: "paymentStatus", label: "Status", render: (row) => <StatusPill label={row.paymentStatus} /> },
          ]}
          emptyMessage={loading && !loadedSections.invoices
            ? "Loading invoices..."
            : sectionErrors.invoices
              ? "Invoices could not be loaded."
              : "No invoices are available."}
          rowKey="invoiceId"
          rows={recentPayments.slice(0, 5)}
        />
      </SectionCard>
    </PageLayout>
  );
}
