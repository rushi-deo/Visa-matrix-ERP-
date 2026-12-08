# Leads API Contract

**Implementation status:** Route and DTO boundaries are present locally. Data reads and writes are intentionally unavailable (HTTP 503) until ownership, tenant isolation, and effective permissions are verified.

## Canonical route surface

The existing router is mounted by `server.js` under `/api/leads`. This is the single canonical backend Leads route family; do not mount the legacy `src/routes/leadRoutes.js`.

| Method | Path | Auth/permission | Current behavior |
|---|---|---|---|
| `GET` | `/api/leads` | User JWT + explicit `leads:view`; validated `page`, `limit`, `search`, `status` query | 503 before repository access; no trusted owner predicate. |
| `GET` | `/api/leads/:id` | User JWT + explicit `leads:view`; positive integer ID | 503 before repository access; no trusted owner predicate. |
| `POST` | `/api/leads` | User JWT; strict create schema | 503 after validation; no verified write permission/owner contract. |
| `PUT` | `/api/leads/:id` | User JWT; positive integer ID and strict update schema | 503 after validation; no verified write permission/owner contract. |
| `DELETE` | `/api/leads/:id` | User JWT; positive integer ID | 503 before mutation; no verified delete permission, retention, or safe ownership contract. |

Authentication failures remain 401; missing `leads:view` is 403. No implicit administrator bypass is used for Leads reads.

## NEXUS route surface

| Method/path | Gates | Current behavior |
|---|---|---|
| `POST /api/integrations/nexus/lead.get` | NEXUS service token, user JWT, `leads:view`, integer `leadId` | Shared Leads service returns 503; error is preserved, not converted to generic 500. |
| `POST /api/integrations/nexus/lead.list` | NEXUS service token, user JWT, `leads:view`, validated list options | Shared Leads service returns 503. |

NEXUS has no Leads-specific repository or alternate database path.

## Request fields

### Create

Required current CRM fields: `leadName`, `email`, `phone`, `interestedCountry`, `leadSource`, `assignedAgent`, and `visaType`. `status` is optional and non-empty. Unknown fields are rejected.

### Update

At least one supported field is required. Allowed: `leadName`, `email`, `phone`, `interestedCountry`, `leadSource`, `assignedAgent`, `visaType`, and `status`. Unknown fields are rejected. `status: "Converted"` is rejected because no customer conversion has taken place.

### List query

Optional: positive integer `page`, positive integer `limit` (maximum 100), `search` (maximum 200 characters), and `status` (maximum 80 characters). Query execution is blocked along with reads.

## Field mapping boundary

The mapping helper recognizes the supplied production `new_applications` fields only:

| API field | Reported database column |
|---|---|
| `leadName` | `customer_name` |
| `email` | `email` |
| `phone` | `phone` |
| `interestedCountry` | `destination_country` |
| `leadSource` | `lead_source` |
| `assignedAgent` | `agent_assigned` |
| `visaType` | `visa_type` |
| `status` | `status` |

This mapping is a code-level contract based on user-supplied production metadata. It has not been used to execute a database operation. The complete production DDL, nullability, constraints, indexes, policies, and staging schema remain unverified. In particular:

- Reviewed migration history defines a different `public.leads` shape, including `full_name`, `source`, nullable `customer_id`, and `owner_id` to legacy `users`; no reviewed migration creates `new_applications`. The mapping above is therefore supported only by the supplied production snapshot, not by a local DDL definition.
- `agent_assigned` is text, not an authenticated identity.
- `passport_number` is not returned in the CRM DTO.
- No owner, user, or organization field is accepted from a client.
- `consultationDate`, consultation notes, and conversion/customer-link fields are unsupported and are not silently mapped.
- No type or FK is inferred for country, visa type, customer, or assignment values beyond the supplied column evidence.

## Response behavior

There is no successful Leads response contract enabled yet. Successful handlers would use the existing `sendSuccess`/`sendCreated` response envelope, but list pagination and DTO serialization must be agreed and tested before reads are enabled. The frontend adapter can parse a raw array or an `items` collection; it does not convert an API error into an empty list.

Safe resource DTO fields: `id`, `leadName`, `email`, `phone`, `interestedCountry`, `leadSource`, `assignedAgent`, `visaType`, `status`, `createdAt`, and `updatedAt`. Sensitive `passport_number` is omitted.

## Conversion

No conversion endpoint is implemented. A future operation requires verified customer matching/creation, a durable prospect-customer link, application association rules, duplicate prevention, retry idempotency, transaction boundaries, permission, and audit semantics. The `converted_to_customer` boolean is not a customer ID and is not sufficient evidence to mark conversion complete.
