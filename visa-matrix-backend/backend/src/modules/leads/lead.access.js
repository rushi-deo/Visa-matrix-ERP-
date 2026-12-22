import { AppError } from "../../core/errors.js";

export class LeadAccessUnavailableError extends AppError {
  constructor(message = "Lead database access is disabled until the canonical schema and staging organization-ownership contract are verified.") {
    super(message, 503);
  }
}

export const assertLeadAccessAvailable = () => {
  throw new LeadAccessUnavailableError();
};

export const rejectLeadAccess = (_req, _res, next) => {
  next(new LeadAccessUnavailableError());
};
