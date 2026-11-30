import { AuthenticationError, ForbiddenError } from "../../core/errors.js";

export const authorizeLeadsView = (req, _res, next) => {
  if (!req.user?.userId) {
    return next(new AuthenticationError());
  }

  if (!Array.isArray(req.user.permissions) || !req.user.permissions.includes("leads:view")) {
    return next(new ForbiddenError("The leads:view permission is required."));
  }

  return next();
};
