import React from "react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DataTable from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import Modal from "../components/Modal";
import PageLayout from "../components/PageLayout";
import SectionCard from "../components/SectionCard";
import StatusPill from "../components/StatusPill";
import TablePagination from "../components/TablePagination";
import NewApplicationForm from "../forms/NewApplicationForm";
import DashboardLayout from "../layout/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import {
  createApplication as createApplicationRequest,
  fetchApplicationFormOptions,
  fetchApplications,
  fetchVisaTypes,
} from "../services/application.service";
import {
  buildApplicationFromForm,
  getPageCount,
  paginateRows,
} from "../services/erpService";
import { normalizeApplicationWorkflow } from "../utils/workflow";

export default function Applications() {
  const navigate = useNavigate();
  const { canAccess } = useAuth();
  const [countries, setCountries] = useState([]);
  const [customers, setCustomers] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [visaTypes, setVisaTypes] = useState([]);
  const [formOptionsLoading, setFormOptionsLoading] = useState(false);
  const [formOptionsError, setFormOptionsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState("");
  const [applications, setApplications] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [showNewModal, setShowNewModal] = useState(false);
  const getApplicationDisplayId = (application) =>
    application?.applicationCode || application?.id || "";

  const loadApplications = async () => {
    const nextApplications = await fetchApplications();
    setApplications(nextApplications);

    return nextApplications;
  };

  const openNewApplication = async () => {
    setShowNewModal(true);
    setFormOptionsError("");
    if (customers !== null) return;

    setFormOptionsLoading(true);
    try {
      const options = await fetchApplicationFormOptions();
      setCountries(options.countries);
      setCustomers(options.customers);
      setEmployees(options.employees);
    } catch (loadError) {
      setFormOptionsError(
        loadError.message ?? "Unable to load application reference data.",
      );
    } finally {
      setFormOptionsLoading(false);
    }
  };

  const handleCountryChange = async (countryId) => {
    setVisaTypes([]);
    setFormOptionsError("");
    if (!countryId) return;

    try {
      setVisaTypes(await fetchVisaTypes(countryId));
    } catch (loadError) {
      setFormOptionsError(
        loadError.message ?? "Unable to load visa types for this country.",
      );
    }
  };

  useEffect(() => {
    let isMounted = true;

    const loadPageData = async () => {
      setLoading(true);
      setPageLoading(true);
      setError("");

      try {
        const nextApplications = await loadApplications();

        if (!isMounted) {
          return;
        }

        setApplications(nextApplications);
        setPageLoading(false);
      } catch (loadError) {
        console.error("Failed to load applications:", loadError);

        if (isMounted) {
          setApplications([]);
          setError(
            loadError.message ?? "Unable to load applications from backend.",
          );
        }
      } finally {
        if (isMounted) {
          setPageLoading(false);
          setLoading(false);
        }
      }
    };

    loadPageData();

    return () => {
      isMounted = false;
    };
  }, []);

  const scopedApplications = useMemo(() => {
    const safeApplications = Array.isArray(applications) ? applications : [];
    const normalizedApplications = safeApplications.map(
      normalizeApplicationWorkflow,
    );

    return normalizedApplications;
    }, [applications]);

  const filteredApplications = scopedApplications.filter((application) => {
    const matchesSearch = [
      application.id,
      application.applicationCode,
      application.customerName,
      application.destinationCountry,
      application.visaType,
      application.leadSource,
      application.assignedAgent,
    ]
      .join(" ")
      .toLowerCase()
      .includes(searchValue.toLowerCase());
    const matchesStatus =
      statusFilter === "All" || application.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const pageSize = 5;
  const pageCount = getPageCount(filteredApplications, pageSize);
  const visibleApplications = paginateRows(
    filteredApplications,
    page,
    pageSize,
  );

  const handleCreateApplication = async (values) => {
    if (!canAccess("applications", "create")) {
      return;
    }

    const builtApplication = buildApplicationFromForm(values);
    const newApplication = builtApplication;

    try {
      const persistedApplication = await createApplicationRequest(
        newApplication,
      );
      await loadApplications(persistedApplication.id ?? newApplication.id);
      setError("");
      setShowNewModal(false);
      setPage(1);
    } catch (createError) {
      setError(createError.message ?? "Unable to create application.");
    }
  };

  const safeCountries = Array.isArray(countries) ? countries : [];
  const finalCountries = safeCountries;
  const countryOptions = finalCountries
    .map((country) => ({
      code:
        country.id ??
        country.code ??
        country.country_code ??
        country.name ??
        country.country,
      name:
        country.country_name ??
        country.name ??
        country.country ??
        country.code ??
        "",
    }))
    .filter((country) => country.code && country.name);

  return (
    <DashboardLayout>
      <PageLayout
        title="Visa Applications"
        description="Track every application from draft intake through document collection, filing, embassy processing, and outcome."
        eyebrow="Application Ops"
        action={
          canAccess("applications", "create") ? (
            <button
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              onClick={openNewApplication}
              type="button"
            >
              New Application
            </button>
          ) : null
        }
      >
      <SectionCard title="Application Tracking" description="Filter active cases and open a file to view application details.">
        <FilterBar>
          <label className="min-w-[240px] flex-1">
            <span className="mb-1 block text-sm font-medium text-slate-600">Search applications</span>
            <input
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white"
              onChange={(event) => {
                setSearchValue(event.target.value);
                setPage(1);
              }}
              placeholder="Search by ID, customer, destination, or agent"
              type="search"
              value={searchValue}
            />
          </label>

          <label className="min-w-[180px]">
            <span className="mb-1 block text-sm font-medium text-slate-600">Status</span>
            <select
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white"
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              value={statusFilter}
            >
              <option value="All">All</option>
              {[
                "Lead",
                "Documents Pending",
                "Submitted",
                "Processing",
                "Approved",
                "Rejected",
              ].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
        </FilterBar>

        <DataTable
          caption="Visa applications"
          columns={[
            {
              key: "id",
              label: "Application ID",
              render: (row) => getApplicationDisplayId(row),
            },
            { key: "customerName", label: "Customer Name" },
            { key: "destinationCountry", label: "Destination Country" },
            { key: "visaType", label: "Visa Type" },
            { key: "leadSource", label: "Lead Source" },
            {
              key: "status",
              label: "Status",
              render: (row) => <StatusPill label={row.status} />,
            },
            { key: "submissionDate", label: "Submission Date" },
            { key: "assignedAgent", label: "Assigned Agent" },
            {
              key: "actions",
              label: "Open",
              render: (row) => (
                <button
                  className="link-button"
                  onClick={(event) => {
                    event.stopPropagation();
                    navigate(`/applications/${row.id}`);
                  }}
                  type="button"
                >
                  Open
                </button>
              ),
            },
          ]}
          emptyMessage={
            pageLoading
              ? "Loading applications..."
              : "No applications match the current filters."
          }
          onRowClick={(row) => navigate(`/applications/${row.id}`)}
          rowKey="id"
          rows={visibleApplications}
        />

        {error && !showNewModal ? <p className="form-error">{error}</p> : null}
        <TablePagination
          itemLabel="applications"
          onNext={() =>
            setPage((currentPage) => Math.min(pageCount, currentPage + 1))
          }
          onPrevious={() =>
            setPage((currentPage) => Math.max(1, currentPage - 1))
          }
          page={page}
          pageCount={pageCount}
        />
      </SectionCard>

      <Modal
        isOpen={showNewModal}
        onClose={() => setShowNewModal(false)}
        title="New Application"
      >
        {loading ? <p>Loading...</p> : null}
        {formOptionsLoading ? <p>Loading customers and application options...</p> : null}
        {formOptionsError ? <p className="form-error">{formOptionsError}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        <NewApplicationForm
          countries={finalCountries}
          countryOptions={countryOptions}
          customerOptions={customers ?? []}
          employeeOptions={employees}
          onCountryChange={handleCountryChange}
          onSubmit={handleCreateApplication}
          submitLabel="Submit"
          visaTypeOptions={visaTypes}
        />
      </Modal>
      </PageLayout>
    </DashboardLayout>
  );
}
