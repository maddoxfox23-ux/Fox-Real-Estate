import { z } from "zod";
import { isoDateSchema } from "@/lib/validations/money";

/** Client-safe checkout schema and quote helpers. No server imports. */

export const checkoutSchema = z
  .object({
    slug: z
      .string({ error: "Choose a stay" })
      .trim()
      .min(1, { error: "Choose a stay" })
      .max(80)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { error: "Choose a stay" }),
    checkIn: isoDateSchema("Enter the check-in date"),
    checkOut: isoDateSchema("Enter the check-out date"),
    guests: z
      .number({ error: "Enter the number of guests" })
      .int({ error: "Enter the number of guests" })
      .min(1, { error: "At least 1 guest" })
      .max(50, { error: "Too many guests" }),
    name: z
      .string({ error: "Name is required" })
      .trim()
      .min(1, { error: "Name is required" })
      .max(200, { error: "Name must be 200 characters or fewer" }),
    email: z
      .string({ error: "Enter a valid email" })
      .trim()
      .toLowerCase()
      .max(254, { error: "Enter a valid email" })
      .pipe(z.email({ error: "Enter a valid email" })),
    phone: z
      .string()
      .trim()
      .max(40, { error: "Phone must be 40 characters or fewer" })
      .optional(),
    /** Honeypot: real visitors leave it empty. */
    website: z.string().max(500).optional(),
  })
  .refine((v) => v.checkOut > v.checkIn, {
    path: ["checkOut"],
    error: "Check-out must be after check-in",
  });

export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutValues = z.output<typeof checkoutSchema>;

/** Nights between two "YYYY-MM-DD" dates (check-out exclusive). 0 if invalid or not after check-in. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  const a = Date.parse(`${checkIn}T00:00:00Z`);
  const b = Date.parse(`${checkOut}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  const nights = Math.round((b - a) / 86_400_000);
  return nights > 0 ? nights : 0;
}

export type Quote = { subtotalCents: number; taxCents: number; totalCents: number };

/**
 * Same formula as the database hold: subtotal = nights x rate + cleaning;
 * tax = round(subtotal x pct / 100) (half away from zero); total = subtotal + tax.
 * Display only: the hold returned by the database is authoritative.
 */
export function computeQuote(input: {
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxPercent: number;
  nights: number;
}): Quote {
  const subtotalCents = input.nights * input.nightlyRateCents + input.cleaningFeeCents;
  // Integer math: percent in hundredths (8.25 -> 825); tax = round(subtotal x hundredths / 10000).
  const hundredths = Math.round(input.taxPercent * 100);
  const numerator = subtotalCents * hundredths;
  const sign = numerator < 0 ? -1 : 1;
  const abs = Math.abs(numerator);
  const taxCents = sign * Math.floor((2 * abs + 10_000) / 20_000);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export type BookingConfirmationStatus = "confirmed" | "pending_payment" | "expired" | "cancelled";

/** Guest-safe confirmation summary (no email, phone, address or Stripe ids). */
export type BookingConfirmation = {
  status: BookingConfirmationStatus;
  propertyTitle: string;
  city: string;
  state: string;
  checkIn: string;
  /** Exclusive check-out date. */
  checkOut: string;
  nights: number;
  guests: number;
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxCents: number;
  totalCents: number;
  /** "HH:MM" */
  checkInTime: string;
  /** "HH:MM" */
  checkOutTime: string;
  guestFirstName: string;
};
