import {
  listInvoices,
  getInvoiceById,
  getInvoiceDetails,
  createInvoice,
  updateInvoice,
  deleteInvoice,
} from "./invoice.repository.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";
import {
  ForbiddenError,
  NotFoundError,
  RequestValidationError,
} from "../../core/errors.js";
import { getApplication } from "../applications/application.service.js";
import { getCustomer } from "../customers/customer.service.js";
import { getVisaFeeImport } from "../visaFees/visaFees.repository.js";
import { listInvoicePayments } from "../payments/payment.repository.js";

const INVOICE_FIELDS = [
  "application_id",
  "customer_id",
  "invoice_no",
  "subtotal",
  "tax_amount",
  "total_amount",
  "status",
  "due_date",
  "paid_at",
  "country",
  "visa_type",
  "govt_fee",
  "service_fee",
  "consultation_fee",
  "gst_percent",
  "gst_amount",
];

const pickInvoiceFields = (payload = {}) =>
  Object.fromEntries(
    INVOICE_FIELDS
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );

const assertInvoiceParentOwnership = async (invoice, authContext) => {
  assertTenantAccess(invoice, authContext, "invoice");
  let parentOrganizationId = null;
  let application = null;
  let customer = null;
  if (invoice.application_id) {
    application = await getApplication(invoice.application_id, authContext);
    parentOrganizationId = application.organization_id;
  }
  if (invoice.customer_id) {
    customer = await getCustomer(invoice.customer_id, authContext);
    if (parentOrganizationId && String(parentOrganizationId) !== String(customer.organization_id)) {
      throw new ForbiddenError("Invoice customer and application ownership do not match.");
    }
    parentOrganizationId = customer.organization_id;
  }
  if (
    application &&
    customer &&
    String(application.customer_id) !== String(customer.id)
  ) {
    throw new ForbiddenError("Invoice customer must match its application customer.");
  }
  if (parentOrganizationId && String(parentOrganizationId) !== String(invoice.organization_id)) {
    throw new ForbiddenError("Invoice organization does not match its parent record.");
  }
  return invoice;
};

export const getInvoices = async (query = {}, authContext = {}) => {
  const result = await listInvoices(query, getTenantOrganizationScope(authContext));
  const items = await Promise.all((result.items || []).map((invoice) =>
    assertInvoiceParentOwnership(invoice, authContext),
  ));
  return { ...result, items };
};

export const getInvoice = async (id, authContext = {}) => {
  const invoice = await getInvoiceDetails(
    id,
    getTenantOrganizationScope(authContext),
  );
  return assertInvoiceParentOwnership(invoice, authContext);
};

export const createInvoiceRecord = async (payload, authContext = {}) => {
  if (Object.hasOwn(payload || {}, "organization_id") || Object.hasOwn(payload || {}, "organizationId")) {
    throw new RequestValidationError("Organization ownership is assigned by the server.");
  }
  const invoicePayload = pickInvoiceFields(payload);
  if (["paid", "partially_paid"].includes(String(invoicePayload.status || "").toLowerCase())) {
    throw new RequestValidationError(
      "Invoice payment status is managed by recorded payments.",
    );
  }
  const organizationId = getTenantOrganizationScope(authContext);
  let application = null;
  let customer = null;
  if (invoicePayload.application_id) {
    application = await getApplication(invoicePayload.application_id, authContext);
    if (String(application.organization_id) !== String(organizationId)) {
      throw new ForbiddenError("Invoice application must belong to the user organization.");
    }
  }
  if (invoicePayload.customer_id) {
    customer = await getCustomer(invoicePayload.customer_id, authContext);
    if (String(customer.organization_id) !== String(organizationId)) {
      throw new ForbiddenError("Invoice customer belongs to another organization.");
    }
  }
  if (
    application &&
    customer &&
    String(application.customer_id) !== String(customer.id)
  ) {
    throw new ForbiddenError("Invoice customer must match its application customer.");
  }
  return createInvoice(applyTenantToPayload({
    ...invoicePayload,
    organization_id: organizationId,
  }, authContext));
};

export const updateInvoiceRecord = async (id, payload, authContext = {}) => {
  if (Object.hasOwn(payload || {}, "organization_id") || Object.hasOwn(payload || {}, "organizationId")) {
    throw new RequestValidationError("Organization ownership is assigned by the server.");
  }
  const invoicePayload = pickInvoiceFields(payload);
  if (
    ["paid", "partially_paid"].includes(String(invoicePayload.status || "").toLowerCase()) ||
    Object.hasOwn(invoicePayload, "paid_at")
  ) {
    throw new RequestValidationError(
      "Invoice payment status and paid_at are managed by recorded payments.",
    );
  }
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getInvoiceById(id, organizationId);
  await assertInvoiceParentOwnership(current, authContext);
  const paymentStateFields = ["subtotal", "tax_amount", "total_amount", "status"];
  if (paymentStateFields.some((field) => Object.hasOwn(invoicePayload, field))) {
    const recordedPayments = await listInvoicePayments(id, organizationId);
    if (recordedPayments.some((payment) => payment.payment_status === "paid")) {
      throw new RequestValidationError(
        "Invoice amounts and payment status cannot be edited after confirmed payments.",
      );
    }
  }
  const candidate = {
    ...current,
    ...invoicePayload,
    organization_id: current.organization_id,
  };
  await assertInvoiceParentOwnership(candidate, authContext);
  if (invoicePayload.application_id) {
    const application = await getApplication(invoicePayload.application_id, authContext);
    if (String(application.organization_id) !== String(current.organization_id)) {
      throw new ForbiddenError("Invoice application must belong to the invoice organization.");
    }
  }
  if (invoicePayload.customer_id) {
    const customer = await getCustomer(invoicePayload.customer_id, authContext);
    if (String(customer.organization_id) !== String(current.organization_id)) {
      throw new ForbiddenError("Invoice customer must belong to the invoice organization.");
    }
  }
  return updateInvoice(id, applyTenantToPayload({
    ...invoicePayload,
    organization_id: current.organization_id,
  }, authContext), organizationId, current.updated_at ?? null);
};

export const deleteInvoiceRecord = async (id, authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getInvoiceById(id, organizationId);
  await assertInvoiceParentOwnership(current, authContext);
  return deleteInvoice(id, organizationId);
};

export const generatePricedInvoiceRecord = async (
  { country, visaType },
  authContext = {},
) => {
  const fee = await getVisaFeeImport(
    getTenantOrganizationScope(authContext),
    country,
    visaType,
  );
  if (!fee) throw new NotFoundError("Pricing not found");

  const govtFee = Number(String(fee.govt_fee ?? 0).replace(/,/g, "").trim()) || 0;
  const serviceFee = Number(String(fee.service_fee ?? 0).replace(/,/g, "").trim()) || 0;
  const consultationFee = Number(fee.consultation_fee ?? 0) || 0;
  const gstPercent = Number(String(fee.gst_percentage ?? 0).replace(/%/g, "").trim()) || 0;
  const baseTotal = govtFee + serviceFee + consultationFee;
  const gstAmount = (baseTotal * gstPercent) / 100;
  const totalAmount = baseTotal + gstAmount;

  return createInvoiceRecord({
    country,
    visa_type: visaType,
    govt_fee: govtFee,
    service_fee: serviceFee,
    consultation_fee: consultationFee,
    gst_percent: gstPercent,
    gst_amount: gstAmount,
    subtotal: baseTotal,
    tax_amount: gstAmount,
    total_amount: totalAmount,
    status: "generated",
  }, authContext);
};
