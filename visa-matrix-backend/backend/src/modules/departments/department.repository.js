import supabase from "../../config/supabase.js";
import { ForbiddenError, fromSupabaseError, NotFoundError } from "../../core/errors.js";
import {
  buildPaginationMeta,
  getPaginationOptions,
} from "../../utils/pagination.js";

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

const safeSearch = (value) => String(value || "").trim().replace(/[(),]/g, " ").replace(/\s+/g, " ");

export const listDepartments = async (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const pagination = getPaginationOptions(query.page, query.limit);
  let request = supabase
    .from("departments")
    .select("*", { count: "exact" })
    .eq("organization_id", tenantId);

  const search = safeSearch(query.search);
  if (search) request = request.or(`name.ilike.%${search}%,code.ilike.%${search}%`);

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) throw fromSupabaseError(error, "Failed to load departments.");

  return {
    items: data || [],
    pagination: buildPaginationMeta(count || 0, pagination.page, pagination.limit),
  };
};

export const getDepartmentById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("departments")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch department.");
  if (!data) throw new NotFoundError("departments record not found.");
  return data;
};

export const createDepartment = async (payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("departments")
    .insert({ ...payload, organization_id: tenantId })
    .select("*")
    .single();
  if (error) throw fromSupabaseError(error, "Failed to create department.");
  return data;
};

export const updateDepartment = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("departments")
    .update(payload)
    .eq("id", id)
    .eq("organization_id", tenantId)
    .select("*")
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update department.");
  if (!data) throw new NotFoundError("departments record not found.");
  return data;
};

export const deleteDepartment = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("departments")
    .delete()
    .eq("id", id)
    .eq("organization_id", tenantId)
    .select("id")
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete department.");
  if (!data) throw new NotFoundError("departments record not found.");
  return data;
};

export default {
  listDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  deleteDepartment,
};
