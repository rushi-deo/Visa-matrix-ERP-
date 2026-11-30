import { LeadAccessUnavailableError } from "./lead.access.js";

const unavailable = () => {
  throw new LeadAccessUnavailableError();
};

export const listLeads = () => unavailable();
export const getLeadById = () => unavailable();
export const createLead = () => unavailable();
export const updateLead = () => unavailable();
export const deleteLead = () => unavailable();
