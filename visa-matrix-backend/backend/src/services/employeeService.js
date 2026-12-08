import supabase from "../config/supabase.js";
import { recordAuditEvent } from "../core/audit.js";
import { ForbiddenError, NotFoundError } from "../core/errors.js";
import { hasRoleAccess, normalizeEnterpriseRole } from "../config/rbac.js";
import {
  buildWorkflowMetadata,
  EMPLOYEE_PROFILE_SELECT,
  mapEmployeeRecord,
  wouldCreateReportingCycle,
} from "../utils/employeeHierarchy.js";
import { getRequiredOrganizationId } from "../utils/tenantSecurity.js";
import { getUserRoleWithDetails } from "../modules/admin/role.repository.js";
import { getUserEffectivePermissions } from "../modules/admin/permission.repository.js";

const HR_MANAGER_ROLES = ["Super Admin", "Admin", "HR Manager"];

const getActorId = (actor = {}) => actor.userId || actor.id || actor.authUserId || null;

const requireActorId = (actor) => {
  const actorId = getActorId(actor);
  if (!actorId) {
    throw new ForbiddenError("Authenticated user context is required.");
  }
  return actorId;
};

export function canManageAllEmployees(actor) {
  return hasRoleAccess(actor?.role || actor?.roleCode, HR_MANAGER_ROLES);
}

function generateEmployeeCode() {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `VM-${year}-${suffix}`;
}

async function assertOrganizationReference(tableName, recordId, organizationId) {
  if (!recordId) return;

  const { data, error } = await supabase
    .from(tableName)
    .select("id")
    .eq("id", recordId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new NotFoundError(`${tableName} record not found in this organization.`);
  }
}

async function assertEmployeeReferences(payload, organizationId) {
  await Promise.all([
    assertOrganizationReference("departments", payload.departmentId, organizationId),
    assertOrganizationReference("roles", payload.roleId, organizationId),
    assertOrganizationReference("branches", payload.branchId, organizationId),
    assertOrganizationReference("profiles", payload.reportingManagerId, organizationId),
  ]);
}

function applyEmployeeListScope(query, actor, organizationId) {
  let scopedQuery = query.eq("organization_id", organizationId);
  if (!canManageAllEmployees(actor)) {
    scopedQuery = scopedQuery.eq("reporting_manager_id", requireActorId(actor));
  }
  return scopedQuery;
}

export async function listEmployees(actor, filters = {}) {
  const organizationId = getRequiredOrganizationId(actor);
  const {
    page = 1,
    limit = 20,
    role,
    department,
    status,
    search,
  } = filters;
  const offset = (page - 1) * limit;

  let query = supabase
    .from("profiles")
    .select(EMPLOYEE_PROFILE_SELECT, { count: "exact" })
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  query = applyEmployeeListScope(query, actor, organizationId);

  if (status) query = query.eq("status", status);
  if (department) query = query.eq("department_id", department);
  if (search) {
    const safeSearch = String(search).replace(/[(),]/g, " ").trim();
    if (safeSearch) {
      query = query.or(
        `full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,employee_code.ilike.%${safeSearch}%`,
      );
    }
  }

  const { data, count, error } = await query;
  if (error) throw error;

  let items = (data || []).map(mapEmployeeRecord);
  if (role) {
    const requestedRole = normalizeEnterpriseRole(role);
    items = requestedRole
      ? items.filter(
          (item) => normalizeEnterpriseRole(item.role?.name) === requestedRole,
        )
      : [];
  }

  return {
    items,
    total: count ?? items.length,
    page,
    pageSize: limit,
  };
}

export async function getEmployeeById(actor, employeeId) {
  const organizationId = getRequiredOrganizationId(actor);
  let query = supabase
    .from("profiles")
    .select(EMPLOYEE_PROFILE_SELECT)
    .eq("id", employeeId)
    .eq("organization_id", organizationId)
    .neq("status", "deleted")
    .maybeSingle();

  if (!canManageAllEmployees(actor)) {
    query = query.eq("reporting_manager_id", requireActorId(actor));
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ? mapEmployeeRecord(data) : null;
}

export async function getEmployeeFormOptions(actor) {
  const organizationId = getRequiredOrganizationId(actor);

  const [departments, roles, branches, managers] = await Promise.all([
    supabase
      .from("departments")
      .select("id, name")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .order("name"),
    supabase
      .from("roles")
      .select("id, name")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .order("name"),
    supabase
      .from("branches")
      .select("id, name, code")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .order("name"),
    supabase
      .from("profiles")
      .select("id, full_name, designation, employee_code, user_roles(role_id, roles(name, organization_id))")
      .eq("organization_id", organizationId)
      .neq("status", "deleted")
      .in("status", ["active", "pending"])
      .order("full_name"),
  ]);

  const failedQuery = [departments, roles, branches, managers].find((result) => result.error);
  if (failedQuery?.error) throw failedQuery.error;

  return {
    departments: departments.data || [],
    roles: roles.data || [],
    branches: branches.data || [],
    managers: (managers.data || []).map((manager) => ({
      id: manager.id,
      fullName: manager.full_name,
      designation: manager.designation,
      employeeId: manager.employee_code,
      roleName:
        manager.user_roles?.length === 1 &&
        manager.user_roles[0].roles?.organization_id === organizationId
          ? manager.user_roles[0].roles.name
          : null,
      label: `${manager.full_name} — ${
        manager.designation ||
        (manager.user_roles?.length === 1 &&
        manager.user_roles[0].roles?.organization_id === organizationId
          ? manager.user_roles[0].roles.name
          : null) ||
        "Manager"
      }`,
    })),
  };
}

export async function getHrDashboardSummary(actor) {
  const organizationId = getRequiredOrganizationId(actor);
  let query = supabase
    .from("profiles")
    .select("id, status, joining_date, reporting_manager_id", { count: "exact" })
    .eq("organization_id", organizationId)
    .neq("status", "deleted");

  query = applyEmployeeListScope(query, actor, organizationId);

  const { data, count, error } = await query;
  if (error) throw error;

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const rows = data || [];
  return {
    totalEmployees: count ?? rows.length,
    activeEmployees: rows.filter((row) => row.status === "active").length,
    newHires30d: rows.filter(
      (row) => row.joining_date && new Date(row.joining_date) >= thirtyDaysAgo,
    ).length,
    withReportingManager: rows.filter((row) => row.reporting_manager_id).length,
    pendingReviews: rows.filter((row) => row.status === "pending").length,
  };
}

async function validateManagerAssignment(employeeId, managerId, organizationId) {
  await assertOrganizationReference("profiles", managerId, organizationId);
  if (await wouldCreateReportingCycle(supabase, employeeId, managerId, organizationId)) {
    const error = new Error(
      "Invalid reporting hierarchy: circular manager assignment detected.",
    );
    error.statusCode = 400;
    throw error;
  }
}

async function replaceCurrentRole(employeeId, roleId, organizationId) {
  if (roleId) await assertOrganizationReference("roles", roleId, organizationId);
  const { data: currentAssignments, error: currentError } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", employeeId);
  if (currentError) throw currentError;

  const previousRoleIds = (currentAssignments || []).map((entry) => entry.role_id);

  if (roleId && !previousRoleIds.includes(roleId)) {
    const { error: insertError } = await supabase.from("user_roles").insert({
      user_id: employeeId,
      role_id: roleId,
    });
    if (insertError) throw insertError;
  }

  let deleteQuery = supabase.from("user_roles").delete().eq("user_id", employeeId);
  if (roleId) deleteQuery = deleteQuery.neq("role_id", roleId);
  const { error: deleteError } = await deleteQuery;
  if (deleteError) {
    if (roleId && !previousRoleIds.includes(roleId)) {
      await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", employeeId)
        .eq("role_id", roleId);
    }
    throw deleteError;
  }

  if (!roleId) return;
}

export async function createEmployeeRecord(actor, payload) {
  const organizationId = getRequiredOrganizationId(actor);
  const actorId = requireActorId(actor);
  const {
    email,
    fullName,
    phone,
    departmentId,
    roleId,
    branchId,
    reportingManagerId,
    designation,
    joiningDate,
    employeeCode,
    profilePhoto,
    status = "pending",
  } = payload;

  await assertEmployeeReferences(payload, organizationId);
  await validateManagerAssignment(null, reportingManagerId, organizationId);

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password: Math.random().toString(36).slice(-12),
    email_confirm: true,
  });
  if (authError) throw authError;

  const code = employeeCode || generateEmployeeCode();
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .insert([{
      id: authData.user.id,
      email,
      full_name: fullName,
      phone: phone || null,
      avatar_url: profilePhoto || null,
      employee_code: code,
      designation: designation || null,
      joining_date: joiningDate || null,
      organization_id: organizationId,
      department_id: departmentId || null,
      branch_id: branchId || null,
      reporting_manager_id: reportingManagerId || null,
      status,
      force_password_change: true,
      created_by: actorId,
      metadata: buildWorkflowMetadata(),
    }])
    .select(EMPLOYEE_PROFILE_SELECT)
    .single();

  if (profileError) {
    await supabase.auth.admin.deleteUser(authData.user.id).catch(() => null);
    throw profileError;
  }

  if (roleId) {
    const { error: assignmentError } = await supabase.from("user_roles").insert({
      user_id: profile.id,
      role_id: roleId,
    });
    if (assignmentError) {
      await supabase.from("profiles").delete().eq("id", profile.id).eq("organization_id", organizationId);
      await supabase.auth.admin.deleteUser(authData.user.id).catch(() => null);
      throw assignmentError;
    }
  }

  await logAudit(actor, "employee_created", profile.id, null, profile);
  return mapEmployeeRecord(profile);
}

export async function updateEmployeeRecord(actor, employeeId, payload) {
  const organizationId = getRequiredOrganizationId(actor);
  const actorId = requireActorId(actor);
  const isManager = canManageAllEmployees(actor);

  let currentQuery = supabase
    .from("profiles")
    .select("*")
    .eq("id", employeeId)
    .eq("organization_id", organizationId)
    .neq("status", "deleted");
  if (!isManager) currentQuery = currentQuery.eq("reporting_manager_id", actorId);

  const { data: oldRow, error: currentError } = await currentQuery.maybeSingle();
  if (currentError) throw currentError;
  if (!oldRow) throw new NotFoundError("Employee not found.");

  const nextDepartmentId = payload.departmentId !== undefined ? payload.departmentId : oldRow.department_id;
  const currentRole = await getUserRoleWithDetails(employeeId, organizationId);
  const nextRoleId = payload.roleId !== undefined
    ? payload.roleId
    : currentRole?.roleId || null;
  const nextBranchId = payload.branchId !== undefined ? payload.branchId : oldRow.branch_id;
  const managerId = payload.reportingManagerId !== undefined
    ? payload.reportingManagerId
    : oldRow.reporting_manager_id;

  await assertEmployeeReferences({
    departmentId: nextDepartmentId,
    roleId: nextRoleId,
    branchId: nextBranchId,
    reportingManagerId: managerId,
  }, organizationId);
  await validateManagerAssignment(employeeId, managerId, organizationId);

  const updatePayload = {
    full_name: payload.fullName ?? oldRow.full_name,
    phone: payload.phone ?? oldRow.phone,
    avatar_url: payload.profilePhoto ?? oldRow.avatar_url,
    designation: payload.designation ?? oldRow.designation,
    joining_date: payload.joiningDate ?? oldRow.joining_date,
    employee_code: payload.employeeCode ?? oldRow.employee_code,
    department_id: nextDepartmentId || null,
    branch_id: nextBranchId || null,
    reporting_manager_id: managerId || null,
    status: payload.status ?? oldRow.status,
    metadata: buildWorkflowMetadata(oldRow.metadata || {}),
  };

  let updateQuery = supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", employeeId)
    .eq("organization_id", organizationId);
  if (!isManager) updateQuery = updateQuery.eq("reporting_manager_id", actorId);

  const { data: profile, error } = await updateQuery
    .select(EMPLOYEE_PROFILE_SELECT)
    .maybeSingle();
  if (error) throw error;
  if (!profile) throw new NotFoundError("Employee not found.");

  if (payload.roleId !== undefined) {
    await replaceCurrentRole(employeeId, nextRoleId, organizationId);
  }

  await logAudit(actor, "employee_updated", employeeId, oldRow, profile);
  return mapEmployeeRecord(profile);
}

export async function changeEmployeeStatusRecord(actor, employeeId, status) {
  return updateEmployeeRecord(actor, employeeId, { status });
}

export async function toggleAccountLockRecord(actor, employeeId, isLocked) {
  const organizationId = getRequiredOrganizationId(actor);
  const actorId = requireActorId(actor);
  const lockTime = isLocked ? new Date(Date.now() + 30 * 60 * 1000).toISOString() : null;

  let query = supabase
    .from("profiles")
    .update({ is_locked: isLocked, locked_until: lockTime, failed_login_attempts: 0 })
    .eq("id", employeeId)
    .eq("organization_id", organizationId);
  if (!canManageAllEmployees(actor)) query = query.eq("reporting_manager_id", actorId);

  const { data, error } = await query.select(EMPLOYEE_PROFILE_SELECT).maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError("Employee not found.");
  return mapEmployeeRecord(data);
}

export async function getEmployeePermissions(actor, employeeId) {
  const organizationId = getRequiredOrganizationId(actor);
  const access = await getUserEffectivePermissions(employeeId, organizationId, {
    requireRole: false,
  });
  return access.permissions;
}

async function logAudit(actor, action, resourceId, oldValues, newValues) {
  const organizationId = getRequiredOrganizationId(actor);
  const actorId = requireActorId(actor);
  await recordAuditEvent({
    action,
    resourceType: "profile",
    resourceId,
    organizationId,
    context: {
      user: {
        userId: actorId,
        organization_id: organizationId,
      },
    },
    before: oldValues,
    after: newValues,
    metadata: { source: "employee" },
  });
}
