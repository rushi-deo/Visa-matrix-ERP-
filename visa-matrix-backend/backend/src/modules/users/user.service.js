import { ForbiddenError, NotFoundError } from "../../core/errors.js";
import { normalizeRoleCode } from "../../config/rbac.js";
import { getRoleByName } from "../admin/role.repository.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";
import {
  findUserById,
  listUsers,
  updateUserById,
  updateUserRole,
} from "./user.repository.js";

const sanitizeUser = (user) => {
  if (!user) {
    return null;
  }

  const safeUser = { ...user };
  delete safeUser.password;
  delete safeUser.encrypted_password;
  return safeUser;
};

export const getUsers = async (query, authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const result = await listUsers(query, organizationId);

  return {
    ...result,
    items: result.items.map(sanitizeUser),
  };
};

export const getUserById = async (userId, authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const isAdministrator = ["admin", "super_admin"].includes(
    normalizeRoleCode(authContext.role || authContext.roleCode),
  );
  if (!isAdministrator && authContext.userId !== userId) {
    throw new ForbiddenError("You can only view your own profile.");
  }

  const user = await findUserById(userId, organizationId);
  return sanitizeUser(user);
};

export const updateUser = async (userId, payload, authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const isAdministrator = ["admin", "super_admin"].includes(
    normalizeRoleCode(authContext.role || authContext.roleCode),
  );
  if (!isAdministrator && authContext.userId !== userId) {
    throw new ForbiddenError("You can only update your own profile.");
  }

  const existingUser = await findUserById(userId, organizationId);
  const allowedFields = isAdministrator
    ? ["full_name", "phone", "avatar_url", "timezone", "status", "is_active"]
    : ["full_name", "phone", "avatar_url", "timezone"];
  const nextPayload = Object.fromEntries(
    Object.entries(payload || {}).filter(([key]) => allowedFields.includes(key)),
  );
  const nextRole =
    Object.hasOwn(payload || {}, "role") && isAdministrator
      ? await getRoleByName(payload.role, organizationId)
      : null;

  if (Object.hasOwn(payload || {}, "status") && isAdministrator) {
    nextPayload.is_active = payload.status === "active";
  }
  if (Object.hasOwn(payload || {}, "role") && isAdministrator && !nextRole) {
    throw new NotFoundError("Role not found in this organization.");
  }

  let updatedUser = existingUser;
  if (Object.keys(nextPayload).length) {
    updatedUser = await updateUserById(userId, nextPayload, organizationId);
  }

  if (nextRole) {
    updatedUser = await updateUserRole(userId, nextRole.id, organizationId);
  }

  if (updatedUser === existingUser && !Object.keys(nextPayload).length) {
    throw new NotFoundError("No supported user fields were provided.");
  }

  return sanitizeUser(updatedUser);
};
