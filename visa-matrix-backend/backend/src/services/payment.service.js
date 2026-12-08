import { createPaymentRecord } from "../modules/payments/payment.service.js";
import { getInvoiceById } from "../modules/invoices/invoice.repository.js";
import { getTenantOrganizationScope } from "../utils/tenantSecurity.js";

export const createPayment = async (
  { invoiceId, amount, payment_method, paymentMethod },
  authContext = {},
) => {
  const organizationId = getTenantOrganizationScope(authContext);
  const invoice = await getInvoiceById(invoiceId, organizationId);
  const payment = await createPaymentRecord({
    invoice_id: invoice.id,
    amount: amount ?? invoice.amount ?? invoice.total_amount,
    payment_method: payment_method ?? paymentMethod,
    payment_status: "paid",
  }, authContext);

  return { payment, invoice };
};

export default { createPayment };
