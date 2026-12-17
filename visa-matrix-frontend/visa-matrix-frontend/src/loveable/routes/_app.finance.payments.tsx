import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ModulePage } from "@/components/common/ModulePage";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Column } from "@/components/common/DataTable";
import {
  createPayment,
  fetchPaymentRecords,
  fetchPayments,
} from "@erp/services/payments.service";
import { loadDashboardSections } from "@erp/services/dashboard.service";

type Payment = {
  id: string;
  invoice_id: string;
  amount: number;
  currency?: string;
  created_at: string;
  payment_status: string;
  payment_method: string;
};

type Invoice = {
  invoiceId: string;
  invoiceNo: string;
  amount: number;
  paymentStatus: string;
  currency?: string;
};

type PaymentForm = {
  invoice_id: string;
  amount: string;
  currency: string;
  payment_method: string;
  payment_status: "pending" | "paid" | "failed";
  provider_ref: string;
};

export const Route = createFileRoute("/_app/finance/payments")({
  component: Page,
});

function Page() {
  const navigate = useNavigate();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<PaymentForm>({
    invoice_id: "",
    amount: "",
    currency: "",
    payment_method: "bank_transfer",
    payment_status: "paid",
    provider_ref: "",
  });

  useEffect(() => {
    let mounted = true;
    loadDashboardSections({
      payments: fetchPaymentRecords,
      invoices: fetchPayments,
    })
      .then(({ data, errors: sectionErrors }) => {
        if (!mounted) return;
        if (data.payments !== undefined) setPayments(data.payments as Payment[]);
        if (data.invoices !== undefined) setInvoices(data.invoices as Invoice[]);
        setErrors(sectionErrors);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const openPaymentForm = () => {
    setFormError("");
    setForm({
      invoice_id: "",
      amount: "",
      currency: "",
      payment_method: "bank_transfer",
      payment_status: "paid",
      provider_ref: "",
    });
    setFormOpen(true);
  };

  const handleInvoiceChange = (invoiceId: string) => {
    const invoice = invoices.find((item) => item.invoiceId === invoiceId);
    if (!invoice) {
      setForm((current) => ({ ...current, invoice_id: invoiceId, amount: "" }));
      return;
    }

    const priorPaidPayments = payments.filter(
      (payment) => payment.invoice_id === invoiceId && payment.payment_status.toLowerCase() === "paid",
    );
    const priorPaidAmount = priorPaidPayments.reduce(
      (total, payment) => total + Number(payment.amount || 0),
      0,
    );
    const priorCurrency = priorPaidPayments[0]?.currency ?? "";
    const balance = Math.max(Number(invoice.amount || 0) - priorPaidAmount, 0);
    setForm((current) => ({
      ...current,
      invoice_id: invoiceId,
      amount: balance ? balance.toFixed(2) : "",
      currency: priorCurrency || invoice.currency || "",
    }));
  };

  const handleSubmit = async () => {
    setSaving(true);
    setFormError("");
    try {
      await createPayment({
        ...form,
        amount: Number(form.amount),
        provider_ref: form.provider_ref.trim() || undefined,
      });
      const { data, errors: refreshErrors } = await loadDashboardSections({
        payments: fetchPaymentRecords,
        invoices: fetchPayments,
      });
      if (data.payments !== undefined) setPayments(data.payments as Payment[]);
      if (data.invoices !== undefined) setInvoices(data.invoices as Invoice[]);
      setErrors(refreshErrors);
      setFormOpen(false);
    } catch (submitError: unknown) {
      setFormError(submitError instanceof Error ? submitError.message : "Unable to record payment.");
    } finally {
      setSaving(false);
    }
  };

  const cols: Column<Payment>[] = [
    { key: "id", header: "Payment" },
    { key: "invoice_id", header: "Invoice" },
    {
      key: "amount",
      header: "Amount",
      render: (r) => r.currency
        ? `${r.currency} ${Number(r.amount).toLocaleString()}`
        : `${Number(r.amount).toLocaleString()} (currency not recorded)`,
    },
    { key: "payment_method", header: "Method" },
    { key: "created_at", header: "Date" },
    { key: "payment_status", header: "Status", render: (r) => <StatusBadge value={r.payment_status} /> },
  ];

  return (
    <>
      <ModulePage
        title="Payments"
        description="Invoice-linked payment records."
        data={payments}
        columns={cols}
        searchKeys={["invoice_id", "payment_method"]}
        primaryAction="Record Payment"
        onPrimaryAction={openPaymentForm}
        error={errors.payments}
        isLoading={loading}
        emptyMessage="No payment records are available."
        onRowClick={(row) =>
          navigate({
            to: "/finance/payments/$id",
            params: { id: row.id },
          })
        }
      />
      {errors.invoices ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Invoice options are unavailable: {errors.invoices}
        </p>
      ) : null}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Record Payment</DialogTitle></DialogHeader>
          <div className="space-y-4">
          <label className="grid gap-2 text-sm">
            <span>Invoice</span>
            <select
              value={form.invoice_id}
              onChange={(event) => handleInvoiceChange(event.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              disabled={Boolean(errors.invoices)}
            >
              <option value="">Select an invoice</option>
              {invoices.map((invoice) => (
                <option key={invoice.invoiceId} value={invoice.invoiceId}>
                  {invoice.invoiceNo} · {invoice.paymentStatus}
                </option>
              ))}
            </select>
          </label>
          <Input
            type="number"
            min="0.01"
            step="0.01"
            placeholder="Amount"
            value={form.amount}
            onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
          />
          <Input
            minLength={3}
            maxLength={10}
            placeholder="Currency code (for example USD)"
            value={form.currency}
            onChange={(event) => setForm((current) => ({ ...current, currency: event.target.value.toUpperCase() }))}
          />
          <Input
            placeholder="Payment method"
            value={form.payment_method}
            onChange={(event) => setForm((current) => ({ ...current, payment_method: event.target.value }))}
          />
          <label className="grid gap-2 text-sm">
            <span>Payment status</span>
            <select
              value={form.payment_status}
              onChange={(event) => setForm((current) => ({
                ...current,
                payment_status: event.target.value as PaymentForm["payment_status"],
              }))}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <Input
            placeholder={form.payment_status === "paid" ? "Payment reference / receipt (required)" : "Payment reference / receipt (optional)"}
            required={form.payment_status === "paid"}
            value={form.provider_ref}
            onChange={(event) => setForm((current) => ({ ...current, provider_ref: event.target.value }))}
          />
          <p className="text-sm text-muted-foreground">
            The invoice has no currency field; each recorded payment must use the same currency as previous paid payments.
          </p>
          {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
          <Button
            className="w-full"
            onClick={handleSubmit}
            disabled={
              saving ||
              !form.invoice_id ||
              Number(form.amount) <= 0 ||
              form.currency.trim().length < 3 ||
              (form.payment_status === "paid" && !form.provider_ref.trim())
            }
          >
            {saving ? "Recording..." : "Save Payment"}
          </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
