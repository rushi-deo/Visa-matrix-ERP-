import apiClient, { extractResponseData } from "./apiClient.js";

const normalizeDocument = (document = {}) => ({
  ...document,
  id: document.id ?? document.document_id ?? "",
  documentName:
    document.documentName ??
    document.document_name ??
    document.document_type ??
    document.document_type_name ??
    document.type ??
    "Document",
  applicationId:
    document.applicationId ??
    document.application_id ??
    "",
  uploadedBy:
    document.uploadedBy ??
    document.uploaded_by ??
    "",
  uploadDate:
    document.uploadDate ??
    document.upload_date ??
    document.uploaded_at ??
    "",
  fileName:
    document.fileName ??
    document.file_name ??
    "",
  fileType:
    document.fileType ??
    document.file_type ??
    "",
  url:
    document.url ??
    document.file_url ??
    document.download_url ??
    "",
});

export async function fetchDocuments(options = {}, client = apiClient) {
  const applicationId =
    typeof options === "object"
      ? options.applicationId
      : options;

  const response = await client.get("/documents", {
    params: applicationId ? { applicationId } : {},
  });
  const payload = extractResponseData(response);
  const documents = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : null;
  if (!documents) {
    throw new Error("The Documents API returned an invalid collection response.");
  }
  return documents.map(normalizeDocument);
}

export async function uploadDocuments({
  applicationId,
  documentName,
  files = [],
}, client = apiClient) {
  const uploaded = [];

  for (const file of files) {
    const formData = new FormData();

    formData.append("applicationId", applicationId);
    formData.append("documentType", documentName);
    formData.append("file", file);

    const response = await client.post(
      "/documents/upload",
      formData,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );

    const document = extractResponseData(response);
    if (!document || typeof document !== "object" || Array.isArray(document)) {
      throw new Error("The Documents API returned an invalid upload response.");
    }
    uploaded.push(normalizeDocument(document));
  }

  return uploaded;
}

export async function updateDocument(id, payload, client = apiClient) {
  const response = await client.put(
    `/documents/${id}`,
    payload
  );

  return normalizeDocument(extractResponseData(response));
}

export async function deleteDocument(id, client = apiClient) {
  await client.delete(`/documents/${id}`);

  return true;
}
