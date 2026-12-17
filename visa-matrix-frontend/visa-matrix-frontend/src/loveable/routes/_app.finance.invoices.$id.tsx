import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import {
  Download,
  Printer,
  Mail,
  Calendar,
  CircleDollarSign,
  User,
  FileText,
  BadgeCheck,
} from "lucide-react";
import apiClient from "../../services/apiClient";
import { asApiRecord } from "@/lib/api-record";

type InvoiceScalar = string | number | null;
type InvoiceRecord = Record<string, InvoiceScalar>;

function normalizeInvoice(value: unknown): InvoiceRecord | null {
  const record = asApiRecord(value);
  if (!record) return null;
  const scalarEntries = Object.entries(record).filter(
    (entry): entry is [string, InvoiceScalar] =>
      entry[1] === null || typeof entry[1] === "string" || typeof entry[1] === "number",
  );
  return Object.fromEntries(scalarEntries);
}

export const Route = createFileRoute("/_app/finance/invoices/$id")({
  component: InvoiceDetailRoute,
});

function InvoiceDetailRoute() {
  const { id } = Route.useParams();

  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadInvoice = async () => {
      try {
        const response = await apiClient.get(`/invoices/${id}`);

        const responseRecord = asApiRecord(response);
        const responseData = asApiRecord(responseRecord?.data);
        const nextInvoice = normalizeInvoice(responseData?.data ?? responseRecord?.data);
        if (active) setInvoice(nextInvoice);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load invoice.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadInvoice();
    return () => {
      active = false;
    };
  }, [id]);

  const amountValue = invoice
    ? Number(invoice.amount ?? invoice.total_amount ?? invoice.subtotal)
    : Number.NaN;
  const amountCurrency = invoice && typeof invoice.currency === "string"
    ? invoice.currency
    : "";
  const formattedAmount = Number.isFinite(amountValue)
    ? amountCurrency
      ? (() => {
          try {
            return new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: amountCurrency,
            }).format(amountValue);
          } catch (formatError) {
            if (!(formatError instanceof RangeError)) throw formatError;
            return `${amountValue.toLocaleString()} ${amountCurrency}`;
          }
        })()
      : `${amountValue.toLocaleString()} (currency not recorded)`
    : "Amount not recorded";

  if (loading) {
  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-7xl animate-pulse space-y-6">

        <div className="h-48 rounded-2xl bg-gray-200" />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          <div className="h-32 rounded-2xl bg-gray-200" />
          <div className="h-32 rounded-2xl bg-gray-200" />
          <div className="h-32 rounded-2xl bg-gray-200" />
          <div className="h-32 rounded-2xl bg-gray-200" />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="xl:col-span-2 h-96 rounded-2xl bg-gray-200" />
          <div className="h-96 rounded-2xl bg-gray-200" />
        </div>

      </div>
    </div>
  );
}

  if (!invoice && error) {
    return (
      <div role="alert" className="min-h-screen bg-slate-50 flex items-center justify-center p-8">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 text-center max-w-md">
          <h2 className="text-2xl font-bold text-gray-900">Invoice could not be loaded</h2>
          <p className="mt-3 text-gray-500">{error}</p>
        </div>
      </div>
    );
  }

  if (!invoice) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-8">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 text-center max-w-md">

        <FileText
          size={56}
          className="mx-auto text-gray-300 mb-5"
        />

        <h2 className="text-2xl font-bold text-gray-900">
          Invoice Not Found
        </h2>

        <p className="mt-3 text-gray-500">
          The invoice you're looking for doesn't exist or may have been deleted.
        </p>

      </div>
    </div>
  );
}

  return (
    <div className="min-h-screen bg-slate-50 px-8 py-8 text-gray-900">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Hero Header */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
            <div className="space-y-4">
              
                <nav className="flex items-center gap-2 text-sm text-gray-500">

  <span>Finance</span>

  <span>/</span>

  <span>Invoices</span>

  <span>/</span>

  <span className="font-medium text-gray-900">
    {invoice.invoice_number ||
      invoice.invoice_code ||
      "Invoice"}
  </span>

</nav>
                <h1 className="mt-2 text-4xl font-bold tracking-tight leading-tight sm:text-5xl">
  {invoice.invoice_number ||
    invoice.invoice_code ||
    "Invoice"}
</h1>

              <div className="flex flex-wrap gap-4 text-sm text-gray-500">
                <div className="flex items-center gap-2">
                  <User size={16} className="text-gray-400" />
                  <span className="font-medium text-gray-900">
                    {invoice.customer_name || invoice.customer_initials || "-"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-gray-400" />
                  <span>
                    Created {invoice.created_at ? new Date(invoice.created_at).toLocaleDateString() : "-"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 xl:items-end">
              <div className="text-left xl:text-right">
                <p className="text-sm font-medium text-gray-500">Invoice Total</p>
                <div className="mt-2 flex items-center gap-3 xl:justify-end">
                  <CircleDollarSign className="text-blue-600" size={28} />
                  <div className="text-4xl font-semibold tracking-tight sm:text-5xl">
                    {formattedAmount}
                  </div>
                </div>
              </div>

              <span
                className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-sm font-semibold ${
                  invoice.status === "paid"
                    ? "bg-green-100 text-green-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {invoice.status || "Unpaid"}
              </span>

              <div className="flex flex-wrap justify-end gap-3">
                <button
  disabled
  title="PDF generation is not available from the invoice API."
  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700"
>
  <Download size={16} />
  Download PDF
</button>
                <button
  onClick={() => window.print()}
  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-900 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-gray-50 hover:border-gray-300"
>
  <Printer size={16} />
  Print
</button>
                <button
  disabled
  title="Email delivery is not available from the invoice API."
  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-900 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-gray-50 hover:border-gray-300"
>
  <Mail size={16} />
  Send Email
</button>
              </div>
            </div>
          </div>
        </section>

        {/* Summary KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Invoice Total</p>
                <div className="mt-3 text-3xl font-semibold tracking-tight">{formattedAmount}</div>
              </div>
              <div className="rounded-2xl bg-blue-50 p-3 text-blue-600">
                <CircleDollarSign size={20} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Invoice Status</p>
                <div className="mt-3">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${
                      invoice.status === "paid"
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {invoice.status || "Unpaid"}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl bg-gray-50 p-3 text-gray-500">
                <BadgeCheck size={20} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Due Date</p>
                <div className="mt-3 text-lg font-semibold text-gray-900">
                  {invoice.due_date || "-"}
                </div>
              </div>
              <div className="rounded-2xl bg-gray-50 p-3 text-gray-500">
                <Calendar size={20} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Invoice Number</p>
                <div className="mt-3 text-lg font-semibold text-gray-900">
                  {invoice.invoice_number || invoice.invoice_code || invoice.quotation_number || "-"}
                </div>
              </div>
              <div className="rounded-2xl bg-gray-50 p-3 text-gray-500">
                <FileText size={20} />
              </div>
            </div>
          </div>
        </section>

        {/* Main Content */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            {/* Customer Information */}
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-5">
                <h2 className="text-6xl font-bold tracking-tight text-gray-900">Customer Information</h2>
              </div>
              <div className="grid gap-5 p-6 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Customer Name</p>
                  <p className="mt-2 text-base font-semibold text-gray-900">{invoice.customer_name || invoice.customer_initials || invoice.customer || "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Email</p>
                  <p className="mt-2 text-base text-gray-900">{invoice.customer_email || "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Phone</p>
                  <p className="mt-2 text-base text-gray-900">{invoice.customer_phone || "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Country</p>
                  <p className="mt-2 text-base text-gray-900">{invoice.country || "-"}</p>
                </div>
              </div>
            </div>

            {/* Invoice Details */}
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-5">
                <h2 className="text-lg font-semibold text-gray-900">Invoice Details</h2>
              </div>
              <div className="grid gap-5 p-6 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Invoice Number</p>
                  <p className="mt-2 text-base font-bold text-gray-900">{invoice.invoice_number || invoice.invoice_code || invoice.quotation_number || "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Issue Date</p>
                  <p className="mt-2 text-base font-bold text-gray-900">{invoice.created_at ? new Date(invoice.created_at).toLocaleDateString() : "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Due Date</p>
                  <p className="mt-2 text-base font-bold text-gray-900">{invoice.due_date || "-"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Status</p>
                  <div className="mt-2">
                    <span
                      className={`inline-flex items-center rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm ${
                        invoice.status === "paid"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {invoice.status || "Unpaid"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-5">
                <h2 className="text-lg font-semibold text-gray-900">Notes</h2>
              </div>
              <div className="p-6 text-sm leading-7 text-gray-700">
                {invoice.notes || "No notes available"}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            {/* Payment Summary */}
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-5">
                <h2 className="text-lg font-semibold text-gray-900">Payment Summary</h2>
              </div>
              <div className="space-y-4 p-6">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm uppercase tracking-[0.2em] text-gray-500">Amount</span>
                  <span className="text-base font-semibold text-gray-900">{formattedAmount}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm uppercase tracking-[0.2em] text-gray-500">Status</span>
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${
                      invoice.status === "paid"
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {invoice.status || "Unpaid"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm uppercase tracking-[0.2em] text-gray-500">Due Date</span>
                  <span className="text-base font-semibold text-gray-900">{invoice.due_date || "-"}</span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-5">
                <h2 className="text-lg font-semibold text-gray-900">Quick Actions</h2>
              </div>
              <div className="space-y-3 p-6">
                <button disabled title="PDF generation is not available from the invoice API." className="flex w-full items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-gray-800">
                  <Download size={16} />
                  Download PDF
                </button>
                <button
                  onClick={() => window.print()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-900 shadow-sm transition hover:bg-gray-50"
                >
                  <Printer size={16} />
                  Print Invoice
                </button>
                <button disabled title="Email delivery is not available from the invoice API." className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-900 shadow-sm transition hover:bg-gray-50">
                  <Mail size={16} />
                  Send Email
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
