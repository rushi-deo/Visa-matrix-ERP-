import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable } from "@/components/common/DataTable";
import { StatusBadge } from "@/components/common/StatusBadge";
import type { Column } from "@/components/common/DataTable";
import { fetchTasks } from "@erp/services/tasks.service";

type TaskRow = {
  id: string;
  title: string;
  assignee: string;
  due: string;
  priority: string;
  status: string;
};

export const Route = createFileRoute("/_app/crm/tasks")({
  component: CrmTasksPage,
});

function CrmTasksPage() {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchTasks()
      .then((items) => {
        if (!active) return;
        setTasks(items.map((task, index) => ({
          id: String(task.id ?? index),
          title: String(task.title ?? task.task_title ?? "Untitled task"),
          assignee: String(task.assignee_name ?? task.assigned_to ?? "Unassigned"),
          due: String(task.due_date ?? "Not set"),
          priority: String(task.priority ?? "Not set"),
          status: String(task.status ?? task.task_status ?? "Unknown"),
        })));
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load tasks.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const columns: Column<TaskRow>[] = [
    { key: "title", header: "Task" },
    { key: "assignee", header: "Assignee" },
    { key: "due", header: "Due" },
    { key: "priority", header: "Priority", render: (row) => <StatusBadge value={row.priority} /> },
    { key: "status", header: "Status", render: (row) => <StatusBadge value={row.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Follow-ups & Tasks"
        description="Live tasks from the authenticated workflow API. Create tasks from an application workflow."
      />
      {loading ? <p role="status">Loading tasks...</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No task records are available.</p>
      ) : null}
      {!loading && !error && tasks.length > 0 ? (
        <DataTable data={tasks} columns={columns} searchKeys={["title", "assignee"]} />
      ) : null}
    </>
  );
}
