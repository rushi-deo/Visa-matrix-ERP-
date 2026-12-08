import {
  getSystemStats,
  listAdminUsers,
  listAuditLogs,
  updateAdminUserRole,
  updateAdminUserStatus,
} from "./admin.repository.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";
import { getAuthRole } from "../../utils/tenantSecurity.js";
import { ForbiddenError, NotFoundError } from "../../core/errors.js";
import { normalizeRoleCode } from "../../config/rbac.js";
import { getRoleById } from "./role.repository.js";

export const getAdminUsers = async (query, authContext) =>
  listAdminUsers(query, getRequiredOrganizationId(authContext));
export const getAdminAuditLogs = async (query, authContext) =>
  listAuditLogs(query, getRequiredOrganizationId(authContext));
export const getAdminSystemStats = async (authContext) =>
  getSystemStats(getRequiredOrganizationId(authContext));
export const changeAdminUserRole = async (userId, roleId, authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const role = await getRoleById(roleId, organizationId);
  if (!role) throw new NotFoundError("Role not found in this organization.");
  if (
    normalizeRoleCode(getAuthRole(authContext)) !== "super_admin" &&
    normalizeRoleCode(role.name) === "super_admin"
  ) {
    throw new ForbiddenError("Only a Super Admin can assign the Super Admin role.");
  }
  return updateAdminUserRole(userId, roleId, organizationId);
};
export const changeAdminUserStatus = async (userId, isActive, authContext) =>
  updateAdminUserStatus(userId, isActive, getRequiredOrganizationId(authContext));
