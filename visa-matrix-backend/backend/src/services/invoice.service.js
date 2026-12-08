import { RequestValidationError } from "../core/errors.js";
import { getQuotationById } from "../modules/Quotation/quotation.repository.js";
import { createInvoiceRecord } from "../modules/invoices/invoice.service.js";
import { getTenantOrganizationScope } from "../utils/tenantSecurity.js";

const normalizeTextValue = (value) => String(value ?? "").trim();

export const createInvoice = async (quotationId, authContext = {}) => {
  if (!normalizeTextValue(quotationId)) {
    throw new RequestValidationError("quotationId is required.");
  }

  const quotation = await getQuotationById(
    quotationId,
    getTenantOrganizationScope(authContext),
  );
  const amount = Number(quotation.total_amount ?? 0) || 0;

  return createInvoiceRecord({
    application_id: quotation.application_id ?? null,
    customer_id: quotation.customer_id ?? null,
    subtotal: amount,
    tax_amount: 0,
    total_amount: amount,
    country: quotation.country_name ?? null,
    visa_type: quotation.visa_type ?? null,
    status: "pending",
  }, authContext);
};

export default { createInvoice };
