"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldPath } from "react-hook-form";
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
import {
  LEASE_STATUS_LABELS,
  leaseFormSchema,
  leaseStatusSchema,
  type LeaseFormInput,
  type LeaseFormValues,
} from "@/lib/validations/lease";
import { CustomFieldsSection, useCustomFields } from "@/components/custom-fields/custom-fields-section";
import type { CustomFieldSetup } from "@/components/custom-fields/load-custom-fields";
import { useHiddenFields } from "@/components/views/use-hidden-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

type Lease = Tables<"leases">;

type LeaseFormProps = {
  action: (input: WithCustomValues<LeaseFormInput>) => Promise<ActionResult<Lease>>;
  properties: Array<{ id: string; name: string }>;
  tenants: Array<{ id: string; full_name: string }>;
  lease?: Lease & { customValues?: CustomValues };
  defaultPropertyId?: string;
  customFields?: CustomFieldSetup;
};

const FIELD_NAMES: ReadonlyArray<FieldPath<LeaseFormInput>> = [
  "property_id",
  "primary_tenant_id",
  "start_date",
  "end_date",
  "monthly_rent",
  "due_day",
  "security_deposit",
  "status",
  "notes",
];

const STATUS_ITEMS = leaseStatusSchema.options.map((value) => ({
  value,
  label: LEASE_STATUS_LABELS[value],
}));

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function LeaseForm({
  action,
  properties,
  tenants,
  lease,
  defaultPropertyId,
  customFields,
}: LeaseFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const propertyItems = properties.map((p) => ({ value: p.id, label: p.name }));
  const tenantItems = tenants.map((t) => ({ value: t.id, label: t.full_name }));

  const initialPropertyId =
    lease?.property_id ??
    (defaultPropertyId && properties.some((p) => p.id === defaultPropertyId)
      ? defaultPropertyId
      : undefined);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LeaseFormInput, unknown, LeaseFormValues>({
    resolver: zodResolver(leaseFormSchema),
    defaultValues: {
      property_id: initialPropertyId,
      primary_tenant_id: lease?.primary_tenant_id,
      start_date: lease?.start_date ?? "",
      end_date: lease?.end_date ?? "",
      monthly_rent: lease ? centsToDollars(lease.monthly_rent_cents) : "",
      due_day: lease?.due_day?.toString() ?? "1",
      security_deposit: lease ? centsToDollars(lease.security_deposit_cents) : "",
      status: lease?.status ?? "upcoming",
      notes: lease?.notes ?? "",
    },
  });

  const custom = useCustomFields(customFields, lease?.customValues, Boolean(lease));
  const show = useHiddenFields(customFields?.layout);

  const fieldError = (name: FieldPath<LeaseFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<LeaseFormInput>) => ({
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
    toast.success(lease ? "Lease updated" : "Lease created");
    router.push(lease ? `/leases/${lease.id}` : "/leases");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={FORM_CLASS}>
      {formError ? <FormErrorBanner message={formError} /> : null}
      <RequiredNote />

      <FormSection legend="Who and where">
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
            No long-term rental properties available. Add or change a property&apos;s type first.
          </p>
        ) : null}
      </FormField>

      <FormField id="primary_tenant_id" label="Tenant" required error={fieldError("primary_tenant_id")}>
        <Controller
          control={control}
          name="primary_tenant_id"
          render={({ field }) => (
            <Select
              items={tenantItems}
              value={field.value ?? null}
              onValueChange={(value) => field.onChange(value ?? undefined)}
            >
              <SelectTrigger
                {...inputProps("primary_tenant_id")}
                className="w-full"
                onBlur={field.onBlur}
              >
                <SelectValue placeholder="Select a tenant" />
              </SelectTrigger>
              <SelectContent>
                {tenantItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {tenants.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No tenants yet.{" "}
            <Link href="/tenants/new" className="font-medium text-foreground underline underline-offset-4">
              Add a tenant
            </Link>
          </p>
        ) : null}
      </FormField>

      </FormSection>

      <FormSection legend="Term">
        <FormField id="start_date" label="Start date" required error={fieldError("start_date")}>
          <Input {...register("start_date")} {...inputProps("start_date")} type="date" />
        </FormField>
        {show("end_date", errors.end_date) ? (
          <FormField id="end_date" label="End date (optional)" error={fieldError("end_date")}>
            <Input {...register("end_date")} {...inputProps("end_date")} type="date" />
          </FormField>
        ) : null}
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
      </FormSection>

      <FormSection legend="Rent and notes">
        <FormField id="monthly_rent" label="Monthly rent (USD)" required error={fieldError("monthly_rent")}>
          <Input
            {...register("monthly_rent")}
            {...inputProps("monthly_rent")}
            inputMode="decimal"
            placeholder="0.00"
          />
        </FormField>
        <FormField
          id="due_day"
          label="Due day"
          required
          helper="Day of the month rent is due, from 1 to 28."
          error={fieldError("due_day")}
        >
          <Input
            {...register("due_day")}
            {...inputProps("due_day")}
            aria-describedby={errors.due_day ? "due_day-hint due_day-error" : "due_day-hint"}
            inputMode="numeric"
            placeholder="1"
          />
        </FormField>
        {show("security_deposit", errors.security_deposit) ? (
          <FormField
            id="security_deposit"
            label="Security deposit (USD, optional)"
            error={fieldError("security_deposit")}
          >
            <Input
              {...register("security_deposit")}
              {...inputProps("security_deposit")}
              inputMode="decimal"
              placeholder="0.00"
            />
          </FormField>
        ) : null}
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
          {isSubmitting ? "Saving..." : lease ? "Save changes" : "Create lease"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(lease ? `/leases/${lease.id}` : "/leases")}
        >
          Cancel
        </Button>
      </FormActions>
    </form>
  );
}
