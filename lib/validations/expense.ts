import * as z from "zod";
import { PORTFOLIO_WIDE, PORTFOLIO_WIDE_LABEL } from "@/lib/validations/expense-constants";
import type { Tables } from "@/src/types/supabase";
import {
  isValidIsoDate,
  isoDateSchema,
  optionalTextSchema,
  positiveCentsSchema,
} from "@/lib/validations/money";

/** Client-safe expense schemas and helpers. No server imports. */

export type Expense = Tables<"expenses">;
export type ExpenseCategory = Tables<"expense_categories">;

// Constants live in a zod-free module (client components import them directly).
export { PORTFOLIO_WIDE, PORTFOLIO_WIDE_LABEL };

const propertyIdSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null => {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (trimmed === "" || trimmed === PORTFOLIO_WIDE) return null;
    if (!z.uuid().safeParse(trimmed).success) {
      ctx.issues.push({ code: "custom", message: "Choose a property", input: value });
      return z.NEVER;
    }
    return trimmed;
  });

export const expenseFormSchema = z.object({
  property_id: propertyIdSchema,
  category_id: z.uuid({ error: "Choose a category" }),
  /** Dollars on input, integer cents on output. */
  amount: positiveCentsSchema("Enter an amount"),
  expense_date: isoDateSchema("Enter the expense date"),
  vendor: optionalTextSchema(200),
  notes: optionalTextSchema(5000),
});

export type ExpenseFormInput = z.input<typeof expenseFormSchema>;
export type ExpenseFormValues = z.output<typeof expenseFormSchema>;

export const categoryFormSchema = z.object({
  name: z
    .string({ error: "Category name is required" })
    .trim()
    .min(1, { error: "Category name is required" })
    .max(80, { error: "Must be 80 characters or fewer" }),
});

export type CategoryFormInput = z.input<typeof categoryFormSchema>;

export type ExpenseFilterInput = {
  property?: string;
  category?: string;
  from?: string;
  to?: string;
};
export type ExpenseFilters = {
  property: string;
  category: string;
  from: string | null;
  to: string | null;
};

/**
 * Pure. Invalid values are dropped (never an error): property "all" (default) | "portfolio" | uuid;
 * category "all" (default) | uuid; from/to valid "YYYY-MM-DD" else null; if both set and from > to, swap.
 */
export function parseExpenseFilters(input: ExpenseFilterInput | undefined): ExpenseFilters {
  const rawProperty = typeof input?.property === "string" ? input.property.trim() : "";
  const rawCategory = typeof input?.category === "string" ? input.category.trim() : "";
  const rawFrom = typeof input?.from === "string" ? input.from.trim() : "";
  const rawTo = typeof input?.to === "string" ? input.to.trim() : "";

  const property =
    rawProperty === PORTFOLIO_WIDE || z.uuid().safeParse(rawProperty).success
      ? rawProperty
      : "all";
  const category = z.uuid().safeParse(rawCategory).success ? rawCategory : "all";
  let from = isValidIsoDate(rawFrom) ? rawFrom : null;
  let to = isValidIsoDate(rawTo) ? rawTo : null;
  if (from && to && from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  return { property, category, from, to };
}

export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const RECEIPT_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

/** Client-side pre-check for UX only (the server re-validates). Returns an error message or null. */
export function checkReceiptFile(file: { size: number; type: string }): string | null {
  if (!file || file.size <= 0) return "Choose a file";
  if (!(RECEIPT_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return "Receipts must be a PDF, JPG, PNG or WEBP file";
  }
  if (file.size > RECEIPT_MAX_BYTES) return "Receipts must be 5 MB or smaller";
  return null;
}

export type ExpenseCategoryItem = {
  id: string;
  name: string;
  isDefault: boolean;
  archived: boolean;
  sortOrder: number;
};

export type ExpenseListItem = Expense & {
  /** null = portfolio-wide; "Unknown property" fallback when an id is set but not found. */
  property: { id: string; name: string } | null;
  /** "Unknown category" fallback. */
  category: { id: string; name: string };
  /** Last path segment of receipt_path. */
  receiptFileName: string | null;
};
