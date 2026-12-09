import * as z from "zod";

/** Client-safe shared helpers for dollars -> cents and ISO dates. No server imports. */

type Issue = { code: "custom"; message: string; input: unknown };

/** Parses a dollars value ("1250", "1,250.50", "$10", 12.5) into integer cents, or an error message. */
export function dollarsToCents(
  value: string | number,
): { ok: true; cents: number } | { ok: false; message: string } {
  let n: number;
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/^\$/, "").replace(/,/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
      return { ok: false, message: "Enter a valid amount with at most 2 decimals" };
    }
    n = Number(cleaned);
  } else {
    n = value;
    if (!Number.isFinite(n)) return { ok: false, message: "Enter a valid amount" };
    if (n < 0) return { ok: false, message: "Must be 0 or greater" };
    if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
      return { ok: false, message: "Enter a valid amount with at most 2 decimals" };
    }
  }
  const cents = Math.round(n * 100);
  if (!Number.isSafeInteger(cents)) return { ok: false, message: "Amount is too large" };
  return { ok: true, cents };
}

/** Required dollars (string | number) -> integer cents, strictly greater than 0. */
export function positiveCentsSchema(requiredMessage: string) {
  return z
    .union([z.string(), z.number()], { error: requiredMessage })
    .transform((value, ctx): number => {
      if (typeof value === "string" && value.trim() === "") {
        ctx.issues.push({ code: "custom", message: requiredMessage, input: value } satisfies Issue);
        return z.NEVER;
      }
      const result = dollarsToCents(value);
      if (!result.ok) {
        ctx.issues.push({ code: "custom", message: result.message, input: value } satisfies Issue);
        return z.NEVER;
      }
      if (result.cents <= 0) {
        ctx.issues.push({ code: "custom", message: requiredMessage, input: value } satisfies Issue);
        return z.NEVER;
      }
      return result.cents;
    });
}

/** Optional dollars ("" / null / undefined -> 0) -> integer cents, >= 0. */
export const optionalCentsSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx): number => {
    if (value === undefined || value === null) return 0;
    if (typeof value === "string" && value.trim() === "") return 0;
    const result = dollarsToCents(value);
    if (!result.ok) {
      ctx.issues.push({ code: "custom", message: result.message, input: value } satisfies Issue);
      return z.NEVER;
    }
    return result.cents;
  });

/** Optional dollars ("" / null / undefined -> null), otherwise integer cents >= 0. Additive (Phase 3). */
export const optionalNullableCentsSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx): number | null => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string" && value.trim() === "") return null;
    const result = dollarsToCents(value);
    if (!result.ok) {
      ctx.issues.push({ code: "custom", message: result.message, input: value } satisfies Issue);
      return z.NEVER;
    }
    return result.cents;
  });

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Required "YYYY-MM-DD". */
export function isoDateSchema(message: string) {
  return z
    .string({ error: message })
    .trim()
    .refine(isValidIsoDate, { error: message });
}

/** Optional "YYYY-MM-DD"; ""/null/undefined -> null. */
export function optionalIsoDateSchema(message: string) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((value, ctx): string | null => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim();
      if (trimmed === "") return null;
      if (!isValidIsoDate(trimmed)) {
        ctx.issues.push({ code: "custom", message, input: value } satisfies Issue);
        return z.NEVER;
      }
      return trimmed;
    });
}

/** Optional trimmed text with max length; ""/null/undefined -> null. */
export function optionalTextSchema(max: number) {
  return z
    .string()
    .trim()
    .max(max, { error: `Must be ${max} characters or fewer` })
    .nullish()
    .transform((value): string | null => (value ? value : null));
}

/** Groups Zod issues by first path segment (form-level issues go under "form"). */
export function fieldErrorsFromIssues(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
