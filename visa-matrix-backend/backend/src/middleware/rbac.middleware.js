import jwt from "jsonwebtoken";
import env from "../config/env.js";
import supabase from "../config/supabase.js";
import {
  hasPermissionAccess,
  hasRoleAccess,
  isGuestRole,
  isSuperAdminRole,
  normalizeEnterpriseRole,
  normalizeRoleCode,
} from "../config/rbac.js";
import { getUserEffectivePermissions } from "../modules/admin/permission.repository.js";
import {
  getRequiredOrganizationId,
  resolveProfileOrganizationContext,
} from "../utils/tenantSecurity.js";

const normalizeRequiredPermissions = (requiredPermissions = []) => {
  if (
    requiredPermissions.length === 2 &&
    requiredPermissions.every((permission) => !String(permission).includes(":"))
  ) {
    return [`${requiredPermissions[0]}:${requiredPermissions[1]}`];
  }

  return requiredPermissions;
};

const loadUserAccessProfile = async (userId) => {
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw new Error("Unable to load the authenticated user's access profile.");
  }

  if (!profile) {
    return {
      blocked: true,
      statusCode: 401,
      message: "User account could not be verified.",
    };
  }

  if (
    profile &&
    (profile.is_active === false ||
      ["pending", "inactive", "suspended", "deleted"].includes(profile.status))
  ) {
    return {
      blocked: true,
      message: "User account is inactive",
    };
  }

  const profileContext = resolveProfileOrganizationContext(profile);
  if (
    typeof profileContext.organization_id !== "string" ||
    !profileContext.organization_id.trim()
  ) {
    return {
      blocked: true,
      statusCode: 403,
      message: "User organization context is required.",
    };
  }
  const organizationId = getRequiredOrganizationId(profileContext);

  let access;
  try {
    access = await getUserEffectivePermissions(
      profile.id,
      organizationId,
    );
  } catch (error) {
    if (error?.statusCode === 403 || error?.statusCode === 404) {
      return {
        blocked: true,
        statusCode: 403,
        message: "User role could not be verified.",
      };
    }
    throw error;
  }

  const resolvedRole = normalizeEnterpriseRole(access.role?.name);
  if (!resolvedRole) {
    return {
      blocked: true,
      statusCode: 403,
      message: "User role could not be verified.",
    };
  }

  if (isGuestRole(resolvedRole)) {
    return {
      blocked: true,
      message: "Guest accounts cannot access the employee portal",
    };
  }

  const permissions =
    resolvedRole === "Super Admin"
      ? ["*"]
      : access.permissions.map((permission) => permission.name).filter(Boolean);

  return {
    blocked: false,
    user: {
      userId,
      authUserId: userId,
      email: profile.email || null,
      role: resolvedRole,
      roleCode: normalizeRoleCode(resolvedRole),
      roleId: access.roleId,
      organization_id: organizationId,
      permissions,
    },
  };
};

/**
 * Authenticate User Middleware
 * Validates JWT token and extracts user info (userId, email, role, permissions)
 * Attaches decoded user to req.user and req.auth
 *
 * Usage: router.use(authenticateToken)
 */
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Missing or invalid authorization header",
        requestId: req.requestId || null,
        correlationId: req.correlationId || null,
      });
    }

    const token = authHeader.substring(7).trim();

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
    } catch (verifyError) {
      return res.status(401).json({
        success: false,
        message:
          verifyError.name === "TokenExpiredError"
            ? "Token has expired"
            : "Invalid token",
        requestId: req.requestId || null,
        correlationId: req.correlationId || null,
      });
    }

    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      return res.status(401).json({
        success: false,
        message: "Invalid token",
        requestId: req.requestId || null,
        correlationId: req.correlationId || null,
      });
    }

    const userId = decoded.userId || decoded.sub;
    if (typeof userId !== "string" || !userId.trim()) {
      return res.status(401).json({
        success: false,
        message: "Invalid token",
        requestId: req.requestId || null,
        correlationId: req.correlationId || null,
      });
    }

    const accessProfile = await loadUserAccessProfile(userId);

    if (accessProfile.blocked) {
      return res.status(accessProfile.statusCode || 403).json({
        success: false,
        message: accessProfile.message,
        requestId: req.requestId || null,
        correlationId: req.correlationId || null,
      });
    }

    // Attach DB-backed user info to request.
    req.user = accessProfile.user;

    // Also attach to req.auth for backward compatibility
    req.auth = {
      ...accessProfile.user,
      token,
    };

    next();
  } catch (error) {
    console.error("Authentication access verification failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      requestId: req.requestId || null,
    });
    return res.status(503).json({
      success: false,
      message: "Unable to verify user access.",
      requestId: req.requestId || null,
      correlationId: req.correlationId || null,
    });
  }
};

/**
 * Authorization Middleware - Check User Roles
 * Verifies user has one of the required roles
 * Must be used after authenticateToken
 *
 * Usage: router.get("/admin", authenticateToken, authorizeRoles("Admin", "Super Admin"), handler)
 */
export const authorizeRoles = (...allowedRoles) => {
  if (!allowedRoles || allowedRoles.length === 0) {
    return (_req, _res, next) => next();
  }

  return (req, res, next) => {
    try {
      if (!req.user?.userId) {
        return res.status(401).json({
          success: false,
          message: "User authentication required",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
        });
      }

      const userRole = normalizeEnterpriseRole(
        req.user.role || req.user.roleCode,
      );

      if (!hasRoleAccess(userRole, allowedRoles)) {
        return res.status(403).json({
          success: false,
          message: "Access denied.",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
        });
      }

      next();
    } catch (error) {
      console.error("Role authorization error:", error);
      return res.status(500).json({
        success: false,
        message: "Authorization check failed",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
      });
    }
  };
};

/**
 * Authorization Middleware - Check Permissions
 * Verifies user has at least one of the required permissions from JWT
 * Super Admin role grants all permissions automatically
 * Must be used after authenticateToken
 *
 * Usage: router.get("/users", authenticateToken, authorizePermissions("users:view"), handler)
 */
export const authorizePermissions = (...requiredPermissions) => {
  if (!requiredPermissions || requiredPermissions.length === 0) {
    return (_req, _res, next) => next();
  }

  return (req, res, next) => {
    try {
      if (!req.user?.userId) {
        return res.status(401).json({
          success: false,
          message: "User authentication required",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
        });
      }

      const userPermissions = req.user.permissions || [];
      const normalizedRequiredPermissions =
        normalizeRequiredPermissions(requiredPermissions);

      if (
        !hasPermissionAccess(
          req.user.role || req.user.roleCode,
          normalizedRequiredPermissions,
          userPermissions,
        )
      ) {
        return res.status(403).json({
          success: false,
          message: "Insufficient permissions.",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
        });
      }

      next();
    } catch (error) {
      console.error("Permission authorization error:", error);
      return res.status(500).json({
        success: false,
        message: "Authorization check failed",
          requestId: req.requestId || null,
          correlationId: req.correlationId || null,
      });
    }
  };
};

/**
 * Authorization Middleware - Require Super Admin
 * Convenience middleware for super admin-only operations
 * Must be used after authenticateToken
 *
 * Usage: router.delete("/system/reset", authenticateToken, requireSuperAdmin, handler)
 */
export const requireSuperAdmin = (req, res, next) => {
  try {
    if (!req.user?.userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication required",
      });
    }

    if (!isSuperAdminRole(req.user.role || req.user.roleCode)) {
      return res.status(403).json({
        success: false,
        message: "Super Admin access required",
      });
    }

    next();
  } catch (error) {
    console.error("Super admin check error:", error);
    return res.status(500).json({
      success: false,
      message: "Authorization check failed",
    });
  }
};

export default {
  authenticateToken,
  authorizeRoles,
  authorizePermissions,
  requireSuperAdmin,
};
