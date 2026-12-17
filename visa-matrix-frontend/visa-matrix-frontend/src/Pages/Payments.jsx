import React from "react";
import { useEffect, useMemo, useState } from "react";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import StatusPill from "../components/StatusPill";
import TablePagination from "../components/TablePagination";
import DashboardLayout from "../layout/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import {
  createPayment,
  fetchPaymentRecords,
  fetchPayments,
  sumPaymentsByCurrency,
} from "../services/payments.service";
import {
  formatCurrency,
  formatDate,
  getPageCount,
  getPaymentReminderAlerts,
  paginateRows,
} from "../services/erpService";

const initialPaymentDraft = {
  amount: "",
  currency: "",
  paymentMethod: "",
  providerRef: "",
  status: "pending",
};

export default function Payments() {
  const { canAccess } = useAuth();
  const [invoices, setInvoices] = useState([]);
  const [paymentRecords, setPaymentRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paymentDraft, setPaymentDraft] = useState(initialPaymentDraft);
  const [savingPayment, setSavingPayment] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPayments(), fetchPaymentRecords()])
      .then(([nextInvoices, nextPayments]) => {
        if (active) {
          setInvoices(nextInvoices);
          setPaymentRecords(nextPayments);
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message ?? "Unable to load invoice and payment records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredInvoices = useMemo(() => invoices.filter((invoice) => {
    const matchesSearch = [
      invoice.invoiceNo,
      invoice.customer,
      invoice.application,
    ].join(" ").toLowerCase().includes(searchValue.toLowerCase());
    const matchesStatus = statusFilter === "All" ||
      String(invoice.paymentStatus).toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  }), [invoices, searchValue, statusFilter]);
  const pageSize = 5;
  const pageCount = getPageCount(filteredInvoices, pageSize);
  const visibleInvoices = paginateRows(filteredInvoices, page, pageSize);
  const paymentAlerts = getPaymentReminderAlerts(invoices);
  const paidPayments = paymentRecords.filter(
    (payment) => String(payment.payment_status).toLowerCase() === "paid",
  );
  const collectedByCurrency = sumPaymentsByCurrency(paidPayments);

  const openPaymentForm = (invoice) => {
    setSelectedInvoice(invoice);
    setPaymentDraft({
      ...initialPaymentDraft,
      amount: String(invoice.amount ?? ""),
      currency: invoice.currency ?? "",
    });
    setError("");
  };

  const handleRecordPayment = async (event) => {
    event.preventDefault();
    const amount = Number(paymentDraft.amount);
    const currency = paymentDraft.currency.trim().toUpperCase();
    const paymentMethod = paymentDraft.paymentMethod.trim();
    const providerRef = paymentDraft.providerRef.trim();
    if (!selectedInvoice || !Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }
    if (currency.length < 3 || !paymentMethod) {
      setError("Currency and payment method are required.");
      return;
    }
    if (paymentDraft.status === "paid" && !providerRef) {
      setError("A payment reference or receipt number is required to confirm payment.");
      return;
    }

    setSavingPayment(true);
    setError("");
    try {
      const payment = await createPayment({
        invoice_id: selectedInvoice.invoiceId,
        amount,
        currency,
        payment_status: paymentDraft.status,
        payment_method: paymentMethod,
        ...(providerRef ? { provider_ref: providerRef } : {}),
      });
      setPaymentRecords((current) => [payment, ...current]);
      setInvoices((current) => current.map((invoice) =>
        invoice.invoiceId === payment.invoice_id
          ? {
              ...invoice,
              paymentStatus: payment.invoice_status || invoice.paymentStatus,
              status: payment.invoice_status || invoice.status,
            }
          : invoice,
      ));
      setNotice(`Payment ${payment.id} recorded as ${payment.payment_status}.`);
      setSelectedInvoice(null);
    } catch (recordError) {
      setError(recordError.message ?? "Unable to record payment.");
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <DashboardLayout>
      <PageHeader
        title="Payments & Invoices"
        description="View invoices and record invoice-linked payments through authenticated finance APIs."
      />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading invoice and payment records...</p> : null}
      {notice ? (
        <article className="alert-card alert-card--info" role="status">
          <span className="alert-card__eyebrow">Payment activity</span>
          <strong>{notice}</strong>
        </article>
      ) : null}

      <section className="summary-grid">
        <StatCard
          title="Invoices"
          value={invoices.length}
          icon="IV"
          color="#2563EB"
        />
        {[...collectedByCurrency].map(([currency, total]) => (
          <StatCard
            key={currency}
            title={`Collected (${currency})`}
            value={currency === "UNKNOWN"
              ? `${Number(total).toLocaleString("en-IN")} UNKNOWN`
              : formatCurrency(total, currency)}
            icon="CR"
            color="#22C55E"
          />
        ))}
        <StatCard
          title="Overdue Invoices"
          value={invoices.filter((invoice) => String(invoice.paymentStatus).toLowerCase() === "overdue").length}
          icon="OD"
          color="#F97316"
        />
      </section>

      <section className="workflow-grid">
        <article className="panel">
          <div className="panel__header panel__header--stacked">
            <div>
              <h3>Invoice Table</h3>
              <p>Search and filter live invoice activity.</p>
            </div>
          </div>
          <div className="filter-row">
            <label className="search-toolbar">
              <span>Search invoices</span>
              <input
                onChange={(event) => {
                  setSearchValue(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by invoice, customer, or application"
                type="search"
                value={searchValue}
              />
            </label>
            <label className="filter-select">
              <span>Invoice Status</span>
              <select
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
                value={statusFilter}
              >
                <option value="All">All</option>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
                <option value="Overdue">Overdue</option>
              </select>
            </label>
          </div>
          <DataTable
            caption="Invoice management"
            columns={[
              { key: "invoiceNo", label: "Invoice ID" },
              { key: "customer", label: "Customer" },
              { key: "application", label: "Application" },
              { key: "amount", label: "Amount", render: (row) => row.currency
                ? formatCurrency(row.amount, row.currency)
                : `${Number(row.amount || 0).toLocaleString("en-IN")} (currency not recorded)` },
              { key: "paymentStatus", label: "Invoice Status", render: (row) => <StatusPill label={row.paymentStatus} /> },
              { key: "invoiceDate", label: "Invoice Date", render: (row) => row.invoiceDate ? formatDate(row.invoiceDate) : "" },
              {
                key: "actions",
                label: "Action",
                render: (row) => canAccess("payments", "create")
                  ? <button className="link-button" onClick={() => openPaymentForm(row)} type="button">Record Payment</button>
                  : <span className="empty-state">Payment permission required</span>,
              },
            ]}
            emptyMessage={loading ? "Loading invoices..." : error ? "Invoices could not be loaded." : "No invoices match the current filters."}
            rowKey="invoiceId"
            rows={visibleInvoices}
          />
          <TablePagination
            itemLabel="invoices"
            onNext={() => setPage((current) => Math.min(pageCount, current + 1))}
            onPrevious={() => setPage((current) => Math.max(1, current - 1))}
            page={page}
            pageCount={pageCount}
          />
        </article>

        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Payment Reminders</h3>
              <p>Reminders derived from live invoice due dates.</p>
            </div>
          </div>
          <div className="alert-stack">
            {paymentAlerts.map((alert) => (
              <article className={`alert-card alert-card--${alert.type}`} key={alert.id}>
                <span className="alert-card__eyebrow">{alert.title}</span>
                <strong>{alert.description}</strong>
              </article>
            ))}
            {!loading && !error && paymentAlerts.length === 0 ? (
              <p className="empty-state">No payment reminders are due.</p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3>Recorded Payments</h3>
            <p>Payment records linked to invoices by the backend.</p>
          </div>
        </div>
        <DataTable
          caption="Recorded invoice payments"
          columns={[
            { key: "id", label: "Payment ID" },
            { key: "invoice_id", label: "Invoice ID" },
            { key: "amount", label: "Amount", render: (row) => row.currency
              ? formatCurrency(row.amount, row.currency)
              : `${Number(row.amount || 0).toLocaleString("en-IN")} (currency not recorded)` },
            { key: "payment_method", label: "Method" },
            { key: "provider_ref", label: "Reference" },
            { key: "payment_status", label: "Status", render: (row) => <StatusPill label={row.payment_status} /> },
            { key: "created_at", label: "Recorded At" },
          ]}
          emptyMessage={loading ? "Loading payment records..." : "No payment records are available."}
          rowKey="id"
          rows={paymentRecords}
        />
      </section>

      <Modal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => {
          if (!savingPayment) setSelectedInvoice(null);
        }}
        title="Record Invoice Payment"
      >
        <form onSubmit={handleRecordPayment}>
          <div className="form-grid">
            <label className="field">
              <span>Invoice</span>
              <input readOnly value={selectedInvoice?.invoiceNo || selectedInvoice?.invoiceId || ""} />
            </label>
            <label className="field">
              <span>Amount</span>
              <input
                min="0.01"
                onChange={(event) => setPaymentDraft((current) => ({ ...current, amount: event.target.value }))}
                required
                step="0.01"
                type="number"
                value={paymentDraft.amount}
              />
            </label>
            <label className="field">
              <span>Currency</span>
              <input
                maxLength={10}
                minLength={3}
                onChange={(event) => setPaymentDraft((current) => ({ ...current, currency: event.target.value }))}
                required
                value={paymentDraft.currency}
              />
            </label>
            <label className="field">
              <span>Payment Method</span>
              <input
                onChange={(event) => setPaymentDraft((current) => ({ ...current, paymentMethod: event.target.value }))}
                required
                value={paymentDraft.paymentMethod}
              />
            </label>
            <label className="field">
              <span>Payment Reference / Receipt</span>
              <input
                maxLength={255}
                onChange={(event) => setPaymentDraft((current) => ({ ...current, providerRef: event.target.value }))}
                required={paymentDraft.status === "paid"}
                value={paymentDraft.providerRef}
              />
            </label>
            <label className="field">
              <span>Payment Status</span>
              <select
                onChange={(event) => setPaymentDraft((current) => ({ ...current, status: event.target.value }))}
                value={paymentDraft.status}
              >
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
              </select>
            </label>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="form-actions">
            <button className="primary-button" disabled={savingPayment} type="submit">
              {savingPayment ? "Recording..." : "Save Payment"}
            </button>
            <button
              className="secondary-button"
              disabled={savingPayment}
              onClick={() => setSelectedInvoice(null)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
