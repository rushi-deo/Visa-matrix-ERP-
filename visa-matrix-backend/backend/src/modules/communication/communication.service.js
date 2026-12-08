import {
  createMessage,
  getMessageRecipientByEmail,
  getMessageById,
  listMessages,
  updateMessage,
} from "./communication.repository.js";
import { ForbiddenError, RequestValidationError } from "../../core/errors.js";
import { assertTenantAccess, getTenantOrganizationScope } from "../../utils/tenantSecurity.js";
import { getApplicationById } from "../applications/application.repository.js";
import { getCustomerById } from "../customers/customer.repository.js";

const MESSAGE_FIELDS = [
  "application_id",
  "customer_id",
  "channel",
  "subject",
  "content",
  "body",
  "recipient_email",
  "status",
];

const requireOrganizationId = (authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("A valid organization context is required.");
  }
  return organizationId;
};

const requireActorId = (authContext = {}) => {
  const actorId = authContext.userId || authContext.user?.id;
  if (typeof actorId !== "string" || !actorId.trim()) {
    throw new ForbiddenError("Authenticated user identity is required.");
  }
  return actorId;
};

const pickMessageFields = (payload = {}) =>
  Object.fromEntries(
    MESSAGE_FIELDS
      .filter((field) => Object.hasOwn(payload, field))
      .map((field) => [field, payload[field]]),
  );

const validateMessagePayload = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new RequestValidationError("Message payload must be an object.");
  }

  const unknownFields = Object.keys(payload).filter(
    (field) => !MESSAGE_FIELDS.includes(field),
  );
  if (unknownFields.length) {
    throw new RequestValidationError(
      "Message payload contains unsupported or server-owned fields.",
      { fields: unknownFields },
    );
  }
};

const toMessageDatabasePayload = async (payload, organizationId) => {
  const { body, recipient_email: recipientEmail, ...databasePayload } = payload;
  if (databasePayload.content === undefined && body !== undefined) {
    databasePayload.content = body;
  }
  if (recipientEmail !== undefined) {
    const recipient = await getMessageRecipientByEmail(
      recipientEmail,
      organizationId,
    );
    databasePayload.recipient_id = recipient.id;
  }
  return databasePayload;
};

const assertMessageOrganization = (message, organizationId, authContext) => {
  assertTenantAccess(message, authContext, "message");
  if (String(message.organization_id) !== String(organizationId)) {
    throw new ForbiddenError("Message organization does not match the authenticated organization.");
  }
};

const verifyMessageParents = async (
  { application_id: applicationId, customer_id: customerId },
  organizationId,
  authContext,
) => {
  if (!applicationId && !customerId) {
    throw new ForbiddenError("Message application or customer ownership is required.");
  }

  const [application, customer] = await Promise.all([
    applicationId ? getApplicationById(applicationId, organizationId) : null,
    customerId ? getCustomerById(customerId, organizationId) : null,
  ]);

  if (application) {
    assertTenantAccess(application, authContext, "application");
    if (String(application.organization_id) !== String(organizationId)) {
      throw new ForbiddenError("Message application belongs to another organization.");
    }
  }

  if (customer) {
    assertTenantAccess(customer, authContext, "customer");
    if (String(customer.organization_id) !== String(organizationId)) {
      throw new ForbiddenError("Message customer belongs to another organization.");
    }
  }

  if (
    applicationId &&
    customerId &&
    (!application?.customer_id ||
      !customer?.id ||
      String(application.customer_id) !== String(customer.id))
  ) {
    throw new ForbiddenError(
      "Message application and customer must have a verified relationship.",
    );
  }

  return { application, customer };
};

const verifyMessage = async (message, organizationId, authContext) => {
  assertMessageOrganization(message, organizationId, authContext);
  await verifyMessageParents(message, organizationId, authContext);
  return message;
};

export const getMessages = async (query = {}, authContext = {}) => {
  const organizationId = requireOrganizationId(authContext);
  requireActorId(authContext);
  const result = await listMessages(query, organizationId);
  const items = await Promise.all(
    (result.items || []).map((message) =>
      verifyMessage(message, organizationId, authContext),
    ),
  );
  return { ...result, items };
};

export const getMessage = async (id, authContext = {}) => {
  const organizationId = requireOrganizationId(authContext);
  requireActorId(authContext);
  const message = await getMessageById(id, organizationId);
  return verifyMessage(message, organizationId, authContext);
};

export const createMessageRecord = async (payload = {}, authContext = {}) => {
  const organizationId = requireOrganizationId(authContext);
  validateMessagePayload(payload);
  const messagePayload = pickMessageFields(payload);
  const databasePayload = await toMessageDatabasePayload(
    messagePayload,
    organizationId,
  );
  await verifyMessageParents(messagePayload, organizationId, authContext);
  const created = await createMessage(
    {
      ...databasePayload,
      sender_id: requireActorId(authContext),
      status: databasePayload.status || "queued",
    },
    organizationId,
  );
  return verifyMessage(created, organizationId, authContext);
};

export const updateMessageRecord = async (id, payload = {}, authContext = {}) => {
  const organizationId = requireOrganizationId(authContext);
  requireActorId(authContext);
  validateMessagePayload(payload);
  const currentMessage = await getMessageById(id, organizationId);
  await verifyMessage(currentMessage, organizationId, authContext);

  const messagePayload = pickMessageFields(payload);
  const candidateParents = {
    application_id: Object.hasOwn(messagePayload, "application_id")
      ? messagePayload.application_id
      : currentMessage.application_id,
    customer_id: Object.hasOwn(messagePayload, "customer_id")
      ? messagePayload.customer_id
      : currentMessage.customer_id,
  };
  await verifyMessageParents(candidateParents, organizationId, authContext);
  if (
    String(candidateParents.application_id || "") !==
      String(currentMessage.application_id || "") ||
    String(candidateParents.customer_id || "") !==
      String(currentMessage.customer_id || "")
  ) {
    throw new ForbiddenError("Message parent links cannot be reassigned.");
  }
  const databasePayload = await toMessageDatabasePayload(
    messagePayload,
    organizationId,
  );

  const updated = await updateMessage(
    id,
    databasePayload,
    organizationId,
  );
  return verifyMessage(updated, organizationId, authContext);
};
