import * as z from "zod";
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
    /** Guest confirms they are 18 or older and accepts the terms. */
    acceptedTerms: z
      .boolean({ error: "Please confirm you are 18 or older and accept the terms." })
      .refine((v) => v, { error: "Please confirm you are 18 or older and accept the terms." }),
    /** Honeypot: real visitors leave it empty. */
    website: z.string().max(500).optional(),
  })
  .refine((v) => v.checkOut > v.checkIn, {
    path: ["checkOut"],
    error: "Check-out must be after check-in",
  });

export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutValues = z.output<typeof checkoutSchema>;

// Pure helpers and types live in a zod-free module (client components import them directly).
export {
  nightsBetween,
  computeQuote,
  type Quote,
  type BookingConfirmationStatus,
  type BookingConfirmation,
} from "@/lib/validations/checkout-helpers";
