import {
  AuthenticationError,
  ForbiddenError,
  RequestValidationError,
} from "../../core/errors.js";
import { isSuperAdminRole } from "../../config/rbac.js";
import { getTenantOrganizationScope } from "../../utils/tenantSecurity.js";
import { assertLeadAccessAvailable } from "./lead.access.js";
import {
  createLead,
  findLeadDuplicates,
  getLeadAssignment,
  getLeadById,
  listLeads,
  updateLead,
} from "./lead.repository.js";

export const LEAD_STATUSES = Object.freeze([
  "New",
  "Qualified",
  "Proposal Sent",
  "Consultation Scheduled",
  "Follow-up",
  "Converted",
  "Lost",
]);

const NEXT_LEAD_STATUS = Object.freeze({
  New: "Qualified",
  Qualified: "Proposal Sent",
  "Proposal Sent": "Consultation Scheduled",
  "Consultation Scheduled": "Follow-up",
  "Follow-up": "Converted",
});

const requireLeadContext = (authContext = {}, permission) => {
  if (typeof authContext.userId !== "string" || !authContext.userId.trim()) {
    throw new AuthenticationError();
  }
  if (
    !isSuperAdminRole(authContext.role || authContext.roleCode) &&
    (!Array.isArray(authContext.permissions) ||
      !authContext.permissions.includes(permission))
  ) {
    throw new ForbiddenError(`The ${permission} permission is required.`);
  }
  const organizationId = getTenantOrganizationScope(authContext);
  assertLeadAccessAvailable();
  return {
    userId: authContext.userId,
    organizationId,
  };
};

const canonicalLeadStatus = (status) =>
  LEAD_STATUSES.find((candidate) => candidate.toLowerCase() === String(status || "").trim().toLowerCase()) || null;

export const assertLeadStatusTransition = (fromStatus, toStatus) => {
  const from = canonicalLeadStatus(fromStatus);
  const to = canonicalLeadStatus(toStatus);
  if (!from || !to) {
    throw new RequestValidationError("Lead status is not part of the approved workflow.");
  }
  if (from === to) return { from, to, changed: false };
  if (from === "Lost" || from === "Converted") {
    throw new RequestValidationError(`${from} leads are terminal and cannot change status.`);
  }
  if (to === "Lost") return { from, to, changed: true };
  if (NEXT_LEAD_STATUS[from] !== to) {
    throw new RequestValidationError(`Invalid lead status transition from ${from} to ${to}.`);
  }
  if (to === "Converted") {
    throw new RequestValidationError("Convert a lead through the transactional conversion action.");
  }
  return { from, to, changed: true };
};

export const normalizeLeadEmailForDuplicate = (email) =>
  String(email || "").trim().toLowerCase();

export const normalizeLeadPhoneForDuplicate = (phone) => {
  const original = String(phone || "").trim();
  const digits = original.replace(/\D/g, "");
  if (!digits) return "";
  return original.startsWith("+") ? `+${digits}` : digits;
};

const detectDuplicateIds = (rows, { email, phone }, excludeId = null) => {
  const normalizedEmail = normalizeLeadEmailForDuplicate(email);
  const normalizedPhone = normalizeLeadPhoneForDuplicate(phone);
  return rows
    .filter((lead) => String(lead.id) !== String(excludeId || ""))
    .filter((lead) =>
      (normalizedEmail && normalizeLeadEmailForDuplicate(lead.email) === normalizedEmail) ||
      (normalizedPhone && normalizeLeadPhoneForDuplicate(lead.phone) === normalizedPhone),
    )
    .map((lead) => lead.id);
};

const attachDuplicateWarning = (lead, duplicateIds) => ({
  ...lead,
  duplicateWarning: duplicateIds.length > 0,
  potentialDuplicateIds: duplicateIds,
});

const ensureAssignment = async (assignedAgentId, organizationId) => {
  if (assignedAgentId == null) return null;
  const employee = await getLeadAssignment(assignedAgentId, organizationId);
  if (!employee) {
    throw new RequestValidationError("Assigned employee must belong to the same organization.");
  }
  return employee;
};

const toDatabasePayload = (payload) => {
  const fields = {
    leadName: "full_name",
    email: "email",
    phone: "phone",
    interestedCountry: "destination_country",
    leadSource: "source",
    visaType: "visa_type",
  };
  const result = Object.fromEntries(
    Object.entries(fields)
      .filter(([field]) => payload[field] !== undefined)
      .map(([field, column]) => [column, payload[field]]),
  );
  if (payload.assignedAgentId !== undefined) result.owner_id = payload.assignedAgentId;
  if (payload.status !== undefined) result.status = payload.status;
  return result;
};

export const getAllLeads = async (query = {}, authContext = {}) => {
  const { organizationId } = requireLeadContext(authContext, "leads:view");
  return listLeads(query, organizationId);
};

export const getLead = async (id, authContext = {}) => {
  const { organizationId } = requireLeadContext(authContext, "leads:view");
  return getLeadById(id, organizationId);
};

export const createLeadRecord = async (payload, authContext = {}) => {
  const { organizationId } = requireLeadContext(authContext, "crm:create");
  if (payload.assignedAgent && !payload.assignedAgentId) {
    throw new RequestValidationError("Use assignedAgentId to assign an employee.");
  }
  await ensureAssignment(payload.assignedAgentId, organizationId);

  const duplicates = await findLeadDuplicates(
    { email: payload.email, phone: payload.phone },
    organizationId,
  );
  const duplicateIds = detectDuplicateIds(duplicates, payload);
  const created = await createLead(
    {
      ...toDatabasePayload(payload),
      status: "New",
    },
    organizationId,
  );
  const lead = await getLeadById(created.id, organizationId);
  return attachDuplicateWarning(lead, duplicateIds);
};

export const updateLeadRecord = async (id, payload, authContext = {}) => {
  const { organizationId } = requireLeadContext(authContext, "crm:edit");
  const current = await getLeadById(id, organizationId);
  const updatePayload = { ...payload };

  if (payload.assignedAgent !== undefined && payload.assignedAgentId === undefined) {
    if (payload.assignedAgent !== current.assignedAgent) {
      throw new RequestValidationError("Use assignedAgentId to assign an employee.");
    }
    delete updatePayload.assignedAgent;
  }
  if (payload.assignedAgentId !== undefined) {
    await ensureAssignment(payload.assignedAgentId, organizationId);
  }

  if (payload.status !== undefined) {
    const transition = assertLeadStatusTransition(current.status, payload.status);
    if (!transition.changed) delete updatePayload.status;
    else updatePayload.status = transition.to;
  }

  const duplicateCandidate = {
    email: payload.email ?? current.email,
    phone: payload.phone ?? current.phone,
  };
  const duplicateRows = await findLeadDuplicates(
    { ...duplicateCandidate, excludeLeadId: id },
    organizationId,
  );
  const duplicateIds = detectDuplicateIds(duplicateRows, duplicateCandidate, id);
  const databasePayload = toDatabasePayload(updatePayload);
  const updated = Object.keys(databasePayload).length
    ? await updateLead(id, databasePayload, organizationId)
    : await getLeadById(id, organizationId);
  const lead = await getLeadById(updated.id, organizationId);
  return attachDuplicateWarning(lead, duplicateIds);
};

export const deleteLeadRecord = async (id, authContext = {}) => {
  requireLeadContext(authContext, "crm:edit");
  throw new ForbiddenError(
    "Lead deletion is disabled until a dedicated authorization permission is approved.",
  );
};

export const convertLeadRecord = async (id, authContext = {}) => {
  const { userId, organizationId } = requireLeadContext(authContext, "crm:edit");
  const current = await getLeadById(id, organizationId);
  const alreadyConverted = current.status === "Converted";
  if (alreadyConverted) {
    if (!current.customerId || !current.convertedAt || !current.convertedBy) {
      throw new ConflictError("Historical Converted lead has no verified conversion record.");
    }
  } else if (current.status !== "Follow-up") {
    throw new RequestValidationError("Only a Follow-up lead can be converted.");
  }

  const result = await convertLeadToCustomer(id, organizationId, userId);
  if (!result || String(result.organization_id) !== String(organizationId)) {
    throw new ForbiddenError("Lead conversion did not return a verified organization-owned result.");
  }
  if (!result.customer_id || !result.converted_at || !result.converted_by || !result.history_id) {
    throw new ConflictError("Lead conversion did not return its required customer and history record.");
  }
  if (!alreadyConverted && String(result.converted_by) !== String(userId)) {
    throw new ForbiddenError("Lead conversion actor does not match the authenticated user.");
  }

  return {
    lead: {
      ...current,
      status: "Converted",
      customerId: result.customer_id,
      convertedAt: result.converted_at,
      convertedBy: result.converted_by,
    },
    customerId: result.customer_id,
    convertedAt: result.converted_at,
    convertedBy: result.converted_by,
    historyId: result.history_id,
    idempotent: alreadyConverted || Boolean(result.idempotent),
  };
};
