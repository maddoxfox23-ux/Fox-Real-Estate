import * as z from "zod";
import { optionalTextSchema } from "@/lib/validations/money";

const optionalEmail = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null => {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim().toLowerCase();
    if (trimmed === "") return null;
    if (trimmed.length > 320 || !z.email().safeParse(trimmed).success) {
      ctx.issues.push({ code: "custom", message: "Enter a valid email address", input: value });
      return z.NEVER;
    }
    return trimmed;
  });

export const tenantFormSchema = z.object({
  full_name: z
    .string({ error: "Name is required" })
    .trim()
    .min(1, { error: "Name is required" })
    .max(200, { error: "Name must be 200 characters or fewer" }),
  email: optionalEmail,
  phone: optionalTextSchema(40),
  notes: optionalTextSchema(5000),
});

export type TenantFormInput = z.input<typeof tenantFormSchema>;
export type TenantFormValues = z.output<typeof tenantFormSchema>;
