const CRM_FIELDS = new Set([
  "leadName",
  "email",
  "phone",
  "interestedCountry",
  "leadSource",
  "assignedAgent",
  "visaType",
  "status",
]);

const mapLead = (row = {}) => ({
  id: row.id ?? "",
  leadName: row.leadName ?? row.customer_name ?? "",
  email: row.email ?? "",
  phone: row.phone ?? "",
  interestedCountry: row.interestedCountry ?? row.destination_country ?? "",
  leadSource: row.leadSource ?? row.lead_source ?? "",
  status: row.status ?? "",
  assignedAgent: row.assignedAgent ?? row.agent_assigned ?? "",
  visaType: row.visaType ?? row.visa_type ?? "",
  createdAt: row.createdAt ?? row.created_at ?? null,
  updatedAt: row.updatedAt ?? row.updated_at ?? null,
});

const toError = (error, fallbackMessage) => {
  const status = error?.response?.status;
  const message = status === 503
    ? "Lead records are temporarily unavailable. Please try again later."
    : error?.response?.data?.message ?? error?.message ?? fallbackMessage;
  const apiError = new Error(message);
  apiError.status = status;
  return apiError;
};

const getCollection = (response) => {
  const payload = response?.data?.data ?? response?.data;
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.items)) {
    return payload.items;
  }
  throw new Error("The Leads API returned an invalid collection response.");
};

const getRecord = (response) => {
  const payload = response?.data?.data ?? response?.data;
  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    throw new Error("The Leads API returned an invalid record response.");
  }
  return mapLead(payload);
};

const validateLeadPayload = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Lead data must be an object.");
  }

  if ("consultationDate" in payload || "consultation_date" in payload) {
    throw new Error("Consultation scheduling is unsupported by the verified Leads schema.");
  }
  const unsupportedField = Object.keys(payload).find((field) => !CRM_FIELDS.has(field));
  if (unsupportedField) {
    throw new Error(`Unsupported Leads field: ${unsupportedField}.`);
  }
  if (String(payload.status ?? "").toLowerCase() === "converted") {
    throw new Error("A lead cannot be marked converted without a completed customer conversion.");
  }

  return payload;
};

const validateLeadId = (id) => {
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    throw new Error("Lead ID must be a positive integer.");
  }
  return numericId;
};

export const createLeadsApi = (client) => ({
  async fetchLeads(params) {
    try {
      const response = await client.get("/leads", { params });
      return getCollection(response).map(mapLead);
    } catch (error) {
      throw toError(error, "Unable to load leads.");
    }
  },

  async getLead(id) {
    try {
      const response = await client.get(`/leads/${validateLeadId(id)}`);
      return getRecord(response);
    } catch (error) {
      throw toError(error, "Unable to load the lead.");
    }
  },

  async createLead(payload) {
    const body = validateLeadPayload(payload);
    try {
      const response = await client.post("/leads", body);
      return getRecord(response);
    } catch (error) {
      throw toError(error, "Unable to save lead.");
    }
  },

  async updateLead(id, payload) {
    const numericId = validateLeadId(id);
    const body = validateLeadPayload(payload);
    try {
      const response = await client.put(`/leads/${numericId}`, body);
      return getRecord(response);
    } catch (error) {
      throw toError(error, "Unable to update lead.");
    }
  },

  async deleteLead(id) {
    try {
      const response = await client.delete(`/leads/${validateLeadId(id)}`);
      return response?.data?.data ?? response?.data ?? null;
    } catch (error) {
      throw toError(error, "Unable to delete lead.");
    }
  },
});
