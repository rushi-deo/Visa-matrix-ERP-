import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ModulePage } from "@/components/common/ModulePage";
import { StatusBadge } from "@/components/common/StatusBadge";
import type { Column } from "@/components/common/DataTable";
import { fetchPaymentRecords } from "@erp/services/payments.service";

type Transaction = {
  id: string;
  invoice_id: string;
  amount: number;
  currency: string;
  payment_status: string;
  payment_method: string;
};

export const Route = createFileRoute("/_app/finance/transactions")({
  component: Page,
});

function Page() {
  const [data, setData] = useState<Transaction[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchPaymentRecords()
      .then((rows) => {
        if (mounted) setData(rows as Transaction[]);
      })
      .catch((loadError: unknown) => {
        if (mounted) setError(loadError instanceof Error ? loadError.message : "Unable to load transactions.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const cols: Column<Transaction>[] = [
    { key: "invoice_id", header: "Invoice" },
    { key: "amount", header: "Amount", render: (r) => `${r.currency} ${r.amount.toLocaleString()}` },
    { key: "payment_method", header: "Method" },
    { key: "payment_status", header: "Status", render: (r) => <StatusBadge value={r.payment_status} /> },
  ];

  return (
    <ModulePage
      title="Transactions"
      description="Invoice-linked payment transaction records."
      data={data}
      columns={cols}
      searchKeys={["invoice_id", "payment_method"]}
      primaryAction="New Transaction"
      primaryActionDisabled
      isLoading={loading}
      error={error}
    />
  );
}
