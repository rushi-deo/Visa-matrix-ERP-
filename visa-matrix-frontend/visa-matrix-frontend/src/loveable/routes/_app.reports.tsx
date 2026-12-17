import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatusPie } from "@/components/dashboard/StatusPie";
import { Plane, TrendingUp, Users, Wallet } from "lucide-react";
import { fetchOperationalReports } from "@erp/services/reports.service";
import { formatCurrency } from "@erp/services/erpService";

type Reports = {
  applications: {
    total: number;
    byStatus: Record<string, number>;
    byCountryName: Record<string, number>;
    byVisaType: Record<string, number>;
  };
  revenue: {
    totalPayments: number;
    currencies: Array<{
      currency: string;
      totalAmount: number;
      paidAmount: number;
      pendingAmount: number;
    }>;
  };
  agents: {
    agents: Array<{
      userId: string;
      fullName: string;
      assignedTasks: number;
      completedTasks: number;
    }>;
  };
};

const statusColors = [
  "var(--success)",
  "var(--info)",
  "var(--chart-1)",
  "var(--destructive)",
  "var(--warning)",
];

export const Route = createFileRoute("/_app/reports")({ component: Page });

function Page() {
  const [reports, setReports] = useState<Reports | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchOperationalReports()
      .then((result) => {
        if (active) setReports(result);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load reports.");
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
    () => Object.entries(reports?.applications.byStatus ?? {}),
    [reports?.applications.byStatus],
  );
  const countries = useMemo(
    () => Object.entries(reports?.applications.byCountryName ?? {}),
    [reports?.applications.byCountryName],
  );
  const visaTypes = useMemo(
    () => Object.entries(reports?.applications.byVisaType ?? {}),
    [reports?.applications.byVisaType],
  );
  const approvedCount = statuses.reduce(
    (total, [status, count]) => total + (status.toLowerCase() === "approved" ? count : 0),
    0,
  );
  const rejectedCount = statuses.reduce(
    (total, [status, count]) => total + (status.toLowerCase() === "rejected" ? count : 0),
    0,
  );
  const finalDecisions = approvedCount + rejectedCount;
  const statusData = statuses.map(([name, value], index) => ({
    name,
    value,
    color: statusColors[index % statusColors.length],
  }));
  const maxCountry = Math.max(...countries.map(([, total]) => total), 1);
  const maxVisaType = Math.max(...visaTypes.map(([, total]) => total), 1);

  return (
    <>
      <PageHeader
        title="Reports & Analytics"
        description="Organization-scoped aggregates returned by the authenticated reporting APIs."
        actions={
          <>
            <Button disabled title="Date-range filtering is not available from the reporting APIs.">
              Date range unavailable
            </Button>
            <Button disabled title="Report export is not available from the reporting APIs." variant="outline">
              Export unavailable
            </Button>
          </>
        }
      />
      {error ? <p role="alert" className="mb-6 text-sm text-destructive">{error}</p> : null}
      {loading ? <p role="status" className="mb-6 text-sm text-muted-foreground">Loading reports...</p> : null}

      {reports ? (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Visa Success Rate"
              value={finalDecisions
                ? `${Math.round((approvedCount / finalDecisions) * 100)}%`
                : "No final decisions"}
              icon={TrendingUp}
              accent="success"
            />
            <StatCard label="Applications" value={reports.applications.total} icon={Plane} accent="info" />
            <StatCard label="Payments Recorded" value={reports.revenue.totalPayments} icon={Wallet} />
            <StatCard label="Agents" value={reports.agents.agents.length} icon={Users} />
          </div>

          <div className="mb-6 grid gap-4 lg:grid-cols-3">
            {statusData.length
              ? <StatusPie data={statusData} />
              : <Card><CardContent className="pt-6 text-sm text-muted-foreground">No application status data is available.</CardContent></Card>}
            <Card className="lg:col-span-2">
              <CardHeader><CardTitle className="text-base">Revenue by Currency</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {reports.revenue.currencies.map((entry) => (
                  <div key={entry.currency} className="flex items-center justify-between gap-4 rounded-md border p-3">
                    <div>
                      <p className="font-medium">{entry.currency}</p>
                      <p className="text-sm text-muted-foreground">
                        Paid {entry.currency === "UNKNOWN"
                          ? `${Number(entry.paidAmount || 0).toLocaleString("en-IN")} UNKNOWN`
                          : formatCurrency(entry.paidAmount, entry.currency)}
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <p>Total {entry.currency === "UNKNOWN"
                        ? `${Number(entry.totalAmount || 0).toLocaleString("en-IN")} UNKNOWN`
                        : formatCurrency(entry.totalAmount, entry.currency)}</p>
                      <p className="text-muted-foreground">
                        Pending {entry.currency === "UNKNOWN"
                          ? `${Number(entry.pendingAmount || 0).toLocaleString("en-IN")} UNKNOWN`
                          : formatCurrency(entry.pendingAmount, entry.currency)}
                      </p>
                    </div>
                  </div>
                ))}
                {!reports.revenue.currencies.length
                  ? <p className="text-sm text-muted-foreground">No payment report data is available.</p>
                  : null}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Applications by Country</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {countries.map(([country, total]) => (
                  <div key={country} className="flex items-center justify-between gap-4">
                    <span className="text-sm">{country}</span>
                    <div className="flex w-2/3 items-center gap-3">
                      <Progress value={Math.round((total / maxCountry) * 100)} />
                      <span className="min-w-16 text-right text-sm text-muted-foreground">{total}</span>
                    </div>
                  </div>
                ))}
                {!countries.length
                  ? <p className="text-sm text-muted-foreground">No country report data is available.</p>
                  : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">Applications by Visa Type</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {visaTypes.map(([visaType, total]) => (
                  <div key={visaType} className="flex items-center justify-between gap-4">
                    <span className="text-sm">{visaType}</span>
                    <div className="flex w-2/3 items-center gap-3">
                      <Progress value={Math.round((total / maxVisaType) * 100)} />
                      <span className="min-w-16 text-right text-sm text-muted-foreground">{total}</span>
                    </div>
                  </div>
                ))}
                {!visaTypes.length
                  ? <p className="text-sm text-muted-foreground">No visa type report data is available.</p>
                  : null}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader><CardTitle className="text-base">Agent Task Completion</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {reports.agents.agents.map((agent) => (
                  <div key={agent.userId} className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <p className="font-medium">{agent.fullName}</p>
                      <p className="text-sm text-muted-foreground">{agent.assignedTasks} tasks assigned</p>
                    </div>
                    <p className="text-sm">{agent.completedTasks} completed</p>
                  </div>
                ))}
                {!reports.agents.agents.length
                  ? <p className="text-sm text-muted-foreground">No agent report data is available.</p>
                  : null}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </>
  );
}
