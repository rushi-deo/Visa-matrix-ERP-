import { Router } from "express";
import { requestValidator } from "../../middleware/requestValidator.js";
import { authenticateUser } from "../../middleware/auth.js";
import {
  authorizeLeadsCreate,
  authorizeLeadsEdit,
  authorizeLeadsView,
} from "./lead.authorization.js";
import {
  leadCreateBodySchema,
  leadConvertBodySchema,
  leadIdParamsSchema,
  leadListQuerySchema,
  leadUpdateBodySchema,
} from "./lead.validation.js";

import {
  listLeadsController,
  getLeadController,
  createLeadController,
  updateLeadController,
  deleteLeadController,
  convertLeadController,
} from "./lead.controller.js";

const router = Router();

router.use(authenticateUser);

router.get(
  "/",
  authorizeLeadsView,
  requestValidator({ query: leadListQuerySchema }),
  listLeadsController,
);
router.get(
  "/:id",
  authorizeLeadsView,
  requestValidator({ params: leadIdParamsSchema }),
  getLeadController,
);
router.post(
  "/",
  authorizeLeadsCreate,
  requestValidator({ body: leadCreateBodySchema }),
  createLeadController,
);
router.post(
  "/:id/convert",
  authorizeLeadsEdit,
  requestValidator({ params: leadIdParamsSchema, body: leadConvertBodySchema }),
  convertLeadController,
);
router.put(
  "/:id",
  authorizeLeadsEdit,
  requestValidator({ params: leadIdParamsSchema, body: leadUpdateBodySchema }),
  updateLeadController,
);
router.delete(
  "/:id",
  authorizeLeadsEdit,
  requestValidator({ params: leadIdParamsSchema }),
  deleteLeadController,
);

export default router;
