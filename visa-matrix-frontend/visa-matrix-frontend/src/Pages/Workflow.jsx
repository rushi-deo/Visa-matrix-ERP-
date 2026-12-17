import React from "react";
import { useEffect, useMemo, useState } from "react";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import DashboardLayout from "../layout/DashboardLayout";
import {
  fetchApplications,
} from "../services/application.service";
import { fetchPayments } from "../services/payments.service";
import { fetchTasks } from "../services/tasks.service";
import { fetchWorkflows } from "../services/workflows.service";
import { getPaymentReminderAlerts } from "../services/erpService";

const workflowPlaybooks = [
  {
    name: "Document checklist review",
    description: "Use the Documents workspace to review submitted evidence against the configured visa requirements.",
  },
  {
    name: "Payment follow-up",
    description: "Review invoice due dates and recorded payment status in the Payments workspace.",
  },
  {
    name: "Interview preparation",
    description: "Record interview details on the application before using this workspace to coordinate follow-up.",
  },
];

export default function Workflow() {
  const [data, setData] = useState({
    applications: [],
    payments: [],
    tasks: [],
    workflows: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchApplications(),
      fetchPayments(),
      fetchTasks(),
      fetchWorkflows(),
    ])
      .then(([applications, payments, tasks, workflows]) => {
        if (active) setData({ applications, payments, tasks, workflows });
      })
      .catch((loadError) => {
        if (active) setError(loadError.message ?? "Unable to load workflow data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const workflowSnapshot = useMemo(() => {
    const totals = new Map();
    for (const application of data.applications) {
      const status = application.status || application.application_status || "unknown";
      totals.set(status, (totals.get(status) ?? 0) + 1);
    }
    return [...totals].map(([stage, total]) => ({ stage, total }));
  }, [data.applications]);
  const paymentAlerts = useMemo(
    () => getPaymentReminderAlerts(data.payments),
    [data.payments],
  );
  const openTasks = data.tasks.filter(
    (task) => !["completed", "done", "closed"].includes(
      String(task.status ?? task.task_status ?? "").toLowerCase(),
    ),
  ).length;
  const activeWorkflows = data.workflows.filter(
    (workflow) => workflow.is_active !== false,
  );

  return (
    <DashboardLayout>
      <PageHeader
        title="Workflow Automation"
        description="Live workflow definitions, application statuses, tasks, and invoice reminders from the authenticated backend."
      />

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading workflow data...</p> : null}

      <section className="summary-grid">
        <StatCard title="Application Statuses" value={workflowSnapshot.length} icon="AS" color="#2563EB" />
        <StatCard title="Active Definitions" value={activeWorkflows.length} icon="WD" color="#22C55E" />
        <StatCard title="Open Tasks" value={openTasks} icon="OT" color="#F97316" />
        <StatCard title="Payment Alerts" value={paymentAlerts.length} icon="PA" color="#0F172A" />
      </section>

      <section className="workflow-grid">
        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Application Status Coverage</h3>
              <p>Current cases grouped by their persisted application status.</p>
            </div>
          </div>
          <div className="kpi-list">
            {workflowSnapshot.map(({ stage, total }) => (
              <div className="kpi-item" key={stage}>
                <strong>{stage}</strong>
                <strong>{total}</strong>
              </div>
            ))}
            {!loading && !error && workflowSnapshot.length === 0 ? (
              <p className="empty-state">No applications are available.</p>
            ) : null}
          </div>
        </article>

        <article className="panel">
          <div className="panel__header">
            <div>
              <h3>Workflow Definitions</h3>
              <p>Configured rules retrieved from the organization-scoped workflow API.</p>
            </div>
          </div>
          <div className="kpi-list">
            {activeWorkflows.map((workflow) => (
              <div className="kpi-item" key={workflow.id}>
                <div className="message-thread">
                  <strong>{workflow.name}</strong>
                  <p>{workflow.description || workflow.trigger_key || "No description"}</p>
                </div>
                <span className="tag">{workflow.trigger_key}</span>
              </div>
            ))}
            {!loading && !error && activeWorkflows.length === 0 ? (
              <p className="empty-state">No active workflow definitions are configured.</p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3>Payment Reminders</h3>
            <p>Alerts derived from live invoice records.</p>
          </div>
        </div>
        <div className="alert-stack">
          {paymentAlerts.map((alert) => (
            <article className={`alert-card alert-card--${alert.type}`} key={alert.id}>
              <span className="alert-card__eyebrow">{alert.title}</span>
              <strong>{alert.description}</strong>
            </article>
          ))}
          {!loading && !error && paymentAlerts.length === 0 ? (
            <p className="empty-state">No payment reminders are due.</p>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3>Open Tasks</h3>
            <p>Tasks retrieved from the organization-scoped task API.</p>
          </div>
        </div>
        <div className="kpi-list">
          {data.tasks
            .filter((task) => !["completed", "done", "closed"].includes(
              String(task.status ?? task.task_status ?? "").toLowerCase(),
            ))
            .slice(0, 10)
            .map((task) => (
              <div className="kpi-item" key={task.id}>
                <div className="message-thread">
                  <strong>{task.title || "Untitled task"}</strong>
                  <p>{task.application_id ? `Application ${task.application_id}` : "No application linked"}</p>
                </div>
                <span className="tag">{task.status ?? task.task_status ?? "Unknown"}</span>
              </div>
            ))}
          {!loading && !error && openTasks === 0 ? (
            <p className="empty-state">No open tasks are available.</p>
          ) : null}
        </div>
      </section>

      <section className="cards-grid">
        {workflowPlaybooks.map((playbook) => (
          <article className="panel panel--card" key={playbook.name}>
            <div className="panel__header">
              <div>
                <h3>{playbook.name}</h3>
                <p>Operational guidance</p>
              </div>
            </div>
            <p className="panel__body-copy">{playbook.description}</p>
          </article>
        ))}
      </section>
    </DashboardLayout>
  );
}
