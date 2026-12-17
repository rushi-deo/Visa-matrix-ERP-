import { useEffect, useState } from "react";
import { createFileRoute, useNavigate,Outlet } from "@tanstack/react-router";
import {
  fetchPayments,
  createInvoice,
} from "../../services/payments.service";
import { fetchCustomers } from "../../services/customers.service";

import { ModulePage } from "@/components/common/ModulePage";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import type { Column } from "@/components/common/DataTable";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";

type InvoiceRow = {
  id: string;
  customer_id?: string;
  invoiceNo: string;
  customer: string;
  issued: string;
  due: string;
  amount: number;
  status: string;
};

export const Route = createFileRoute("/_app/finance/invoices")({ component: InvoicePage });

function InvoicePage() {
    const navigate = useNavigate();

    const [showInvoiceModal, setShowInvoiceModal] = useState(false);
    const [invoiceData, setInvoiceData] = useState<InvoiceRow[]>([]);
    const [customers, setCustomers] = useState<Array<{ id: string; name: string }>>([]);
    const [invoiceLoading, setInvoiceLoading] = useState(true);
    const [invoiceError, setInvoiceError] = useState("");
const [invoiceForm, setInvoiceForm] = useState({
  customerId: "",
  amount: "",
});
    useEffect(() => {
      let active = true;
      const loadInvoices = async () => {
        try {
          const [data, customerOptions] = await Promise.all([
            fetchPayments(),
            fetchCustomers(),
          ]);
          if (active) {
            setInvoiceData(data.map((invoice) => ({
              ...invoice,
              customer: invoice.customer || customerOptions.find((customer) => customer.id === invoice.customer_id)?.name || invoice.customer_id || "",
            })));
            setCustomers(customerOptions);
            setInvoiceError("");
          }
        } catch (error) {
          if (active) setInvoiceError(error instanceof Error ? error.message : "Failed to load invoices.");
        } finally {
          if (active) setInvoiceLoading(false);
        }
      };

      loadInvoices();
      return () => {
        active = false;
      };
    }, []);
    const handleCreateInvoice = async () => {
  try {
    setInvoiceError("");
    await createInvoice({
      customer_id: invoiceForm.customerId,
      amount: Number(invoiceForm.amount),
      status: "unpaid",
    });

    const [refreshedInvoices, customerOptions] = await Promise.all([
      fetchPayments(),
      fetchCustomers(),
    ]);
    setInvoiceData(refreshedInvoices.map((invoice) => ({
      ...invoice,
      customer: invoice.customer || customerOptions.find((customer) => customer.id === invoice.customer_id)?.name || invoice.customer_id || "",
    })));

    setShowInvoiceModal(false);

    setInvoiceForm({
      customerId: "",
      amount: "",
    });

    setInvoiceError("");
  } catch (error) {
    setInvoiceError(error instanceof Error ? error.message : "Failed to create invoice.");
  }
};

    const cols: Column<InvoiceRow>[] = [
      {
        key: "invoiceNo",
        header: "Invoice #",
        sortable: true,
      },
      {
        key: "customer",
        header: "Customer",
      },
      {
        key: "issued",
        header: "Issued",
      },
      {
        key: "due",
        header: "Due",
      },
      {
        key: "amount",
        header: "Amount",
        render: (r) => `${Number(r.amount || 0).toLocaleString()} (currency not recorded)`,
      },
      {
        key: "status",
        header: "Status",
        render: (r) => <StatusBadge value={r.status} />,
      },
    ];

   const currentPath = window.location.pathname;
const isDetailPage =
  currentPath !== "/finance/invoices" &&
  currentPath.startsWith("/finance/invoices/");

if (isDetailPage) {
  return <Outlet />;
}

return (
  <>
    <ModulePage
      title="Invoices"
      description="All client invoices and billing."
      data={invoiceData}
      columns={cols}
      searchKeys={["invoiceNo", "customer"]}
      isLoading={invoiceLoading}
      error={invoiceError}
      primaryAction="Create Invoice"
      onPrimaryAction={() => setShowInvoiceModal(true)}
      onRowClick={(row) =>
        navigate({
          to: "/finance/invoices/$id",
          params: { id: String(row.id) },
        })
      }
      rowAction={() => (
        <Button disabled size="icon" variant="ghost" title="Invoice download is not available from this API">
          <Download className="size-4" />
        </Button>
      )}
    />

    <Dialog
      open={showInvoiceModal}
      onOpenChange={setShowInvoiceModal}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Invoice</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <label className="grid gap-2 text-sm">
            <span>Customer</span>
            <select
              value={invoiceForm.customerId}
              onChange={(event) => setInvoiceForm({ ...invoiceForm, customerId: event.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select an existing customer</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select>
          </label>

          <Input
            type="number"
            min="0.01"
            step="0.01"
            placeholder="Amount"
            value={invoiceForm.amount}
            onChange={(e) =>
              setInvoiceForm({
                ...invoiceForm,
                amount: e.target.value,
              })
            }
          />

          <p className="text-sm text-muted-foreground">
            New invoices start unpaid. Record payments to update invoice payment status.
          </p>

          <Button
            className="w-full"
            onClick={handleCreateInvoice}
            disabled={!invoiceForm.customerId || !invoiceForm.amount || Number(invoiceForm.amount) <= 0}
          >
            Save Invoice
          </Button>
          {invoiceError ? <p role="alert" className="text-sm text-destructive">{invoiceError}</p> : null}
        </div>
      </DialogContent>
    </Dialog>
        </>
    );
}
