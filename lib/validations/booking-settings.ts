import * as z from "zod";
import { optionalTextSchema } from "@/lib/validations/money";

/** Client-safe: no server imports. Shapes for the per-property and per-account booking settings (Phase 5c). */

/** Placeholders owners may use in email overrides. Unknown placeholders are left as typed. */
export const EMAIL_PLACEHOLDERS = [
  "guest_first_name",
  "property_title",
  "check_in",
  "check_out",
  "check_in_time",
  "check_out_time",
  "nights",
  "total",
] as const;
export type EmailPlaceholder = (typeof EMAIL_PLACEHOLDERS)[number];

export const TIMEZONE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "America/New_York", label: "Eastern Time (New York)" },
  { value: "America/Chicago", label: "Central Time (Chicago)" },
  { value: "America/Denver", label: "Mountain Time (Denver)" },
  { value: "America/Phoenix", label: "Mountain Time, no daylight saving (Phoenix)" },
  { value: "America/Los_Angeles", label: "Pacific Time (Los Angeles)" },
  { value: "America/Anchorage", label: "Alaska Time (Anchorage)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (Honolulu)" },
  { value: "America/Toronto", label: "Eastern Time (Toronto)" },
  { value: "America/Winnipeg", label: "Central Time (Winnipeg)" },
  { value: "America/Edmonton", label: "Mountain Time (Edmonton)" },
  { value: "America/Vancouver", label: "Pacific Time (Vancouver)" },
  { value: "America/Halifax", label: "Atlantic Time (Halifax)" },
  { value: "America/Mexico_City", label: "Central Time (Mexico City)" },
  { value: "America/Cancun", label: "Eastern Time (Cancun)" },
  { value: "America/Tijuana", label: "Pacific Time (Tijuana)" },
  { value: "Europe/London", label: "London" },
  { value: "Europe/Dublin", label: "Dublin" },
  { value: "Europe/Lisbon", label: "Lisbon" },
  { value: "Europe/Paris", label: "Paris" },
  { value: "Europe/Madrid", label: "Madrid" },
  { value: "Europe/Berlin", label: "Berlin" },
  { value: "Europe/Rome", label: "Rome" },
  { value: "Europe/Athens", label: "Athens" },
  { value: "Pacific/Auckland", label: "Auckland" },
  { value: "Australia/Sydney", label: "Sydney" },
];

function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function intField(label: string, min: number, max: number) {
  return z
    .number({ error: `${label} must be a whole number` })
    .int(`${label} must be a whole number`)
    .min(min, { error: `${label} must be between ${min} and ${max}` })
    .max(max, { error: `${label} must be between ${min} and ${max}` });
}

const hourField = (label: string) => intField(label, 0, 23);

export const propertyBookingSettingsSchema = z
  .object({
    timezone: z
      .string({ error: "Choose a time zone" })
      .trim()
      .refine(isValidTimezone, { error: "Choose a valid time zone" }),
    checkinInstructions: optionalTextSchema(4000),
    preArrivalEnabled: z.boolean(),
    checkinInstructionsEnabled: z.boolean(),
    thankYouEnabled: z.boolean(),
    preArrivalDaysBefore: intField("Pre-arrival days", 0, 60),
    preArrivalSendHour: hourField("Pre-arrival send hour"),
    checkinInstructionsDaysBefore: intField("Check-in instructions days", 0, 30),
    checkinInstructionsSendHour: hourField("Check-in instructions send hour"),
    thankYouDaysAfter: intField("Thank-you days", 0, 30),
    thankYouSendHour: hourField("Thank-you send hour"),
    templates: z.object({
      confirmation: optionalTextSchema(4000),
      preArrival: optionalTextSchema(4000),
      checkinInstructions: optionalTextSchema(4000),
      thankYou: optionalTextSchema(4000),
      cancellation: optionalTextSchema(4000),
    }),
    fullRefundDays: intField("Full refund days", 0, 365),
    partialRefundDays: intField("Partial refund days", 0, 365),
    partialRefundPercent: intField("Partial refund percent", 0, 100),
  })
  .superRefine((value, ctx) => {
    if (value.partialRefundDays > value.fullRefundDays) {
      ctx.addIssue({
        code: "custom",
        path: ["partialRefundDays"],
        message: "Partial refund days cannot exceed full refund days",
      });
    }
  });

export type PropertyBookingSettingsInput = z.input<typeof propertyBookingSettingsSchema>;
export type PropertyBookingSettings = z.output<typeof propertyBookingSettingsSchema>;

export const accountBookingSettingsSchema = z.object({
  notifyOwnerOnBooking: z.boolean(),
  ownerNotificationEmail: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value, ctx): string | null => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim().toLowerCase();
      if (trimmed === "") return null;
      if (trimmed.length > 254 || !z.email().safeParse(trimmed).success) {
        ctx.issues.push({ code: "custom", message: "Enter a valid email address", input: value });
        return z.NEVER;
      }
      return trimmed;
    }),
  guestDataRetentionMonths: intField("Retention months", 1, 120),
});

export type AccountBookingSettingsInput = z.input<typeof accountBookingSettingsSchema>;
export type AccountBookingSettings = z.output<typeof accountBookingSettingsSchema>;

/** Like fieldErrorsFromIssues but nested paths become dotted keys, e.g. "templates.confirmation". */
export function settingsFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
