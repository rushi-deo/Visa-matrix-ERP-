import { Router } from "express";
import { requestValidator } from "../../middleware/requestValidator.js";
import { authenticateUser } from "../../middleware/auth.js";
import { authorizeLeadsView } from "./lead.authorization.js";
import { rejectLeadWrites } from "./lead.access.js";
import {
  leadCreateBodySchema,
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
  requestValidator({ body: leadCreateBodySchema }),
  rejectLeadWrites,
  createLeadController,
);
router.put(
  "/:id",
  requestValidator({ params: leadIdParamsSchema, body: leadUpdateBodySchema }),
  rejectLeadWrites,
  updateLeadController,
);
router.delete(
  "/:id",
  requestValidator({ params: leadIdParamsSchema }),
  rejectLeadWrites,
  deleteLeadController,
);

export default router;
