"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import {
  FORM_CLASS,
  FormActions,
  FormErrorBanner,
  FormSection,
  RequiredNote,
} from "@/components/layout/form-kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCents } from "@/lib/format";
import {
  bookingFormSchema,
  bookingStatusSchema,
  nightsBetween,
  type Booking,
  type BookingFormInput,
  type BookingFormValues,
} from "@/lib/validations/booking";
import { dollarsToCents } from "@/lib/validations/money";
import { CustomFieldsSection, useCustomFields } from "@/components/custom-fields/custom-fields-section";
import type { CustomFieldSetup } from "@/components/custom-fields/load-custom-fields";
import { useHiddenFields } from "@/components/views/use-hidden-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";

type BookingFormProps = {
  action: (input: WithCustomValues<BookingFormInput>) => Promise<ActionResult<Booking>>;
  properties: Array<{ id: string; name: string }>;
  booking?: Booking & { customValues?: CustomValues };
  defaultPropertyId?: string;
  defaultCheckIn?: string;
  customFields?: CustomFieldSetup;
};

const FIELD_NAMES: ReadonlyArray<FieldPath<BookingFormInput>> = [
  "property_id",
  "guest_name",
  "guest_email",
  "guest_phone",
  "check_in",
  "check_out",
  "nightly_rate",
  "total",
  "guest_count",
  "status",
  "notes",
];

// Staff can only set confirmed or cancelled; online-booking states are managed by checkout.
const STATUS_ITEMS = bookingStatusSchema.options
  .filter((value) => value === "confirmed" || value === "cancelled")
  .map((value) => ({
    value,
    label: value === "confirmed" ? "Confirmed" : "Cancelled",
  }));

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

function asText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function BookingForm({
  action,
  properties,
  booking,
  defaultPropertyId,
  defaultCheckIn,
  customFields,
}: BookingFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const isOnlineState =
    booking !== undefined && booking.status !== "confirmed" && booking.status !== "cancelled";

  const propertyItems =properties.map((p) => ({ value: p.id, label: p.name }));

  const initialPropertyId =
    booking?.property_id ??
    (defaultPropertyId && properties.some((p) => p.id === defaultPropertyId)
      ? defaultPropertyId
      : undefined);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<BookingFormInput, unknown, BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: {
      property_id: initialPropertyId,
      guest_name: booking?.guest_name ?? "",
      guest_email: booking?.guest_email ?? "",
      guest_phone: booking?.guest_phone ?? "",
      check_in: booking?.check_in ?? defaultCheckIn ?? "",
      check_out: booking?.check_out ?? "",
      nightly_rate: booking ? centsToDollars(booking.nightly_rate_cents) : "",
      total: booking ? centsToDollars(booking.total_cents) : "",
      guest_count: booking?.guest_count?.toString() ?? "1",
      status: booking?.status === "cancelled" ? "cancelled" : "confirmed",
      notes: booking?.notes ?? "",
    },
  });

  const [watchCheckIn, watchCheckOut, watchRate, watchTotal] = useWatch({
    control,
    name: ["check_in", "check_out", "nightly_rate", "total"],
  });

  // Display-only preview. Never sent to the server.
  const previewText = (() => {
    const nights = nightsBetween(asText(watchCheckIn), asText(watchCheckOut));
    if (nights === null) return null;
    const rateText = asText(watchRate);
    if (rateText.trim() === "") return null;
    const rate = dollarsToCents(rateText);
    if (!rate.ok || rate.cents <= 0) return null;
    const computed = nights * rate.cents;
    const label = `${nights} night${nights === 1 ? "" : "s"} × ${formatCents(rate.cents)} = ${formatCents(computed)}`;
    const totalText = asText(watchTotal);
    if (totalText.trim() !== "") {
      const total = dollarsToCents(totalText);
      if (total.ok) return `${label}. Total entered: ${formatCents(total.cents)}`;
    }
    return label;
  })();

  const custom = useCustomFields(customFields, booking?.customValues, Boolean(booking));
  const show = useHiddenFields(customFields?.layout);

  const fieldError = (name: FieldPath<BookingFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<BookingFormInput>) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  // handleSubmit validates client-side; the action re-parses RAW dollar input itself,
  // so send getValues() (dollars), not the parsed cents output.
  const onSubmit = async () => {
    setFormError(null);
    if (!custom.validate()) return;
    const result = await action({ ...getValues(), ...custom.payload() });
    if (!result.ok) {
      let mapped = custom.applyServerErrors(result.fieldErrors);
      if (result.fieldErrors) {
        for (const [key, messages] of Object.entries(result.fieldErrors)) {
          const name = FIELD_NAMES.find((n) => n === key);
          if (name && messages[0]) {
            setError(name, { type: "server", message: messages[0] });
            mapped = true;
          }
        }
      }
      setFormError(result.error);
      if (!mapped) toast.error(result.error);
      return;
    }
    toast.success(booking ? "Booking updated" : "Booking created");
    router.push(booking ? `/bookings/${booking.id}` : "/bookings");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={FORM_CLASS}>
      {formError ? <FormErrorBanner message={formError} /> : null}
      <RequiredNote />

      <FormSection legend="Guest and property">
      <FormField id="property_id" label="Property" required error={fieldError("property_id")}>
        <Controller
          control={control}
          name="property_id"
          render={({ field }) => (
            <Select
              items={propertyItems}
              value={field.value ?? null}
              onValueChange={(value) => field.onChange(value ?? undefined)}
            >
              <SelectTrigger {...inputProps("property_id")} className="w-full" onBlur={field.onBlur}>
                <SelectValue placeholder="Select a property" />
              </SelectTrigger>
              <SelectContent>
                {propertyItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {properties.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No short-term rental properties available.{" "}
            <Link
              href="/properties/new"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Add a property
            </Link>
          </p>
        ) : null}
      </FormField>

      <FormField id="guest_name" label="Guest name" required error={fieldError("guest_name")}>
        <Input {...register("guest_name")} {...inputProps("guest_name")} autoComplete="off" />
      </FormField>
      {show("guest_email", errors.guest_email) ? (
        <FormField id="guest_email" label="Guest email (optional)" error={fieldError("guest_email")}>
          <Input {...register("guest_email")} {...inputProps("guest_email")} type="email" />
        </FormField>
      ) : null}
      {show("guest_phone", errors.guest_phone) ? (
        <FormField id="guest_phone" label="Guest phone (optional)" error={fieldError("guest_phone")}>
          <Input {...register("guest_phone")} {...inputProps("guest_phone")} type="tel" />
        </FormField>
      ) : null}
      </FormSection>

      <FormSection legend="Stay">
        <FormField id="check_in" label="Check-in" required error={fieldError("check_in")}>
          <Input {...register("check_in")} {...inputProps("check_in")} type="date" />
        </FormField>
        <FormField
          id="check_out"
          label="Check-out"
          required
          helper="The check-out day can be the next guest's check-in day."
          error={fieldError("check_out")}
        >
          <Input
            {...register("check_out")}
            {...inputProps("check_out")}
            aria-describedby={errors.check_out ? "check_out-hint check_out-error" : "check_out-hint"}
            type="date"
          />
        </FormField>
        {show("guest_count", errors.guest_count) ? (
          <FormField id="guest_count" label="Guests (1-50)" error={fieldError("guest_count")}>
            <Input
              {...register("guest_count")}
              {...inputProps("guest_count")}
              inputMode="numeric"
              placeholder="1"
            />
          </FormField>
        ) : null}
      </FormSection>

      <FormSection legend="Pricing">
        <FormField id="nightly_rate" label="Nightly rate (USD)" required error={fieldError("nightly_rate")}>
          <Input
            {...register("nightly_rate")}
            {...inputProps("nightly_rate")}
            inputMode="decimal"
            placeholder="0.00"
          />
        </FormField>
        <FormField id="total" label="Total (USD, optional)" error={fieldError("total")}>
          <Input
            {...register("total")}
            {...inputProps("total")}
            inputMode="decimal"
            placeholder="0.00"
            aria-describedby={errors.total ? "total-error" : "total-hint"}
          />
          <p id="total-hint" className="text-sm text-muted-foreground">
            Leave blank to use nights × nightly rate
          </p>
          {booking ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => setValue("total", "", { shouldDirty: true, shouldValidate: true })}
            >
              Use nights × rate
            </Button>
          ) : null}
        </FormField>
        <p aria-live="polite" className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          {previewText ? `Preview: ${previewText}` : "Enter dates and a nightly rate to preview the total."}
        </p>
      </FormSection>

      <FormSection legend="Status and notes">
      {isOnlineState ? (
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Status</p>
          <p className="text-sm">
            {booking?.status === "pending_payment" ? "Pending payment" : "Expired"}
          </p>
          <p className="text-sm text-muted-foreground">
            Online booking awaiting payment. Its status changes automatically when the guest pays or the hold runs out.
          </p>
        </div>
      ) : (
      <FormField id="status" label="Status" error={fieldError("status")}>
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <Select
              items={STATUS_ITEMS}
              value={field.value ?? null}
              onValueChange={(value) => field.onChange(value ?? undefined)}
            >
              <SelectTrigger {...inputProps("status")} className="w-full" onBlur={field.onBlur}>
                <SelectValue placeholder="Select a status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      )}

      {show("notes", errors.notes) ? (
        <FormField id="notes" label="Notes (optional)" error={fieldError("notes")}>
          <Textarea
            {...register("notes", { setValueAs: (v: string | null) => v ?? "" })}
            {...inputProps("notes")}
            rows={4}
          />
        </FormField>
      ) : null}
      </FormSection>

      <CustomFieldsSection fields={custom} />

      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : booking ? "Save changes" : "Create booking"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(booking ? `/bookings/${booking.id}` : "/bookings")}
        >
          Cancel
        </Button>
      </FormActions>
    </form>
  );
}
