import apiClient, { extractResponseData } from "./apiClient.js";

export async function searchWorkspace(query, limit = 8) {
  const normalizedQuery = String(query ?? "").trim();

  if (!normalizedQuery) {
    return [];
  }

  const response = await apiClient.get("/search", {
    params: {
      q: normalizedQuery,
      limit,
    },
  });
  const results = extractResponseData(response);
  if (!Array.isArray(results)) {
    throw new Error("The Search API returned an invalid collection response.");
  }
  return results;
}
