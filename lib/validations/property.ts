import * as z from "zod";

export const propertyTypeSchema = z.enum([
  "long_term_rental",
  "short_term_rental",
  "personal_holding",
]);

export const propertyStatusSchema = z.enum([
  "active",
  "vacant",
  "under_renovation",
  "sold",
]);

export const PROPERTY_TYPE_LABELS: Record<z.infer<typeof propertyTypeSchema>, string> = {
  long_term_rental: "Long-term rental",
  short_term_rental: "Short-term rental",
  personal_holding: "Personal holding",
};

export const PROPERTY_STATUS_LABELS: Record<z.infer<typeof propertyStatusSchema>, string> = {
  active: "Active",
  vacant: "Vacant",
  under_renovation: "Under renovation",
  sold: "Sold",
};

/** Accepts number | numeric string | "" | null | undefined; outputs number | null (>= 0). */
const moneySchema = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value, ctx): number | null => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed === "") return null;
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        ctx.issues.push({ code: "custom", message: "Enter a valid number", input: value });
        return z.NEVER;
      }
      if (parsed < 0) {
        ctx.issues.push({ code: "custom", message: "Must be 0 or greater", input: value });
        return z.NEVER;
      }
      return parsed;
    }
    if (!Number.isFinite(value) || value < 0) {
      ctx.issues.push({ code: "custom", message: "Must be 0 or greater", input: value });
      return z.NEVER;
    }
    return value;
  });

const requiredText = (label: string, max = 200) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, { error: `${label} is required` })
    .max(max, { error: `${label} must be ${max} characters or fewer` });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Must be ${max} characters or fewer` })
    .nullish()
    .transform((value): string | null => (value ? value : null));

export const propertyFormSchema = z.object({
  name: requiredText("Name", 200),
  address_line1: requiredText("Address"),
  address_line2: optionalText(200),
  city: requiredText("City", 100),
  state: requiredText("State", 100),
  postal_code: requiredText("Postal code", 20),
  country: z.string().trim().min(1, { error: "Country is required" }).max(100).default("US"),
  property_type: propertyTypeSchema,
  status: propertyStatusSchema.default("active"),
  purchase_price: moneySchema,
  current_value: moneySchema,
  notes: optionalText(5000),
});

export type PropertyFormInput = z.input<typeof propertyFormSchema>;
export type PropertyFormValues = z.output<typeof propertyFormSchema>;
