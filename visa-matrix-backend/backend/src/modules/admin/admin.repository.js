import supabase from "../../config/supabase.js";
import { ForbiddenError, NotFoundError, fromSupabaseError } from "../../core/errors.js";
import {
  buildPaginationMeta,
  getPaginationOptions,
} from "../../utils/pagination.js";
import { normalizeRoleCode } from "../../config/rbac.js";

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

const mapAdminUser = (user) => {
  const assignments = user.user_roles || [];
  const assigned = assignments.length === 1 ? assignments[0].roles : null;
  const assignedRole =
    assigned?.organization_id === user.organization_id ? assigned : null;
  return {
    id: user.id,
    user_id: user.id,
    auth_user_id: user.id,
    name: user.full_name,
    full_name: user.full_name,
    email: user.email,
    phone: user.phone,
    role: assignedRole?.name || null,
    roleId: assignedRole?.id || null,
    roleCode: assignedRole ? normalizeRoleCode(assignedRole.name) : null,
    organization_id: user.organization_id,
    organization_name: user.organizations?.name || null,
    is_active: user.is_active !== false && user.status !== "inactive",
    status: user.status || (user.is_active === false ? "inactive" : "active"),
    created_at: user.created_at,
  };
};

const getScopedUser = async (userId, organizationId) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, organization_id")
    .eq("id", userId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to verify admin user.");
  if (!data) throw new NotFoundError("User not found.");
  return data;
};

const countTableRows = async (tableName, organizationId) => {
  const { count, error } = await supabase
    .from(tableName)
    .select("*", { head: true, count: "exact" })
    .eq("organization_id", organizationId);
  if (error) throw fromSupabaseError(error, `Failed to count ${tableName}.`);
  return count || 0;
};

export const listAdminUsers = async (
  { page = 1, limit = 20, search = "" } = {},
  organizationId,
) => {
  const tenantId = requireOrganizationId(organizationId);
  const pagination = getPaginationOptions(page, limit);
  let query = supabase.from("profiles").select(
    `
        id,
        full_name,
        email,
        phone,
        organization_id,
        is_active,
        status,
        created_at,
        organizations(id, name),
        user_roles(role_id, roles(id, name, description, organization_id))
      `,
    { count: "exact" },
  ).eq("organization_id", tenantId);

  const safeSearch = String(search || "").trim().replace(/[(),]/g, " ");
  if (safeSearch) query = query.or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) throw fromSupabaseError(error, "Failed to load admin users.");

  return {
    items: (data || []).map(mapAdminUser),
    pagination: buildPaginationMeta(count || 0, pagination.page, pagination.limit),
  };
};

export const updateAdminUserRole = async (userId, roleId, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  await getScopedUser(userId, tenantId);

  const { data: role, error: roleError } = await supabase
    .from("roles")
    .select("id")
    .eq("id", roleId)
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (roleError) throw fromSupabaseError(roleError, "Failed to verify role.");
  if (!role) throw new NotFoundError("Role not found in this organization.");

  const { error: deleteError } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId);
  if (deleteError) throw fromSupabaseError(deleteError, "Failed to clear existing user role.");

  const { error: insertError } = await supabase.from("user_roles").insert({
    user_id: userId,
    role_id: roleId,
  });
  if (insertError) throw fromSupabaseError(insertError, "Failed to assign user role.");

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, email, phone, organization_id, is_active, status, created_at, organizations(id, name), user_roles(role_id, roles(id, name, description, organization_id))",
    )
    .eq("id", userId)
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to load updated user.");
  if (!data) throw new NotFoundError("User not found.");
  return mapAdminUser(data);
};

export const updateAdminUserStatus = async (userId, isActive, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const nextStatus = isActive ? "active" : "inactive";
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: isActive, status: nextStatus })
    .eq("id", userId)
    .eq("organization_id", tenantId)
    .select(
      "id, full_name, email, phone, organization_id, is_active, status, created_at, organizations(id, name), user_roles(role_id, roles(id, name, description, organization_id))",
    )
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update user status.");
  if (!data) throw new NotFoundError("User not found.");
  return mapAdminUser(data);
};

export const listAuditLogs = async (
  { page = 1, limit = 20, entityType, action } = {},
  organizationId,
) => {
  const tenantId = requireOrganizationId(organizationId);
  const pagination = getPaginationOptions(page, limit);
  let query = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .eq("organization_id", tenantId);
  if (entityType) query = query.eq("entity_type", entityType);
  if (action) query = query.eq("action", action);

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) throw fromSupabaseError(error, "Failed to load audit logs.");

  return {
    items: data || [],
    pagination: buildPaginationMeta(count || 0, pagination.page, pagination.limit),
  };
};

export const getSystemStats = async (organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const [users, customers, applications, payments, tasks] = await Promise.all([
    countTableRows("profiles", tenantId),
    countTableRows("customers", tenantId),
    countTableRows("applications", tenantId),
    countTableRows("payments", tenantId),
    countTableRows("tasks", tenantId),
  ]);
  return { users, customers, applications, payments, tasks };
};
