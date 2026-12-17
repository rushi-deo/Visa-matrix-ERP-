import apiClient, { extractResponseData } from "./apiClient.js";

const normalizeNotification = (notification = {}) => ({
  ...notification,
  is_read: notification.is_read ?? notification.read_status ?? false,
});

export async function fetchNotifications(client = apiClient) {
  const response = await client.get("/notifications");
  const payload = extractResponseData(response);
  const notifications = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : null;
  if (!notifications) {
    throw new Error("The Notifications API returned an invalid collection response.");
  }
  return notifications.map(normalizeNotification);
}
