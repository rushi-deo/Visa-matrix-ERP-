import { emitSystemNotification } from "../notifications/notification.service.js";
import {
  createPayment,
  getPaymentById,
  listPayments,
} from "./payment.repository.js";
import { getInvoiceById } from "../invoices/invoice.repository.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";
import { ForbiddenError, RequestValidationError } from "../../core/errors.js";

const assertPaymentInvoiceOwnership = async (payment, authContext) => {
  assertTenantAccess(payment, authContext, "payment");
  if (!payment.invoice_id) {
    throw new ForbiddenError("Payment invoice ownership is required.");
  }
  const invoice = await getInvoiceById(
    payment.invoice_id,
    getTenantOrganizationScope(authContext),
  );
  assertTenantAccess(invoice, authContext, "invoice");
  if (String(invoice.organization_id) !== String(payment.organization_id)) {
    throw new ForbiddenError("Payment organization does not match its invoice.");
  }
  return { payment, invoice };
};

export const getPayments = async (query = {}, authContext = {}) => {
  const result = await listPayments(query, getTenantOrganizationScope(authContext));
  await Promise.all((result.items || []).map((payment) =>
    assertPaymentInvoiceOwnership(payment, authContext),
  ));
  return result;
};

export const getPayment = async (id, authContext = {}) => {
  const payment = await getPaymentById(id, getTenantOrganizationScope(authContext));
  await assertPaymentInvoiceOwnership(payment, authContext);
  return payment;
};

export const createPaymentRecord = async (payload = {}, authContext = {}) => {
  if (Object.hasOwn(payload, "organization_id") || Object.hasOwn(payload, "organizationId")) {
    throw new RequestValidationError("Organization ownership is assigned by the server.");
  }
  if (!payload.invoice_id) {
    throw new RequestValidationError("invoice_id is required.");
  }

  const organizationId = getTenantOrganizationScope(authContext);
  const invoice = await getInvoiceById(payload.invoice_id, organizationId);
  assertTenantAccess(invoice, authContext, "invoice");
  const paymentFields = [
    "invoice_id",
    "amount",
    "currency",
    "payment_status",
    "payment_method",
  ];
  const paymentPayload = Object.fromEntries(
    paymentFields
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );
  const amount = Number(paymentPayload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new RequestValidationError("Payment amount must be greater than zero.");
  }
  paymentPayload.amount = amount;
  const nextPayload = paymentPayload.payment_status
    ? paymentPayload
    : { ...paymentPayload, payment_status: "pending" };
  const payment = await createPayment(applyTenantToPayload({
    ...nextPayload,
    invoice_id: invoice.id,
  }, authContext));

  const applicationId = invoice.application_id || null;
  await emitSystemNotification({
    userId: authContext.userId || null,
    applicationId,
    type: "payment_created",
    title: "Payment recorded",
    message: `Payment ${payment.id} has been recorded.`,
    channel: "in_app",
    metadata: {
      amount: payment.amount || paymentPayload.amount,
      currency: payment.currency || paymentPayload.currency,
      invoiceId: invoice.id,
    },
  }).catch(() => null);

  if ((payment.payment_status || payment.status) === "paid") {
    await emitSystemNotification({
      userId: authContext.userId || null,
      applicationId,
      type: "payment_confirmed",
      title: "Payment confirmed",
      message: `Payment ${payment.id} was confirmed successfully.`,
      channel: "email",
      metadata: {
        paymentId: payment.id,
        invoiceId: invoice.id,
      },
    }).catch(() => null);
  }

  return payment;
};
