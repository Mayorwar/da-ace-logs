import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const reportRangePresetSchema = z.enum([
  "week",
  "month",
  "custom",
  "everything",
]);

export const reportRequestSchema = z
  .object({
    realtorId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v !== "all" ? v : undefined)),
    range: reportRangePresetSchema.default("week"),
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
  })
  .superRefine((data, ctx) => {
    if (data.range === "custom") {
      if (!data.dateFrom) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateFrom"],
          message: "Start date is required for custom range",
        });
      }
      if (!data.dateTo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateTo"],
          message: "End date is required for custom range",
        });
      }
      if (data.dateFrom && data.dateTo && data.dateFrom > data.dateTo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateTo"],
          message: "End date must be on or after start date",
        });
      }
    }
  });

export type ReportRangePreset = z.output<typeof reportRangePresetSchema>;
export type ReportRequestInput = z.output<typeof reportRequestSchema>;
