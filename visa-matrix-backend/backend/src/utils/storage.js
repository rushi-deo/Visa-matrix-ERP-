import path from "node:path";
import logger from "../core/logger.js";
import env from "../config/env.js";
import { AuthenticationError, ForbiddenError, RequestValidationError } from "../core/errors.js";
import { getApplication } from "../modules/applications/application.service.js";
import {
  buildStoragePath,
  createSignedStorageUrl,
  isAllowedDocumentUpload,
  removeStoredFile,
  uploadBufferToStorage,
} from "./fileUpload.js";
import { getRequiredOrganizationId } from "./tenantSecurity.js";

const sanitizeFileName = (value) => {
  return String(value || "document")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
};

const requireDocumentOwner = (authContext = {}) => {
  const organizationId = getRequiredOrganizationId(authContext);
  if (typeof authContext.userId !== "string" || !authContext.userId.trim()) {
    throw new AuthenticationError();
  }
  return organizationId;
};

const resolveOwnedApplication = async (applicationId, authContext, organizationId) => {
  if (typeof applicationId !== "string" || !applicationId.trim()) {
    throw new RequestValidationError("applicationId is required.");
  }
  const application = await getApplication(applicationId, authContext);
  if (String(application.organization_id) !== String(organizationId)) {
    throw new ForbiddenError("Document application must belong to the authenticated organization.");
  }
  return application;
};

const decodeBase64Content = (value) => {
  if (typeof value !== "string" || !value.trim()) {
    throw new RequestValidationError("file_base64 must be a non-empty base64 string.");
  }

  const rawValue = value.includes("base64,")
    ? value.split("base64,").pop()
    : value;

  try {
    const buffer = Buffer.from(rawValue, "base64");
    if (!buffer.length) throw new Error("Empty buffer");
    return buffer;
  } catch {
    throw new RequestValidationError("file_base64 is not valid base64 content.");
  }
};

export const uploadBase64Document = async ({
  applicationId,
  documentType,
  fileName,
  fileBase64,
  contentType,
  authContext,
}) => {
  const organizationId = requireDocumentOwner(authContext);
  await resolveOwnedApplication(applicationId, authContext, organizationId);

  const buffer = decodeBase64Content(fileBase64);
  const safeFileName = sanitizeFileName(path.basename(fileName || documentType || "document"));
  const file = { originalname: safeFileName, mimetype: contentType };
  if (!isAllowedDocumentUpload(file)) {
    throw new RequestValidationError(
      "Unsupported document type. Upload a PDF, JPG, PNG, or DOCX file.",
    );
  }
  if (buffer.byteLength > env.uploadsMaxFileSizeBytes) {
    throw new RequestValidationError("Document exceeds the configured upload size limit.");
  }

  const storagePath = buildStoragePath({
    organizationId,
    applicationId,
    originalName: safeFileName,
  });
  await uploadBufferToStorage({
    buffer,
    contentType,
    storagePath,
    organizationId,
    applicationId,
  });
  let fileUrl;
  try {
    fileUrl = await createSignedStorageUrl(storagePath, {
      organizationId,
      applicationId,
    });
  } catch (error) {
    try {
      await removeStoredFile(storagePath, { organizationId, applicationId });
    } catch (cleanupError) {
      logger.error("Uploaded base64 document cleanup failed", {
        uploadError: error instanceof Error ? error.message : "Unknown error",
        cleanupError:
          cleanupError instanceof Error ? cleanupError.message : "Unknown error",
      });
    }
    throw error;
  }

  return {
    fileUrl,
    storagePath,
    fileName: safeFileName,
    sizeBytes: buffer.byteLength,
  };
};

export const removeStoredDocument = async (
  storagePath,
  { applicationId, authContext } = {},
) => {
  const organizationId = requireDocumentOwner(authContext);
  await resolveOwnedApplication(applicationId, authContext, organizationId);
  await removeStoredFile(storagePath, {
    organizationId,
    applicationId,
    allowLegacyApplicationPath: true,
  });
};
