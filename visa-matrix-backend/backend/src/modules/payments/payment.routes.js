import { Router } from "express";
import { z } from "zod";
import authMiddleware from "../../middleware/authMiddleware.js";
import permissionMiddleware from "../../middleware/permissionMiddleware.js";
import { requestValidator } from "../../middleware/requestValidator.js";
import {
  createPaymentController,
  getPaymentByIdController,
  listPaymentsController,
} from "./payment.controller.js";

const router = Router();

const paramsSchema = z.object({
  id: z.string().uuid(),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  applicationId: z.string().uuid().optional(),
  status: z.string().optional(),
  currency: z.string().optional(),
  search: z.string().optional(),
});

export const paymentCreateBodySchema = z
  .object({
    invoice_id: z.string().uuid(),
    amount: z.coerce.number().finite().positive()
      .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) <= 1e-7, {
        message: "Payment amount must have at most two decimal places.",
      }),
    currency: z.string().trim().min(3).max(10),
    payment_status: z.enum(["pending", "paid", "failed"]).optional(),
    payment_method: z.string().optional(),
    provider_ref: z.string().trim().min(1).max(255).optional(),
  })
  .strict()
  .superRefine((payload, context) => {
    if (payload.payment_status === "paid" && !payload.provider_ref) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["provider_ref"],
        message: "A payment reference is required for a confirmed payment.",
      });
    }
  });

router.use(authMiddleware);

router.get(
  "/",
  permissionMiddleware("payments", "view"),
  requestValidator({ query: querySchema }),
  listPaymentsController
);
router.get(
  "/:id",
  permissionMiddleware("payments", "view"),
  requestValidator({ params: paramsSchema }),
  getPaymentByIdController
);
router.post(
  "/",
  permissionMiddleware("payments", "create"),
  requestValidator({ body: paymentCreateBodySchema }),
  createPaymentController
);

export default router;
