  import { Router } from "express";
  import { z } from "zod";
  import { requestValidator } from "../../middleware/requestValidator.js";
  import {
  createInvoice,
  listInvoices,
  getInvoiceById,
  updateInvoice,
  deleteInvoice,
} from "./invoice.controller.js";
  import authMiddleware from "../../middleware/authMiddleware.js";
  import permissionMiddleware from "../../middleware/permissionMiddleware.js";

  const router = Router();

const invoiceIdParamsSchema = z.object({ id: z.string().uuid() }).strict();
export const invoiceCreateBodySchema = z.object({
  application_id: z.string().uuid().optional(),
  customer_id: z.string().uuid().optional(),
  customer_name: z.string().trim().min(1).optional(),
  amount: z.coerce.number().finite().positive()
    .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) <= 1e-7, {
      message: "Invoice amount must have at most two decimal places.",
    }),
  status: z.string().trim().min(1).max(50).optional(),
  notes: z.string().optional(),
}).strict().refine(
  (payload) => !["paid", "partially_paid"].includes(String(payload.status || "").toLowerCase()),
  { message: "Invoice payment status is managed by recorded payments.", path: ["status"] },
);
export const invoiceUpdateBodySchema = z.object({
  application_id: z.string().uuid().nullable().optional(),
  customer_id: z.string().uuid().nullable().optional(),
  invoice_no: z.string().trim().min(1).optional(),
  subtotal: z.coerce.number().finite().nonnegative().optional(),
  tax_amount: z.coerce.number().finite().nonnegative().optional(),
  total_amount: z.coerce.number().finite().nonnegative().optional(),
  status: z.string().trim().min(1).max(50).optional(),
  due_date: z.string().date().nullable().optional(),
  paid_at: z.string().datetime().nullable().optional(),
}).strict().refine((payload) => Object.keys(payload).length > 0, {
  message: "At least one supported invoice field must be provided.",
});

  router.get(
    "/",
    authMiddleware,
    permissionMiddleware("invoicing", "view"),
    listInvoices
  );
  router.get(
    "/:id",
    authMiddleware,
    permissionMiddleware("invoicing", "view"),
    getInvoiceById
  );

  router.post(
    "/",
    authMiddleware,
    permissionMiddleware("invoicing", "create"),
    requestValidator({ body: invoiceCreateBodySchema }),
    createInvoice
  );
router.put(
  "/:id",
  authMiddleware,
  permissionMiddleware("invoicing", "update"),
  requestValidator({
    params: invoiceIdParamsSchema,
    body: invoiceUpdateBodySchema,
  }),
  updateInvoice
);

router.delete(
  "/:id",
  authMiddleware,
  permissionMiddleware("invoicing", "delete"),
  requestValidator({ params: invoiceIdParamsSchema }),
  deleteInvoice
);
  export default router;
