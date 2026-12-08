import { AppError } from "../../core/errors.js";

export class LeadAccessUnavailableError extends AppError {
  constructor(message = "Lead access is disabled until the UUID-backed leads schema, API identifiers, and tenant ownership contract are reconciled.") {
    super(message, 503);
  }
}

export const rejectLeadWrites = (_req, _res, next) => {
  next(
    new LeadAccessUnavailableError(
      "Lead writes are disabled until the UUID-backed leads schema, API identifiers, and tenant ownership contract are reconciled.",
    ),
  );
};
