import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

test("document storage authorization is tenant scoped and fails closed", async () => {
  const application = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    customer_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    organization_id: "11111111-1111-4111-8111-111111111111",
  };
  const applicationWithForeignCustomer = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    customer_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    organization_id: "11111111-1111-4111-8111-111111111111",
  };
  const customer = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    full_name: "Test Customer",
    organization_id: "11111111-1111-4111-8111-111111111111",
  };
  const documents = new Map([
    ["document-a", {
      id: "document-a",
      organization_id: "11111111-1111-4111-8111-111111111111",
      application_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      storage_path: "applications/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/passport.pdf",
      file_name: "passport.pdf",
      status: "uploaded",
    }],
  ]);
  const requests = [];
  let bucketIsPrivate = true;
  let storageDeleteFails = true;
  let metadataInsertFails = false;
  let createdPayload = null;

  const server = createServer(async (request, response) => {
    const requestUrl = new URL(request.url, "http://127.0.0.1");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const bodyBuffer = Buffer.concat(chunks);
    const bodyText = bodyBuffer.toString("utf8");
    let body = null;
    try {
      body = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      body = null;
    }
    requests.push({
      method: request.method,
      pathname: requestUrl.pathname,
      search: requestUrl.search,
      body,
      byteLength: bodyBuffer.byteLength,
    });

    const send = (statusCode, value) => {
      response.writeHead(statusCode, { "content-type": "application/json" });
      response.end(value === undefined ? "" : JSON.stringify(value));
    };

    if (requestUrl.pathname === "/storage/v1/bucket/visa-documents" && request.method === "GET") {
      send(200, { id: "visa-documents", public: !bucketIsPrivate });
      return;
    }

    if (requestUrl.pathname === "/rest/v1/documents" && request.method === "GET") {
      const organizationFilter = requestUrl.searchParams.get("organization_id");
      const idFilter = requestUrl.searchParams.get("id");
      const tenantDocuments = organizationFilter === "eq.11111111-1111-4111-8111-111111111111"
        ? [...documents.values()].filter((row) => row.organization_id === "11111111-1111-4111-8111-111111111111")
        : [];
      if (idFilter) {
        const id = idFilter.replace("eq.", "");
        const match = tenantDocuments.find((row) => row.id === id);
        send(200, match || []);
      } else {
        send(200, tenantDocuments);
      }
      return;
    }

    if (requestUrl.pathname === "/rest/v1/organization_legacy_codes" && request.method === "GET") {
      send(200, []);
      return;
    }

    if (requestUrl.pathname === "/rest/v1/applications" && request.method === "GET") {
      const organizationFilter = requestUrl.searchParams.get("organization_id");
      const idFilter = requestUrl.searchParams.get("id");
      const matchingApplication = organizationFilter === "eq.11111111-1111-4111-8111-111111111111"
        ? [application, applicationWithForeignCustomer].find(
          (row) => `eq.${row.id}` === idFilter,
        )
        : null;
      send(
        200,
        matchingApplication || [],
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/customers" && request.method === "GET") {
      send(
        200,
        requestUrl.searchParams.get("organization_id") === "eq.11111111-1111-4111-8111-111111111111" &&
          requestUrl.searchParams.get("id")?.includes("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
          ? [customer]
          : [],
      );
      return;
    }

    if (requestUrl.pathname === "/rest/v1/documents" && request.method === "PATCH") {
      const currentId = requestUrl.searchParams.get("id")?.replace("eq.", "");
      const current = documents.get(currentId);
      if (!current || requestUrl.searchParams.get("organization_id") !== "eq.11111111-1111-4111-8111-111111111111") {
        send(200, []);
        return;
      }
      const updated = { ...current, ...(body || {}) };
      documents.set(currentId, updated);
      send(200, updated);
      return;
    }

    if (requestUrl.pathname === "/rest/v1/documents" && request.method === "POST") {
      if (metadataInsertFails) {
        send(500, { message: "Metadata insert failed" });
        return;
      }
      createdPayload = body;
      const created = { id: "document-uploaded", ...body };
      documents.set(created.id, created);
      send(201, created);
      return;
    }

    if (requestUrl.pathname === "/rest/v1/documents" && request.method === "DELETE") {
      const currentId = requestUrl.searchParams.get("id")?.replace("eq.", "");
      const current = documents.get(currentId);
      if (!current || requestUrl.searchParams.get("organization_id") !== "eq.11111111-1111-4111-8111-111111111111") {
        send(200, []);
        return;
      }
      documents.delete(currentId);
      send(200, { id: currentId });
      return;
    }

    if (requestUrl.pathname.startsWith("/storage/v1/object/sign/") && request.method === "POST") {
      send(200, { signedURL: "/object/sign/visa-documents/private-test-link" });
      return;
    }

    if (
      requestUrl.pathname.startsWith("/storage/v1/object/visa-documents/") &&
      request.method === "POST"
    ) {
      send(200, { Key: "visa-documents/uploaded-object" });
      return;
    }

    if (requestUrl.pathname === "/storage/v1/object/visa-documents" && request.method === "DELETE") {
      send(storageDeleteFails ? 500 : 200, {
        message: storageDeleteFails ? "Storage unavailable" : "Removed",
      });
      return;
    }

    send(404, { message: "Unexpected test request" });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  process.env.SUPABASE_URL = `http://127.0.0.1:${port}`;

  try {
    const {
      deleteDocumentRecord,
      getDocument,
      getDocuments,
      updateDocumentRecord,
      uploadDocumentRecord,
    } = await import("../src/modules/documents/document.service.js");
    const authContext = {
      userId: "employee-a",
      organizationId: "11111111-1111-4111-8111-111111111111",
      role: "employee",
    };
    const otherTenant = {
      userId: "employee-b",
      organizationId: "22222222-2222-4222-8222-222222222222",
      role: "admin",
    };

    const updated = await updateDocumentRecord(
      "document-a",
      { status: "verified" },
      authContext,
    );
    assert.equal(updated.status, "verified");
    assert.equal(updated.organization_id, "11111111-1111-4111-8111-111111111111");
    assert.match(updated.signed_url, /^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/sign\//);
    assert.ok(requests.some(({ method, pathname, search }) =>
      method === "GET" && pathname === "/rest/v1/documents" &&
      search.includes("organization_id=eq.11111111-1111-4111-8111-111111111111")));
    assert.ok(requests.some(({ method, pathname, search }) =>
      method === "PATCH" && pathname === "/rest/v1/documents" &&
      search.includes("organization_id=eq.11111111-1111-4111-8111-111111111111")));

    const downloaded = await getDocument("document-a", authContext);
    assert.match(downloaded.file_url, /^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/sign\//);

    const listedForOtherTenant = await getDocuments({}, otherTenant);
    assert.deepEqual(listedForOtherTenant.items, []);
    await assert.rejects(getDocument("document-a", otherTenant));
    await assert.rejects(updateDocumentRecord("document-a", { status: "verified" }, otherTenant));
    await assert.rejects(deleteDocumentRecord("document-a", otherTenant));

    const storageUploads = () => requests.filter(({ method, pathname }) =>
      method === "POST" && pathname.startsWith("/storage/v1/object/visa-documents/")).length;
    const uploadsBeforeDeniedCalls = storageUploads();
    await assert.rejects(
      uploadDocumentRecord({
        file: {
          buffer: Buffer.from("private document"),
          originalname: "passport.pdf",
          mimetype: "application/pdf",
          size: 16,
        },
        body: { applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
        authContext: otherTenant,
      }),
    );
    await assert.rejects(
      uploadDocumentRecord({
        file: {
          buffer: Buffer.from("private document"),
          originalname: "passport.pdf",
          mimetype: "application/pdf",
          size: 16,
        },
        body: { applicationId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
        authContext,
      }),
    );
    await assert.rejects(
      uploadDocumentRecord({
        file: {
          buffer: Buffer.from("private document"),
          originalname: "passport.pdf",
          mimetype: "application/pdf",
          size: 16,
        },
        body: { applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", customerId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
        authContext,
      }),
    );
    assert.equal(storageUploads(), uploadsBeforeDeniedCalls, "denied uploads must not write to Storage");

    await assert.rejects(
      uploadDocumentRecord({
        file: { buffer: Buffer.from("file"), originalname: "passport.pdf", mimetype: "application/pdf", size: 4 },
        body: { applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", organization_id: "11111111-1111-4111-8111-111111111111" },
        authContext,
      }),
      /ownership is assigned by the server/i,
    );
    await assert.rejects(
      updateDocumentRecord("document-a", { uploaded_by: "employee-b" }, authContext),
      /ownership is assigned by the server/i,
    );
    assert.equal(storageUploads(), uploadsBeforeDeniedCalls, "forged ownership must be rejected before Storage access");

    const missingTenant = { userId: "employee-a" };
    const requestsBeforeMissingTenant = requests.length;
    await assert.rejects(getDocuments({}, missingTenant), /organization context is required/i);
    await assert.rejects(
      uploadDocumentRecord({
        file: { buffer: Buffer.from("file"), originalname: "passport.pdf", mimetype: "application/pdf", size: 4 },
        body: { applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
        authContext: missingTenant,
      }),
      /organization context is required/i,
    );
    await assert.rejects(getDocument("document-a", { organizationId: "11111111-1111-4111-8111-111111111111" }), /authentication required/i);
    assert.equal(requests.length, requestsBeforeMissingTenant, "missing tenant or user context must fail before database access");

    const signRequestsBeforePublicBucket = requests.filter(({ pathname }) => pathname.startsWith("/storage/v1/object/sign/")).length;
    bucketIsPrivate = false;
    await assert.rejects(getDocument("document-a", authContext), /could not be verified as private/i);
    assert.equal(
      requests.filter(({ pathname }) => pathname.startsWith("/storage/v1/object/sign/")).length,
      signRequestsBeforePublicBucket,
      "a public bucket must not produce signed URLs",
    );
    bucketIsPrivate = true;

    const uploaded = await uploadDocumentRecord({
      file: {
        buffer: Buffer.from("private document"),
        originalname: "passport.pdf",
        mimetype: "application/pdf",
        size: 16,
      },
      body: {
        applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        customerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        documentType: "passport",
      },
      authContext,
    });
    assert.equal(createdPayload.organization_id, "11111111-1111-4111-8111-111111111111");
    assert.equal(createdPayload.uploaded_by, "employee-a");
    assert.match(
      createdPayload.storage_path,
      /^organizations\/11111111-1111-4111-8111-111111111111\/applications\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\//,
    );
    assert.equal(uploaded.id, "document-uploaded");
    assert.ok(uploaded.signed_url);

    const uploadedStoragePath = createdPayload.storage_path;
    const uploadedObjectRequest = requests.find(({ method, pathname }) =>
      method === "POST" &&
      decodeURIComponent(pathname).startsWith("/storage/v1/object/visa-documents/organizations/"));
    assert.ok(uploadedObjectRequest, "new objects must use organization-scoped paths");

    await assert.rejects(
      deleteDocumentRecord("document-a", authContext),
      /Failed to delete file from Supabase Storage/i,
    );
    assert.ok(documents.has("document-a"), "metadata must remain when Storage deletion fails");

    storageDeleteFails = false;
    await deleteDocumentRecord("document-a", authContext);
    assert.ok(!documents.has("document-a"), "metadata is removed after Storage deletion succeeds");

    metadataInsertFails = true;
    const storageDeleteRequestsBeforeCleanup = requests.filter(({ method, pathname }) =>
      method === "DELETE" && pathname === "/storage/v1/object/visa-documents").length;
    await assert.rejects(
      uploadDocumentRecord({
        file: {
          buffer: Buffer.from("private document"),
          originalname: "passport.pdf",
          mimetype: "application/pdf",
          size: 16,
        },
        body: { applicationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
        authContext,
      }),
      /Failed to create documents record/i,
    );
    assert.equal(
      requests.filter(({ method, pathname }) =>
        method === "DELETE" && pathname === "/storage/v1/object/visa-documents").length,
      storageDeleteRequestsBeforeCleanup + 1,
      "an uploaded object is cleaned up when metadata creation fails",
    );
    assert.ok(uploadedStoragePath.startsWith("organizations/11111111-1111-4111-8111-111111111111/"));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
