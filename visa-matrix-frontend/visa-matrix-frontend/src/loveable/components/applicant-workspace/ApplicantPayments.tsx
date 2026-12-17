import * as React from "react";
import { Download, Eye, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/common/StatusBadge";
import {
  fetchPaymentRecords,
  fetchPayments,
  sumPaymentsByCurrency,
} from "@erp/services/payments.service";
import { loadDashboardSections } from "@erp/services/dashboard.service";
import {
  asApiRecords,
  getErrorMessage,
  readApiString,
  readApiValue,
  type ApiRecord,
} from "@/lib/api-record";

interface ApplicantPaymentsProps {
  applicant: ApiRecord;
  applicationId: string;
}

const firstValue = (source: ApiRecord, keys: string[]) => readApiValue(source, keys) ?? null;

const numberValue = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const money = (value: number | null, currency?: string) => {
  if (value === null) return "-";
  if (!currency) return `${value.toLocaleString()} (currency not recorded)`;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(value);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return `${value.toLocaleString()} ${currency}`;
  }
};

const getReceiptUrl = (payment: ApiRecord) =>
  readApiString(payment, ["receiptUrl", "receipt_url", "receiptPdf", "receipt_pdf"]);

export function ApplicantPayments({ applicant, applicationId }: ApplicantPaymentsProps) {
  const [payments, setPayments] = React.useState<ApiRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let mounted = true;
    loadDashboardSections({
      invoices: fetchPayments,
      payments: fetchPaymentRecords,
    })
      .then(({ data, errors }) => {
        if (!mounted) return;
        const applicationKeys = new Set(
          [applicationId, ...["id", "applicationCode", "application_number"].map((key) => readApiString(applicant, [key]))]
            .filter(Boolean)
            .map(String),
        );
        const relatedInvoiceIds = new Set(
          asApiRecords(data.invoices)
            .filter((invoice) =>
              applicationKeys.has(String(readApiValue(invoice, ["application_id", "application", "applicationId"]) ?? "")),
            )
            .map((invoice) => String(readApiValue(invoice, ["id", "invoiceId"]) ?? ""))
            .filter(Boolean),
        );
        const paymentRows = asApiRecords(data.payments);
        setPayments(
          paymentRows.filter((payment) =>
            relatedInvoiceIds.has(String(readApiValue(payment, ["invoice_id", "invoiceId"]) ?? "")) ||
            applicationKeys.has(String(readApiValue(payment, ["application_id", "application"]) ?? "")),
          ),
        );
        setError(Object.entries(errors)
          .map(([section, message]) => `${section}: ${message}`)
          .join(" "));
      })
      .catch((loadError: unknown) => {
        if (mounted) setError(getErrorMessage(loadError, "Unable to load payment records."));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [applicant, applicationId]);

  if (loading) return <p className="text-sm text-muted-foreground">Loading payments...</p>;
  if (payments.length === 0 && !error) return <p className="text-sm text-muted-foreground">No payment records found.</p>;

  const totalVisaFee = numberValue(firstValue(applicant, ["totalVisaFee", "total_visa_fee", "visaFee", "visa_fee"]));
  const serviceFee = numberValue(firstValue(applicant, ["serviceFee", "service_fee"]));
  const additionalCharges = numberValue(firstValue(applicant, ["additionalCharges", "additional_charges"]));
  const invoiceCurrency = String(firstValue(applicant, ["currency", "currency_code"]) ?? "").trim().toUpperCase();
  const totalAmount = numberValue(firstValue(applicant, ["totalAmount", "total_amount", "amount"]));
  const paidPayments = payments.filter((payment) =>
    String(readApiValue(payment, ["payment_status", "status", "paymentStatus"]) ?? "").toLowerCase() === "paid",
  );
  const amountPaidByCurrency = sumPaymentsByCurrency(paidPayments.map((payment) => ({
    amount: numberValue(readApiValue(payment, ["amount"])) ?? 0,
    currency: readApiString(payment, ["currency", "currency_code"]),
  })));
  const amountPaid = invoiceCurrency ? amountPaidByCurrency.get(invoiceCurrency) ?? 0 : null;
  const pendingBalance = invoiceCurrency && totalAmount !== null && amountPaid !== null
    ? Math.max(0, totalAmount - amountPaid)
    : null;
  const paymentStatus = firstValue(applicant, ["paymentStatus", "payment_status"]) ?? "Not available";
  const paidByCurrencyLabel = [...amountPaidByCurrency]
    .map(([currency, total]) => currency === "UNKNOWN"
      ? `${total.toLocaleString()} UNKNOWN`
      : `${currency} ${total.toLocaleString()}`)
    .join(" · ") || "-";

  return (
    <div className="space-y-6">
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {payments.length === 0
        ? <p className="text-sm text-muted-foreground">No payment records found.</p>
        : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total Visa Fee", money(totalVisaFee ?? (serviceFee === null && additionalCharges === null ? totalAmount : null), invoiceCurrency)],
          ["Service Fee", money(serviceFee, invoiceCurrency)],
          ["Additional Charges", money(additionalCharges, invoiceCurrency)],
          ["Total Amount", money(totalAmount, invoiceCurrency)],
          ["Amount Paid", paidByCurrencyLabel],
          ["Pending Balance", pendingBalance === null ? "Unavailable without invoice currency" : money(pendingBalance, invoiceCurrency)],
          ["Payment Status", <StatusBadge value={String(paymentStatus)} />],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
              <div className="mt-2 text-lg font-semibold">{value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Receipt className="size-4" />Payment History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-y bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  {['Date', 'Amount', 'Payment Method', 'Receipt Number', 'Status', ''].map((heading) => <th key={heading} className="whitespace-nowrap px-4 py-3 font-medium">{heading}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {payments.map((payment) => {
                  const receiptUrl = getReceiptUrl(payment);
                  const receiptNumber = readApiString(payment, ["receiptNumber", "receipt_number", "receiptId", "receipt_id", "invoiceNo"]) ?? "-";
                  const fileName = readApiString(payment, ["receiptFileName", "receipt_file_name"]) ?? receiptNumber;
                  const paymentId = readApiString(payment, ["invoiceId", "id"]) ?? receiptNumber;
                  const paymentStatus = readApiString(payment, ["status", "paymentStatus"]) ?? "Pending";
                  return (
                    <tr key={paymentId}>
                      <td className="whitespace-nowrap px-4 py-3">{readApiString(payment, ["paidOn", "paid_on", "invoiceDate", "invoice_date", "issued"]) ?? "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {money(
                          numberValue(readApiValue(payment, ["amount"])),
                          readApiString(payment, ["currency", "currency_code"])?.toUpperCase(),
                        )}
                      </td>
                      <td className="px-4 py-3">{readApiString(payment, ["paymentMethod", "payment_method"]) ?? "-"}</td>
                      <td className="px-4 py-3">{receiptNumber}</td>
                      <td className="px-4 py-3"><StatusBadge value={paymentStatus} /></td>
                      <td className="px-4 py-3"><div className="flex gap-2">{receiptUrl ? <><Button asChild size="sm" variant="outline"><a href={receiptUrl} target="_blank" rel="noreferrer"><Eye className="size-3.5" />View Receipt</a></Button><Button asChild size="sm" variant="outline"><a href={receiptUrl} download={fileName || true}><Download className="size-3.5" />Download</a></Button></> : null}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
