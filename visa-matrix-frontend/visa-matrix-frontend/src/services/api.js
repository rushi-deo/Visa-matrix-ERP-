import apiClient, { extractResponseData } from "./apiClient";
import { fetchLeads } from "./leads.service";

export { API_BASE_URL, API_ENDPOINTS, default as apiClient } from "./apiClient";

export const apiRequest = async (endpoint, options = {}) => {
  try {
    const response = await apiClient.request({
      url: endpoint,
      method: options.method ?? "GET",
      data: options.body,
      params: options.params,
      headers: options.headers,
    });

    return {
      success: true,
      status: response.status,
      data: response.data,
    };
  } catch (error) {
    console.error("API Request Error:", error);

    return {
      success: false,
      status: error?.response?.status ?? 500,
      data: [],
      error: error?.response?.data?.error ?? error?.response?.data?.message ?? error.message,
    };
  }
};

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
  activeApplications: customer.activeApplications ?? customer.active_applications ?? 0,
});

export { fetchLeads };

export const fetchCustomers = async () => {
  const response = await apiClient.get("/customers");
  const payload = extractResponseData(response);
  const customers = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : null;
  if (!customers) {
    throw new Error("The Customers API returned an invalid collection response.");
  }
  return customers.map(normalizeCustomer);
};

export const fetchVisaCountries = async () => {
  const response = await apiClient.get("/countries");
  const countries = extractResponseData(response);

  if (Array.isArray(countries)) {
    return countries;
  }

  if (Array.isArray(countries?.items)) {
    return countries.items;
  }

  throw new Error("The Countries API returned an invalid collection response.");
};

export const fetchCountryQuestions = async (countryId) => {
  if (!countryId) {
    throw new Error("Select a country before loading questions.");
  }

  const response = await apiClient.get(`/countries/${countryId}/questions`);
  const payload = response?.data ?? {};
  const normalizedPayload = payload?.data ?? payload;
  if (!Array.isArray(normalizedPayload.questions)) {
    throw new Error("The Country Questions API returned an invalid response.");
  }
  return {
    country_id: normalizedPayload.country_id ?? countryId,
    questions: normalizedPayload.questions,
  };
};
