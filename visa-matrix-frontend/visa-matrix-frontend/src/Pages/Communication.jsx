import React from "react";
import { useEffect, useState } from "react";
import PageHeader from "../components/PageHeader";
import DashboardLayout from "../layout/DashboardLayout";
import { fetchNotifications } from "../services/notifications.service.js";

export default function Communication() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchNotifications()
      .then((items) => {
        if (active) setNotifications(items);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message ?? "Unable to load notifications.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DashboardLayout>
      <PageHeader
        title="Notifications"
        description="User and application notifications from the authenticated backend API."
      />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading notifications...</p> : null}
      <section className="cards-grid">
        {notifications.map((notification) => (
          <article className="message-thread" key={notification.id}>
            <span className="profile-card__eyebrow">{notification.type ?? "Notification"}</span>
            <div className="message-thread">
              <strong>{notification.title}</strong>
              <p>{notification.message}</p>
              <small>{notification.created_at ?? notification.createdAt ?? ""}</small>
            </div>
          </article>
        ))}
        {!loading && !error && notifications.length === 0 ? (
          <p className="empty-state">No notifications are available.</p>
        ) : null}
      </section>
    </DashboardLayout>
  );
}
