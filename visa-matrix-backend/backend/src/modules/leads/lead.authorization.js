import { AuthenticationError, ForbiddenError } from "../../core/errors.js";

export const authorizeLeadPermission = (permission) => (req, _res, next) => {
  if (!req.user?.userId) {
    return next(new AuthenticationError());
  }

  const organizationId = req.user.organization_id || req.user.organizationId;
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    return next(new ForbiddenError("User organization context is required."));
  }

  // Check the exact grant. The shared RBAC middleware treats the Super Admin
  // role as an implicit wildcard; Leads intentionally requires these explicit
  // CRM permissions for every role.
  if (
    !Array.isArray(req.user.permissions) ||
    !req.user.permissions.includes(permission)
  ) {
    return next(new ForbiddenError(`The ${permission} permission is required.`));
  }

  return next();
};

const leadsViewPermissionGate = authorizeLeadPermission("leads:view");

export function authorizeLeadsView(req, res, next) {
  return leadsViewPermissionGate(req, res, next);
}

export const authorizeLeadsCreate = authorizeLeadPermission("crm:create");
export const authorizeLeadsEdit = authorizeLeadPermission("crm:edit");
