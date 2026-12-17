import jwt from "jsonwebtoken";
import env from "../../config/env.js";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
} from "../../core/errors.js";
import {
  activatePendingEmployeeProfile,
  findUserProfileById,
  signInWithPassword,
} from "./auth.repository.js";
import { getUserEffectivePermissions } from "../admin/permission.repository.js";
import { normalizeEnterpriseRole } from "../../config/rbac.js";
import {
  getRequiredOrganizationId,
  resolveProfileOrganizationContext,
} from "../../utils/tenantSecurity.js";

const signToken = (user) => {
  return jwt.sign(
    {
      sub: user.id,
      userId: user.id,
      authUserId: user.id,
      email: user.email,
      role: user.role,
      permissions: user.permissions,
    },
    env.jwtSecret,
    {
      expiresIn: env.jwtExpiresIn,
    },
  );
};

const resolveAuthenticatedProfile = async (profile) => {
  const profileContext = resolveProfileOrganizationContext(profile);
  const organizationId = getRequiredOrganizationId(profileContext);
  const access = await getUserEffectivePermissions(profile.id, organizationId);
  const role = normalizeEnterpriseRole(access.role?.name);

  if (!role) {
    throw new ForbiddenError("A valid user role assignment is required.");
  }
  if (role === "Guest") {
    throw new ForbiddenError("Guest accounts cannot access the employee portal.");
  }

  const permissions = access.permissions
    .map((permission) => permission.name)
    .filter(Boolean);

  return {
    ...profileContext,
    organization_id: organizationId,
    role,
    roleId: access.roleId,
    permissions: role === "Super Admin" ? ["*"] : permissions,
  };
};

const sanitizeUser = (user) => {
  if (!user) {
    return null;
  }

  const {
    password: _password,
    encrypted_password: _encrypted_password,
    email_change_token_new: _email_change_token_new,
    ...safeUser
  } = user;

  return {
    ...safeUser,
    organization_id: safeUser.organization_id || null,
  };
};

export const register = async () => {
  throw new ForbiddenError(
    "Registration requires trusted organization provisioning and is not available through public self-service.",
  );
};

export const login = async (payload) => {
  const session = await signInWithPassword(payload);
  const authUserId = session.user?.id;
  if (!authUserId) {
    throw new NotFoundError("Authenticated user identity was not returned.");
  }
  const userProfile = await findUserProfileById(authUserId);

  if (!userProfile) {
    throw new NotFoundError("User profile not found.");
  }

  let authenticatedProfile = await resolveAuthenticatedProfile(userProfile);
  if (userProfile.status === "pending") {
    const confirmedAt =
      session.user.email_confirmed_at || session.user.confirmed_at;
    const authenticatedEmail = String(session.user.email || "").toLowerCase();
    if (
      !confirmedAt ||
      authenticatedEmail !== String(userProfile.email || "").toLowerCase()
    ) {
      throw new AuthenticationError(
        "Complete the employee invitation before signing in.",
      );
    }
    const activatedProfile = await activatePendingEmployeeProfile(
      userProfile.id,
      authenticatedProfile.organization_id,
    );
    authenticatedProfile = await resolveAuthenticatedProfile(activatedProfile);
  }
  const token = signToken(authenticatedProfile);

  return {
    token,
    user: sanitizeUser(authenticatedProfile),
    session: {
      providerToken: session.session?.provider_token || null,
      accessToken: session.session?.access_token || null,
      refreshToken: session.session?.refresh_token || null,
      expiresAt: session.session?.expires_at || null,
    },
  };
};

export const logout = async () => {
  return {
    loggedOut: true,
  };
};

export const getCurrentUser = async (authContext) => {
  const userProfile = await findUserProfileById(authContext.userId);
  const authenticatedProfile = await resolveAuthenticatedProfile(userProfile);
  return sanitizeUser(authenticatedProfile);
};
