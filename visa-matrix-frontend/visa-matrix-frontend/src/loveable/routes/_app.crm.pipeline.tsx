import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { fetchLeads } from "@erp/services/api";

type Lead = {
  id: string | number;
  leadName: string;
  interestedCountry: string;
  status: string;
};

export const Route = createFileRoute("/_app/crm/pipeline")({
  component: Page,
});

function Page() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let mounted = true;
    fetchLeads()
      .then((rows) => {
        if (mounted) {
          setLeads(rows);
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

  return (
    <>
      <PageHeader title="Sales Pipeline" description="Prospects grouped by their stored lead status." />
      {loading ? <p className="mb-3 text-sm text-muted-foreground">Loading leads...</p> : null}
      {loadError ? <p className="mb-3 text-sm text-destructive">{loadError}</p> : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[...new Set(leads.map((lead) => lead.status).filter(Boolean))].map((stage) => {
          const items = leads.filter((lead) => lead.status === stage);
          return (
            <div key={stage} className="min-h-72 rounded-lg bg-muted/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{stage}</h3>
                <span className="text-xs text-muted-foreground">{items.length}</span>
              </div>
              <div className="space-y-2">
                {items.slice(0, 5).map((lead) => (
                  <Card key={lead.id} className="cursor-grab p-3 hover:shadow-md">
                    <p className="truncate text-sm font-medium">{lead.leadName}</p>
                    <p className="text-xs text-muted-foreground">{lead.interestedCountry}</p>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
