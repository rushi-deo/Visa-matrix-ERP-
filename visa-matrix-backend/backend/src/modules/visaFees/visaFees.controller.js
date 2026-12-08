import { asyncHandler } from "../../core/errors.js";
import { getVisaFees } from "./visaFees.service.js";

export const getVisaFeesController = asyncHandler(async (req, res) => {
  const rows = await getVisaFees(req.params.country, req.params.visaType, req.auth);
  return res.json(rows);
});
