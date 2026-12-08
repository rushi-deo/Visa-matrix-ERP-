export const AUTH_STORAGE_KEY = "visa-matrix-auth";

export const ERP_ROLES = [
  "super_admin",
  "admin",
  "hr_manager",
  "finance",
  "visa_consultant",
  "operations_manager",
  "visa_officer",
  "employee",
  "guest",
];

export const ROLE_ALIASES = Object.freeze({
  super_admin: "super_admin",
  "super admin": "super_admin",
  superadmin: "super_admin",
  admin: "admin",
  administrator: "admin",
  manager: "admin",
  hr: "hr_manager",
  hr_manager: "hr_manager",
  "hr manager": "hr_manager",
  finance: "finance",
  finance_manager: "finance",
  "finance manager": "finance",
  accountant: "finance",
  visa_consultant: "visa_consultant",
  "visa consultant": "visa_consultant",
  counselor: "visa_consultant",
  operations_manager: "operations_manager",
  "operations manager": "operations_manager",
  operations: "operations_manager",
  visa_officer: "visa_officer",
  "visa officer": "visa_officer",
  case_manager: "visa_officer",
  "case manager": "visa_officer",
  agent: "visa_officer",
  sales: "employee",
  employee: "employee",
  customer: "guest",
  guest: "guest",
});

export function normalizeRoleKey(role) {
  const key = String(role ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) {
    return null;
  }

  return ROLE_ALIASES[key] ?? ROLE_ALIASES[key.replace(/\s+/g, "_")] ?? null;
}

export const ERP_MODULES = [
  "dashboard",
  "customers",
  "applications",
  "countries",
  "documents",
  "invoicing",
  "hr",
  "notifications",
  "audit_logs",
  "workflow",
  "visa_questions",
  "tasks",
  "reports",
  "settings",
];

const ALL_ACTIONS = ["view", "create", "edit", "delete", "approve"];
const VIEW_ONLY = ["view"];
const STANDARD_WRITE = ["view", "create", "edit"];
const APPROVAL_WRITE = ["view", "create", "edit", "approve"];

export const ROLE_PERMISSIONS = {
  super_admin: ERP_MODULES.reduce((permissions, moduleName) => {
    permissions[moduleName] = ALL_ACTIONS;
    return permissions;
  }, {}),

  admin: {
    dashboard: VIEW_ONLY,
    customers: STANDARD_WRITE,
    applications: APPROVAL_WRITE,
    countries: STANDARD_WRITE,
    documents: STANDARD_WRITE,
    invoicing: APPROVAL_WRITE,

    // HR permission added here
    hr: STANDARD_WRITE,

    notifications: STANDARD_WRITE,
    workflow: APPROVAL_WRITE,
    visa_questions: STANDARD_WRITE,
    tasks: STANDARD_WRITE,
    reports: VIEW_ONLY,
    settings: VIEW_ONLY,
  },

  visa_officer: {
    dashboard: VIEW_ONLY,
    customers: STANDARD_WRITE,
    applications: STANDARD_WRITE,
    countries: VIEW_ONLY,
    documents: STANDARD_WRITE,
    notifications: VIEW_ONLY,
    workflow: VIEW_ONLY,
    visa_questions: STANDARD_WRITE,
    tasks: STANDARD_WRITE,
    reports: VIEW_ONLY,
  },

  finance: {
    dashboard: VIEW_ONLY,
    customers: VIEW_ONLY,
    applications: VIEW_ONLY,
    documents: VIEW_ONLY,
    invoicing: APPROVAL_WRITE,
    hr: VIEW_ONLY,
    notifications: VIEW_ONLY,
    reports: VIEW_ONLY,
  },

  hr_manager: {
    dashboard: VIEW_ONLY,
    hr: STANDARD_WRITE,
    notifications: VIEW_ONLY,
    reports: VIEW_ONLY,
  },

};

export function hasModulePermission(
  role,
  moduleName,
  action = "view",
  permissionMap = ROLE_PERMISSIONS,
) {
  if (!role || !moduleName) {
    return false;
  }

  const roleKey = normalizeRoleKey(role);
  if (!roleKey) {
    return false;
  }

  const allowedActions = permissionMap[roleKey]?.[moduleName] ?? [];
  return allowedActions.includes(action);
}