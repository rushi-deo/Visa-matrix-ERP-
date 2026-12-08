import { z } from "zod";

const nonEmptyText = z.string().trim().min(1);
const leadStatus = z.enum([
  "New",
  "Qualified",
  "Proposal Sent",
  "Consultation Scheduled",
  "Follow-up",
  "Lost",
]);

export const leadIdSchema = z.string().uuid();

export const leadIdParamsSchema = z
  .object({ id: leadIdSchema })
  .strict();

export const leadListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().trim().max(200).optional(),
    status: z.string().trim().max(80).optional(),
  })
  .strict();

const leadFields = {
  leadName: nonEmptyText,
  email: z.string().trim().email(),
  phone: nonEmptyText,
  interestedCountry: nonEmptyText,
  leadSource: nonEmptyText,
  assignedAgent: nonEmptyText.optional(),
  assignedAgentId: z.string().uuid().nullable().optional(),
  visaType: nonEmptyText,
};

export const leadCreateBodySchema = z
  .object({
    ...leadFields,
    status: z.literal("New").optional(),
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
    assignedAgentId: z.string().uuid().nullable().optional(),
    visaType: nonEmptyText.optional(),
    status: leadStatus.optional(),
  })
  .strict()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: "At least one supported lead field must be provided.",
  });

export const leadConvertBodySchema = z.object({}).strict().optional();

export const nexusLeadGetBodySchema = z
  .object({ leadId: leadIdSchema })
  .strict();

export const nexusLeadListBodySchema = z
  .object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().trim().max(200).optional(),
    status: z.string().trim().max(80).optional(),
  })
  .strict();
