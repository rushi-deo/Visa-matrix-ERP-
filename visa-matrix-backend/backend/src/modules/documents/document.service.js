import {
  buildStoragePath,
  createSignedStorageUrl,
  removeStoredFile,
  uploadBufferToStorage,
} from "../../utils/fileUpload.js";
import {
  AuthenticationError,
  ForbiddenError,
  RequestValidationError,
} from "../../core/errors.js";
import logger from "../../core/logger.js";
import { emitSystemNotification } from "../notifications/notification.service.js";
import { getApplication } from "../applications/application.service.js";
import {
  createDocument,
  deleteDocument,
  getDocumentById,
  listDocuments,
  updateDocument,
} from "./document.repository.js";
import {
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";

const OWNERSHIP_FIELDS = new Set([
  "organization_id",
  "organizationId",
  "uploaded_by",
  "uploadedBy",
  "uploader_id",
  "uploaderId",
  "user_id",
  "userId",
  "created_by",
  "createdBy",
]);

const requireDocumentAuth = (authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  if (typeof authContext.userId !== "string" || !authContext.userId.trim()) {
    throw new AuthenticationError();
  }
  return { organizationId, userId: authContext.userId };
};

const rejectClientOwnership = (payload = {}) => {
  const suppliedField = Object.keys(payload).find((field) =>
    OWNERSHIP_FIELDS.has(field),
  );
  if (suppliedField) {
    throw new RequestValidationError("Document ownership is assigned by the server.", {
      field: suppliedField,
    });
  }
};

const assertAllowedFields = (payload = {}, allowedFields) => {
  const unknownField = Object.keys(payload).find((field) =>
    !allowedFields.has(field),
  );
  if (unknownField) {
    throw new RequestValidationError("Unsupported document field.", {
      field: unknownField,
    });
  }
};

const assertAliasesMatch = (payload, fields) => {
  const values = fields
    .map((field) => payload[field])
    .filter((value) => value !== undefined && value !== null && value !== "");
  if (values.some((value) => String(value) !== String(values[0]))) {
    throw new RequestValidationError("Conflicting document relationship fields were provided.");
  }
};

const withAuthorizedSignedUrl = async (document, authContext) => {
  const { organizationId } = requireDocumentAuth(authContext);
  assertTenantAccess(document, authContext, "document");
  if (!document.application_id) {
    throw new ForbiddenError("Document application ownership is required.");
  }
  const application = await getApplication(document.application_id, authContext);
  if (String(application.organization_id) !== String(document.organization_id)) {
    throw new ForbiddenError("Document organization does not match its application.");
  }
  const signedUrl = document.storage_path
    ? await createSignedStorageUrl(document.storage_path, {
        organizationId,
        applicationId: document.application_id,
        allowLegacyApplicationPath: true,
      })
    : null;
  return { ...document, file_url: signedUrl, signed_url: signedUrl };
};

export const getDocuments = async (query = {}, authContext = {}) => {
  const { organizationId } = requireDocumentAuth(authContext);
  const documents = await listDocuments(query, organizationId);
  const items = await Promise.all(
    (documents.items || []).map((document) =>
      withAuthorizedSignedUrl(document, authContext),
    ),
  );
  return { ...documents, items };
};

export const getDocument = async (id, authContext = {}) => {
  const { organizationId } = requireDocumentAuth(authContext);
  const document = await getDocumentById(id, organizationId);
  return withAuthorizedSignedUrl(document, authContext);
};

export const uploadDocumentRecord = async ({ file, body = {}, authContext } = {}) => {
  const { organizationId, userId } = requireDocumentAuth(authContext);
  rejectClientOwnership(body);
  assertAllowedFields(
    body,
    new Set([
      "applicationId",
      "application_id",
      "customerId",
      "customer_id",
      "documentType",
      "document_type",
    ]),
  );
  assertAliasesMatch(body, ["applicationId", "application_id"]);
  assertAliasesMatch(body, ["customerId", "customer_id"]);

  if (!file) {
    throw new RequestValidationError("A file upload is required.");
  }

  const applicationId = body.applicationId || body.application_id;
  if (!applicationId) {
    throw new RequestValidationError("applicationId is required.");
  }

  const application = await getApplication(applicationId, authContext);
  if (String(application.organization_id) !== String(organizationId)) {
    throw new ForbiddenError("Document application must belong to the authenticated organization.");
  }
  const requestedCustomerId = body.customerId || body.customer_id;
  if (
    requestedCustomerId &&
    String(requestedCustomerId) !== String(application.customer_id)
  ) {
    throw new ForbiddenError("Document customer must belong to its authorized application.");
  }

  const storagePath = buildStoragePath({
    organizationId,
    applicationId,
    originalName: file.originalname,
  });

  const uploadedFile = await uploadBufferToStorage({
    buffer: file.buffer,
    contentType: file.mimetype,
    storagePath,
    organizationId,
    applicationId,
  });

  let document;
  try {
    document = await createDocument({
      application_id: applicationId,
      document_type: body.documentType || body.document_type || null,
      file_name: file.originalname,
      file_url: `storage://${uploadedFile.storagePath}`,
      storage_path: uploadedFile.storagePath,
      mime_type: file.mimetype,
      size_bytes: file.size,
      uploaded_by: userId,
      status: "uploaded",
      organization_id: organizationId,
    });
  } catch (metadataError) {
    try {
      await removeStoredFile(uploadedFile.storagePath, {
        organizationId,
        applicationId,
      });
    } catch (cleanupError) {
      logger.error("Uploaded document cleanup failed after metadata insert error", {
        metadataError:
          metadataError instanceof Error ? metadataError.message : "Unknown error",
        cleanupError:
          cleanupError instanceof Error ? cleanupError.message : "Unknown error",
      });
    }
    throw metadataError;
  }

  await emitSystemNotification({
    userId,
    applicationId,
    type: "document_uploaded",
    title: "Document uploaded",
    message: `A document was uploaded for application ${applicationId}.`,
    metadata: {
      documentId: document.id,
      fileName: file.originalname,
    },
  }).catch(() => null);

  return withAuthorizedSignedUrl(document, authContext);
};

export const updateDocumentRecord = async (id, payload = {}, authContext = {}) => {
  const { organizationId } = requireDocumentAuth(authContext);
  rejectClientOwnership(payload);
  assertAllowedFields(
    payload,
    new Set([
      "document_type",
      "status",
      "verification_status",
      "application_id",
      "applicationId",
      "customer_id",
      "customerId",
    ]),
  );
  assertAliasesMatch(payload, ["application_id", "applicationId"]);
  assertAliasesMatch(payload, ["customer_id", "customerId"]);

  const document = await getDocumentById(id, organizationId);
  assertTenantAccess(document, authContext, "document");
  if (!document.application_id) {
    throw new ForbiddenError("Document application ownership is required.");
  }
  const application = await getApplication(document.application_id, authContext);
  if (String(application.organization_id) !== String(document.organization_id)) {
    throw new ForbiddenError("Document organization does not match its application.");
  }

  const nextApplicationId =
    payload.application_id || payload.applicationId || document.application_id;
  let nextApplication = application;
  if (nextApplicationId !== document.application_id) {
    if (document.storage_path?.startsWith("applications/")) {
      throw new ForbiddenError(
        "Legacy document storage cannot be relinked to another application.",
      );
    }
    nextApplication = await getApplication(nextApplicationId, authContext);
    if (String(nextApplication.organization_id) !== String(document.organization_id)) {
      throw new ForbiddenError("Document application must belong to the document organization.");
    }
  }
  const requestedCustomerId = payload.customer_id || payload.customerId;
  if (
    requestedCustomerId &&
    String(requestedCustomerId) !== String(nextApplication.customer_id)
  ) {
    throw new ForbiddenError("Document customer must belong to its authorized application.");
  }

  const updatePayload = { ...payload };
  delete updatePayload.applicationId;
  delete updatePayload.customer_id;
  delete updatePayload.customerId;
  if (payload.application_id !== undefined || payload.applicationId !== undefined) {
    updatePayload.application_id = nextApplicationId;
  }
  const updated = await updateDocument(
    id,
    {
      ...updatePayload,
      organization_id: document.organization_id,
    },
    organizationId,
  );
  return withAuthorizedSignedUrl(updated, authContext);
};

export const deleteDocumentRecord = async (id, authContext = {}) => {
  const { organizationId } = requireDocumentAuth(authContext);
  const document = await getDocumentById(id, organizationId);
  assertTenantAccess(document, authContext, "document");
  if (!document.application_id) {
    throw new ForbiddenError("Document application ownership is required.");
  }
  const application = await getApplication(document.application_id, authContext);
  if (String(application.organization_id) !== String(document.organization_id)) {
    throw new ForbiddenError("Document organization does not match its application.");
  }

  if (document.storage_path) {
    await removeStoredFile(document.storage_path, {
      organizationId,
      applicationId: document.application_id,
      allowLegacyApplicationPath: true,
    });
  }

  return deleteDocument(id, organizationId);
};
