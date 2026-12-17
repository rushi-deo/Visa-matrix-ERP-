import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import DataTable from "../components/DataTable";
import StatusPill from "../components/StatusPill";
import { hrWorkspaceApi } from "../features/hr/api/hrWorkspaceApi";
import HrCreateEmployeeDrawer from "../features/hr/components/HrCreateEmployeeDrawer";
import HrErrorState from "../features/hr/components/HrErrorState";
import HrLoadingState from "../features/hr/components/HrLoadingState";
import HrWorkspaceLayout from "../features/hr/components/HrWorkspaceLayout";
import { useHrResource } from "../features/hr/hooks/useHrResource";

export default function HREmployeesWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [drawerOpen, setDrawerOpen] = useState(searchParams.get("create") === "1");
  const [actionError, setActionError] = useState("");

  const { data, error, loading, reload, setData } = useHrResource(
    () => hrWorkspaceApi.getEmployees({ search, department: departmentFilter, status: statusFilter }),
    [search, departmentFilter, statusFilter],
  );
  const {
    data: options,
    error: optionsError,
    reload: reloadOptions,
  } = useHrResource(() => hrWorkspaceApi.getEmployeeOptions(), []);

  const showDrawer = drawerOpen || searchParams.get("create") === "1";
  const employees = useMemo(() => data?.items ?? [], [data?.items]);
  const departments = options?.departments ?? [];

  const handleCreateEmployee = async (payload) => {
    const createdEmployee = await hrWorkspaceApi.createEmployee(payload);
    setData((currentData) => ({
      ...(currentData ?? {}),
      items: [createdEmployee, ...(currentData?.items ?? [])],
      total: (currentData?.total ?? 0) + 1,
    }));
  };

  const handleStatusChange = async (employee) => {
    setActionError("");
    try {
      await hrWorkspaceApi.changeEmployeeStatus(
        employee.id,
        employee.status === "suspended" ? "active" : "suspended",
      );
      await reload();
    } catch (statusError) {
      setActionError(statusError.message ?? "Unable to update employee status.");
    }
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    if (searchParams.get("create")) {
      setSearchParams({});
    }
  };

  return (
    <HrWorkspaceLayout
      title="Employee Management"
      description="Manage employee accounts, hierarchy, and organizational access."
      action={
        <button className="primary-button" type="button" onClick={() => setDrawerOpen(true)}>
          Create Employee
        </button>
      }
    >
      <article className="panel">
        <div className="panel__header panel__header--stacked">
          <div>
            <h3>Employee Directory</h3>
            <p>Search, filter, and manage employees from the HR workspace.</p>
          </div>
        </div>

        <div className="filter-row">
          <label className="search-toolbar">
            <span>Search employees</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, role, email" type="search" />
          </label>
          <label className="filter-select">
            <span>Department</span>
            <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}>
              <option value="All">All</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <span>Status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="All">All</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>

        {actionError ? <HrErrorState message={actionError} /> : null}
        {optionsError ? (
          <HrErrorState message={optionsError} onRetry={reloadOptions} />
        ) : null}
        {loading ? <HrLoadingState message="Loading employees..." /> : null}
        {!loading && error ? <HrErrorState message={error} onRetry={reload} /> : null}
        {!loading && !error ? (
          <DataTable
            caption="Employee management table"
            columns={[
              { key: "employee_code", label: "Employee ID" },
              {
                key: "name",
                label: "Full Name",
                render: (row) => (
                  <div className="hr-employee-cell">
                    <strong>{row.name}</strong>
                    <span>{row.email}</span>
                  </div>
                ),
              },
              { key: "department", label: "Department" },
              { key: "designation", label: "Designation", render: (row) => row.designation ?? row.job_title },
              { key: "reporting_manager", label: "Reporting Manager" },
              { key: "status", label: "Status", render: (row) => <StatusPill label={row.status} /> },
              { key: "role_template", label: "Role Template" },
              {
                key: "actions",
                label: "Actions",
                render: (row) => (
                  <div className="hr-table-actions">
                    <Link className="ghost-button" to={`/hr/employees/${row.id}`}>
                      Edit
                    </Link>
                    <Link className="ghost-button" to="/hr/roles-permissions">
                      Permissions
                    </Link>
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => handleStatusChange(row)}
                    >
                      {row.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                    <button className="ghost-button ghost-button--danger" type="button" disabled>
                      Delete
                    </button>
                  </div>
                ),
              },
            ]}
            emptyMessage="No employees match the current filters."
            rowKey="id"
            rows={employees}
          />
        ) : null}
      </article>

      {showDrawer ? (
        <HrCreateEmployeeDrawer
          departments={departments}
          managers={options?.managers ?? []}
          branches={options?.branches ?? []}
          roles={options?.roles ?? []}
          onClose={closeDrawer}
          onCreate={handleCreateEmployee}
        />
      ) : null}
    </HrWorkspaceLayout>
  );
}
