/**
 * Employee Management Routes
 */

import { Router } from "express";
import { z } from "zod";
import { requestValidator } from "../middleware/requestValidator.js";
import {
  authenticateToken,
  authorizeRoles as requireRole,
  requireSuperAdmin,
} from "../middleware/rbac.middleware.js";
import {
  getEmployees,
  getEmployee,
  getEmployeeOptions,
  getHrDashboard,
  createEmployee,
  updateEmployee,
  changeEmployeeStatus,
  assignRole,
  toggleAccountLock,
  getEmployeePermissions,
} from "../controllers/employeeController.js";

const router = Router();

const HR_MANAGE_ROLES = ["Super Admin", "Admin", "HR Manager"];

export const createEmployeeSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  roleId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  reportingManagerId: z.string().uuid().optional().nullable(),
  designation: z.string().max(120).optional(),
  joiningDate: z.string().date().optional(),
  employeeCode: z.string().max(40).optional(),
  profilePhoto: z.string().url().optional(),
  status: z
    .enum(["pending", "active", "suspended", "inactive"])
    .optional(),
}).strict();

export const updateEmployeeSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(6).max(30).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  roleId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  reportingManagerId: z.string().uuid().optional().nullable(),
  designation: z.string().max(120).optional().nullable(),
  joiningDate: z.string().date().optional().nullable(),
  employeeCode: z.string().max(40).optional(),
  profilePhoto: z.string().url().optional().nullable(),
  status: z.enum(["pending", "active", "suspended", "inactive"]).optional(),
}).strict();

export const assignRoleSchema = z.object({
  userId: z.string().uuid(),
  roleId: z.string().uuid(),
}).strict();

const employeeIdParamsSchema = z.object({ id: z.string().uuid() }).strict();
const permissionUserParamsSchema = z.object({ userId: z.string().uuid() }).strict();

router.use(authenticateToken);

router.get(
  "/dashboard",
  requireRole(...HR_MANAGE_ROLES),
  getHrDashboard,
);

router.get(
  "/options",
  requireRole(...HR_MANAGE_ROLES),
  getEmployeeOptions,
);

router.get(
  "/",
  requireRole(...HR_MANAGE_ROLES, "Visa Officer", "Finance Manager", "Employee"),
  requestValidator({
    query: z.object({
      page: z.coerce.number().int().positive().default(1),
      limit: z.coerce.number().int().positive().max(100).default(20),
      role: z.string().optional(),
      department: z.string().optional(),
      status: z.enum(["pending", "active", "suspended", "inactive"]).optional(),
      search: z.string().max(120).optional(),
    }).strict(),
  }),
  getEmployees,
);

router.get(
  "/:id",
  requireRole(...HR_MANAGE_ROLES, "Visa Officer", "Finance Manager", "Employee"),
  requestValidator({ params: employeeIdParamsSchema }),
  getEmployee,
);

router.post(
  "/",
  requireRole(...HR_MANAGE_ROLES),
  requestValidator({ body: createEmployeeSchema }),
  createEmployee,
);

router.patch(
  "/:id",
  requireRole(...HR_MANAGE_ROLES),
  requestValidator({ params: employeeIdParamsSchema, body: updateEmployeeSchema }),
  updateEmployee,
);

router.patch(
  "/:id/status",
  requireRole(...HR_MANAGE_ROLES),
  requestValidator({
    body: z.object({
      status: z.enum(["pending", "active", "suspended", "inactive"]),
    }).strict(),
    params: employeeIdParamsSchema,
  }),
  changeEmployeeStatus,
);

router.post(
  "/assign-role",
  requireSuperAdmin,
  requestValidator({ body: assignRoleSchema }),
  assignRole,
);

router.patch(
  "/:id/lock",
  requireRole(...HR_MANAGE_ROLES),
  requestValidator({
    body: z.object({
      isLocked: z.boolean(),
    }).strict(),
    params: employeeIdParamsSchema,
  }),
  toggleAccountLock,
);

router.get(
  "/:userId/permissions",
  requireRole(...HR_MANAGE_ROLES),
  requestValidator({ params: permissionUserParamsSchema }),
  getEmployeePermissions,
);

export default router;
