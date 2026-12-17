import apiClient, { extractResponseData } from "../../../services/apiClient.js";

const getCollection = (response, label) => {
  const payload = extractResponseData(response);
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  throw new Error(`The ${label} API returned an invalid collection response.`);
};

const getRecord = (response, label) => {
  const payload = extractResponseData(response);
  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    throw new Error(`The ${label} API returned an invalid record response.`);
  }
  return payload;
};

const normalizeEmployee = (employee) => ({
  ...employee,
  employee_code: employee.employeeId ?? employee.employee_code ?? "",
  name: employee.fullName ?? employee.full_name ?? employee.name ?? "",
  job_title: employee.designation ?? employee.job_title ?? "",
  department:
    typeof employee.department === "object"
      ? employee.department?.name ?? ""
      : employee.department ?? "",
  location:
    typeof employee.branch === "object"
      ? employee.branch?.name ?? ""
      : employee.branch ?? "",
  reporting_manager:
    typeof employee.reportingTo === "object"
      ? employee.reportingTo?.fullName ?? ""
      : employee.reporting_manager ?? "",
  role_template: employee.role?.name ?? employee.role_template ?? "",
  status: employee.employmentStatus ?? employee.status ?? "",
});

const unsupported = (feature) => {
  throw new Error(
    `${feature} is not available from the authenticated backend API.`,
  );
};

const permissionModules = {
  CRM: "crm",
  Applications: "applications",
  Documents: "documents",
  Payments: "payments",
  HR: "hr",
  Reports: "reports",
  Notifications: "notifications",
  Workflow: "workflows",
};

const toPermissionMatrix = (permissions) =>
  permissions.reduce((matrix, permission) => {
    const moduleName =
      Object.keys(permissionModules).find(
        (label) => permissionModules[label] === permission.module,
      ) ?? permission.module;
    const action = permission.action
      ? `${permission.action[0].toUpperCase()}${permission.action.slice(1)}`
      : "";
    if (!moduleName || !action) return matrix;
    matrix[moduleName] = [...(matrix[moduleName] ?? []), action];
    return matrix;
  }, {});

export const createHrWorkspaceApi = (client = apiClient) => {
  const getRoles = async () =>
    getCollection(await client.get("/admin/roles"), "Roles");

  return {
    async getDashboard() {
      return getRecord(
        await client.get("/employees/dashboard"),
        "Employee dashboard",
      );
    },

    async getEmployees(params = {}) {
      const { data: response } = await client.get("/employees", {
        params: {
          ...params,
          department: params.department === "All" ? undefined : params.department,
          status: params.status === "All" ? undefined : params.status,
        },
      });
      if (!Array.isArray(response?.data)) {
        throw new Error("The Employees API returned an invalid collection response.");
      }
      return {
        items: response.data.map(normalizeEmployee),
        total: response.total,
        page: response.page,
        pageSize: response.pageSize,
      };
    },

    async getEmployeeOptions() {
      const options = getRecord(
        await client.get("/employees/options"),
        "Employee options",
      );
      for (const key of ["departments", "roles", "branches", "managers"]) {
        if (!Array.isArray(options[key])) {
          throw new Error(`The Employee Options API returned invalid ${key}.`);
        }
      }
      return options;
    },

    async createEmployee(payload) {
      const response = await client.post("/employees", {
        email: payload.email,
        fullName: payload.fullName,
        phone: payload.phone || undefined,
        departmentId: payload.departmentId || undefined,
        roleId: payload.roleId || undefined,
        branchId: payload.branchId || undefined,
        reportingManagerId: payload.reportingManagerId || undefined,
        designation: payload.designation || undefined,
        joiningDate: payload.dateOfJoining || payload.joiningDate || undefined,
        employeeCode: payload.employeeCode || undefined,
        status: "pending",
      });
      return normalizeEmployee(getRecord(response, "Employees"));
    },

    async updateEmployee(employeeId, payload) {
      const response = await client.patch(`/employees/${employeeId}`, payload);
      return normalizeEmployee(getRecord(response, "Employees"));
    },

    async changeEmployeeStatus(employeeId, status) {
      const response = await client.patch(`/employees/${employeeId}/status`, {
        status,
      });
      return normalizeEmployee(getRecord(response, "Employees"));
    },

    async getRoleTemplates() {
      const roles = await getRoles();
      return {
        items: await Promise.all(
          roles.map(async (role) => ({
            ...role,
            permissions: toPermissionMatrix(
              getCollection(
                await client.get(`/admin/roles/${role.id}/permissions`),
                "Role permissions",
              ),
            ),
          })),
        ),
      };
    },

    async updateRoleTemplatePermissions(roleName, permissionMatrix) {
      const [roles, permissions] = await Promise.all([
        getRoles(),
        getCollection(await client.get("/admin/permissions"), "Permissions"),
      ]);
      const role = roles.find((item) => item.name === roleName);
      if (!role) throw new Error("The selected role is no longer available.");

      const permissionIds = [];
      for (const [label, actions] of Object.entries(permissionMatrix)) {
        const module = permissionModules[label] ?? label.toLowerCase();
        for (const actionLabel of actions) {
          const permission = permissions.find(
            (item) =>
              item.module === module &&
              item.action === actionLabel.toLowerCase(),
          );
          if (!permission) {
            throw new Error(
              `The ${label}:${actionLabel.toLowerCase()} permission is not available.`,
            );
          }
          permissionIds.push(permission.id);
        }
      }

      const response = await client.put(
        `/admin/roles/${role.id}/permissions`,
        { permissionIds },
      );
      return {
        ...role,
        permissions: toPermissionMatrix(
          getCollection(response, "Role permissions"),
        ),
      };
    },

    async getDepartments() {
      return {
        items: getCollection(
          await client.get("/departments"),
          "Departments",
        ),
      };
    },

    async getAuditLogs() {
      return {
        items: getCollection(
          await client.get("/admin/audit-logs"),
          "Audit logs",
        ),
      };
    },

    async getEmployeeProfile(employeeId) {
      const employee = getRecord(
        await client.get(`/employees/${employeeId}`),
        "Employees",
      );
      return { employee: normalizeEmployee(employee) };
    },

    async getPayrollLogs() {
      return unsupported("Payroll");
    },

    async processPayroll() {
      return unsupported("Payroll processing");
    },

    async getWorkflowDefinitions() {
      return unsupported("HR workflow definitions");
    },

    async createWorkflowDefinition() {
      return unsupported("HR workflow creation");
    },

    async getWorkflowInstances() {
      return unsupported("HR workflow instances");
    },

    async getCandidates() {
      return unsupported("HR recruitment");
    },

    async moveCandidateStage() {
      return unsupported("HR recruitment");
    },

    async getPerformanceDashboard() {
      return unsupported("HR performance");
    },

    async getPerformanceReviews() {
      return unsupported("HR performance");
    },

    async getNotifications() {
      return getCollection(
        await client.get("/notifications"),
        "Notifications",
      );
    },

    async getAiInsights() {
      return unsupported("HR AI insights");
    },
  };
};

export const hrWorkspaceApi = createHrWorkspaceApi();
