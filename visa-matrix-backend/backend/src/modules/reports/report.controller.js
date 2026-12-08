import { asyncHandler } from "../../core/errors.js";
import { sendSuccess } from "../../core/response.js";
import {
  getAgentsReport,
  getApplicationsReport,
  getRevenueReport,
} from "./report.service.js";

export const applicationsReportController = asyncHandler(async (req, res) => {
  const data = await getApplicationsReport(req.auth);
  return sendSuccess(res, data);
});

export const revenueReportController = asyncHandler(async (req, res) => {
  const data = await getRevenueReport(req.auth);
  return sendSuccess(res, data);
});

export const agentsReportController = asyncHandler(async (req, res) => {
  const data = await getAgentsReport(req.auth);
  return sendSuccess(res, data);
});
