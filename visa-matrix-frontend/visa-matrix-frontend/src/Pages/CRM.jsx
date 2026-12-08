import { useEffect, useState } from "react";
import PageHeader from "../components/PageHeader";
import TablePagination from "../components/TablePagination";
import DashboardLayout from "../layout/DashboardLayout";
import { getPageCount } from "../services/erpService";
import { fetchLeads } from "../services/api";

export default function CRM() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchValue, setSearchValue] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [leadError, setLeadError] = useState("");

  const loadLeads = async () => {
    try {
      const nextLeads = await fetchLeads();
      setLeads(Array.isArray(nextLeads) ? nextLeads : []);
      setLeadError("");
    } catch (error) {
      setLeads([]);
      setLeadError(error instanceof Error ? error.message : "Unable to load leads.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // loadLeads updates state after its awaited backend request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLeads();
  }, []);

  const safeLeads = Array.isArray(leads) ? leads : [];

  const filteredLeads = safeLeads.filter((lead) => {
    const matchesSearch = [
      lead.leadName,
      lead.email,
      lead.phone,
      lead.interestedCountry,
      lead.leadSource,
      lead.status,
      lead.assignedAgent,
    ]
      .join(" ")
      .toLowerCase()
      .includes(searchValue.toLowerCase());
    const matchesStatus = statusFilter === "All" || lead.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const pageSize = 5;
  const pageCount = getPageCount(filteredLeads, pageSize);

  return (
    <DashboardLayout>
      <PageHeader
        title="CRM / Leads"
        description="Capture, qualify, and assign prospective clients."
        action={
          <button
            className="primary-button"
            disabled
            title="Lead creation is temporarily unavailable."
            type="button"
          >
            Lead creation unavailable
          </button>
        }
      />

      <article className="alert-card alert-card--info" role="status">
        <strong>
          Lead creation, consultation scheduling, and conversion are temporarily unavailable.
          Existing lead records can still be viewed.
        </strong>
      </article>

      <section className="panel">
        <div className="panel__header panel__header--stacked">
          <div>
            <h3>Lead Management</h3>
            <p>Search and filter prospect records. Scheduling and conversion are unavailable until their data contracts are verified.</p>
          </div>
        </div>

        <div className="filter-row">
          <label className="search-toolbar">
            <span>Search leads</span>
            <input
              onChange={(event) => {
                setSearchValue(event.target.value);
                setPage(1);
              }}
              placeholder="Search by name, country, source, or agent"
              type="search"
              value={searchValue}
            />
          </label>

          <label className="filter-select">
            <span>Status</span>
            <select
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              value={statusFilter}
            >
              <option value="All">All</option>
              {[...new Set(safeLeads.map((lead) => lead.status))].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading ? <p className="empty-state">Loading leads...</p> : null}
        {!loading && leadError ? <p className="form-error">{leadError}</p> : null}
        {!loading && !leadError && filteredLeads.length === 0 ? <p className="empty-state">No Leads Found</p> : null}

        {!loading && !leadError && filteredLeads.length > 0 ? (
          <div className="grid gap-3">
            {filteredLeads.slice((page - 1) * pageSize, page * pageSize).map((lead) => (
              <article key={lead.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-4">
                <div className="min-w-0">
                  <strong>{lead.leadName}</strong>
                  <p className="text-sm text-muted-foreground">
                    {[lead.interestedCountry, lead.visaType, lead.assignedAgent, lead.status].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="secondary-button"
                    disabled
                    title="Consultation scheduling is temporarily unavailable."
                    type="button"
                  >
                    Scheduling unavailable
                  </button>
                  <button
                    className="secondary-button"
                    disabled
                    title="Lead conversion is temporarily unavailable."
                    type="button"
                  >
                    Conversion unavailable
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        <TablePagination
          itemLabel="lead records"
          onNext={() => setPage((currentPage) => Math.min(pageCount, currentPage + 1))}
          onPrevious={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
          page={page}
          pageCount={pageCount}
        />
      </section>
    </DashboardLayout>
  );
}
