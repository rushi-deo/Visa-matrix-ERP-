# Document Security Report

**Status:** **FAIL / BLOCKED** — local code has signed-URL/tenant checks, but bucket privacy and effective object policies are not verified.

## Evidence

- Historical backend SQL creates `visa-documents` as public and defines unrestricted storage-object CRUD policies.
- The unapplied `20261123_private_document_storage.sql` draft sets the bucket private and removes four known public policies only. Other live policies may exist.
- The local document service derives ownership from an authorized application and scopes sensitive operations by tenant. Tests cover MIME/extension matching, tenant context, signed URL response, and storage deletion failure.
- No live bucket listing, storage-policy query, signed-link expiry test, or cross-tenant download/upload test was run.

## Required controls / status

| Control | Status |
|---|---|
| Private bucket and no anonymous object access | **NOT TESTED** live; historical source is unsafe |
| Authenticated upload with file allowlist and size limit | **PASS** in local tests; staging not tested |
| Tenant and application ownership before read/update/delete | **PARTIAL** locally; complete endpoint coverage not proven |
| Short-lived signed downloads | **PARTIAL** locally; real expiry and replay behavior not tested |
| Cross-tenant document denial | **NOT TESTED** in staging |
| Additional content scanning / malware handling | **NOT TESTED** |

Do not apply the storage draft until the actual bucket/object policy inventory and supported frontend/API paths are reviewed. Keep documents private; do not restore public access to preserve compatibility.
