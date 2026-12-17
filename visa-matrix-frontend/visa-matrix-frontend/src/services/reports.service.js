import apiClient, { extractResponseData } from "./apiClient.js";

const getReport = async (client, path, key) => {
  const response = await client.get(path);
  const report = extractResponseData(response);
  if (!report || typeof report !== "object" || Array.isArray(report) || !(key in report)) {
    throw new Error(`The ${key} report API returned an invalid response.`);
  }
  return report;
};

export async function fetchOperationalReports(client = apiClient) {
  const [applications, revenue, agents] = await Promise.all([
    getReport(client, "/reports/applications", "byStatus"),
    getReport(client, "/reports/revenue", "currencies"),
    getReport(client, "/reports/agents", "agents"),
  ]);
  return { applications, revenue, agents };
}
