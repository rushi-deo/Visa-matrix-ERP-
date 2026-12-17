import apiClient, { extractResponseData } from "./apiClient.js";

const toArray = (value) => {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
};

const normalizeCustomer = (customer = {}) => ({
  ...customer,
  id: customer.id ?? customer.customer_id ?? "",
  name: customer.name ?? customer.full_name ?? customer.customer_name ?? customer.customerName ?? "",
  passportNumber: customer.passportNumber ?? customer.passport_number ?? "",
  contact: customer.contact ?? customer.phone ?? "",
  email: customer.email ?? "",
  visaHistory: toArray(customer.visaHistory ?? customer.visa_history),
  documentsUploaded: toArray(customer.documentsUploaded ?? customer.documents_uploaded),
  assignedAgent: customer.assignedAgent ?? customer.assigned_agent ?? "",
  activeApplications:
    customer.activeApplications ?? customer.active_applications ?? 0,
});

export async function fetchCustomers() {
  const response = await apiClient.get("/customers");
  const payload = extractResponseData(response);
  const customers = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload)
      ? payload
      : null;
  if (!customers) {
    throw new Error("The Customers API returned an invalid collection response.");
  }

  return customers.map(normalizeCustomer);
}
