import { ForbiddenError } from "../core/errors.js";

const LEGACY_ORGANIZATION_BY_AUTH_USER_ID = new Map([
  ["17e8a733-e4fd-48f3-ad4d-9c922be3ee8e", "ORG-INTERNAL"],
  ["403de9c9-c12f-42c4-adfc-ff4691672d8c", "ORG-INTERNAL"],
]);

export const isLegacyOrganizationUser = (userId, organizationId) =>
  LEGACY_ORGANIZATION_BY_AUTH_USER_ID.get(userId) === organizationId;

export const resolveProfileOrganizationContext = (profile = {}) => {
  if (Object.prototype.hasOwnProperty.call(profile, "organization_id")) {
    return profile;
  }

  const userId = profile.id || profile.userId || profile.authUserId;
  const organizationId = LEGACY_ORGANIZATION_BY_AUTH_USER_ID.get(userId);
  return organizationId
    ? { ...profile, organization_id: organizationId }
    : profile;
};

export const getAuthRole = (authContext = {}) =>
  authContext.role ||
  authContext.roleCode ||
  authContext.user?.role ||
  authContext.user?.roleCode ||
  null;

export const getAuthOrganizationId = (authContext = {}) =>
  authContext.organization_id ||
  authContext.organizationId ||
  authContext.user?.organization_id ||
  authContext.user?.organizationId ||
  null;

export const getRequiredOrganizationId = (authContext = {}) => {
  const organizationId = getAuthOrganizationId(authContext);
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }

  return organizationId;
};

export const getTenantOrganizationScope = (authContext = {}) => {
  const organizationId = getAuthOrganizationId(authContext);
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

const getResourceOrganizationId = (resource) =>
  resource?.organization_id || resource?.organizationId || null;

export const assertTenantAccess = (
  resource,
  authContext = {},
  resourceLabel = "resource",
) => {
  if (!resource) {
    throw new ForbiddenError(`Access to this ${resourceLabel} is not permitted.`);
  }

  const resourceOrganizationId = getResourceOrganizationId(resource);
  if (!resourceOrganizationId) {
    throw new ForbiddenError(`${resourceLabel} organization ownership is required.`);
  }

  const authOrganizationId = getAuthOrganizationId(authContext);
  if (!authOrganizationId) {
    throw new ForbiddenError("User organization context is required.");
  }

  if (String(resourceOrganizationId) !== String(authOrganizationId)) {
    throw new ForbiddenError(`You do not have access to this ${resourceLabel}.`);
  }

  return resource;
};

export const applyTenantToPayload = (payload = {}, authContext = {}) => {
  const nextPayload = { ...payload };
  const authOrganizationId = getAuthOrganizationId(authContext);
  const payloadOrganizationId =
    nextPayload.organization_id || nextPayload.organizationId || null;

  if (!authOrganizationId) {
    throw new ForbiddenError("User organization context is required.");
  }

  if (
    payloadOrganizationId &&
    String(payloadOrganizationId) !== String(authOrganizationId)
  ) {
    throw new ForbiddenError("Cannot create or modify cross-organization data.");
  }

  nextPayload.organization_id = authOrganizationId;
  delete nextPayload.organizationId;
  return nextPayload;
};
