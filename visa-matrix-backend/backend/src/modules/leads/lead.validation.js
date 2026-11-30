import { z } from "zod";

const nonEmptyText = z.string().trim().min(1);
const statusText = nonEmptyText.refine(
  (status) => status.toLowerCase() !== "converted",
  "A lead cannot be marked converted without a completed customer conversion.",
);

export const leadIdSchema = z.coerce
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

export const leadIdParamsSchema = z
  .object({
    id: leadIdSchema,
  })
  .strict();

export const leadListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().trim().max(200).optional(),
    status: z.string().trim().max(80).optional(),
  })
  .strict();

export const leadCreateBodySchema = z
  .object({
    leadName: nonEmptyText,
    email: z.string().trim().email(),
    phone: nonEmptyText,
    interestedCountry: nonEmptyText,
    leadSource: nonEmptyText,
    assignedAgent: nonEmptyText,
    visaType: nonEmptyText,
    status: statusText.optional(),
  })
  .strict();

export const leadUpdateBodySchema = z
  .object({
    leadName: nonEmptyText.optional(),
    email: z.string().trim().email().optional(),
    phone: nonEmptyText.optional(),
    interestedCountry: nonEmptyText.optional(),
    leadSource: nonEmptyText.optional(),
    assignedAgent: nonEmptyText.optional(),
    visaType: nonEmptyText.optional(),
    status: statusText.optional(),
  })
  .strict()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: "At least one supported lead field must be provided.",
  });

export const nexusLeadGetBodySchema = z
  .object({
    leadId: leadIdSchema,
  })
  .strict();

export const nexusLeadListBodySchema = z
  .object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().trim().max(200).optional(),
    status: z.string().trim().max(80).optional(),
  })
  .strict();

const CRM_TO_DATABASE_FIELDS = Object.freeze({
  leadName: "customer_name",
  email: "email",
  phone: "phone",
  interestedCountry: "destination_country",
  leadSource: "lead_source",
  assignedAgent: "agent_assigned",
  visaType: "visa_type",
  status: "status",
});

export const toNewApplicationLeadPayload = (lead) => {
  const unsupportedField = Object.keys(lead).find(
    (field) => !Object.hasOwn(CRM_TO_DATABASE_FIELDS, field),
  );
  if (unsupportedField) {
    throw new TypeError(`Unsupported Leads field: ${unsupportedField}.`);
  }

  return Object.fromEntries(
    Object.entries(CRM_TO_DATABASE_FIELDS)
      .filter(([crmField]) => lead[crmField] !== undefined)
      .map(([crmField, databaseField]) => [databaseField, lead[crmField]]),
  );
};

export const toLeadDto = (row) => ({
  id: row.id,
  leadName: row.customer_name,
  email: row.email ?? "",
  phone: row.phone ?? "",
  interestedCountry: row.destination_country ?? "",
  leadSource: row.lead_source ?? "",
  assignedAgent: row.agent_assigned ?? "",
  visaType: row.visa_type ?? "",
  status: row.status ?? "",
  createdAt: row.created_at ?? null,
  updatedAt: row.updated_at ?? null,
});
