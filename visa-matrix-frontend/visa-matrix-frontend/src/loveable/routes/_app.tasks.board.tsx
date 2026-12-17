import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/common/StatusBadge";
import { fetchTasks } from "@erp/services/tasks.service";

const columns = [
  { key: "todo", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
  { key: "other", label: "Other status" },
];

const displayValue = (value: unknown, fallback: string) =>
  typeof value === "string" || typeof value === "number" ? String(value) : fallback;

const normalizeStatus = (task: Record<string, unknown>) => {
  const status = String(task.status ?? task.task_status ?? "").toLowerCase().replaceAll(" ", "_");
  if (["todo", "open", "pending", "new"].includes(status)) return "todo";
  if (["in_progress", "inprogress"].includes(status)) return "in_progress";
  if (["review", "in_review", "awaiting_review"].includes(status)) return "review";
  if (["done", "completed", "closed"].includes(status)) return "done";
  return "other";
};

export const Route = createFileRoute("/_app/tasks/board")({
  component: TaskBoardPage,
});

function TaskBoardPage() {
  const [tasks, setTasks] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchTasks()
      .then((items) => {
        if (active) setTasks(items);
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

  return (
    <>
      <PageHeader title="Task Board" description="Tasks from the authenticated workflow API." />
      {loading ? <p role="status">Loading tasks...</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tasks are available.</p>
      ) : null}
      {!loading && !error ? (
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-5">
          {columns.map((column) => {
            const items = tasks.filter((task) => normalizeStatus(task) === column.key);
            return (
              <div key={column.key} className="bg-muted/40 rounded-lg p-3 min-h-72">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold">{column.label}</h3>
                  <span className="text-xs text-muted-foreground">{items.length}</span>
                </div>
                <div className="space-y-2">
                  {items.map((task, index) => (
                    <Card key={String(task.id ?? index)} className="p-3">
                      <p className="text-sm font-medium">
                        {displayValue(task.title ?? task.task_title, "Untitled task")}
                      </p>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs text-muted-foreground">
                          {displayValue(task.assignee_name ?? task.assigned_to, "Unassigned")}
                        </span>
                        <StatusBadge value={displayValue(task.priority, "Not set")} />
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
