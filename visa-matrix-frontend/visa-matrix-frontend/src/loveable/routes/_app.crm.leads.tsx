import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ModulePage } from "@/components/common/ModulePage";
import { fetchLeads } from "@erp/services/api";
import { StatusBadge } from "@/components/common/StatusBadge";
import type { Column } from "@/components/common/DataTable";

type Lead = {
  id: string;
  leadName: string;
  email: string;
  leadSource: string;
  interestedCountry: string;
  status: string;
  assignedAgent: string;
};

export const Route = createFileRoute("/_app/crm/leads")({
  component: Page,
});

function Page() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let mounted = true;
    fetchLeads()
      .then((rows) => {
        if (mounted) {
          setLeads(rows.map((row) => ({ ...row, id: String(row.id) })));
          setLoadError("");
        }
      })
      .catch((error: unknown) => {
        if (mounted) {
          setLeads([]);
          setLoadError(error instanceof Error ? error.message : "Unable to load leads.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const cols: Column<Lead>[] = [
    { key: "leadName", header: "Name", sortable: true },
    { key: "email", header: "Email" },
    { key: "leadSource", header: "Source" },
    { key: "interestedCountry", header: "Country" },
    { key: "status", header: "Status", render: (r) => <StatusBadge value={r.status} /> },
    { key: "assignedAgent", header: "Assigned Agent" },
  ];

  return (
    <>
      <ModulePage
        title="Leads"
        description="Lead records are read-only while CRM workflows are being prepared."
        data={leads}
        columns={cols}
        searchKeys={["leadName", "email", "assignedAgent", "interestedCountry"]}
        primaryAction="Lead creation unavailable"
        primaryActionDisabled
        isLoading={loading}
        error={loadError}
        emptyMessage="No lead records found."
        onRowClick={(row) =>
          navigate({
            to: "/crm/leads/$id",
            params: { id: row.id },
          })
        }
      />
    </>
  );
}
