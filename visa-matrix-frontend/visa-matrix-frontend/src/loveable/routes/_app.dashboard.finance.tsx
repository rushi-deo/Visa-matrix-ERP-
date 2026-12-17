import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { Card, CardContent } from "@/components/ui/card";
import { RevenueChart } from "@/components/dashboard/RevenueChart";
import { StatusPie } from "@/components/dashboard/StatusPie";
import { AlertCircle, Receipt, TrendingUp, Wallet } from "lucide-react";
import { fetchPaymentRecords, fetchPayments, sumPaymentsByCurrency } from "@erp/services/payments.service";
import { loadDashboardSections } from "@erp/services/dashboard.service";

type Invoice = {
  amount: number;
  paymentStatus?: string;
  status?: string;
};

type Payment = {
  amount: number;
  currency?: string;
  payment_status?: string;
  created_at?: string;
};

export const Route = createFileRoute("/_app/dashboard/finance")({ component: Page });

function Page() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    loadDashboardSections({
      invoices: fetchPayments,
      payments: fetchPaymentRecords,
    })
      .then(({ data, errors: sectionErrors }) => {
        if (!active) return;
        if (data.invoices !== undefined) setInvoices(data.invoices as Invoice[]);
        if (data.payments !== undefined) setPayments(data.payments as Payment[]);
        setErrors(sectionErrors);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const paidPayments = payments.filter(
    (payment) => String(payment.payment_status).toLowerCase() === "paid",
  );
  const paidThisMonth = paidPayments.filter(
    (payment) => String(payment.created_at).slice(0, 7) === currentMonth,
  );
  const revenueByCurrency = sumPaymentsByCurrency(paidThisMonth);
  const revenueMtd = [...revenueByCurrency]
    .map(([currency, total]) => currency === "UNKNOWN"
      ? `${total.toLocaleString("en-IN")} UNKNOWN`
      : `${currency} ${total.toLocaleString("en-IN")}`)
    .join(" · ") || "No paid payments";
  const openInvoices = invoices.filter(
    (invoice) => !["paid", "cancelled", "void"].includes(
      String(invoice.paymentStatus ?? invoice.status ?? "").toLowerCase(),
    ),
  ).length;
  const overdueInvoices = invoices.filter(
    (invoice) => String(invoice.paymentStatus ?? invoice.status ?? "").toLowerCase() === "overdue",
  ).length;
  const paidCurrencies = new Set(paidPayments.map((payment) => String(payment.currency ?? "").trim().toUpperCase()).filter(Boolean));
  const hasMissingCurrency = paidPayments.some((payment) => !String(payment.currency ?? "").trim());
  const currency = paidCurrencies.size === 1 ? [...paidCurrencies][0] : "";
  const monthlyTotals = paidPayments.reduce<Record<string, number>>((summary, payment) => {
    if (
      !currency ||
      hasMissingCurrency ||
      String(payment.currency ?? "").trim().toUpperCase() !== currency ||
      !payment.created_at
    ) return summary;
    const month = String(payment.created_at).slice(0, 7);
    summary[month] = (summary[month] ?? 0) + Number(payment.amount || 0);
    return summary;
  }, {});
  const revenueData = Object.entries(monthlyTotals)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([month, revenue]) => ({
      month: new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      revenue,
    }));

  const invoiceStatusData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const invoice of invoices) {
      const status = String(invoice.paymentStatus ?? invoice.status ?? "Unknown");
      totals.set(status, (totals.get(status) ?? 0) + 1);
    }
    return [...totals].map(([name, value], index) => ({
      name,
      value,
      color: ["var(--success)", "var(--warning)", "var(--destructive)", "var(--info)"][index % 4],
    }));
  }, [invoices]);

  return (
    <>
      <PageHeader title="Finance Dashboard" description="Live invoice balances and payment collections by currency." />
      {Object.entries(errors).map(([section, message]) => (
        <p key={section} role="alert" className="mb-3 text-sm text-destructive">
          {section.charAt(0).toUpperCase() + section.slice(1)} data unavailable: {message}
        </p>
      ))}
      {loading ? <p role="status" className="mb-4 text-sm text-muted-foreground">Loading finance data...</p> : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Revenue MTD"
          value={loading || errors.payments ? "—" : revenueMtd}
          icon={Wallet}
          accent="success"
        />
        <StatCard
          label="Open Invoices"
          value={loading || errors.invoices ? "—" : openInvoices}
          icon={Receipt}
          accent="info"
        />
        <StatCard
          label="Overdue Invoices"
          value={loading || errors.invoices ? "—" : overdueInvoices}
          icon={AlertCircle}
          accent="destructive"
        />
        <StatCard
          label="Paid Payments MTD"
          value={loading || errors.payments ? "—" : paidThisMonth.length}
          icon={TrendingUp}
          accent="primary"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {loading ? (
          <Card className="lg:col-span-2"><CardContent className="pt-6 text-sm text-muted-foreground">Loading payment history...</CardContent></Card>
        ) : errors.payments ? (
          <Card className="lg:col-span-2"><CardContent className="pt-6 text-sm text-destructive">Payment history is unavailable.</CardContent></Card>
        ) : revenueData.length ? (
          <RevenueChart data={revenueData} currency={currency} />
        ) : (
          <Card className="lg:col-span-2">
            <CardContent className="pt-6 text-sm text-muted-foreground">
              {paidPayments.length
                ? currency && !hasMissingCurrency
                  ? "Revenue trend is unavailable because payment dates are missing."
                  : "Revenue trend is unavailable because payment currencies are mixed or missing."
                : "No paid payment history is available for the revenue chart."}
            </CardContent>
          </Card>
        )}
        {loading ? (
          <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading invoice status...</CardContent></Card>
        ) : errors.invoices ? (
          <Card><CardContent className="pt-6 text-sm text-destructive">Invoice status data is unavailable.</CardContent></Card>
        ) : invoiceStatusData.length ? (
          <StatusPie title="Invoice Status" data={invoiceStatusData} />
        ) : (
          <Card><CardContent className="pt-6 text-sm text-muted-foreground">No invoice status data is available.</CardContent></Card>
        )}
      </div>
    </>
  );
}
