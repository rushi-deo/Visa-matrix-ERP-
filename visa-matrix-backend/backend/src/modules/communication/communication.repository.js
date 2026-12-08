import { createCrudRepository } from "../../core/baseRepository.js";
import supabase from "../../config/supabase.js";
import {
  ForbiddenError,
  fromSupabaseError,
  NotFoundError,
  RequestValidationError,
} from "../../core/errors.js";

const communicationCrudRepository = createCrudRepository({
  tableName: "messages",
});

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("A valid organization context is required.");
  }

  return organizationId;
};

const rejectOrganizationInput = (payload = {}) => {
  if (Object.hasOwn(payload, "organization_id") || Object.hasOwn(payload, "organizationId")) {
    throw new RequestValidationError("Message organization is assigned by the server.");
  }
};

export const listMessages = (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);

  return communicationCrudRepository.list({
    page: query.page,
    limit: query.limit,
    filters: {
      application_id: query.applicationId,
      customer_id: query.customerId,
      channel: query.channel,
      status: query.status,
      organization_id: tenantId,
    },
    searchTerm: query.search,
    searchColumns: ["subject", "content"],
  });
};

export const getMessageById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch message record.");
  }

  if (!data) {
    throw new NotFoundError("messages record not found.");
  }

  return data;
};

export const getMessageRecipientByEmail = async (email, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email")
    .eq("email", email.trim().toLowerCase())
    .eq("organization_id", tenantId)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to verify message recipient.");
  }
  if (!data) {
    throw new NotFoundError("Message recipient not found in this organization.");
  }

  return data;
};

export const createMessage = (payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  rejectOrganizationInput(payload);
  return communicationCrudRepository.create({
    ...payload,
    organization_id: tenantId,
  });
};

export const updateMessage = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  if (!payload || Object.keys(payload).length === 0) {
    throw new RequestValidationError("Message update fields are required.");
  }
  rejectOrganizationInput(payload);

  const { data, error } = await supabase
    .from("messages")
    .update({ ...payload, organization_id: tenantId })
    .eq("id", id)
    .eq("organization_id", tenantId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to update message record.");
  }

  if (!data) {
    throw new NotFoundError("messages record not found.");
  }

  return data;
};
