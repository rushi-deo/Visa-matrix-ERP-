import { Router } from "express";
import { z } from "zod";
import { requestValidator } from "../../middleware/requestValidator.js";
import {
  listQuotations,
  getQuotationById,
  createQuotation,
  updateQuotation,
  deleteQuotation,
  generateInvoice,
} from "./quotation.controller.js";

import authMiddleware from "../../middleware/authMiddleware.js";
import permissionMiddleware from "../../middleware/permissionMiddleware.js";

const router = Router();

const quotationParamsSchema = z.object({ id: z.string().uuid() }).strict();
const quotationFields = {
  application_id: z.string().uuid(),
  customer_id: z.string().uuid(),
  country_name: z.string().trim().min(1),
  visa_type: z.string().trim().min(1),
  govt_fee: z.coerce.number().finite().nonnegative(),
  service_fee: z.coerce.number().finite().nonnegative(),
  consultation_fee: z.coerce.number().finite().nonnegative(),
  subtotal: z.coerce.number().finite().nonnegative(),
  gst_amount: z.coerce.number().finite().nonnegative(),
  total_amount: z.coerce.number().finite().nonnegative(),
  grand_total: z.coerce.number().finite().nonnegative(),
  status: z.string().trim().min(1).max(50),
};
export const quotationCreateBodySchema = z.object(
  Object.fromEntries(Object.entries(quotationFields).map(([key, value]) => [key, value.optional()])),
).strict();
export const quotationUpdateBodySchema = quotationCreateBodySchema
  .extend({
    application_id: quotationFields.application_id.nullable().optional(),
    customer_id: quotationFields.customer_id.nullable().optional(),
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: "At least one supported quotation field must be provided.",
  });

router.get(
  "/",
  authMiddleware,
  permissionMiddleware("quotations", "view"),
  listQuotations
);

router.get(
  "/:id",
  authMiddleware,
  permissionMiddleware("quotations", "view"),
  requestValidator({ params: quotationParamsSchema }),
  getQuotationById
);
router.post(
  "/:id/generate-invoice",
  authMiddleware,
  permissionMiddleware("quotations", "create"),
  requestValidator({ params: quotationParamsSchema }),
  generateInvoice
);
router.post(
  "/",
  authMiddleware,
  permissionMiddleware("quotations", "create"),
  requestValidator({ body: quotationCreateBodySchema }),
  createQuotation
);

router.put(
  "/:id",
  authMiddleware,
  permissionMiddleware("quotations", "edit"),
  requestValidator({ params: quotationParamsSchema, body: quotationUpdateBodySchema }),
  updateQuotation
);

router.delete(
  "/:id",
  authMiddleware,
  permissionMiddleware("quotations", "delete"),
  requestValidator({ params: quotationParamsSchema }),
  deleteQuotation
);

export default router;
