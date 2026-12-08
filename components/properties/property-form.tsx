"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  propertyFormSchema,
  propertyStatusSchema,
  propertyTypeSchema,
  type PropertyFormInput,
  type PropertyFormValues,
} from "@/lib/validations/property";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

type Property = Tables<"properties">;

type PropertyFormProps = {
  action: (input: PropertyFormInput) => Promise<ActionResult<Property>>;
  property?: Property;
};

const TYPE_ITEMS = propertyTypeSchema.options.map((value) => ({
  value,
  label: PROPERTY_TYPE_LABELS[value],
}));
const STATUS_ITEMS = propertyStatusSchema.options.map((value) => ({
  value,
  label: PROPERTY_STATUS_LABELS[value],
}));

function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {children}
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function PropertyForm({ action, property }: PropertyFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PropertyFormInput, unknown, PropertyFormValues>({
    resolver: zodResolver(propertyFormSchema),
    defaultValues: {
      name: property?.name ?? "",
      address_line1: property?.address_line1 ?? "",
      address_line2: property?.address_line2 ?? "",
      city: property?.city ?? "",
      state: property?.state ?? "",
      postal_code: property?.postal_code ?? "",
      country: property?.country ?? "US",
      property_type: property?.property_type,
      status: property?.status ?? "active",
      purchase_price: property?.purchase_price?.toString() ?? "",
      current_value: property?.current_value?.toString() ?? "",
      notes: property?.notes ?? "",
    },
  });

  const fieldError = (name: FieldPath<PropertyFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<PropertyFormInput>) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const onSubmit = async (values: PropertyFormValues) => {
    setFormError(null);
    const result = await action(values);
    if (!result.ok) {
      let mapped = false;
      if (result.fieldErrors) {
        for (const [key, messages] of Object.entries(result.fieldErrors)) {
          if (key in propertyFormSchema.shape && messages[0]) {
            setError(key as FieldPath<PropertyFormInput>, { type: "server", message: messages[0] });
            mapped = true;
          }
        }
      }
      setFormError(result.error);
      if (!mapped) toast.error(result.error);
      return;
    }
    toast.success(property ? "Property updated" : "Property created");
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-5">
      {formError ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <Field id="name" label="Property name" error={fieldError("name")}>
        <Input {...register("name")} {...inputProps("name")} autoComplete="off" />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="property_type" label="Property type" error={fieldError("property_type")}>
          <Controller
            control={control}
            name="property_type"
            render={({ field }) => (
              <Select
                items={TYPE_ITEMS}
                value={field.value ?? null}
                onValueChange={(value) => field.onChange(value ?? undefined)}
              >
                <SelectTrigger
                  {...inputProps("property_type")}
                  className="w-full"
                  onBlur={field.onBlur}
                >
                  <SelectValue placeholder="Select a type" />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field id="status" label="Status" error={fieldError("status")}>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select
                items={STATUS_ITEMS}
                value={field.value ?? null}
                onValueChange={(value) => field.onChange(value ?? undefined)}
              >
                <SelectTrigger
                  {...inputProps("status")}
                  className="w-full"
                  onBlur={field.onBlur}
                >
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
        </Field>
      </div>

      <Field id="address_line1" label="Address" error={fieldError("address_line1")}>
        <Input {...register("address_line1")} {...inputProps("address_line1")} autoComplete="address-line1" />
      </Field>
      <Field id="address_line2" label="Address line 2 (optional)" error={fieldError("address_line2")}>
        <Input
          {...register("address_line2", { setValueAs: (v: string | null) => v ?? "" })}
          {...inputProps("address_line2")}
          autoComplete="address-line2"
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="city" label="City" error={fieldError("city")}>
          <Input {...register("city")} {...inputProps("city")} autoComplete="address-level2" />
        </Field>
        <Field id="state" label="State" error={fieldError("state")}>
          <Input {...register("state")} {...inputProps("state")} autoComplete="address-level1" />
        </Field>
        <Field id="postal_code" label="Postal code" error={fieldError("postal_code")}>
          <Input {...register("postal_code")} {...inputProps("postal_code")} autoComplete="postal-code" />
        </Field>
        <Field id="country" label="Country" error={fieldError("country")}>
          <Input {...register("country")} {...inputProps("country")} autoComplete="country-name" />
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="purchase_price" label="Purchase price (USD)" error={fieldError("purchase_price")}>
          <Input {...register("purchase_price")} {...inputProps("purchase_price")} inputMode="decimal" placeholder="0" />
        </Field>
        <Field id="current_value" label="Current value (USD)" error={fieldError("current_value")}>
          <Input {...register("current_value")} {...inputProps("current_value")} inputMode="decimal" placeholder="0" />
        </Field>
      </div>

      <Field id="notes" label="Notes (optional)" error={fieldError("notes")}>
        <Textarea
          {...register("notes", { setValueAs: (v: string | null) => v ?? "" })}
          {...inputProps("notes")}
          rows={4}
        />
      </Field>

      <div className="flex gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : property ? "Save changes" : "Create property"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/dashboard")}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
