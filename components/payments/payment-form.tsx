"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormErrorBanner } from "@/components/layout/form-kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PAYMENT_METHOD_LABELS,
  paymentFormSchema,
  paymentMethodSchema,
  type PaymentFormInput,
  type PaymentFormValues,
  type RentPayment,
} from "@/lib/validations/payment";
import type { ActionResult } from "@/lib/validations/result";

type PaymentFormProps = {
  action: (input: PaymentFormInput) => Promise<ActionResult<RentPayment>>;
  /** Present in edit mode. */
  payment?: RentPayment;
  /** "YYYY-MM-01" default for new payments (the lease's current period month). */
  defaultPeriodMonth?: string;
  /** Called after a successful save (edit mode uses this to close the editor). */
  onDone?: () => void;
  onCancel?: () => void;
};

const FIELD_NAMES: ReadonlyArray<FieldPath<PaymentFormInput>> = [
  "amount",
  "paid_on",
  "period_month",
  "method",
  "note",
];

const METHOD_ITEMS = paymentMethodSchema.options.map((value) => ({
  value,
  label: PAYMENT_METHOD_LABELS[value],
}));

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

export function PaymentForm({
  action,
  payment,
  defaultPeriodMonth,
  onDone,
  onCancel,
}: PaymentFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const idPrefix = payment ? `payment-${payment.id}` : "payment-new";

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PaymentFormInput, unknown, PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      amount: payment ? (payment.amount_cents / 100).toFixed(2) : "",
      paid_on: payment?.paid_on ?? "",
      period_month: (payment?.period_month ?? defaultPeriodMonth ?? "").slice(0, 7),
      method: payment?.method,
      note: payment?.note ?? "",
    },
  });

  const fieldError = (name: FieldPath<PaymentFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<PaymentFormInput>) => ({
    id: `${idPrefix}-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${idPrefix}-${name}-error` : undefined,
  });

  const fillToday = () => {
    const now = new Date();
    setValue(
      "paid_on",
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      { shouldDirty: true, shouldValidate: true },
    );
  };

  // handleSubmit validates client-side; the action re-parses RAW dollar input itself,
  // so send getValues() (dollars), not the parsed cents output.
  const onSubmit = async () => {
    setFormError(null);
    const result = await action(getValues());
    if (!result.ok) {
      let mapped = false;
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
    toast.success(payment ? "Payment updated" : "Payment recorded");
    if (!payment) {
      reset({
        amount: "",
        paid_on: "",
        period_month: (defaultPeriodMonth ?? "").slice(0, 7),
        method: undefined,
        note: "",
      });
    }
    router.refresh();
    onDone?.();
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label={payment ? "Edit payment" : "Record payment"}
      className="grid max-w-2xl gap-5"
    >
      {formError ? <FormErrorBanner message={formError} /> : null}

      <div className="grid gap-5">
        <FormField id={`${idPrefix}-amount`} label="Amount (USD)" required error={fieldError("amount")}>
          <Input
            {...register("amount")}
            {...inputProps("amount")}
            inputMode="decimal"
            placeholder="0.00"
          />
        </FormField>
        <FormField id={`${idPrefix}-method`} label="Method" required error={fieldError("method")}>
          <Controller
            control={control}
            name="method"
            render={({ field }) => (
              <Select
                items={METHOD_ITEMS}
                value={field.value ?? null}
                onValueChange={(value) => field.onChange(value ?? undefined)}
              >
                <SelectTrigger {...inputProps("method")} className="w-full" onBlur={field.onBlur}>
                  <SelectValue placeholder="Select a method" />
                </SelectTrigger>
                <SelectContent>
                  {METHOD_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField id={`${idPrefix}-paid_on`} label="Paid on" required error={fieldError("paid_on")}>
          <div className="flex gap-2">
            <Input {...register("paid_on")} {...inputProps("paid_on")} type="date" />
            <Button type="button" variant="outline" onClick={fillToday}>
              Today
            </Button>
          </div>
        </FormField>
        <FormField
          id={`${idPrefix}-period_month`}
          label="For month"
          required
          error={fieldError("period_month")}
        >
          <Input {...register("period_month")} {...inputProps("period_month")} type="month" />
        </FormField>
        <FormField id={`${idPrefix}-note`} label="Note (optional)" error={fieldError("note")}>
          <Textarea
            {...register("note", { setValueAs: (v: string | null) => v ?? "" })}
            {...inputProps("note")}
            rows={2}
          />
        </FormField>
      </div>

      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : payment ? "Save changes" : "Record payment"}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </FormActions>
    </form>
  );
}
