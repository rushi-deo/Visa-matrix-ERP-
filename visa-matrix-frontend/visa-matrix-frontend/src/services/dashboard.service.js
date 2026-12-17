import { fetchApplications } from "./application.service.js";
import { fetchDocuments } from "./documents.service.js";
import { fetchPayments } from "./payments.service.js";

const dashboardLoaders = {
  applications: fetchApplications,
  invoices: fetchPayments,
  documents: fetchDocuments,
};

export async function loadDashboardSections(loaders = dashboardLoaders) {
  const entries = Object.entries(loaders);
  const results = await Promise.allSettled(entries.map(([, load]) => load()));
  return results.reduce(
    (sections, result, index) => {
      const [name] = entries[index];
      if (result.status === "fulfilled") {
        sections.data[name] = result.value;
      } else {
        sections.errors[name] = result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      }
      return sections;
    },
    { data: {}, errors: {} },
  );
}
