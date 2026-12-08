import {
  createDepartment,
  deleteDepartment,
  getDepartmentById,
  listDepartments,
  updateDepartment,
} from "./department.repository.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const pickDepartmentFields = (payload = {}) =>
  Object.fromEntries(
    ["name", "code", "address", "status"]
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );

export const getDepartments = async (query, authContext) =>
  listDepartments(query, getRequiredOrganizationId(authContext));
export const getDepartment = async (id, authContext) =>
  getDepartmentById(id, getRequiredOrganizationId(authContext));
export const createDepartmentRecord = async (payload, authContext) =>
  createDepartment(
    pickDepartmentFields(payload),
    getRequiredOrganizationId(authContext),
  );
export const updateDepartmentRecord = async (id, payload, authContext) =>
  updateDepartment(
    id,
    pickDepartmentFields(payload),
    getRequiredOrganizationId(authContext),
  );
export const deleteDepartmentRecord = async (id, authContext) =>
  deleteDepartment(id, getRequiredOrganizationId(authContext));

export default {
  getDepartments,
  getDepartment,
  createDepartmentRecord,
  updateDepartmentRecord,
  deleteDepartmentRecord,
};
