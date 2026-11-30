import { LeadAccessUnavailableError } from "./lead.access.js";

const unavailable = () => {
  throw new LeadAccessUnavailableError();
};

export const getAllLeads = async () => unavailable();
export const getLead = async () => unavailable();
export const createLeadRecord = async () => unavailable();
export const updateLeadRecord = async () => unavailable();
export const deleteLeadRecord = async () => unavailable();
