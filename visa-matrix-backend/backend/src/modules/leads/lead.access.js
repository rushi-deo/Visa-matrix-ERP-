import { AppError } from "../../core/errors.js";

export class LeadAccessUnavailableError extends AppError {
  constructor(message = "Lead data access is disabled until record ownership and tenant isolation are verified.") {
    super(message, 503);
  }
}

export const rejectLeadWrites = (_req, _res, next) => {
  next(
    new LeadAccessUnavailableError(
      "Lead writes are disabled until write permissions and record ownership are verified.",
    ),
  );
};
