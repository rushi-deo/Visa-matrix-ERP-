import {
  listQuotations,
  getQuotationById,
  getQuotationItems,
  createQuotation,
  updateQuotation,
  deleteQuotation,
} from "./quotation.repository.js";
import { createInvoiceRecord } from "../invoices/invoice.service.js";
import { createInvoiceItems } from "../invoices/invoice.repository.js";
import { getApplication } from "../applications/application.service.js";
import { getCustomer } from "../customers/customer.service.js";
import { ForbiddenError, RequestValidationError } from "../../core/errors.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";

const QUOTATION_FIELDS = [
  "application_id",
  "customer_id",
  "country_name",
  "visa_type",
  "govt_fee",
  "service_fee",
  "consultation_fee",
  "subtotal",
  "gst_amount",
  "total_amount",
  "grand_total",
  "status",
];

const pickQuotationFields = (payload = {}) =>
  Object.fromEntries(
    QUOTATION_FIELDS
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );

const assertNoClientOwnership = (payload = {}) => {
  if (Object.hasOwn(payload, "organization_id") || Object.hasOwn(payload, "organizationId")) {
    throw new RequestValidationError("Organization ownership is assigned by the server.");
  }
};

const assertQuotationParentOwnership = async (quotation, authContext) => {
  assertTenantAccess(quotation, authContext, "quotation");
  let application = null;
  let customer = null;
  if (quotation.application_id) {
    application = await getApplication(quotation.application_id, authContext);
    if (String(application.organization_id) !== String(quotation.organization_id)) {
      throw new ForbiddenError("Quotation organization does not match its application.");
    }
  }
  if (quotation.customer_id) {
    customer = await getCustomer(quotation.customer_id, authContext);
    if (String(customer.organization_id) !== String(quotation.organization_id)) {
      throw new ForbiddenError("Quotation organization does not match its customer.");
    }
  }
  if (
    application &&
    customer &&
    String(application.customer_id) !== String(customer.id)
  ) {
    throw new ForbiddenError("Quotation customer must match its application customer.");
  }
  return quotation;
};

export const getQuotations = async (query = {}, authContext = {}) => {
  const result = await listQuotations(query, getTenantOrganizationScope(authContext));
  const items = await Promise.all((result.items || []).map((quotation) =>
    assertQuotationParentOwnership(quotation, authContext),
  ));
  return { ...result, items };
};

export const getQuotation = async (id, authContext = {}) => {
  const quotation = await getQuotationById(id, getTenantOrganizationScope(authContext));
  return assertQuotationParentOwnership(quotation, authContext);
};

export const createQuotationRecord = async (payload = {}, authContext = {}) => {
  assertNoClientOwnership(payload);
  const organizationId = getTenantOrganizationScope(authContext);
  const quotationPayload = pickQuotationFields(payload);
  let application = null;
  let customer = null;
  if (quotationPayload.application_id) {
    application = await getApplication(quotationPayload.application_id, authContext);
  }
  if (quotationPayload.customer_id) {
    customer = await getCustomer(quotationPayload.customer_id, authContext);
  }
  if (
    application && customer &&
    String(application.customer_id) !== String(customer.id)
  ) {
    throw new ForbiddenError("Quotation customer must match its application customer.");
  }
  return createQuotation(applyTenantToPayload({
    ...quotationPayload,
    organization_id: organizationId,
  }, authContext));
};

export const updateQuotationRecord = async (id, payload = {}, authContext = {}) => {
  assertNoClientOwnership(payload);
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getQuotationById(id, organizationId);
  await assertQuotationParentOwnership(current, authContext);
  const candidate = {
    ...current,
    ...pickQuotationFields(payload),
    organization_id: current.organization_id,
  };
  await assertQuotationParentOwnership(candidate, authContext);
  return updateQuotation(id, applyTenantToPayload({
    ...pickQuotationFields(payload),
    organization_id: current.organization_id,
  }, authContext), organizationId);
};

export const deleteQuotationRecord = async (id, authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getQuotationById(id, organizationId);
  await assertQuotationParentOwnership(current, authContext);
  return deleteQuotation(id, organizationId);
};

export const generateInvoiceFromQuotation = async (quotationId, authContext = {}) => {
  const quotation = await getQuotation(quotationId, authContext);
  const quotationItems = await getQuotationItems(quotation.id);

  const invoice = await createInvoiceRecord({
    application_id: quotation.application_id ?? null,
    customer_id: quotation.customer_id ?? null,
    subtotal: quotation.subtotal,
    tax_amount: quotation.gst_amount,
    total_amount: quotation.grand_total,
    status: "unpaid",
  }, authContext);

  const invoiceItems = quotationItems.map((item) => ({
    invoice_id: invoice.id,
    service_id: item.service_id,
    label: item.description,
    quantity: item.quantity,
    unit_price: item.unit_price,
    gst_percentage: item.gst_percentage,
    amount: item.line_total,
  }));

  if (invoiceItems.length) await createInvoiceItems(invoiceItems);
  return invoice;
};
