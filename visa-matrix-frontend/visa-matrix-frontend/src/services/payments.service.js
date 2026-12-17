import apiClient, { API_ENDPOINTS, extractResponseData } from "./apiClient.js";

const normalizeStatus = (value) => {
  const normalized = String(value ?? "unknown").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

const normalizePayment = (payment = {}) => ({
  ...payment,

  invoiceId: payment.id ?? "",

  invoiceNo:
    payment.invoice_no ??
    payment.invoice_number ??
    payment.quotation_number ??
    payment.invoice_code ??
    payment.id ??
    "",

  customer:
    payment.customer ??
    payment.customer_name ??
    payment.customer_initials ??
    "",

  application:
    payment.application ??
    payment.application_id ??
    "",

  paymentStatus: normalizeStatus(
    payment.paymentStatus ?? payment.payment_status ?? payment.status,
  ),

  paymentMethod:
    payment.paymentMethod ??
    payment.payment_method ??
    "",

  invoiceDate:
    payment.invoiceDate ??
    payment.invoice_date ??
    payment.created_at ??
    "",

  issued:
    payment.invoiceDate ??
    payment.invoice_date ??
    payment.created_at ??
    "",

  due:
    payment.dueDate ??
    payment.due_date ??
    "",

  dueDate:
    payment.dueDate ??
    payment.due_date ??
    "",

  paidOn:
    payment.paidOn ??
    payment.paid_on ??
    null,

  amount:
    payment.amount ??
    payment.total_amount ??
    payment.subtotal ??
    0,
  currency: payment.currency ?? payment.currency_code ?? "",

  status: normalizeStatus(payment.status ?? payment.payment_status),
});

export function sumPaymentsByCurrency(payments = []) {
  return payments.reduce((totals, payment) => {
    const currency = String(payment.currency || "UNKNOWN").trim().toUpperCase();
    totals.set(currency, (totals.get(currency) || 0) + Number(payment.amount || 0));
    return totals;
  }, new Map());
}

const fetchAllPages = async (client, path, label) => {
  const limit = 100;
  const readPage = async (page) => {
    const response = await client.get(path, {
      params: { page, limit },
    });
    const result = extractResponseData(response);
    if (!Array.isArray(result?.items)) {
      throw new Error(`The ${label} API returned an invalid collection response.`);
    }
    return result;
  };

  const firstPage = await readPage(1);
  const totalPages = firstPage.pagination?.totalPages;
  if (
    totalPages === undefined &&
    firstPage.items.length === limit
  ) {
    throw new Error(`The ${label} API omitted pagination metadata.`);
  }
  if (
    totalPages !== undefined &&
    (!Number.isInteger(totalPages) || totalPages < 1)
  ) {
    throw new Error(`The ${label} API returned invalid pagination metadata.`);
  }

  const items = [...firstPage.items];
  for (let page = 2; page <= (totalPages ?? 1); page += 1) {
    const result = await readPage(page);
    items.push(...result.items);
  }
  return items;
};

export async function fetchPayments(client = apiClient) {
  return (await fetchAllPages(client, API_ENDPOINTS.invoices, "Invoices"))
    .map(normalizePayment);
}

export async function fetchPaymentRecords(client = apiClient) {
  return fetchAllPages(client, "/payments", "Payments");
}

export async function updatePaymentStatus(
  invoiceId,
  status,
  client = apiClient,
) {
  if (["paid", "partially_paid"].includes(String(status).toLowerCase())) {
    throw new Error("Record a payment to update an invoice's paid status.");
  }
  const response = await client.put(
    API_ENDPOINTS.invoiceById(invoiceId),
    { status },
  );
  const payment = extractResponseData(response);
  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    throw new Error("The Invoices API returned an invalid update response.");
  }
  return normalizePayment(payment);
}

export async function createInvoice(data, client = apiClient) {
  const response = await client.post(
    API_ENDPOINTS.invoices,
    data,
  );

  return extractResponseData(response);
}

export async function createPayment(data, client = apiClient) {
  const response = await client.post("/payments", data);
  const payment = extractResponseData(response);
  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    throw new Error("The Payments API returned an invalid creation response.");
  }
  return payment;
}