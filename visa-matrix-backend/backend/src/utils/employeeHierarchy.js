/**
 * Reporting hierarchy utilities — reusable for approvals, leave, escalation (future).
 */

export const EMPLOYEE_PROFILE_SELECT = `
  id,
  employee_code,
  email,
  full_name,
  phone,
  avatar_url,
  designation,
  joining_date,
  status,
  is_locked,
  last_login_at,
  created_at,
  organization_id,
  department_id,
  branch_id,
  reporting_manager_id,
  metadata,
  user_roles(role_id, roles(id, name, organization_id)),
  departments:department_id (id, name, organization_id),
  branches:branch_id (id, name, code, organization_id),
  reporting_manager:reporting_manager_id (
    id,
    full_name,
    designation,
    employee_code,
    organization_id,
    user_roles(role_id, roles(id, name, organization_id))
  )
`;

export function formatManagerLabel(manager) {
  if (!manager?.full_name) {
    return null;
  }

  const title =
    manager.designation ||
    manager.roles?.name ||
    "Manager";

  return `${manager.full_name} — ${title}`;
}

export function validateReportingAssignment(employeeId, managerId) {
  if (!managerId) {
    return { valid: true };
  }

  if (!employeeId) {
    return { valid: true };
  }

  if (employeeId === managerId) {
    return {
      valid: false,
      message: "An employee cannot report to themselves.",
    };
  }

  return { valid: true };
}

/**
 * Walks the manager chain to detect circular reporting loops.
 */
export async function wouldCreateReportingCycle(
  supabase,
  employeeId,
  managerId,
  organizationId,
) {
  const selfCheck = validateReportingAssignment(employeeId, managerId);
  if (!selfCheck.valid) {
    return true;
  }

  if (!managerId) {
    return false;
  }

  const visited = new Set(employeeId ? [employeeId] : []);
  let currentId = managerId;

  while (currentId) {
    if (visited.has(currentId)) {
      return true;
    }

    visited.add(currentId);

    const { data, error } = await supabase
      .from("profiles")
      .select("reporting_manager_id")
      .eq("id", currentId)
      .eq("organization_id", organizationId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    currentId = data?.reporting_manager_id || null;
  }

  return false;
}

export function mapEmployeeRecord(record) {
  if (!record) {
    return null;
  }

  const organizationId = String(record.organization_id || "");
  const roleAssignment =
    Array.isArray(record.user_roles) && record.user_roles.length === 1
      ? record.user_roles[0]
      : null;
  const role = roleAssignment?.roles?.organization_id === record.organization_id
    ? roleAssignment.roles
    : null;
  const department = record.departments?.organization_id === record.organization_id
    ? record.departments
    : null;
  const branch = record.branches?.organization_id === record.organization_id
    ? record.branches
    : null;
  const manager = record.reporting_manager?.organization_id === record.organization_id
    ? record.reporting_manager
    : null;
  const managerAssignment =
    Array.isArray(manager?.user_roles) && manager.user_roles.length === 1
      ? manager.user_roles[0]
      : null;
  const managerRole = managerAssignment?.roles?.organization_id === organizationId
    ? managerAssignment.roles
    : null;

  return {
    id: record.id,
    employeeId: record.employee_code || null,
    email: record.email,
    fullName: record.full_name,
    phone: record.phone || null,
    profilePhoto: record.avatar_url || null,
    designation: record.designation || null,
    joiningDate: record.joining_date || null,
    employmentStatus: record.status,
    isLocked: Boolean(record.is_locked),
    lastLoginAt: record.last_login_at,
    createdAt: record.created_at,
    organizationId: record.organization_id,
    role: role
      ? { id: role.id, name: role.name }
      : null,
    department: department
      ? { id: department.id, name: department.name }
      : null,
    branch: branch
      ? {
          id: branch.id,
          name: branch.name,
          code: branch.code,
        }
      : null,
    reportingTo: manager
      ? {
          id: manager.id,
          fullName: manager.full_name,
          designation: manager.designation,
          employeeId: manager.employee_code,
          roleName: managerRole?.name || null,
          label: formatManagerLabel({ ...manager, roles: managerRole }),
        }
      : null,
    metadata: record.metadata || {},
  };
}

export function buildWorkflowMetadata(existing = {}, patch = {}) {
  return {
    ...existing,
    workflow: {
      ...(existing?.workflow || {}),
      ...(patch.workflow || {}),
      approvalChainReady: true,
      version: 1,
    },
  };
}
