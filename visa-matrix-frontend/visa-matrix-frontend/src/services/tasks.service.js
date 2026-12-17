import apiClient, { extractResponseData } from "./apiClient.js";

export async function fetchTasks(client = apiClient) {
  const limit = 100;
  const items = [];
  let totalPages = 1;

  for (let page = 1; page <= totalPages; page += 1) {
    const response = await client.get("/tasks", {
      params: { page, limit },
    });
    const payload = extractResponseData(response);
    if (!Array.isArray(payload?.items)) {
      throw new Error("The Tasks API returned an invalid collection response.");
    }
    if (
      page === 1 &&
      payload.pagination?.totalPages === undefined &&
      payload.items.length === limit
    ) {
      throw new Error("The Tasks API omitted pagination metadata.");
    }
    if (
      payload.pagination?.totalPages !== undefined &&
      (!Number.isInteger(payload.pagination.totalPages) ||
        payload.pagination.totalPages < 1)
    ) {
      throw new Error("The Tasks API returned invalid pagination metadata.");
    }
    if (page === 1 && payload.pagination?.totalPages !== undefined) {
      totalPages = payload.pagination.totalPages;
    }
    items.push(...payload.items);
  }

  return items;
}
