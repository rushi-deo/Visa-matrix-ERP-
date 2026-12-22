import supabase from "../../config/supabase.js";
import { ForbiddenError, NotFoundError, fromSupabaseError } from "../../core/errors.js";
import { buildPaginationMeta, getPaginationOptions } from "../../utils/pagination.js";
import { assertLeadAccessAvailable } from "./lead.access.js";

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

const cleanSearch = (value) =>
  String(value || "").trim().replace(/[(),]/g, " ").replace(/\s+/g, " ").trim();

const withOrganization = (query, organizationId) =>
  query.eq("organization_id", requireOrganizationId(organizationId));

export const listLeads = async (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  const pagination = getPaginationOptions(query.page, query.limit);
  let request = supabase.from("leads").select("*", { count: "exact" });
  request = withOrganization(request, tenantId);

  if (query.status) request = request.eq("status", query.status);
  const search = cleanSearch(query.search);
  if (search) {
    request = request.or(
      ["full_name", "email", "phone"]
        .map((column) => `${column}.ilike.%${search}%`)
        .join(","),
    );
  }

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) throw fromSupabaseError(error, "Failed to list leads.");

  const items = data || [];
  const ownerIds = [...new Set(items.map((lead) => lead.owner_id).filter(Boolean))];
  const profilesById = new Map();
  if (ownerIds.length) {
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id, organization_id, full_name")
      .eq("organization_id", tenantId)
      .in("id", ownerIds);
    if (profileError) throw fromSupabaseError(profileError, "Failed to load lead assignments.");
    for (const profile of profiles || []) profilesById.set(String(profile.id), profile);
  }

  return {
    items: items.map((lead) => toLeadDto(lead, profilesById.get(String(lead.owner_id)))),
    pagination: buildPaginationMeta(count || 0, pagination.page, pagination.limit),
  };
};

export const getLeadById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  let request = supabase.from("leads").select("*").eq("id", id);
  request = withOrganization(request, tenantId);
  const { data, error } = await request.maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch lead.");
  if (!data) throw new NotFoundError("Lead not found.");

  const assignedAgent = data.owner_id
    ? await getLeadAssignment(data.owner_id, organizationId)
    : null;
  return toLeadDto(data, assignedAgent);
};

export const getLeadAssignment = async (employeeId, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, organization_id, full_name")
    .eq("id", employeeId)
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to validate lead assignment.");
  return data;
};

export const findLeadDuplicates = async ({ excludeLeadId } = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  let request = supabase.from("leads").select("id, email, phone");
  request = withOrganization(request, tenantId);
  if (excludeLeadId) request = request.neq("id", excludeLeadId);
  const { data, error } = await request;
  if (error) throw fromSupabaseError(error, "Failed to check for duplicate leads.");
  return data || [];
};

export const createLead = async (payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  const { data, error } = await supabase
    .from("leads")
    .insert({ ...payload, organization_id: tenantId })
    .select("*")
    .single();
  if (error) throw fromSupabaseError(error, "Failed to create lead.");
  return data;
};

export const updateLead = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  let request = supabase.from("leads").update(payload).eq("id", id);
  request = withOrganization(request, tenantId);
  const { data, error } = await request.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update lead.");
  if (!data) throw new NotFoundError("Lead not found.");
  return data;
};

export const deleteLead = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  let request = supabase.from("leads").delete().eq("id", id);
  request = withOrganization(request, tenantId);
  const { data, error } = await request.select("id").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete lead.");
  if (!data) throw new NotFoundError("Lead not found.");
  return data;
};

export const convertLeadToCustomer = async (leadId, organizationId, actorId) => {
  const tenantId = requireOrganizationId(organizationId);
  assertLeadAccessAvailable();
  const { data, error } = await supabase.rpc("convert_lead_to_customer", {
    p_lead_id: leadId,
    p_organization_id: tenantId,
    p_actor_id: actorId,
  });
  if (error) throw fromSupabaseError(error, "Failed to convert lead to customer.");
  return Array.isArray(data) ? data[0] : data;
};

export const toLeadDto = (lead, assignedProfile = null) => ({
  id: lead.id,
  leadName: lead.full_name,
  email: lead.email ?? "",
  phone: lead.phone ?? "",
  interestedCountry: lead.destination_country ?? "",
  leadSource: lead.source ?? "",
  assignedAgent: assignedProfile?.full_name ?? "",
  assignedAgentId: assignedProfile?.id ?? null,
  visaType: lead.visa_type ?? "",
  status: lead.status,
  createdAt: lead.created_at ?? null,
  updatedAt: lead.updated_at ?? null,
  convertedAt: lead.converted_at ?? null,
  convertedBy: lead.converted_by ?? null,
  customerId: lead.customer_id ?? null,
});
