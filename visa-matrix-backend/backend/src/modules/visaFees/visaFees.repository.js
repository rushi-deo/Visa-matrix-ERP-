import supabase from "../../config/supabase.js";
import { fromSupabaseError } from "../../core/errors.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const requireOrganizationId = (organizationId) =>
  getRequiredOrganizationId({ organizationId });

export const listVisaFeeImports = async (organizationId, { limit, country, visaType } = {}) => {
  const tenantId = requireOrganizationId(organizationId);
  let request = supabase
    .from("visa_fees_import")
    .select("*")
    .eq("organization_id", tenantId);
  if (country !== undefined) request = request.eq("country_name", country);
  if (visaType !== undefined) request = request.eq("visa_type", visaType);
  if (limit) request = request.limit(limit);

  const { data, error } = await request;
  if (error) throw fromSupabaseError(error, "Failed to fetch visa fee import data.");
  return Array.isArray(data) ? data : [];
};

export const getVisaFeeImport = async (organizationId, country, visaType) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("visa_fees_import")
    .select("*")
    .eq("organization_id", tenantId)
    .eq("country_name", country)
    .eq("visa_type", visaType)
    .maybeSingle();

  if (error) throw fromSupabaseError(error, "Failed to fetch visa fee record.");
  return data ?? null;
};
