import { normalizeVisaType } from "../utils/visaType";
import apiClient, { extractResponseData } from "./apiClient";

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
    new Date().toISOString().slice(0, 10),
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
    travel_date: application.travelDate ?? application.travel_date,
    status: application.status,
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

  return [];
};

export function generateApplicationCode(count) {
  const now = new Date();
  const monthLetters = "ABCDEFGHIJKL";
  const monthLetter = monthLetters[now.getMonth()];
  const year = now.getFullYear().toString().slice(-2);

  return `VM${count}${monthLetter}${year}`;
}

export async function fetchApplications() {
  const response = await apiClient.get("/applications");
  const payload = extractResponseData(response);
  const applications = unwrapApplicationsPayload(payload?.items ?? payload);

  return applications.map(normalizeApplication);
}

export async function fetchApplicationById(applicationId) {
  const response = await apiClient.get(`/applications/${applicationId}`);
  const payload = extractResponseData(response);

  return normalizeApplication(payload ?? {});
}

export async function fetchQuotationTemplate() {
  const response = await apiClient.get("/quotations/quotation-template");

  return extractResponseData(response) ?? {};
}

export async function sendQuotation(payload) {
  const response = await apiClient.post("/send-quotation", payload);

  return extractResponseData(response) ?? response?.data ?? {};
}

export async function createApplication(payload) {
  const response = await apiClient.post(
    "/applications",
    toApplicationApiPayload(payload),
  );
  return normalizeApplication(extractResponseData(response) ?? {});
}

export async function updateApplication(applicationId, payload) {
  const response = await apiClient.put(
    `/applications/${applicationId}`,
    toApplicationApiPayload(payload),
  );
  return normalizeApplication(extractResponseData(response) ?? {});
}
