import supabase from "../../config/supabase.js";
import { recordAuditEvent } from "../../core/audit.js";
import { fromSupabaseError } from "../../core/errors.js";

export const recordApplicationStatusHistory = async ({
  applicationId,
  fromStatus,
  toStatus,
  changedBy = null,
  reason = null,
  metadata = {},
}) => {
  const { data, error } = await supabase
    .from("application_status_history")
    .insert([
      {
        application_id: applicationId,
        from_status: fromStatus,
        to_status: toStatus,
        changed_by: changedBy,
        reason,
        metadata,
      },
    ])
    .select("*")
    .single();

  if (error) {
    throw fromSupabaseError(
      error,
      "Failed to record application status history."
    );
  }

  return data;
};

export const recordApplicationEvent = async ({
  applicationId,
  eventType,
  actorId = null,
  title,
  description = null,
  metadata = {},
}) => {
  const { data, error } = await supabase
    .from("application_events")
    .insert([
      {
        application_id: applicationId,
        event_type: eventType,
        actor_id: actorId,
        title,
        description,
        metadata,
      },
    ])
    .select("*")
    .single();

  if (error) {
    throw fromSupabaseError(error, "Failed to record application event.");
  }

  return data;
};

export const recordAuditLog = async ({
  actorId = null,
  action,
  entityType,
  entityId = null,
  organizationId,
  before = null,
  after = null,
}) => {
  return recordAuditEvent({
    action,
    resourceType: entityType,
    resourceId: entityId,
    organizationId,
    context: {
      user: {
        userId: actorId,
        organization_id: organizationId,
      },
    },
    before,
    after,
    metadata: { source: "application" },
  });
};
