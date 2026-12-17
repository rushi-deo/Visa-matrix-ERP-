import { normalizeVisaType } from "../utils/visaType.js";
import apiClient, { extractResponseData } from "./apiClient.js";

export const normalizeApplication = (application = {}) => ({
  ...application,
  id: application.id ?? application.application_id ?? "",
  applicationCode:
    application.applicationCode ??
    application.application_number ??
    application.application_code ??
    "",
  leadSource: application.leadSource ?? application.lead_source ?? "",
  customerName: application.customerName ?? application.customer_name ?? "",
  destinationCountry:
    application.destinationCountry ?? application.destination_country ?? "",
  visaType: normalizeVisaType(application.visaType ?? application.visa_type) ?? "",
  status: application.status ?? application.application_status ?? "",
  stage: application.stage ?? "",
  assignedEmployee:
    application.assignedEmployee ??
    application.assigned_employee ??
    application.assigned_to ??
    "",
  assignedAgent:
    application.assignedAgent ??
    application.assigned_agent ??
    application.assigned_to ??
    application.agent_assigned ??
    "",
  agentAssigned:
    application.agentAssigned ??
    application.assignedAgent ??
    application.assigned_to ??
    application.agent_assigned ??
    "",
  passportNumber: application.passportNumber ?? application.passport_number ?? "",
  travelDate: application.travelDate ?? application.travel_date ?? "",
  createdAt: application.createdAt ?? application.created_at ?? "",
  updatedAt: application.updatedAt ?? application.updated_at ?? "",
  paymentStatus: application.paymentStatus ?? application.payment_status ?? "",
  submissionDate:
    application.submissionDate ??
    application.submission_date ??
    "",
});

const compactPayload = (payload = {}) =>
  Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );

export const toApplicationApiPayload = (application = {}) =>
  compactPayload({
    customer_id: application.customerId ?? application.customer_id,
    country_id: application.countryId ?? application.country_id,
    visa_type_id: application.visaTypeId ?? application.visa_type_id,
    assigned_to: application.assignedEmployeeId ?? application.assigned_to,
    travel_date: application.travelDate ?? application.travel_date,
    status: application.status ? String(application.status).toLowerCase() : undefined,
    application_status: application.applicationStatus ?? application.application_status,
    notes: application.notes,
  });

const unwrapApplicationsPayload = (payload) => {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.data)) {
    return payload.data;
  }

  throw new Error("The Applications API returned an invalid collection response.");
};

const unwrapCollectionResponse = (response, label) => {
  const payload = extractResponseData(response);
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  throw new Error(`The ${label} API returned an invalid collection response.`);
};

export function generateApplicationCode(count) {
  const now = new Date();
  const monthLetters = "ABCDEFGHIJKL";
  const monthLetter = monthLetters[now.getMonth()];
  const year = now.getFullYear().toString().slice(-2);

  return `VM${count}${monthLetter}${year}`;
}

export async function fetchApplications(client = apiClient) {
  const response = await client.get("/applications");
  const payload = extractResponseData(response);
  const applications = unwrapApplicationsPayload(payload?.items ?? payload);

  return applications.map(normalizeApplication);
}

export async function fetchApplicationById(applicationId, client = apiClient) {
  const response = await client.get(`/applications/${applicationId}`);
  const payload = extractResponseData(response);

  return normalizeApplication(payload ?? {});
}

export async function fetchApplicationFormOptions(client = apiClient) {
  const [countriesResponse, customersResponse, employeesResponse] = await Promise.all([
    client.get("/countries"),
    client.get("/customers", { params: { page: 1, limit: 100 } }),
    client.get("/employees", { params: { page: 1, limit: 100 } }),
  ]);
  return {
    countries: unwrapCollectionResponse(countriesResponse, "Countries"),
    customers: unwrapCollectionResponse(customersResponse, "Customers"),
    employees: unwrapCollectionResponse(employeesResponse, "Employees"),
  };
}

export async function fetchVisaTypes(countryId, client = apiClient) {
  if (!countryId) {
    throw new Error("Select a country before loading visa types.");
  }
  const response = await client.get("/visa-types", {
    params: { country_id: countryId },
  });
  return unwrapCollectionResponse(response, "Visa types");
}

export async function fetchQuotationTemplate() {
  const response = await apiClient.get("/quotations/quotation-template");

  return extractResponseData(response) ?? {};
}

export async function sendQuotation(payload) {
  const response = await apiClient.post("/send-quotation", payload);

  return extractResponseData(response) ?? response?.data ?? {};
}

export async function createApplication(payload, client = apiClient) {
  const response = await client.post(
    "/applications",
    toApplicationApiPayload(payload),
  );
  return normalizeApplication(extractResponseData(response) ?? {});
}

export async function updateApplication(applicationId, payload, client = apiClient) {
  const response = await client.put(
    `/applications/${applicationId}`,
    toApplicationApiPayload(payload),
  );
  return normalizeApplication(extractResponseData(response) ?? {});
}
