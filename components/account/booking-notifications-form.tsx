"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormErrorBanner } from "@/components/layout/form-kit";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import type { AccountBookingSettings } from "@/lib/validations/booking-settings";
import type { ActionResult } from "@/lib/validations/result";

type FormValues = {
  notifyOwnerOnBooking: boolean;
  ownerNotificationEmail: string;
  guestDataRetentionMonths: string;
};

type Props = {
  settings: AccountBookingSettings;
  action: (input: AccountBookingSettings) => Promise<ActionResult<unknown>>;
};

export function BookingNotificationsForm({ settings, action }: Props) {
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      notifyOwnerOnBooking: settings.notifyOwnerOnBooking,
      ownerNotificationEmail: settings.ownerNotificationEmail ?? "",
      guestDataRetentionMonths: String(settings.guestDataRetentionMonths),
    },
  });

  const onSubmit = async (v: FormValues) => {
    setFormError(null);
    setSaved(false);
    const email = v.ownerNotificationEmail.trim();
    const months = v.guestDataRetentionMonths.trim() === "" ? NaN : Number(v.guestDataRetentionMonths);
    let invalid = false;
    if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("ownerNotificationEmail", { type: "validate", message: "Enter a valid email address" });
      invalid = true;
    }
    if (!Number.isInteger(months) || months < 1 || months > 120) {
      setError("guestDataRetentionMonths", {
        type: "validate",
        message: "Enter a whole number of months from 1 to 120",
      });
      invalid = true;
    }
    if (invalid) {
      setFormError("Please fix the highlighted fields");
      return;
    }

    const result = await action({
      notifyOwnerOnBooking: v.notifyOwnerOnBooking,
      ownerNotificationEmail: email === "" ? null : email,
      guestDataRetentionMonths: months,
    });
    if (!result.ok) {
      const emailError = result.fieldErrors?.ownerNotificationEmail?.[0];
      const monthsError = result.fieldErrors?.guestDataRetentionMonths?.[0];
      if (emailError) setError("ownerNotificationEmail", { type: "server", message: emailError });
      if (monthsError) setError("guestDataRetentionMonths", { type: "server", message: monthsError });
      setFormError(result.error);
      return;
    }
    setSaved(true);
    toast.success("Settings saved");
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid max-w-2xl gap-5">
      {formError ? <FormErrorBanner message={formError} /> : null}

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="notifyOwnerOnBooking"
          className="size-4 shrink-0 rounded border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          {...register("notifyOwnerOnBooking")}
        />
        <Label htmlFor="notifyOwnerOnBooking">Email me on every new booking</Label>
      </div>

      <FormField
        id="ownerNotificationEmail"
        label="Notification email (optional)"
        error={errors.ownerNotificationEmail?.message}
        helper="Leave blank to use your account email."
      >
        <Input
          id="ownerNotificationEmail"
          type="email"
          autoComplete="off"
          aria-invalid={errors.ownerNotificationEmail ? true : undefined}
          aria-describedby={
            [errors.ownerNotificationEmail ? "ownerNotificationEmail-error" : null, "ownerNotificationEmail-hint"]
              .filter(Boolean)
              .join(" ")
          }
          {...register("ownerNotificationEmail")}
        />
      </FormField>

      <FormField
        id="guestDataRetentionMonths"
        label="Keep guest details for (months after check-out)"
        error={errors.guestDataRetentionMonths?.message}
        helper="After this many months after check-out, guest names, emails and phone numbers are erased. Amounts and dates are kept for your reports."
      >
        <Input
          id="guestDataRetentionMonths"
          inputMode="numeric"
          aria-invalid={errors.guestDataRetentionMonths ? true : undefined}
          aria-describedby={
            [errors.guestDataRetentionMonths ? "guestDataRetentionMonths-error" : null, "guestDataRetentionMonths-hint"]
              .filter(Boolean)
              .join(" ")
          }
          {...register("guestDataRetentionMonths")}
        />
      </FormField>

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
