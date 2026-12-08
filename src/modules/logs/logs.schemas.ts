import { z } from "zod";

const phoneRegex = /^[+\d][\d\s\-()]{6,24}$/;

export const logContactInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Contact name must be at least 2 characters")
    .max(120, "Contact name is too long"),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid phone number (7–25 digits)"),
});

export const logLocationInputSchema = z
  .string()
  .trim()
  .min(2, "Location must be at least 2 characters")
  .max(160, "Location is too long");

const baseLogPayloadSchema = z
  .object({
    contacts: z
      .array(logContactInputSchema)
      .max(50, "Maximum 50 contacts per daily log")
      .optional()
      .default([]),
    inspection: z.boolean(),
    inspectionProperty: z
      .string()
      .trim()
      .max(200, "Property inspected must be 200 characters or fewer")
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    locations: z
      .array(logLocationInputSchema)
      .min(1, "Add at least one marketing location")
      .max(30, "Maximum 30 marketing locations per daily log"),
  })
  .strict(); // Rejects unknown fields (e.g. client trying to inject logDate, realtorId, or fuel)

export const createDailyLogSchema = baseLogPayloadSchema.superRefine((data, ctx) => {
  if (data.inspection && !data.inspectionProperty) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["inspectionProperty"],
      message: "Specify the property inspected when inspection is Yes",
    });
  }
});

export const updateDailyLogSchema = z
  .object({
    contacts: z
      .array(logContactInputSchema)
      .max(50, "Maximum 50 contacts per daily log")
      .optional()
      .default([]),
    inspection: z.boolean(),
    inspectionProperty: z
      .string()
      .trim()
      .max(200, "Property inspected must be 200 characters or fewer")
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    locations: z
      .array(logLocationInputSchema)
      .min(1, "Add at least one marketing location")
      .max(30, "Maximum 30 marketing locations per daily log"),
    reason: z
      .string()
      .trim()
      .max(300, "Edit reason must be 300 characters or fewer")
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.inspection && !data.inspectionProperty) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["inspectionProperty"],
        message: "Specify the property inspected when inspection is Yes",
      });
    }
  });

export const listMyLogsQuerySchema = z.object({
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const adminListLogsQuerySchema = z.object({
  realtorId: z.string().trim().optional(),
  dateFrom: z
    .string()
    .trim()
    .regex(isoDateRegex, "dateFrom must be YYYY-MM-DD")
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(isoDateRegex, "dateTo must be YYYY-MM-DD")
    .optional(),
  location: z.string().trim().max(120).optional(),
  inspection: z.enum(["yes", "no"]).optional(),
  search: z.string().trim().max(160).optional(),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const revertLogVersionSchema = z.object({
  targetVersion: z.coerce
    .number()
    .int()
    .min(1, "Target version must be at least 1"),
  reason: z
    .string()
    .trim()
    .max(300, "Revert reason must be 300 characters or fewer")
    .optional(),
});

export type CreateDailyLogInput = z.output<typeof createDailyLogSchema>;
export type UpdateDailyLogInput = z.output<typeof updateDailyLogSchema>;
export type ListMyLogsQuery = z.output<typeof listMyLogsQuerySchema>;
export type AdminListLogsQuery = z.output<typeof adminListLogsQuerySchema>;
export type RevertLogVersionInput = z.output<typeof revertLogVersionSchema>;
