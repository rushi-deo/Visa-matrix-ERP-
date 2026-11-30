import apiClient from "./apiClient";
import { createLeadsApi } from "./leadsApi";

const leadsApi = createLeadsApi(apiClient);

export const fetchLeads = (params) => leadsApi.fetchLeads(params);
export const getLead = (id) => leadsApi.getLead(id);
export const createLead = (payload) => leadsApi.createLead(payload);
export const updateLead = (id, payload) => leadsApi.updateLead(id, payload);
export const deleteLead = (id) => leadsApi.deleteLead(id);
