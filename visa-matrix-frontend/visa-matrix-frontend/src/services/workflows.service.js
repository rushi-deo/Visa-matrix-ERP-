import apiClient, { extractResponseData } from "./apiClient.js";

export async function fetchWorkflows(client = apiClient) {
  const response = await client.get("/workflows", {
    params: { page: 1, limit: 100 },
  });
  const payload = extractResponseData(response);
  if (!Array.isArray(payload?.items)) {
    throw new Error("The Workflows API returned an invalid collection response.");
  }
  return payload.items;
}
