import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import env from "../config/env.js";
import supabase from "../config/supabase.js";
import {
  ForbiddenError,
  ExternalServiceError,
  RequestValidationError,
} from "../core/errors.js";

const DOCUMENT_UPLOAD_MIME_TYPES = Object.freeze({
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
});

export const isAllowedDocumentUpload = (file) => {
  const extension = path.extname(file?.originalname || "").toLowerCase();
  return DOCUMENT_UPLOAD_MIME_TYPES[extension] === file?.mimetype;
};

const sanitizeFileName = (value) => {
  return String(value || "document")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
};

export const uploadSingleFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.uploadsMaxFileSizeBytes,
  },
  fileFilter: (_req, file, callback) => {
    if (!isAllowedDocumentUpload(file)) {
      return callback(
        new RequestValidationError(
          "Unsupported document type. Upload a PDF, JPG, PNG, or DOCX file.",
        ),
      );
    }

    return callback(null, true);
  },
});

const requireStorageOwner = ({ organizationId, applicationId } = {}) => {
  if (
    typeof organizationId !== "string" ||
    !organizationId.trim() ||
    typeof applicationId !== "string" ||
    !applicationId.trim()
  ) {
    throw new ForbiddenError("Document organization and application ownership are required.");
  }
};

export const buildStoragePath = ({ organizationId, applicationId, originalName }) => {
  requireStorageOwner({ organizationId, applicationId });
  const extension = path.extname(originalName || "").toLowerCase();
  const baseName = sanitizeFileName(path.basename(originalName, extension));

  return `organizations/${organizationId}/applications/${applicationId}/${Date.now()}-${crypto.randomUUID()}-${baseName}${extension}`;
};

export const assertDocumentStoragePath = (
  storagePath,
  { organizationId, applicationId, allowLegacyApplicationPath = false } = {},
) => {
  requireStorageOwner({ organizationId, applicationId });
  if (typeof storagePath !== "string" || !storagePath.trim()) {
    throw new ForbiddenError("Document storage ownership is required.");
  }

  const segments = storagePath.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new ForbiddenError("Document storage path is invalid.");
  }

  const isOrganizationScoped =
    segments.length >= 5 &&
    segments[0] === "organizations" &&
    segments[1] === organizationId &&
    segments[2] === "applications" &&
    segments[3] &&
    segments.length > 4;
  const isLegacyApplicationScoped =
    allowLegacyApplicationPath &&
    segments.length >= 3 &&
    segments[0] === "applications" &&
    segments[1] === applicationId;

  if (!isOrganizationScoped && !isLegacyApplicationScoped) {
    throw new ForbiddenError("Document storage path does not belong to this organization.");
  }
  return storagePath;
};

export const assertPrivateDocumentBucket = async () => {
  const { data, error } = await supabase.storage.getBucket(env.supabaseStorageBucket);
  if (
    error ||
    data?.id !== env.supabaseStorageBucket ||
    data?.public !== false
  ) {
    throw new ExternalServiceError(
      "Document Storage bucket could not be verified as private.",
      error ? { message: error.message } : null,
    );
  }
  return data;
};

export const uploadBufferToStorage = async ({
  buffer,
  contentType,
  storagePath,
  organizationId,
  applicationId,
}) => {
  assertDocumentStoragePath(storagePath, { organizationId, applicationId });
  await assertPrivateDocumentBucket();
  const { error } = await supabase.storage
    .from(env.supabaseStorageBucket)
    .upload(storagePath, buffer, {
      upsert: false,
      contentType: contentType || "application/octet-stream",
    });

  if (error) {
    throw new ExternalServiceError("Failed to upload file to Supabase Storage.", {
      message: error.message,
      details: error,
    });
  }

  return {
    storagePath,
  };
};

export const createSignedStorageUrl = async (
  storagePath,
  { organizationId, applicationId, allowLegacyApplicationPath = false, expiresIn = 300 } = {},
) => {
  assertDocumentStoragePath(storagePath, {
    organizationId,
    applicationId,
    allowLegacyApplicationPath,
  });
  await assertPrivateDocumentBucket();
  const { data, error } = await supabase.storage
    .from(env.supabaseStorageBucket)
    .createSignedUrl(storagePath, expiresIn);
  if (error || !data?.signedUrl) {
    throw new ExternalServiceError("Failed to create a secure document link.");
  }
  return data.signedUrl;
};

export const removeStoredFile = async (
  storagePath,
  { organizationId, applicationId, allowLegacyApplicationPath = false } = {},
) => {
  if (!storagePath) {
    return;
  }

  assertDocumentStoragePath(storagePath, {
    organizationId,
    applicationId,
    allowLegacyApplicationPath,
  });
  await assertPrivateDocumentBucket();

  const { error } = await supabase.storage
    .from(env.supabaseStorageBucket)
    .remove([storagePath]);

  if (error) {
    throw new ExternalServiceError("Failed to delete file from Supabase Storage.", {
      message: error.message,
      details: error,
    });
  }
};
