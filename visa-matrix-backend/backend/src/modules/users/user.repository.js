import supabase from "../../config/supabase.js";
import {
  NotFoundError,
  RequestValidationError,
  fromSupabaseError,
} from "../../core/errors.js";
import { getRoleById } from "../admin/role.repository.js";
import {
  buildPaginationMeta,
  getPaginationOptions,
} from "../../utils/pagination.js";
import { getEnterpriseRoleAliases, resolveEnterpriseRole } from "../../config/rbac.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const userProfileColumns = `
  id,
  organization_id,
  email,
  full_name,
  phone,
  avatar_url,
  timezone,
  status,
  is_active,
  created_at,
  updated_at,
  user_roles(role_id, roles(id, name, organization_id))
`;

const mapProfileToUser = (profile) => {
  if (!profile) {
    return null;
  }

  const assignments = profile.user_roles || [];
  const assignment = assignments.length === 1 ? assignments[0] : null;
  const assignedRole =
    assignment?.roles?.organization_id === profile.organization_id
      ? assignment.roles
      : null;

  return {
    id: profile.id,
    user_id: profile.id,
    auth_user_id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    name: profile.full_name,
    phone: profile.phone,
    avatar_url: profile.avatar_url,
    timezone: profile.timezone,
    role: assignedRole?.name || null,
    roleId: assignedRole?.id || null,
    role_id: assignedRole?.id || null,
    organization_id: profile.organization_id,
    status: profile.status,
    is_active: profile.is_active,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
  };
};

const requireTenant = (organizationId) =>
  getRequiredOrganizationId({ organization_id: organizationId });

export const listUsers = async (query = {}, organizationId) => {
  const tenantId = requireTenant(organizationId);
  const pagination = getPaginationOptions(query.page, query.limit);
  const roleFilter = query.role ? resolveEnterpriseRole(query.role) : null;
  if (query.role && !roleFilter) {
    return {
      items: [],
      pagination: buildPaginationMeta(0, pagination.page, pagination.limit),
    };
  }
  const relation = roleFilter
    ? "user_roles!inner(role_id, roles!inner(id, name, organization_id))"
    : "user_roles(role_id, roles(id, name, organization_id))";
  const columns = userProfileColumns.replace(
    "user_roles(role_id, roles(id, name, organization_id))",
    relation,
  );

  let request = supabase
    .from("profiles")
    .select(columns, { count: "exact" })
    .eq("organization_id", tenantId);

  if (roleFilter) {
    request = request
      .in("user_roles.roles.name", getEnterpriseRoleAliases(roleFilter))
      .eq("user_roles.roles.organization_id", tenantId);
  }

  const search = String(query.search || "")
    .trim()
    .replace(/[(),]/g, " ")
    .replace(/\s+/g, " ");
  if (search) {
    request = request.or(
      `full_name.ilike.%${search}%,email.ilike.%${search}%`,
    );
  }

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) {
    throw fromSupabaseError(error, "Failed to list users.");
  }

  return {
    items: (data || []).map(mapProfileToUser),
    pagination: buildPaginationMeta(
      count || 0,
      pagination.page,
      pagination.limit,
    ),
  };
};

export const findUserById = async (userId, organizationId) => {
  const tenantId = requireTenant(organizationId);
  const { data, error } = await supabase
    .from("profiles")
    .select(userProfileColumns)
    .eq("id", userId)
    .eq("organization_id", tenantId)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch user profile.");
  }
  if (!data) {
    throw new NotFoundError("User not found.");
  }

  return mapProfileToUser(data);
};

export const findUserByEmail = async (email, organizationId) => {
  const tenantId = requireTenant(organizationId);
  const { data, error } = await supabase
    .from("profiles")
    .select(userProfileColumns)
    .eq("email", email)
    .eq("organization_id", tenantId)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch user profile by email.");
  }

  return mapProfileToUser(data);
};

export const updateUserById = async (userId, payload, organizationId) => {
  const tenantId = requireTenant(organizationId);
  const profileFields = [
    "full_name",
    "phone",
    "avatar_url",
    "timezone",
    "status",
    "is_active",
  ];
  const updates = Object.fromEntries(
    profileFields
      .filter((field) => Object.hasOwn(payload || {}, field))
      .map((field) => [field, payload[field]]),
  );

  if (!Object.keys(updates).length) {
    throw new RequestValidationError("No supported profile fields were provided.");
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", userId)
    .eq("organization_id", tenantId)
    .select(userProfileColumns)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to update user profile.");
  }
  if (!data) {
    throw new NotFoundError("User not found.");
  }

  return mapProfileToUser(data);
};

export const updateUserRole = async (userId, roleId, organizationId) => {
  const tenantId = requireTenant(organizationId);
  await findUserById(userId, tenantId);
  const role = await getRoleById(roleId, tenantId);
  if (!role) {
    throw new NotFoundError("Role not found in this organization.");
  }

  const { error: deleteError } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId);
  if (deleteError) {
    throw fromSupabaseError(deleteError, "Failed to replace user role.");
  }

  const { error: insertError } = await supabase.from("user_roles").insert({
    user_id: userId,
    role_id: roleId,
  });
  if (insertError) {
    throw fromSupabaseError(insertError, "Failed to assign user role.");
  }

  return findUserById(userId, tenantId);
};

export const getAllUsers = async (organizationId) =>
  (await listUsers({ page: 1, limit: 100 }, organizationId)).items;

export const getUserById = findUserById;
