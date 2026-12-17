import React from "react";
import { useEffect, useMemo, useState } from "react";
import DataTable from "../components/DataTable";
import PageHeader from "../components/PageHeader";
import DashboardLayout from "../layout/DashboardLayout";
import { hrWorkspaceApi } from "../features/hr/api/hrWorkspaceApi.js";

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");

  useEffect(() => {
    let active = true;
    hrWorkspaceApi.getAuditLogs()
      .then(({ items }) => {
        if (active) {
          setLogs(items.map((entry) => ({
            ...entry,
            user_id: entry.user_id ?? entry.actor_id ?? "",
            module: entry.module ?? entry.resource_type ?? "",
            timestamp: entry.timestamp ?? entry.created_at ?? "",
          })));
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message ?? "Unable to load audit logs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredLogs = useMemo(
    () => logs.filter((entry) => !moduleFilter || entry.module === moduleFilter),
    [logs, moduleFilter],
  );

  return (
    <DashboardLayout>
      <PageHeader
        title="Audit Logs"
        description="Tenant-scoped audit records from the authenticated administration API."
      />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading audit logs...</p> : null}
      <section className="panel">
        <div className="panel__header panel__header--stacked">
          <div>
            <h3>Audit Trail</h3>
            <p>Audit visibility is restricted by the backend to the authenticated organization.</p>
          </div>
          <label className="filter-select">
            <span>Module</span>
            <select onChange={(event) => setModuleFilter(event.target.value)} value={moduleFilter}>
              <option value="">All modules</option>
              {[...new Set(logs.map((entry) => entry.module).filter(Boolean))].map((moduleName) => (
                <option key={moduleName} value={moduleName}>{moduleName}</option>
              ))}
            </select>
          </label>
        </div>
        <DataTable
          caption="Audit logs"
          columns={[
            { key: "user_id", label: "User" },
            { key: "module", label: "Module" },
            { key: "action", label: "Action" },
            { key: "organization_id", label: "Organization" },
            { key: "timestamp", label: "Timestamp" },
          ]}
          emptyMessage={loading ? "Loading audit logs..." : error ? "Audit logs could not be loaded." : "No audit records are available."}
          rowKey="id"
          rows={filteredLogs}
        />
      </section>
    </DashboardLayout>
  );
}
