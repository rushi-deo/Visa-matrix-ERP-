import { emitSystemNotification } from "../notifications/notification.service.js";
import {
  createPayment,
  deletePayment,
  getPaymentById,
  getPaymentByProviderReference,
  listInvoicePayments,
  listPayments,
} from "./payment.repository.js";
import { getInvoiceById, reconcileInvoice } from "../invoices/invoice.repository.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  RequestValidationError,
} from "../../core/errors.js";
import { createRollbackTransaction } from "../../core/transaction.js";
import logger from "../../core/logger.js";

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
  if (["cancelled", "void"].includes(String(invoice.status || "").toLowerCase())) {
    throw new ConflictError("Cancelled invoices cannot accept payments.");
  }
  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new RequestValidationError("Payment amount must be greater than zero.");
  }
  const amountInCents = Math.round(amount * 100);
  if (Math.abs(amount * 100 - amountInCents) > 1e-7) {
    throw new RequestValidationError("Payment amounts may have at most two decimal places.");
  }
  const currency = String(payload.currency || "").trim().toUpperCase();
  if (currency.length < 3 || currency.length > 10) {
    throw new RequestValidationError("A valid payment currency is required.");
  }
  const providerRef = String(payload.provider_ref || "").trim();
  const paymentStatus = payload.payment_status || "pending";
  if (!["pending", "paid", "failed"].includes(paymentStatus)) {
    throw new RequestValidationError("Payment status is invalid.");
  }
  if (paymentStatus === "paid" && !providerRef) {
    throw new RequestValidationError(
      "A payment reference is required for a confirmed payment.",
    );
  }
  if (providerRef) {
    const existingReference = await getPaymentByProviderReference(providerRef, organizationId);
    if (existingReference) {
      throw new ConflictError("This payment reference has already been recorded.");
    }
  }

  const existingPayments = await listInvoicePayments(invoice.id, organizationId);
  const confirmedPayments = existingPayments.filter(
    (payment) => payment.payment_status === "paid",
  );
  if (
    confirmedPayments.some(
      (payment) => String(payment.currency || "").toUpperCase() !== currency,
    )
  ) {
    throw new RequestValidationError(
      "Payments for the same invoice must use one currency.",
    );
  }
  const totalAmount = Number(invoice.total_amount);
  const totalAmountInCents = Math.round(totalAmount * 100);
  if (
    !Number.isFinite(totalAmount) ||
    totalAmount <= 0 ||
    Math.abs(totalAmount * 100 - totalAmountInCents) > 1e-7
  ) {
    throw new RequestValidationError(
      "Invoice total must be positive and have at most two decimal places.",
    );
  }
  const paidAmountInCents = confirmedPayments.reduce(
    (total, payment) => total + Math.round(Number(payment.amount || 0) * 100),
    0,
  );
  if (
    String(invoice.status || "").toLowerCase() === "paid" ||
    paidAmountInCents >= totalAmountInCents
  ) {
    throw new ConflictError("This invoice is already fully paid.");
  }
  if (paymentStatus === "paid") {
    if (amountInCents > totalAmountInCents - paidAmountInCents) {
      throw new RequestValidationError("Payment amount exceeds the invoice balance.");
    }
  }

  const paymentFields = [
    "invoice_id",
    "payment_method",
    "provider_ref",
  ];
  const paymentPayload = Object.fromEntries(
    paymentFields
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );
  if (providerRef) paymentPayload.provider_ref = providerRef;
  const nextPayload = {
    ...paymentPayload,
    amount,
    currency,
    payment_status: paymentStatus,
  };
  const transaction = createRollbackTransaction();
  const payment = await createPayment(applyTenantToPayload({
    ...nextPayload,
    invoice_id: invoice.id,
  }, authContext));
  transaction.addRollback("delete_unreconciled_payment", () =>
    deletePayment(payment.id, organizationId),
  );

  let reconciledInvoice = invoice;
  if (paymentStatus === "paid") {
    const nextPaidAmountInCents = paidAmountInCents + amountInCents;
    try {
      reconciledInvoice = await reconcileInvoice(
        invoice.id,
        invoice.updated_at ?? null,
        {
          status: nextPaidAmountInCents === totalAmountInCents
            ? "paid"
            : "partially_paid",
          paid_at: nextPaidAmountInCents === totalAmountInCents
            ? new Date().toISOString()
            : null,
        },
        organizationId,
      );
    } catch (error) {
      const cleanupFailures = await transaction.rollback(error);
      if (cleanupFailures.length) {
        logger.error("Payment reconciliation cleanup was incomplete", {
          paymentId: payment.id,
          invoiceId: invoice.id,
          cleanupFailures,
        });
        throw new AppError(
          "Payment reconciliation failed and cleanup was incomplete. Contact an administrator.",
          500,
          {
            paymentId: payment.id,
            invoiceId: invoice.id,
            cleanupFailures,
          },
        );
      }
      throw error;
    }
  }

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

  return {
    ...payment,
    invoice_status: reconciledInvoice.status,
  };
};
