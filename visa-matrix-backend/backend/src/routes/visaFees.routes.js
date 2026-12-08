import { Router } from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import permissionMiddleware from "../middleware/permissionMiddleware.js";
import { getVisaFeesController } from "../modules/visaFees/visaFees.controller.js";

const router = Router();

router.get(
  "/:country/:visaType",
  authMiddleware,
  permissionMiddleware("invoicing", "view"),
  getVisaFeesController,
);

export default router;
