import { createCrudRepository } from "../../core/baseRepository.js";
import supabase from "../../config/supabase.js";
import {
  ForbiddenError,
  fromSupabaseError,
  NotFoundError,
  RequestValidationError,
} from "../../core/errors.js";

const documentCrudRepository = createCrudRepository({
  tableName: "documents",
  allowedFilters: ["organization_id", "application_id", "status", "verification_status"],
});

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

export const listDocuments = (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  return documentCrudRepository.list({
    page: query.page,
    limit: query.limit,
    filters: {
      application_id: query.applicationId || query.application_id,
      status: query.status,
      organization_id: tenantId,
    },
    notNullFilters: [],
    searchTerm: query.search,
    searchColumns: ["file_name", "document_type", "status"],
  });
};

export const getDocumentById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("documents")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch document record.");
  if (!data) throw new NotFoundError("Document record not found.");
  return data;
};
export const createDocument = (payload = {}) => {
  const tenantId = requireOrganizationId(payload.organization_id);
  if (!payload.application_id || !payload.uploaded_by || !payload.storage_path) {
    throw new RequestValidationError(
      "Document application, uploader, and storage ownership are required.",
    );
  }
  return documentCrudRepository.create({ ...payload, organization_id: tenantId });
};

export const updateDocument = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  if (
    payload.organization_id !== undefined &&
    String(payload.organization_id) !== String(tenantId)
  ) {
    throw new ForbiddenError("Cannot modify cross-organization document data.");
  }
  const request = supabase
    .from("documents")
    .update({ ...payload, organization_id: tenantId })
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update document record.");
  if (!data) throw new NotFoundError("Document record not found.");
  return data;
};
export const deleteDocument = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("documents")
    .delete()
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.select("id").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete document record.");
  if (!data) throw new NotFoundError("Document record not found.");
  return data;
};
