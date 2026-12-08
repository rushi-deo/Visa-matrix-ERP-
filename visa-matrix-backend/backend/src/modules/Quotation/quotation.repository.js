import supabase from "../../config/supabase.js";
import { createCrudRepository } from "../../core/baseRepository.js";
import { fromSupabaseError, NotFoundError } from "../../core/errors.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const requireOrganizationId = (organizationId) =>
  getRequiredOrganizationId({ organizationId });

const quotationCrudRepository = createCrudRepository({
  tableName: "quotations",
  allowedFilters: ["organization_id"],
});

export const listQuotations = (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  return quotationCrudRepository.list({
    page: query.page,
    limit: query.limit,
    searchTerm: query.search,
    filters: { organization_id: tenantId },
    searchColumns: [
      "country_name",
      "visa_type",
      "status",
    ],
  });
};

export const getQuotationById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("quotations")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch quotation record.");
  if (!data) throw new NotFoundError("Quotation record not found.");
  return data;
};

export const createQuotation = (payload) =>
  quotationCrudRepository.create(payload);

export const updateQuotation = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("quotations")
    .update(payload)
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update quotation record.");
  if (!data) throw new NotFoundError("Quotation record not found.");
  return data;
};

export const deleteQuotation = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("quotations")
    .delete()
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.select("id").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete quotation record.");
  if (!data) throw new NotFoundError("Quotation record not found.");
  return data;
};

export const getQuotationItems = async (quotationId) => {
  const { data, error } = await supabase
    .from("quotation_items")
    .select("*")
    .eq("quotation_id", quotationId);
  if (error) throw fromSupabaseError(error, "Failed to fetch quotation items.");
  return data || [];
};
