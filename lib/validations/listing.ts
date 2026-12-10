import * as z from "zod";
import { dollarsToCents, optionalTextSchema } from "@/lib/validations/money";

/** Client-safe listing schemas, helpers and types. No server imports. */

type Issue = { code: "custom"; message: string; input: unknown };

export const LISTING_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const LISTING_PHOTO_ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const LISTING_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
export const LISTING_SLUG_MESSAGE =
  "Use 3-80 lowercase letters, numbers and single hyphens (for example beach-house)";

/** Suggests a URL slug from a property name, e.g. "Beach House #2" -> "beach-house-2". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

const slugSchema = z
  .string({ error: LISTING_SLUG_MESSAGE })
  .trim()
  .toLowerCase()
  .min(3, { error: LISTING_SLUG_MESSAGE })
  .max(80, { error: LISTING_SLUG_MESSAGE })
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { error: LISTING_SLUG_MESSAGE });

const timeSchema = (message: string, fallback: string) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((value, ctx): string => {
      if (value === undefined || value === null || value === "") return fallback;
      if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
        ctx.issues.push({ code: "custom", message, input: value } satisfies Issue);
        return z.NEVER;
      }
      return value.slice(0, 5);
    });

const maxGuestsSchema = z
  .union([z.string(), z.number()], { error: "Enter the maximum number of guests" })
  .transform((value, ctx): number => {
    const n = typeof value === "number" ? value : value.trim() === "" ? NaN : Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 50) {
      ctx.issues.push({
        code: "custom",
        message: "Enter a whole number from 1 to 50",
        input: value,
      } satisfies Issue);
      return z.NEVER;
    }
    return n;
  });

const taxPercentSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx): number => {
    if (value === undefined || value === null) return 0;
    if (typeof value === "string" && value.trim() === "") return 0;
    const text = typeof value === "number" ? String(value) : value.trim().replace(/%$/, "");
    const n = Number(text);
    if (!/^\d+(\.\d{1,2})?$/.test(text) || !Number.isFinite(n) || n > 100) {
      ctx.issues.push({
        code: "custom",
        message: "Enter a percentage from 0 to 100 (up to 2 decimals)",
        input: value,
      } satisfies Issue);
      return z.NEVER;
    }
    return n;
  });

/** Dollars -> cents. required: must be > 0. */
// Stripe cannot charge more than $999,999.99; keep listing prices far below that.
const MAX_LISTING_PRICE_CENTS = 10_000_000;

function centsField(required: boolean, message: string) {
  return z
    .union([z.string(), z.number(), z.null()], { error: message })
    .optional()
    .transform((value, ctx): number => {
      if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
        if (required) {
          ctx.issues.push({ code: "custom", message, input: value } satisfies Issue);
          return z.NEVER;
        }
        return 0;
      }
      const result = dollarsToCents(value);
      if (!result.ok) {
        ctx.issues.push({ code: "custom", message: result.message, input: value } satisfies Issue);
        return z.NEVER;
      }
      if (result.cents > MAX_LISTING_PRICE_CENTS) {
        ctx.issues.push({ code: "custom", message: "Enter an amount of $100,000 or less", input: value } satisfies Issue);
        return z.NEVER;
      }
      if (required && result.cents <= 0) {
        ctx.issues.push({ code: "custom", message, input: value } satisfies Issue);
        return z.NEVER;
      }
      return result.cents;
    });
}

/**
 * Listing form. Money is DOLLARS on input and integer CENTS on output
 * (converted once, here): output `nightlyRate` / `cleaningFee` are cents.
 */
export const listingFormSchema = z.object({
  slug: slugSchema,
  title: z
    .string({ error: "Enter a title" })
    .trim()
    .min(1, { error: "Enter a title" })
    .max(200, { error: "Must be 200 characters or fewer" }),
  description: optionalTextSchema(10000),
  nightlyRate: centsField(true, "Enter a nightly rate greater than $0"),
  cleaningFee: centsField(false, "Enter a valid cleaning fee"),
  maxGuests: maxGuestsSchema,
  checkInTime: timeSchema("Enter a valid check-in time", "15:00"),
  checkOutTime: timeSchema("Enter a valid check-out time", "11:00"),
  taxPercent: taxPercentSchema,
});
export type ListingFormInput = z.input<typeof listingFormSchema>;
export type ListingFormValues = z.output<typeof listingFormSchema>;

export const photoUpdateSchema = z.object({
  altText: z
    .string()
    .trim()
    .max(300, { error: "Must be 300 characters or fewer" })
    .nullish()
    .transform((value): string | null => (value ? value : null))
    .optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
});
export type PhotoUpdateInput = z.input<typeof photoUpdateSchema>;

/** Checks a chosen photo before upload (client or server). Returns an error message or null. */
export function checkListingPhoto(file: { size: number; type: string }): string | null {
  if (file.size <= 0) return "Choose a file";
  if (!(LISTING_PHOTO_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return "Photos must be a JPG, PNG or WEBP file";
  }
  if (file.size > LISTING_PHOTO_MAX_BYTES) return "Photos must be 5 MB or smaller";
  return null;
}

// ---- Public shapes (signed-out visitors) ----

export type PublicStaySummary = {
  slug: string;
  title: string;
  city: string;
  state: string;
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxPercent: number;
  maxGuests: number;
  coverPhotoUrl: string | null;
  coverPhotoAlt: string | null;
};

export type PublicStay = {
  slug: string;
  title: string;
  description: string | null;
  city: string;
  state: string;
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxPercent: number;
  maxGuests: number;
  /** "HH:MM" */
  checkInTime: string;
  /** "HH:MM" */
  checkOutTime: string;
  photos: { url: string; altText: string | null }[];
};

export type UnavailableRange = { checkIn: string; checkOut: string };

export type CancellationPolicy = {
  fullRefundDays: number;
  partialRefundDays: number;
  partialRefundPercent: number;
};

// ---- Owner shapes ----

export type OwnerListingPhoto = {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  storagePath: string;
};

export type OwnerListing = {
  propertyId: string;
  propertyName: string;
  propertyType: "long_term_rental" | "short_term_rental" | "personal_holding";
  slug: string | null;
  title: string | null;
  description: string | null;
  /** Dollars. 0 when not set yet. */
  nightlyRate: number;
  /** Dollars. */
  cleaningFee: number;
  maxGuests: number | null;
  /** "HH:MM" */
  checkInTime: string;
  /** "HH:MM" */
  checkOutTime: string;
  taxPercent: number;
  isPublished: boolean;
  photos: OwnerListingPhoto[];
};
