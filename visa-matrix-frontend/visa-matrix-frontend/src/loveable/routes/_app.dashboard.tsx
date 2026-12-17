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
import { fetchPaymentRecords } from "@erp/services/payments.service";
import { fetchLeads } from "@erp/services/api";
import { fetchNotifications } from "@erp/services/notifications.service";
import { hrWorkspaceApi } from "@erp/features/hr/api/hrWorkspaceApi";
import apiClient, { extractResponseData } from "@erp/services/apiClient";
import { fetchTasks } from "@erp/services/tasks.service";
import { loadDashboardSections } from "@erp/services/dashboard.service";
import { asApiRecord, asApiRecords, getErrorMessage, readApiString } from "@/lib/api-record";

type Application = {
  id: string;
  appId: string;
  applicant: string;
  country: string;
  visaType: string;
  status: string;
  assignee: string;
  createdAt: string;
};

type Payment = {
  amount: number;
  currency: string;
  payment_status: string;
  created_at: string;
};

const formatStatus = (value: string) =>
  value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

export const Route = createFileRoute("/_app/dashboard")({ component: Page });

function Page() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; department?: string; status?: string }>>([]);
  const [invoices, setInvoices] = useState<Payment[]>([]);
  const [leads, setLeads] = useState<Array<{ id: string | number; status?: string }>>([]);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; desc: string; time: string; type: string }>>([]);
  const [tasks, setTasks] = useState<Array<{ id: string; status?: string }>>([]);
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data, errors } = await loadDashboardSections({
          applications: async () => extractResponseData(await apiClient.get("/applications")),
          employees: () => hrWorkspaceApi.getEmployees(),
          payments: fetchPaymentRecords,
          leads: fetchLeads,
          notifications: fetchNotifications,
          tasks: fetchTasks,
        });
        if (!mounted) return;
        setSectionErrors(errors);

        const appPayload = data.applications;
        if (appPayload !== undefined) {
          const appPayloadRecord = asApiRecord(appPayload);
          const appRows = asApiRecords(
            Array.isArray(appPayloadRecord?.items) ? appPayloadRecord.items : appPayload,
          );
          const normalizedApplications = appRows.flatMap((item) => {
            const id = readApiString(item, ["id", "application_id"]);
            const countryRelation = asApiRecord(item.country);
            const countryValue = readApiString(item, [
              "country_name",
              "destination_country_name",
            ]) ?? readApiString(countryRelation, ["country_name", "name"]) ??
              readApiString(item, ["country", "destination_country"]);
            const country = countryValue &&
              !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(countryValue)
              ? countryValue
              : "";
            return id
              ? [{
                  id,
                  appId: readApiString(item, ["appId", "application_number", "application_code"]) ?? "",
                  applicant: readApiString(item, ["applicant", "customer_name"]) ?? "",
                  country,
                  visaType: readApiString(item, ["visaType", "visa_type"]) ?? "",
                  status: formatStatus(readApiString(item, ["status", "application_status"]) ?? "Unknown"),
                  assignee: readApiString(item, ["assignee", "assigned_to"]) ?? "",
                  createdAt: readApiString(item, ["created_at", "createdAt"]) ?? "",
                }]
              : [];
          });
          setApplications(normalizedApplications);
        }
        if (data.employees !== undefined) {
          const employeePayload = data.employees as { items?: unknown[] };
          if (Array.isArray(employeePayload?.items)) {
            setEmployees(employeePayload.items as Array<{ id: string; department?: string; status?: string }>);
          }
        }
        if (data.payments !== undefined) setInvoices(data.payments as Payment[]);
        if (data.leads !== undefined) setLeads(data.leads as Array<{ id: string | number; status?: string }>);
        if (data.notifications !== undefined && Array.isArray(data.notifications)) {
          setNotifications((data.notifications as Array<{ id: string; title: string; message: string; created_at: string }>).map((notification) => ({
            id: notification.id,
            title: notification.title,
            desc: notification.message,
            time: notification.created_at,
            type: "info",
          })));
        }
        if (data.tasks !== undefined) setTasks(data.tasks as Array<{ id: string; status?: string }>);
      } catch (loadError: unknown) {
        if (mounted) {
          const message = getErrorMessage(loadError, "Dashboard data could not be loaded.");
          setSectionErrors(Object.fromEntries(
            ["applications", "employees", "payments", "leads", "notifications", "tasks"]
              .map((section) => [section, message]),
          ));
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const applicationsUnavailable = Boolean(sectionErrors.applications);
  const totalApplications = applications.length;
  const pendingApprovals = applications.filter((application) =>
    ["Submitted", "Document Review", "Embassy Processing"].includes(application.status),
  ).length;
  const activeEmployees = employees.filter((employee) => employee.status === "active" || employee.status === "Active").length;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const allPaidPayments = invoices.filter((payment) =>
    String(payment.payment_status).toLowerCase() === "paid",
  );
  const paidPayments = allPaidPayments.filter((payment) =>
    String(payment.created_at).slice(0, 7) === currentMonth,
  );
  const revenueMtdByCurrency = paidPayments.reduce<Record<string, number>>((summary, payment) => {
    const currency = String(payment.currency ?? "").trim().toUpperCase() || "UNKNOWN";
    summary[currency] = (summary[currency] ?? 0) + Number(payment.amount || 0);
    return summary;
  }, {});
  const revenueMtd = Object.entries(revenueMtdByCurrency)
    .map(([currency, amount]) => `${currency} ${amount.toLocaleString()}`)
    .join(" · ") || "No paid payments";
  const paidCurrencySet = new Set(
    allPaidPayments.map((payment) => String(payment.currency ?? "").trim().toUpperCase()).filter(Boolean),
  );
  const revenueChartCurrency =
    paidCurrencySet.size === 1 && allPaidPayments.every((payment) => String(payment.currency ?? "").trim())
      ? [...paidCurrencySet][0]
      : undefined;
  const openTasks = tasks.filter((task) =>
    !["completed", "done", "closed"].includes(String(task.status ?? "").toLowerCase()),
  ).length;
  const pipelineStages = ["Draft", "Submitted", "Document Review", "Approved"] as const;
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

  const revenueData = useMemo(() => {
    if (!revenueChartCurrency) return [];
    const monthlyTotals = allPaidPayments.reduce<Record<string, number>>((summary, payment) => {
      if (
        String(payment.currency ?? "").trim().toUpperCase() !== revenueChartCurrency ||
        !payment.created_at
      ) return summary;
      const month = String(payment.created_at).slice(0, 7);
      summary[month] = (summary[month] ?? 0) + Number(payment.amount || 0);
      return summary;
    }, {});
    return Object.entries(monthlyTotals)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([month, revenue]) => ({
        month: new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        revenue,
      }));
  }, [allPaidPayments, revenueChartCurrency]);
  const statusData = useMemo(
    () => [
      { name: "Approved", value: applications.filter((a) => a.status === "Approved").length, color: "var(--success)" },
      { name: "Document Review", value: applications.filter((a) => a.status === "Document Review").length, color: "var(--info)" },
      { name: "Submitted", value: applications.filter((a) => a.status === "Submitted").length, color: "var(--chart-1)" },
      { name: "Rejected", value: applications.filter((a) => a.status === "Rejected").length, color: "var(--destructive)" },
      { name: "Embassy Processing", value: applications.filter((a) => a.status === "Embassy Processing").length, color: "var(--warning)" },
    ],
    [applications],
  );
  const activityData = useMemo(
    () =>
      [
        ...applications.slice(0, 3).map((application, index) => ({
          id: `app-${application.id}-${index}`,
          who: application.applicant,
          action: `application status: ${application.status}`,
          target: application.appId,
          time: application.createdAt,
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
      {Object.entries(sectionErrors).map(([section, message]) => (
        <p key={section} role="alert" className="mb-3 text-sm text-destructive">
          {section.charAt(0).toUpperCase() + section.slice(1)} data unavailable: {message}
        </p>
      ))}
      <PageHeader
        title="ERP Overview"
        description="Operational pulse across visa processing, approvals, CRM, HR, and finance."
        actions={
          <>
            <Button variant="outline" disabled>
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
        <StatCard label="Total Applications" value={loading || applicationsUnavailable ? "—" : totalApplications} icon={Plane} accent="primary" />
        <StatCard label="Pending Approvals" value={loading || applicationsUnavailable ? "—" : pendingApprovals} icon={FileCheck2} accent="warning" />
        <StatCard label="Active Employees" value={loading || sectionErrors.employees ? "—" : activeEmployees} icon={Users} accent="info" />
        <StatCard label="Revenue MTD" value={loading || sectionErrors.payments ? "—" : revenueMtd} icon={Wallet} accent="success" />
        <StatCard label="Open Tasks" value={loading || sectionErrors.tasks ? "—" : openTasks} icon={CheckCircle2} accent="destructive" />
        <StatCard
          label="Lead Records"
          value={loading || sectionErrors.leads ? "—" : leads.length}
          hint={loading ? "Loading lead data..." : sectionErrors.leads || `${leads.filter((lead) => String(lead.status).toLowerCase() === "converted").length} converted; lead records remain separate from customers.`}
          icon={TrendingUp}
          accent="primary"
        />
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Visa Pipeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p role="status" className="text-sm text-muted-foreground">Loading application pipeline...</p>
            ) : applicationsUnavailable ? (
              <p role="alert" className="text-sm text-destructive">Application pipeline data is unavailable.</p>
            ) : pipeline.map((stage) => (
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
        {loading ? (
          <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading application status...</CardContent></Card>
        ) : applicationsUnavailable ? (
          <Card><CardContent className="pt-6 text-sm text-destructive">Application status data is unavailable.</CardContent></Card>
        ) : totalApplications ? <StatusPie data={statusData} /> : (
          <Card><CardContent className="pt-6 text-sm text-muted-foreground">No application status data is available.</CardContent></Card>
        )}
        {revenueData.length ? (
          <RevenueChart data={revenueData} currency={revenueChartCurrency} />
        ) : (
          <Card>
            <CardContent className="pt-6 text-sm text-muted-foreground">
              {loading
                ? "Loading revenue data..."
                : sectionErrors.payments
                ? "Revenue data is unavailable."
                : allPaidPayments.length
                  ? revenueChartCurrency
                    ? "Revenue trend is unavailable because payment dates are missing."
                    : "Revenue trend is unavailable because payment currencies are mixed or missing."
                  : "No paid payment history is available for the revenue chart."}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ActivityFeed activities={activityData} />
        <Card>
          <CardHeader><CardTitle className="text-base">Country Distribution</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <p role="status" className="text-sm text-muted-foreground">Loading country data...</p>
            ) : applicationsUnavailable ? (
              <p role="alert" className="text-sm text-destructive">Country data is unavailable.</p>
            ) : Object.entries(applications.reduce<Record<string, number>>((summary, application) => {
              const country = application.country || "Unknown";
              summary[country] = (summary[country] ?? 0) + 1;
              return summary;
            }, {})).map(([country, count]) => (
              <div key={country} className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm">{country}</span>
                <span className="text-sm text-muted-foreground">{count} applications</span>
              </div>
            ))}
            {!loading && !applicationsUnavailable && !applications.length ? <p className="text-sm text-muted-foreground">No application records.</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Department Activity</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {loading
              ? <p role="status" className="text-sm text-muted-foreground">Loading employee data...</p>
              : sectionErrors.employees
              ? <p role="alert" className="text-sm text-destructive">Employee data is unavailable.</p>
              : topDepartments.map(([department, count]) => (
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
            {!loading && !sectionErrors.employees && !topDepartments.length
              ? <p className="text-sm text-muted-foreground">No employee records.</p>
              : null}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Approval Work Queue</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {loading
              ? <p role="status" className="text-sm text-muted-foreground">Loading application queue...</p>
              : applicationsUnavailable
              ? <p role="alert" className="text-sm text-destructive">Application queue data is unavailable.</p>
              : applications
              .filter((application) => ["Submitted", "Document Review", "Embassy Processing"].includes(application.status))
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
            {!loading && !applicationsUnavailable && !applications.some((application) =>
              ["Submitted", "Document Review", "Embassy Processing"].includes(application.status),
            ) ? <p className="text-sm text-muted-foreground">No cases are waiting for approval.</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Open Tasks</CardTitle></CardHeader>
          <CardContent className="space-y-2.5">
            <p className="text-sm text-muted-foreground">
              {loading
                ? "Loading task data..."
                : sectionErrors.tasks
                  ? "Task data is unavailable."
                  : `${openTasks} open tasks from the authenticated task API.`}
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
