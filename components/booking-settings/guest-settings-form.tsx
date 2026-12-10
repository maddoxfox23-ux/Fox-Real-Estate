"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { FORM_CLASS, FormActions, FormErrorBanner, FormSection } from "@/components/layout/form-kit";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import {
  EMAIL_PLACEHOLDERS,
  TIMEZONE_OPTIONS,
  type PropertyBookingSettings,
} from "@/lib/validations/booking-settings";
import type { ActionResult } from "@/lib/validations/result";

type FormValues = {
  timezone: string;
  checkinInstructions: string;
  preArrivalEnabled: boolean;
  checkinInstructionsEnabled: boolean;
  thankYouEnabled: boolean;
  preArrivalDaysBefore: string;
  preArrivalSendHour: string;
  checkinInstructionsDaysBefore: string;
  checkinInstructionsSendHour: string;
  thankYouDaysAfter: string;
  thankYouSendHour: string;
  tplConfirmation: string;
  tplPreArrival: string;
  tplCheckinInstructions: string;
  tplThankYou: string;
  tplCancellation: string;
  fullRefundDays: string;
  partialRefundDays: string;
  partialRefundPercent: string;
};

const KEYS = [
  "timezone",
  "checkinInstructions",
  "preArrivalDaysBefore",
  "preArrivalSendHour",
  "checkinInstructionsDaysBefore",
  "checkinInstructionsSendHour",
  "thankYouDaysAfter",
  "thankYouSendHour",
  "tplConfirmation",
  "tplPreArrival",
  "tplCheckinInstructions",
  "tplThankYou",
  "tplCancellation",
  "fullRefundDays",
  "partialRefundDays",
  "partialRefundPercent",
] as const satisfies readonly (keyof FormValues)[];

// Server field names (possibly "templates.preArrival") -> form field names.
const SERVER_KEY_ALIASES: Record<string, keyof FormValues> = {
  "templates.confirmation": "tplConfirmation",
  "templates.preArrival": "tplPreArrival",
  "templates.checkinInstructions": "tplCheckinInstructions",
  "templates.thankYou": "tplThankYou",
  "templates.cancellation": "tplCancellation",
};

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30";

const CHECKBOX_CLASS =
  "size-4 shrink-0 rounded border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** 0 -> "12:00 AM", 13 -> "1:00 PM". */
function hourLabel(hour: number): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 === 0 ? 12 : hour % 12}:00 ${suffix}`;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourLabel(hour) }));

const dayWord = (n: number) => (n === 1 ? "day" : "days");

/** Plain-language summary of the refund rules. Returns null while the inputs are not valid numbers. */
export function describePolicy(fullDays: number, partialDays: number, percent: number): string | null {
  if (![fullDays, partialDays, percent].every(Number.isInteger)) return null;
  if (fullDays < 0 || partialDays < 0 || percent < 0 || percent > 100 || partialDays > fullDays) return null;
  const full = `Full refund if cancelled ${fullDays} or more ${dayWord(fullDays)} before check-in.`;
  if (partialDays === fullDays || percent === 0) return `${full} No refund after that.`;
  const lastPartial = fullDays - 1;
  const range =
    partialDays === lastPartial
      ? `${partialDays} ${dayWord(partialDays)} before`
      : `${partialDays} to ${lastPartial} days before`;
  return `${full} ${percent}% refund ${range}. No refund after that.`;
}

const SCHEDULE = [
  {
    key: "preArrival",
    title: "Pre-arrival reminder",
    enabled: "preArrivalEnabled",
    days: "preArrivalDaysBefore",
    hour: "preArrivalSendHour",
    direction: "before check-in",
  },
  {
    key: "checkin",
    title: "Check-in instructions",
    enabled: "checkinInstructionsEnabled",
    days: "checkinInstructionsDaysBefore",
    hour: "checkinInstructionsSendHour",
    direction: "before check-in",
  },
  {
    key: "thankYou",
    title: "Thank-you message",
    enabled: "thankYouEnabled",
    days: "thankYouDaysAfter",
    hour: "thankYouSendHour",
    direction: "after check-out",
  },
] as const;

const TEMPLATES = [
  { name: "tplConfirmation", label: "Confirmation email" },
  { name: "tplPreArrival", label: "Pre-arrival reminder" },
  { name: "tplCheckinInstructions", label: "Check-in instructions email" },
  { name: "tplThankYou", label: "Thank-you email" },
  { name: "tplCancellation", label: "Cancellation email" },
] as const;

export function GuestSettingsForm({
  settings,
  save,
}: {
  settings: PropertyBookingSettings;
  save: (input: PropertyBookingSettings) => Promise<ActionResult<unknown>>;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      timezone: settings.timezone,
      checkinInstructions: settings.checkinInstructions ?? "",
      preArrivalEnabled: settings.preArrivalEnabled,
      checkinInstructionsEnabled: settings.checkinInstructionsEnabled,
      thankYouEnabled: settings.thankYouEnabled,
      preArrivalDaysBefore: String(settings.preArrivalDaysBefore),
      preArrivalSendHour: String(settings.preArrivalSendHour),
      checkinInstructionsDaysBefore: String(settings.checkinInstructionsDaysBefore),
      checkinInstructionsSendHour: String(settings.checkinInstructionsSendHour),
      thankYouDaysAfter: String(settings.thankYouDaysAfter),
      thankYouSendHour: String(settings.thankYouSendHour),
      tplConfirmation: settings.templates.confirmation ?? "",
      tplPreArrival: settings.templates.preArrival ?? "",
      tplCheckinInstructions: settings.templates.checkinInstructions ?? "",
      tplThankYou: settings.templates.thankYou ?? "",
      tplCancellation: settings.templates.cancellation ?? "",
      fullRefundDays: String(settings.fullRefundDays),
      partialRefundDays: String(settings.partialRefundDays),
      partialRefundPercent: String(settings.partialRefundPercent),
    },
  });

  const [fullRaw, partialRaw, percentRaw] = useWatch({
    control,
    name: ["fullRefundDays", "partialRefundDays", "partialRefundPercent"],
  });
  const toNumber = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const policySentence = describePolicy(toNumber(fullRaw), toNumber(partialRaw), toNumber(percentRaw));

  const fieldError = (name: FieldPath<FormValues>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };
  const describedBy = (name: FieldPath<FormValues>, hint: boolean) =>
    [errors[name] ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean).join(" ") ||
    undefined;
  const inputProps = (name: FieldPath<FormValues>, hint = false) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": describedBy(name, hint),
  });

  const onSubmit = async (v: FormValues) => {
    setFormError(null);
    setSaved(false);
    const problems: Partial<Record<keyof FormValues, string>> = {};
    const int = (s: string) => toNumber(s);
    const isWhole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

    const preDays = int(v.preArrivalDaysBefore);
    const checkinDays = int(v.checkinInstructionsDaysBefore);
    const thanksDays = int(v.thankYouDaysAfter);
    const preHour = int(v.preArrivalSendHour);
    const checkinHour = int(v.checkinInstructionsSendHour);
    const thanksHour = int(v.thankYouSendHour);
    const fullDays = int(v.fullRefundDays);
    const partialDays = int(v.partialRefundDays);
    const percent = int(v.partialRefundPercent);

    if (!v.timezone) problems.timezone = "Choose a time zone";
    if (!isWhole(preDays, 0, 365)) problems.preArrivalDaysBefore = "Enter a whole number from 0 to 365";
    if (!isWhole(checkinDays, 0, 365)) problems.checkinInstructionsDaysBefore = "Enter a whole number from 0 to 365";
    if (!isWhole(thanksDays, 0, 365)) problems.thankYouDaysAfter = "Enter a whole number from 0 to 365";
    if (!isWhole(preHour, 0, 23)) problems.preArrivalSendHour = "Choose a time";
    if (!isWhole(checkinHour, 0, 23)) problems.checkinInstructionsSendHour = "Choose a time";
    if (!isWhole(thanksHour, 0, 23)) problems.thankYouSendHour = "Choose a time";
    if (!isWhole(fullDays, 0, 365)) problems.fullRefundDays = "Enter a whole number from 0 to 365";
    if (!isWhole(partialDays, 0, 365)) problems.partialRefundDays = "Enter a whole number from 0 to 365";
    else if (isWhole(fullDays, 0, 365) && partialDays > fullDays) {
      problems.partialRefundDays =
        "The partial-refund cutoff can't be earlier than the full-refund cutoff. Enter a number no larger than the full-refund days.";
    }
    if (!isWhole(percent, 0, 100)) problems.partialRefundPercent = "Enter a whole number from 0 to 100";

    const keys = Object.keys(problems) as (keyof FormValues)[];
    if (keys.length > 0) {
      for (const key of keys) setError(key, { type: "validate", message: problems[key] });
      setFormError("Please fix the highlighted fields");
      return;
    }

    const blankToNull = (s: string) => (s.trim() === "" ? null : s.trim());
    const result = await save({
      timezone: v.timezone,
      checkinInstructions: blankToNull(v.checkinInstructions),
      preArrivalEnabled: v.preArrivalEnabled,
      checkinInstructionsEnabled: v.checkinInstructionsEnabled,
      thankYouEnabled: v.thankYouEnabled,
      preArrivalDaysBefore: preDays,
      preArrivalSendHour: preHour,
      checkinInstructionsDaysBefore: checkinDays,
      checkinInstructionsSendHour: checkinHour,
      thankYouDaysAfter: thanksDays,
      thankYouSendHour: thanksHour,
      templates: {
        confirmation: blankToNull(v.tplConfirmation),
        preArrival: blankToNull(v.tplPreArrival),
        checkinInstructions: blankToNull(v.tplCheckinInstructions),
        thankYou: blankToNull(v.tplThankYou),
        cancellation: blankToNull(v.tplCancellation),
      },
      fullRefundDays: fullDays,
      partialRefundDays: partialDays,
      partialRefundPercent: percent,
    });

    if (!result.ok) {
      if (result.fieldErrors) {
        for (const [key, messages] of Object.entries(result.fieldErrors)) {
          const name = SERVER_KEY_ALIASES[key] ?? (KEYS as readonly string[]).find((k) => k === key);
          if (name && messages[0]) setError(name as keyof FormValues, { type: "server", message: messages[0] });
        }
      }
      setFormError(result.error);
      return;
    }
    setSaved(true);
    toast.success("Guest email settings saved");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={FORM_CLASS}>
      {formError ? <FormErrorBanner message={formError} /> : null}

      <FormSection
        legend="Time zone and arrival details"
        description="Emails are sent at the times below in this property's time zone."
      >
        <FormField id="timezone" label="Time zone" required error={fieldError("timezone")}>
          <select
            {...register("timezone")}
            {...inputProps("timezone")}
            className={SELECT_CLASS}
          >
            {TIMEZONE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          id="checkinInstructions"
          label="Check-in instructions"
          error={fieldError("checkinInstructions")}
          helper="Emailed to the guest before they arrive. Include things like the door code, parking, Wi-Fi and how to reach you."
        >
          <Textarea
            {...register("checkinInstructions")}
            {...inputProps("checkinInstructions", true)}
            rows={6}
          />
        </FormField>
      </FormSection>

      <FormSection
        legend="Email schedule"
        description="Booking confirmation emails are always sent right after a guest books. Choose when the others go out."
      >
        {SCHEDULE.map((row) => {
          const direction = row.direction;
          return (
            <div key={row.key} className="grid gap-3 rounded-lg border p-3 sm:p-4">
              <h3 className="text-sm font-semibold">{row.title}</h3>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={row.enabled}
                  className={CHECKBOX_CLASS}
                  aria-label={`Send ${row.title.toLowerCase()} email`}
                  {...register(row.enabled)}
                />
                <Label htmlFor={row.enabled}>Send</Label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id={row.days}
                  label={`Days ${direction}`}
                  error={fieldError(row.days)}
                >
                  <Input
                    {...register(row.days)}
                    {...inputProps(row.days)}
                    inputMode="numeric"
                  />
                </FormField>
                <FormField id={row.hour} label="Send at" error={fieldError(row.hour)}>
                  <select
                    {...register(row.hour)}
                    {...inputProps(row.hour)}
                    className={SELECT_CLASS}
                  >
                    {HOURS.map((hour) => (
                      <option key={hour.value} value={hour.value}>
                        {hour.label}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            </div>
          );
        })}
      </FormSection>

      <FormSection
        legend="Custom wording"
        description="Optional. Leave blank to use the standard wording."
      >
        <div className="grid gap-1 text-sm text-muted-foreground">
          <p>
            You can type these placeholders into any email. They are replaced with the guest&apos;s
            real details when the email is sent:
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Available placeholders">
            {EMAIL_PLACEHOLDERS.map((name) => (
              <li key={name}>
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">{`{{${name}}}`}</code>
              </li>
            ))}
          </ul>
        </div>
        {TEMPLATES.map((tpl) => (
          <FormField
            key={tpl.name}
            id={tpl.name}
            label={tpl.label}
            error={fieldError(tpl.name)}
            helper="Leave blank to use the standard wording."
          >
            <Textarea
              {...register(tpl.name)}
              {...inputProps(tpl.name, true)}
              rows={5}
              className="break-words"
            />
          </FormField>
        ))}
      </FormSection>

      <FormSection
        legend="Cancellation policy"
        description="Used to work out the suggested refund when you cancel a booking for a guest. Changes apply to new bookings only."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField
            id="fullRefundDays"
            label="Full refund until (days before check-in)"
            error={fieldError("fullRefundDays")}
          >
            <Input {...register("fullRefundDays")} {...inputProps("fullRefundDays")} inputMode="numeric" />
          </FormField>
          <FormField
            id="partialRefundDays"
            label="Partial refund until (days before check-in)"
            error={fieldError("partialRefundDays")}
          >
            <Input
              {...register("partialRefundDays")}
              {...inputProps("partialRefundDays")}
              inputMode="numeric"
            />
          </FormField>
          <FormField
            id="partialRefundPercent"
            label="Partial refund (%)"
            error={fieldError("partialRefundPercent")}
          >
            <Input
              {...register("partialRefundPercent")}
              {...inputProps("partialRefundPercent")}
              inputMode="numeric"
            />
          </FormField>
        </div>
        <p
          id="policy-preview"
          aria-live="polite"
          className={cn(
            "rounded-lg bg-muted/50 px-3 py-2 text-sm",
            policySentence ? "" : "text-muted-foreground",
          )}
        >
          <span className="font-medium">What guests are told: </span>
          {policySentence ?? "Enter whole numbers above to see a summary."}
        </p>
      </FormSection>

      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save settings"}
        </Button>
        {saved ? (
          <p role="status" className={cn("text-sm", TONE_TEXT.success)}>
            Settings saved.
          </p>
        ) : null}
      </FormActions>
    </form>
  );
}
