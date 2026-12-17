import React from "react";
import { useEffect, useMemo, useState } from "react";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import DashboardLayout from "../layout/DashboardLayout";
import { fetchOperationalReports } from "../services/reports.service";
import { formatCurrency } from "../services/erpService";

export default function Reports() {
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchOperationalReports()
      .then((result) => {
        if (active) setReports(result);
      })
      .catch((loadError) => {
        if (active) {
          setError(loadError.message ?? "Unable to load reports.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const statuses = useMemo(
    () => Object.entries(reports?.applications?.byStatus ?? {}),
    [reports?.applications?.byStatus],
  );
  const countries = useMemo(
    () => Object.entries(reports?.applications?.byCountryName ?? {}),
    [reports?.applications?.byCountryName],
  );
  const visaTypes = useMemo(
    () => Object.entries(reports?.applications?.byVisaType ?? {}),
    [reports?.applications?.byVisaType],
  );
  const maxStatus = Math.max(...statuses.map(([, total]) => total), 1);
  const maxCountry = Math.max(...countries.map(([, total]) => total), 1);
  const maxVisaType = Math.max(...visaTypes.map(([, total]) => total), 1);
  const approvedCount = statuses.reduce(
    (total, [status, count]) => total + (status.toLowerCase() === "approved" ? count : 0),
    0,
  );
  const rejectedCount = statuses.reduce(
    (total, [status, count]) => total + (status.toLowerCase() === "rejected" ? count : 0),
    0,
  );
  const finalDecisions = approvedCount + rejectedCount;

  return (
    <DashboardLayout>
      <PageHeader
        title="Reports & Analytics"
        description="Organization-scoped aggregates returned by the authenticated reporting APIs."
      />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading reports...</p> : null}

      {reports ? <>
      <section className="summary-grid">
        <StatCard title="Applications" value={reports.applications.total} icon="AR" color="#2563EB" />
        <StatCard title="Approved Cases" value={approvedCount} icon="AC" color="#22C55E" />
        <StatCard title="Payments Recorded" value={reports.revenue.totalPayments} icon="PM" color="#0F172A" />
        <StatCard title="Agents" value={reports.agents.agents.length} icon="AG" color="#2563EB" />
        <StatCard
          title="Final-decision approval rate"
          value={finalDecisions
            ? `${Math.round((approvedCount / finalDecisions) * 100)}%`
            : "No final decisions"}
          icon="SR"
          color="#0F172A"
        />
      </section>

      <section className="page-grid page-grid--two">
        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Applications by Status</h3>
              <p>Persisted application statuses aggregated for your organization.</p>
            </div>
          </div>
          <div className="metric-list">
            {statuses.map(([status, total]) => (
              <div className="metric-row" key={status}>
                <div className="metric-row__copy">
                  <strong>{status}</strong>
                  <span>{total} applications</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${(total / maxStatus) * 100}%` }} />
                </div>
              </div>
            ))}
            {!loading && !error && statuses.length === 0 ? (
              <p className="empty-state">No application report data is available.</p>
            ) : null}
          </div>
        </article>

        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Revenue by Currency</h3>
              <p>Payment totals are kept separate by currency.</p>
            </div>
          </div>
          <div className="kpi-list">
            {reports.revenue.currencies.map((entry) => (
              <div className="kpi-item" key={entry.currency}>
                <div className="message-thread">
                  <strong>{entry.currency}</strong>
                  <p>
                    Total {entry.currency === "UNKNOWN"
                      ? `${Number(entry.totalAmount || 0).toLocaleString("en-IN")} UNKNOWN`
                      : formatCurrency(entry.totalAmount, entry.currency)}
                    {" · "}Pending {entry.currency === "UNKNOWN"
                      ? Number(entry.pendingAmount || 0).toLocaleString("en-IN")
                      : formatCurrency(entry.pendingAmount, entry.currency)}
                  </p>
                </div>
                <strong>
                  {entry.currency === "UNKNOWN"
                    ? `${Number(entry.paidAmount || 0).toLocaleString("en-IN")} UNKNOWN`
                    : formatCurrency(entry.paidAmount, entry.currency)}
                </strong>
              </div>
            ))}
            {!loading && !error && reports.revenue.currencies.length === 0 ? (
              <p className="empty-state">No payment report data is available.</p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="page-grid page-grid--two">
        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Applications by Country</h3>
              <p>Country names are resolved from the application's country relationships.</p>
            </div>
          </div>
          <div className="metric-list">
            {countries.map(([countryId, total]) => (
              <div className="metric-row" key={countryId}>
                <div className="metric-row__copy">
                  <strong>{countryId}</strong>
                  <span>{total} applications</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${(total / maxCountry) * 100}%` }} />
                </div>
              </div>
            ))}
            {!loading && !error && countries.length === 0 ? (
              <p className="empty-state">No country report data is available.</p>
            ) : null}
          </div>
        </article>

        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Applications by Visa Type</h3>
              <p>Visa type totals are derived from the organization's application records.</p>
            </div>
          </div>
          <div className="metric-list">
            {visaTypes.map(([visaType, total]) => (
              <div className="metric-row" key={visaType}>
                <div className="metric-row__copy">
                  <strong>{visaType}</strong>
                  <span>{total} applications</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${(total / maxVisaType) * 100}%` }} />
                </div>
              </div>
            ))}
            {!loading && !error && visaTypes.length === 0 ? (
              <p className="empty-state">No visa type report data is available.</p>
            ) : null}
          </div>
        </article>

        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Agent Task Completion</h3>
              <p>Assigned and completed task totals from the organization-scoped report API.</p>
            </div>
          </div>
          <div className="kpi-list">
            {reports.agents.agents.map((agent) => (
              <div className="kpi-item" key={agent.userId}>
                <div className="message-thread">
                  <strong>{agent.fullName}</strong>
                  <p>{agent.assignedTasks} tasks assigned</p>
                </div>
                <strong>{agent.completedTasks} completed</strong>
              </div>
            ))}
            {!loading && !error && reports.agents.agents.length === 0 ? (
              <p className="empty-state">No agent report data is available.</p>
            ) : null}
          </div>
        </article>
      </section>
      </> : null}
    </DashboardLayout>
  );
}
