import test from "node:test";
import assert from "node:assert/strict";
import {
  invoiceCreateBodySchema,
  invoiceUpdateBodySchema,
} from "../src/modules/invoices/invoice.routes.js";
import { paymentCreateBodySchema } from "../src/modules/payments/payment.routes.js";
import { legacyPaymentCreateBodySchema } from "../src/routes/payment.routes.js";
import {
  quotationCreateBodySchema,
  quotationUpdateBodySchema,
} from "../src/modules/Quotation/quotation.routes.js";
import { applicationBodySchema } from "../src/modules/applications/application.routes.js";

test("invoice creation preserves the current frontend request and rejects mass assignment", () => {
  assert.equal(
    invoiceCreateBodySchema.safeParse({
      customer_name: "Synthetic Customer",
      amount: 125,
      status: "unpaid",
      notes: "Invoice note",
      customer_id: "11111111-1111-4111-8111-111111111111",
    }).success,
    true,
  );
  assert.equal(
    invoiceCreateBodySchema.safeParse({
      amount: 125,
      organization_id: "foreign-organization",
    }).success,
    false,
  );
  assert.equal(invoiceCreateBodySchema.safeParse({ amount: -1 }).success, false);
  assert.equal(invoiceCreateBodySchema.safeParse({ amount: "Infinity" }).success, false);
  assert.equal(invoiceCreateBodySchema.safeParse({ amount: 0 }).success, false);
  assert.equal(invoiceCreateBodySchema.safeParse({ amount: 125.001 }).success, false);
  assert.equal(
    invoiceCreateBodySchema.safeParse({ amount: 125, status: "paid" }).success,
    false,
  );
  assert.equal(
    invoiceCreateBodySchema.safeParse({
      amount: 125,
      application_id: "22222222-2222-4222-8222-222222222222",
    }).success,
    true,
  );
});

test("invoice updates accept only evidenced invoice fields", () => {
  assert.equal(
    invoiceUpdateBodySchema.safeParse({
      status: "paid",
      total_amount: 125,
      paid_at: "2026-03-23T12:00:00.000Z",
    }).success,
    true,
  );
  assert.equal(
    invoiceUpdateBodySchema.safeParse({
      status: "paid",
      organization_id: "foreign-organization",
    }).success,
    false,
  );
  assert.equal(invoiceUpdateBodySchema.safeParse({}).success, false);
});

test("payment creation rejects fields outside the current API and database contract", () => {
  const validPayment = {
    invoice_id: "11111111-1111-4111-8111-111111111111",
    amount: 125,
    currency: "USD",
    payment_status: "pending",
    payment_method: "bank_transfer",
  };
  assert.equal(paymentCreateBodySchema.safeParse(validPayment).success, true);
  assert.equal(
    paymentCreateBodySchema.safeParse({ ...validPayment, amount: 125.001 }).success,
    false,
  );
  assert.equal(
    paymentCreateBodySchema.safeParse({
      ...validPayment,
      payment_status: "paid",
    }).success,
    false,
  );
  assert.equal(
    paymentCreateBodySchema.safeParse({
      ...validPayment,
      payment_status: "paid",
      provider_ref: "receipt-001",
    }).success,
    true,
  );
  assert.equal(
    paymentCreateBodySchema.safeParse({
      ...validPayment,
      organization_id: "foreign-organization",
    }).success,
    false,
  );
  assert.equal(
    paymentCreateBodySchema.safeParse({
      ...validPayment,
      is_admin: true,
    }).success,
    false,
  );
  assert.equal(
    paymentCreateBodySchema.safeParse({
      ...validPayment,
      application_id: "22222222-2222-4222-8222-222222222222",
    }).success,
    false,
  );
  assert.equal(paymentCreateBodySchema.safeParse({ amount: 125, currency: "USD" }).success, false);
  assert.equal(
    legacyPaymentCreateBodySchema.safeParse({
      invoiceId: "11111111-1111-4111-8111-111111111111",
      payment_method: "bank_transfer",
    }).success,
    true,
  );
  assert.equal(
    legacyPaymentCreateBodySchema.safeParse({
      invoiceId: "11111111-1111-4111-8111-111111111111",
      payment_method: "bank_transfer",
      organization_id: "foreign-organization",
    }).success,
    false,
  );
});

test("quotation writes reject client ownership and unknown fields", () => {
  const validQuotation = {
    application_id: "11111111-1111-4111-8111-111111111111",
    customer_id: "22222222-2222-4222-8222-222222222222",
    total_amount: 125,
  };
  assert.equal(quotationCreateBodySchema.safeParse(validQuotation).success, true);
  assert.equal(
    quotationCreateBodySchema.safeParse({
      ...validQuotation,
      organization_id: "foreign-organization",
    }).success,
    false,
  );
  assert.equal(
    quotationUpdateBodySchema.safeParse({ customer_id: null }).success,
    true,
  );
});

test("application writes accept evidenced fields and reject client tenant/owner fields", () => {
  const validApplication = {
    customer_id: "11111111-1111-4111-8111-111111111111",
    country_id: "22222222-2222-4222-8222-222222222222",
    visa_type_id: "33333333-3333-4333-8333-333333333333",
    travel_date: "2026-05-01",
    status: "draft",
  };
  assert.equal(applicationBodySchema.safeParse(validApplication).success, true);
  assert.equal(
    applicationBodySchema.safeParse({
      ...validApplication,
      organization_id: "foreign-organization",
    }).success,
    false,
  );
  assert.equal(
    applicationBodySchema.safeParse({
      ...validApplication,
      assigned_to: "unverified-profile",
    }).success,
    false,
  );
});
