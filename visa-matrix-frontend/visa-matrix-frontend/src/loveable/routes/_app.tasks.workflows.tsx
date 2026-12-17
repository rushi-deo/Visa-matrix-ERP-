import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GitBranch, ListTodo, Plane, Wallet } from "lucide-react";
import { fetchApplications } from "@erp/services/application.service";
import { fetchPayments } from "@erp/services/payments.service";
import { fetchTasks } from "@erp/services/tasks.service";
import { fetchWorkflows } from "@erp/services/workflows.service";
import { loadDashboardSections } from "@erp/services/dashboard.service";
import { getPaymentReminderAlerts } from "@erp/services/erpService";

type Application = { id: string; status?: string; application_status?: string };
type Payment = {
  invoiceId: string;
  customer: string;
  application: string;
  paymentStatus: string;
  dueDate?: string;
};
type Task = {
  id: string;
  title?: string;
  status?: string;
  task_status?: string;
  application_id?: string;
};
type Workflow = {
  id: string;
  name: string;
  description?: string;
  trigger_key?: string;
  is_active?: boolean;
};

const guidance = [
  {
    title: "Document checklist review",
    description: "Use the Documents workspace to review submitted evidence against configured visa requirements.",
  },
  {
    title: "Payment follow-up",
    description: "Use invoice due dates and recorded payment status to coordinate follow-up.",
  },
  {
    title: "Interview preparation",
    description: "Record interview details on the application before coordinating follow-up.",
  },
];

export const Route = createFileRoute("/_app/tasks/workflows")({ component: Page });

function Page() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    loadDashboardSections({
      applications: fetchApplications,
      payments: fetchPayments,
      tasks: fetchTasks,
      workflows: fetchWorkflows,
    })
      .then(({ data, errors: sectionErrors }) => {
        if (!active) return;
        if (data.applications !== undefined) setApplications(data.applications as Application[]);
        if (data.payments !== undefined) setPayments(data.payments as Payment[]);
        if (data.tasks !== undefined) setTasks(data.tasks as Task[]);
        if (data.workflows !== undefined) setWorkflows(data.workflows as Workflow[]);
        setErrors(sectionErrors);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const applicationStatuses = useMemo(() => {
    const totals = new Map<string, number>();
    for (const application of applications) {
      const status = application.status || application.application_status || "Unknown";
      totals.set(status, (totals.get(status) ?? 0) + 1);
    }
    return [...totals];
  }, [applications]);
  const openTasks = tasks.filter((task) => !["completed", "done", "closed"].includes(
    String(task.status ?? task.task_status ?? "").toLowerCase(),
  ));
  const activeWorkflows = workflows.filter((workflow) => workflow.is_active !== false);
  const paymentAlerts = getPaymentReminderAlerts(payments);

  return (
    <>
      <PageHeader
        title="Workflow Automation"
        description="Live workflow definitions, application statuses, tasks, and invoice reminders."
      />
      {Object.entries(errors).map(([section, message]) => (
        <p key={section} role="alert" className="mb-3 text-sm text-destructive">
          {section.charAt(0).toUpperCase() + section.slice(1)} data unavailable: {message}
        </p>
      ))}
      {loading ? <p role="status" className="mb-4 text-sm text-muted-foreground">Loading workflow data...</p> : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Application Statuses" value={loading || errors.applications ? "—" : applicationStatuses.length} icon={Plane} accent="primary" />
        <StatCard label="Active Definitions" value={loading || errors.workflows ? "—" : activeWorkflows.length} icon={GitBranch} accent="success" />
        <StatCard label="Open Tasks" value={loading || errors.tasks ? "—" : openTasks.length} icon={ListTodo} accent="warning" />
        <StatCard label="Payment Alerts" value={loading || errors.payments ? "—" : paymentAlerts.length} icon={Wallet} accent="info" />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Application Status Coverage</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {applicationStatuses.map(([status, count]) => (
              <div key={status} className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm">{status}</span>
                <span className="text-sm text-muted-foreground">{count} applications</span>
              </div>
            ))}
            {loading ? <p role="status" className="text-sm text-muted-foreground">Loading application statuses...</p> : null}
            {!loading && !errors.applications && !applicationStatuses.length
              ? <p className="text-sm text-muted-foreground">No application records.</p>
              : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Workflow Definitions</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {activeWorkflows.map((workflow) => (
              <div key={workflow.id} className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div>
                  <p className="font-medium">{workflow.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {workflow.description || workflow.trigger_key || "No description"}
                  </p>
                </div>
                {workflow.trigger_key ? <span className="text-xs text-muted-foreground">{workflow.trigger_key}</span> : null}
              </div>
            ))}
            {loading ? <p role="status" className="text-sm text-muted-foreground">Loading workflow definitions...</p> : null}
            {!loading && !errors.workflows && !activeWorkflows.length
              ? <p className="text-sm text-muted-foreground">No active workflow definitions are configured.</p>
              : null}
          </CardContent>
        </Card>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Payment Reminders</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {paymentAlerts.map((alert) => (
              <div key={alert.id} className="rounded-md border p-3">
                <p className="font-medium">{alert.title}</p>
                <p className="text-sm text-muted-foreground">{alert.description}</p>
              </div>
            ))}
            {loading ? <p role="status" className="text-sm text-muted-foreground">Loading payment reminders...</p> : null}
            {!loading && !errors.payments && !paymentAlerts.length
              ? <p className="text-sm text-muted-foreground">No payment reminders are due.</p>
              : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Open Tasks</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {openTasks.slice(0, 10).map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div>
                  <p className="font-medium">{task.title || "Untitled task"}</p>
                  <p className="text-sm text-muted-foreground">
                    {task.application_id ? `Application ${task.application_id}` : "No application linked"}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">{task.status ?? task.task_status ?? "Unknown"}</span>
              </div>
            ))}
            {loading ? <p role="status" className="text-sm text-muted-foreground">Loading tasks...</p> : null}
            {!loading && !errors.tasks && !openTasks.length
              ? <p className="text-sm text-muted-foreground">No open tasks are available.</p>
              : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {guidance.map((item) => (
          <Card key={item.title}>
            <CardHeader><CardTitle className="text-base">{item.title}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{item.description}</CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
