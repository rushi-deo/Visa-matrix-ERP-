import { Router } from "express";
import { z } from "zod";
import { authenticateUser } from "../../middleware/auth.js";
import { authorize } from "../../middleware/rbac.js";
import { requestValidator } from "../../middleware/requestValidator.js";
import {
  createMessageController,
  getMessageByIdController,
  listMessagesController,
  updateMessageController,
} from "./communication.controller.js";

const router = Router();

const paramsSchema = z.object({
  id: z.string().uuid(),
});

export const messageQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  applicationId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  channel: z.string().optional(),
  status: z.string().optional(),
  search: z.string().optional(),
}).strict();

const messageFieldsSchema = z
  .object({
    application_id: z.string().uuid().optional(),
    customer_id: z.string().uuid().optional(),
    channel: z.enum(["email", "sms", "whatsapp", "in_app"]).optional(),
    subject: z.string().min(2).max(160).optional(),
    content: z.string().min(2).optional(),
    body: z.string().min(2).optional(),
    recipient_email: z.string().email().optional(),
    status: z.string().min(1).max(50).optional(),
  })
  .strict();

export const messageCreateBodySchema = messageFieldsSchema.refine(
  (payload) =>
    Boolean(payload.application_id || payload.customer_id) &&
    Boolean(payload.content || payload.body),
  {
    message: "A message requires content and an application or customer link.",
  },
);

export const messageUpdateBodySchema = messageFieldsSchema.refine(
  (payload) => Object.keys(payload).length > 0,
  {
    message: "At least one field must be provided.",
  },
);

router.use(authenticateUser);

router.get(
  "/messages",
  authorize("admin", "agent", "case_manager", "accountant"),
  requestValidator({ query: messageQuerySchema }),
  listMessagesController,
);
router.get(
  "/messages/:id",
  authorize("admin", "agent", "case_manager", "accountant"),
  requestValidator({ params: paramsSchema }),
  getMessageByIdController,
);
router.post(
  "/messages",
  authorize("admin", "agent", "case_manager"),
  requestValidator({ body: messageCreateBodySchema }),
  createMessageController,
);
router.put(
  "/messages/:id",
  authorize("admin", "agent", "case_manager"),
  requestValidator({ params: paramsSchema, body: messageUpdateBodySchema }),
  updateMessageController,
);

export default router;
