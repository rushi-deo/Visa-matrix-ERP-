import { Router } from "express";
import { requestValidator } from "../../middleware/requestValidator.js";
import { authenticateUser } from "../../middleware/auth.js";
import {
  authorizeLeadsCreate,
  authorizeLeadsEdit,
  authorizeLeadsView,
} from "./lead.authorization.js";
import { rejectLeadAccess } from "./lead.access.js";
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
  rejectLeadAccess,
  listLeadsController,
);
router.get(
  "/:id",
  authorizeLeadsView,
  requestValidator({ params: leadIdParamsSchema }),
  rejectLeadAccess,
  getLeadController,
);
router.post(
  "/",
  authorizeLeadsCreate,
  requestValidator({ body: leadCreateBodySchema }),
  rejectLeadAccess,
  createLeadController,
);
router.post(
  "/:id/convert",
  requestValidator({ params: leadIdParamsSchema, body: leadConvertBodySchema }),
  rejectLeadAccess,
  convertLeadController,
);
router.put(
  "/:id",
  authorizeLeadsEdit,
  requestValidator({ params: leadIdParamsSchema, body: leadUpdateBodySchema }),
  rejectLeadAccess,
  updateLeadController,
);
router.delete(
  "/:id",
  requestValidator({ params: leadIdParamsSchema }),
  rejectLeadAccess,
  deleteLeadController,
);

export default router;
