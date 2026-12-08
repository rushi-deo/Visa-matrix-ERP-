import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Download,
  FileCheck2,
  Plane,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RevenueChart } from "@/components/dashboard/RevenueChart";
import { StatusPie } from "@/components/dashboard/StatusPie";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/common/StatusBadge";
import { fetchPayments } from "@erp/services/payments.service";
import { fetchLeads } from "@erp/services/api";
import { fetchNotifications } from "@erp/services/notifications.service";
import { hrWorkspaceApi } from "@erp/features/hr/api/hrWorkspaceApi";
import apiClient, { extractResponseData } from "@erp/services/apiClient";
import { asApiRecord, asApiRecords, readApiString } from "@/lib/api-record";

type Application = {
  id: string;
  appId: string;
  applicant: string;
  country: string;
  visaType: string;
  status: string;
  assignee: string;
};

type Payment = {
  amount: number;
  status: string;
};

export const Route = createFileRoute("/_app/dashboard")({ component: Page });

function Page() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; department?: string; status?: string }>>([]);
  const [invoices, setInvoices] = useState<Payment[]>([]);
  const [leads, setLeads] = useState<Array<{ id: string | number; status?: string }>>([]);
  const [leadsError, setLeadsError] = useState("");
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; desc: string; time: string; type: string }>>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const leadsRequest = fetchLeads()
          .then((rows) => ({ rows, error: "" }))
          .catch((error: unknown) => ({
            rows: [],
            error: error instanceof Error ? error.message : "Unable to load leads.",
          }));
        const [applicationsResp, employeesResp, invoicesResp, leadsResp, notificationsResp] = await Promise.all([
          apiClient.get("/applications"),
          hrWorkspaceApi.getEmployees(),
          fetchPayments(),
          leadsRequest,
          fetchNotifications(),
        ]);
        if (!mounted) return;
        const appPayload = extractResponseData(applicationsResp);
        const appPayloadRecord = asApiRecord(appPayload);
        const appRows = asApiRecords(
          Array.isArray(appPayloadRecord?.items) ? appPayloadRecord.items : appPayload,
        );
        setApplications(appRows.flatMap((item) => {
          const id = readApiString(item, ["id", "application_id"]);
          return id
            ? [{
                id,
                appId: readApiString(item, ["appId", "application_number", "application_code"]) ?? "",
                applicant: readApiString(item, ["applicant", "customer_name"]) ?? "",
                country: readApiString(item, ["country", "destination_country"]) ?? "",
                visaType: readApiString(item, ["visaType", "visa_type"]) ?? "",
                status: readApiString(item, ["status"]) ?? "Submitted",
                assignee: readApiString(item, ["assignee", "assigned_to"]) ?? "",
              }]
            : [];
        }));
        setEmployees(Array.isArray(employeesResp?.items) ? employeesResp.items : []);
        setInvoices(invoicesResp as Payment[]);
        setLeads(leadsResp.rows);
        setLeadsError(leadsResp.error);
        setNotifications(notificationsResp as Array<{ id: string; title: string; desc: string; time: string; type: string }>);
      } catch {
        if (mounted) {
          setApplications([]);
          setEmployees([]);
          setInvoices([]);
          setLeads([]);
          setLeadsError("Dashboard data could not be loaded.");
          setNotifications([]);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const totalApplications = applications.length;
  const pendingApprovals = applications.filter((application) =>
    ["Submitted", "Under Review", "On Hold"].includes(application.status),
  ).length;
  const activeEmployees = employees.filter((employee) => employee.status === "active" || employee.status === "Active").length;
  const revenueMtd = invoices
    .filter((invoice) => invoice.status === "Paid")
    .reduce((total, invoice) => total + invoice.amount, 0);
  const pipelineStages = ["Draft", "Submitted", "Under Review", "Approved"] as const;
  const pipeline = pipelineStages.map((status) => {
    const count = applications.filter((application) => application.status === status).length;
    return { status, count, value: Math.round((count / Math.max(totalApplications, 1)) * 100) };
  });
  const departmentActivity = employees.reduce<Record<string, number>>((acc, employee) => {
    const department = employee.department ?? "Unassigned";
    acc[department] = (acc[department] ?? 0) + 1;
    return acc;
  }, {});
  const topDepartments = Object.entries(departmentActivity).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const revenueData = useMemo(
    () =>
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((month, index) => ({
        month,
        revenue: Math.round(revenueMtd * (0.6 + index * 0.03)),
      })),
    [revenueMtd],
  );
  const statusData = useMemo(
    () => [
      { name: "Approved", value: applications.filter((a) => a.status === "Approved").length, color: "var(--success)" },
      { name: "Under Review", value: applications.filter((a) => a.status === "Under Review").length, color: "var(--info)" },
      { name: "Submitted", value: applications.filter((a) => a.status === "Submitted").length, color: "var(--chart-1)" },
      { name: "Rejected", value: applications.filter((a) => a.status === "Rejected").length, color: "var(--destructive)" },
      { name: "On Hold", value: applications.filter((a) => a.status === "On Hold").length, color: "var(--warning)" },
    ],
    [applications],
  );
  const activityData = useMemo(
    () =>
      [
        ...applications.slice(0, 3).map((application, index) => ({
          id: `app-${application.id}-${index}`,
          who: application.applicant,
          action: "submitted application",
          target: application.appId,
          time: "Recently",
          type: "info" as const,
        })),
        ...notifications.slice(0, 2).map((notification) => ({
          id: notification.id,
          who: "System",
          action: notification.title.toLowerCase(),
          target: notification.desc,
          time: notification.time,
          type: (notification.type === "danger" ? "warning" : notification.type) as "info" | "success" | "warning" | "danger",
        })),
      ],
    [applications, notifications],
  );

  return (
    <>
      <PageHeader
        title="ERP Overview"
        description="Operational pulse across visa processing, approvals, CRM, HR, and finance."
        actions={
          <>
            <Button variant="outline">
              <Download className="mr-2 size-4" />
              Export
            </Button>
            <Button asChild>
              <Link to="/visa/applications/new">New Application</Link>
            </Button>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Total Applications" value={totalApplications} delta={12.4} icon={Plane} accent="primary" />
        <StatCard label="Pending Approvals" value={pendingApprovals} delta={-4.2} icon={FileCheck2} accent="warning" />
        <StatCard label="Active Employees" value={activeEmployees} delta={3.1} icon={Users} accent="info" />
        <StatCard label="Revenue MTD" value={`$${revenueMtd.toLocaleString()}`} delta={18.7} icon={Wallet} accent="success" />
        <StatCard label="Open Tasks" value={0} hint="Backend endpoint not available yet" icon={CheckCircle2} accent="destructive" />
        <StatCard
          label="Lead Records"
          value={leadsError ? "—" : leads.length}
          hint={leadsError || "Customer conversion metrics are unavailable until conversion is supported."}
          icon={TrendingUp}
          accent="primary"
        />
      </div>
      {leadsError ? <p className="mb-6 text-sm text-destructive">Lead metrics unavailable: {leadsError}</p> : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Visa Pipeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {pipeline.map((stage) => (
              <div key={stage.status} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{stage.status}</span>
                  <span className="text-muted-foreground">{stage.count} cases</span>
                </div>
                <Progress value={stage.value} />
              </div>
            ))}
            <Button asChild variant="outline" className="mt-2 w-full justify-between">
              <Link to="/visa/applications">
                Review applications
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <StatusPie data={statusData} />
        <RevenueChart data={revenueData} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ActivityFeed activities={activityData} />
        <Card>
          <CardHeader><CardTitle className="text-base">Country Distribution</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {[]}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Department Activity</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {topDepartments.map(([department, count]) => (
              <div key={department} className="flex items-center gap-3 rounded-md border p-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                  <Briefcase className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{department}</p>
                  <p className="text-xs text-muted-foreground">{count} active team members</p>
                </div>
                <Progress value={Math.round((count / Math.max(employees.length, 1)) * 100)} className="w-20" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Approval Work Queue</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {applications
              .filter((application) => ["Submitted", "Under Review", "On Hold"].includes(application.status))
              .slice(0, 6)
              .map((application) => (
                <div key={application.id} className="rounded-md border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{application.applicant}</p>
                      <p className="text-xs text-muted-foreground">
                        {application.appId} · {application.country}
                      </p>
                    </div>
                    <StatusBadge value={application.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{application.visaType}</span>
                    <span>{application.assignee}</span>
                  </div>
                </div>
              ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Open Tasks</CardTitle></CardHeader>
          <CardContent className="space-y-2.5">
            <p className="text-sm text-muted-foreground">Task endpoint not available yet.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
