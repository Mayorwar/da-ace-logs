import { z } from "zod";
import { parseNairaStringToKobo } from "@/lib/currency";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const recordFuelSchema = z
  .object({
    entryDate: z
      .string()
      .trim()
      .regex(isoDateRegex, "entryDate must be YYYY-MM-DD")
      .optional(),
    amountKobo: z
      .number()
      .int("amountKobo must be an integer")
      .min(0, "Fuel amount cannot be negative")
      .max(2_000_000_000, "Fuel amount exceeds maximum allowed value")
      .optional(),
    amountNaira: z.string().trim().optional(),
    note: z
      .string()
      .trim()
      .max(300, "Note must be 300 characters or fewer")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasKobo = typeof data.amountKobo === "number";
    const hasNaira = typeof data.amountNaira === "string" && data.amountNaira.length > 0;
    if (!hasKobo && !hasNaira) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amountNaira"],
        message: "Enter a valid fuel amount",
      });
      return;
    }
    if (!hasKobo && hasNaira) {
      const parsed = parseNairaStringToKobo(data.amountNaira!);
      if (parsed === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["amountNaira"],
          message: "Enter a valid non-negative Naira amount (up to 2 decimal places)",
        });
      }
    }
  })
  .transform((data) => {
    const amountKobo =
      typeof data.amountKobo === "number"
        ? data.amountKobo
        : parseNairaStringToKobo(data.amountNaira!)!;
    return {
      entryDate: data.entryDate,
      amountKobo,
      note: data.note,
    };
  });

export const fuelHistoryQuerySchema = z.object({
  entryDate: z
    .string()
    .trim()
    .regex(isoDateRegex, "entryDate must be YYYY-MM-DD")
    .optional(),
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
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const revertFuelSchema = z
  .object({
    note: z
      .string()
      .trim()
      .max(300, "Note must be 300 characters or fewer")
      .optional(),
  })
  .strict();

export type RecordFuelInput = z.output<typeof recordFuelSchema>;
export type FuelHistoryQuery = z.output<typeof fuelHistoryQuerySchema>;
export type RevertFuelInput = z.output<typeof revertFuelSchema>;
