import supabase from "../../config/supabase.js";
import {
  getEnterpriseRoleAliases,
  normalizeRoleCode,
  resolveEnterpriseRole,
} from "../../config/rbac.js";
import {
  ForbiddenError,
  NotFoundError,
  fromSupabaseError,
} from "../../core/errors.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const roleSelectColumns = "id, name, description, created_at, organization_id, level, status";

const mapRoleRecord = (role) => {
  if (!role) {
    return null;
  }

  return {
    ...role,
    code: role.code ?? normalizeRoleCode(role.name),
  };
};

/**
 * Fetch user's role from database
 * Queries user_roles table with role details
 */
export const getUserRole = async (userId, organizationId) => {
  const details = await getUserRoleWithDetails(userId, organizationId);
  return details?.role?.name || null;
};

/**
 * Fetch a user's single role assignment after verifying the profile tenant.
 */
export const getUserRoleWithDetails = async (userId, organizationId) => {
  const tenantId = getRequiredOrganizationId({
    organization_id: organizationId,
  });
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, organization_id")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw fromSupabaseError(profileError, "Failed to fetch user profile.");
  }
  if (!profile) {
    return null;
  }
  if (profile.organization_id !== tenantId) {
    throw new ForbiddenError("User belongs to another organization.");
  }

  const { data, error } = await supabase
    .from("user_roles")
    .select("id, role_id, assigned_at, roles(id, name, description, organization_id)")
    .eq("user_id", userId)
    .limit(2);

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch user role.");
  }

  if ((data || []).length > 1) {
    throw new ForbiddenError("User has ambiguous role assignments.");
  }

  const assignment = data?.[0] || null;
  if (!assignment?.roles) {
    return null;
  }

  if (assignment.roles.organization_id !== tenantId) {
    throw new ForbiddenError("User role belongs to another organization.");
  }

  return {
    userRoleId: assignment.id,
    roleId: assignment.role_id,
    assignedAt: assignment.assigned_at,
    role: assignment.roles,
  };
};

/**
 * Assign role to user
 */
export const assignRoleToUser = async (userId, roleId, organizationId) => {
  const tenantId = getRequiredOrganizationId({
    organization_id: organizationId,
  });
  const currentRole = await getUserRoleWithDetails(userId, tenantId);
  if (!currentRole) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .eq("organization_id", tenantId)
      .maybeSingle();
    if (error) throw fromSupabaseError(error, "Failed to verify user.");
    if (!profile) throw new NotFoundError("User not found.");
  }
  const role = await getRoleById(roleId, tenantId);
  if (!role) throw new NotFoundError("Role not found in this organization.");

  const { error: deleteError } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId);
  if (deleteError) {
    throw fromSupabaseError(deleteError, "Failed to replace user role.");
  }

  const { data, error } = await supabase
    .from("user_roles")
    .insert({ user_id: userId, role_id: roleId })
    .select()
    .single();
  if (error) throw fromSupabaseError(error, "Failed to assign user role.");
  return data;
};

/**
 * Remove role from user
 */
export const removeRoleFromUser = async (userId, roleId, organizationId) => {
  const tenantId = getRequiredOrganizationId({
    organization_id: organizationId,
  });
  const assignment = await getUserRoleWithDetails(userId, tenantId);
  if (!assignment) return false;
  if (assignment.roleId !== roleId) return false;

  const { error } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId)
    .eq("role_id", roleId);
  if (error) throw fromSupabaseError(error, "Failed to remove user role.");
  return true;
};

/**
 * Fetch all roles from database
 */
export const getAllRoles = async (organizationId) => {
  const tenantId = getRequiredOrganizationId({ organization_id: organizationId });
  try {
    const { data, error } = await supabase
      .from("roles")
      .select(roleSelectColumns)
      .eq("organization_id", tenantId)
      .order("name");

    if (error) {
      console.error("Error fetching roles:", error);
      return [];
    }

    return (data || []).map(mapRoleRecord);
  } catch (error) {
    console.error("Error in getAllRoles:", error);
    return [];
  }
};

/**
 * Fetch role by ID
 */
export const getRoleById = async (roleId, organizationId) => {
  const tenantId = getRequiredOrganizationId({ organization_id: organizationId });
  try {
    const { data, error } = await supabase
      .from("roles")
      .select(roleSelectColumns)
      .eq("id", roleId)
      .eq("organization_id", tenantId)
      .maybeSingle();

    if (error) {
      console.error("Error fetching role:", error);
      return null;
    }

    return mapRoleRecord(data);
  } catch (error) {
    console.error("Error in getRoleById:", error);
    return null;
  }
};

/**
 * Fetch role by name
 */
export const getRoleByName = async (roleName, organizationId) => {
  const canonicalRoleName = resolveEnterpriseRole(roleName);
  if (!canonicalRoleName) {
    return null;
  }
  const tenantId = getRequiredOrganizationId({
    organization_id: organizationId,
  });
  const lookupNames = getEnterpriseRoleAliases(canonicalRoleName);

  for (const lookupName of lookupNames) {
    const { data, error } = await supabase
      .from("roles")
      .select(roleSelectColumns)
      .eq("name", lookupName)
      .eq("organization_id", tenantId)
      .maybeSingle();

    if (error) {
      throw fromSupabaseError(error, "Failed to fetch role by name.");
    }

    if (data) {
      return mapRoleRecord(data);
    }
  }

  return null;
};

/**
 * Update editable role metadata
 */
export const updateRoleById = async (roleId, payload, organizationId) => {
  const tenantId = getRequiredOrganizationId({ organization_id: organizationId });
  try {
    const updates = {
      ...(payload.name ? { name: payload.name } : {}),
      ...(payload.description !== undefined
        ? { description: payload.description }
        : {}),
    };

    const { data, error } = await supabase
      .from("roles")
      .update(updates)
      .eq("id", roleId)
      .eq("organization_id", tenantId)
      .select(roleSelectColumns)
      .maybeSingle();

    if (error) {
      console.error("Error updating role:", error);
      return null;
    }

    return mapRoleRecord(data);
  } catch (error) {
    console.error("Error in updateRoleById:", error);
    return null;
  }
};

export default {
  getUserRole,
  getUserRoleWithDetails,
  assignRoleToUser,
  removeRoleFromUser,
  getAllRoles,
  getRoleById,
  getRoleByName,
  updateRoleById,
};
