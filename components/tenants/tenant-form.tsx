"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { FORM_CLASS, FormActions, FormErrorBanner, FormSection, RequiredNote } from "@/components/layout/form-kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  tenantFormSchema,
  type TenantFormInput,
  type TenantFormValues,
} from "@/lib/validations/tenant";
import { CustomFieldsSection, useCustomFields } from "@/components/custom-fields/custom-fields-section";
import type { CustomFieldSetup } from "@/components/custom-fields/load-custom-fields";
import { useHiddenFields } from "@/components/views/use-hidden-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

type Tenant = Tables<"tenants">;

type TenantFormProps = {
  action: (input: WithCustomValues<TenantFormInput>) => Promise<ActionResult<Tenant>>;
  tenant?: Tenant & { customValues?: CustomValues };
  customFields?: CustomFieldSetup;
};

const FIELD_NAMES: ReadonlyArray<FieldPath<TenantFormInput>> = [
  "full_name",
  "email",
  "phone",
  "notes",
];

export function TenantForm({ action, tenant, customFields }: TenantFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TenantFormInput, unknown, TenantFormValues>({
    resolver: zodResolver(tenantFormSchema),
    defaultValues: {
      full_name: tenant?.full_name ?? "",
      email: tenant?.email ?? "",
      phone: tenant?.phone ?? "",
      notes: tenant?.notes ?? "",
    },
  });

  const custom = useCustomFields(customFields, tenant?.customValues, Boolean(tenant));
  const show = useHiddenFields(customFields?.layout);

  const fieldError = (name: FieldPath<TenantFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<TenantFormInput>) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const onSubmit = async (values: TenantFormValues) => {
    setFormError(null);
    if (!custom.validate()) return;
    const result = await action({ ...values, ...custom.payload() });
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
    toast.success(tenant ? "Tenant updated" : "Tenant created");
    router.push("/tenants");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={FORM_CLASS}>
      {formError ? <FormErrorBanner message={formError} /> : null}
      <RequiredNote />

      <FormSection legend="Tenant details">
        <FormField id="full_name" label="Full name" required error={fieldError("full_name")}>
          <Input {...register("full_name")} {...inputProps("full_name")} autoComplete="off" />
        </FormField>
        {show("email", errors.email) ? (
          <FormField id="email" label="Email (optional)" error={fieldError("email")}>
            <Input {...register("email")} {...inputProps("email")} type="email" autoComplete="off" />
          </FormField>
        ) : null}
        {show("phone", errors.phone) ? (
          <FormField id="phone" label="Phone (optional)" error={fieldError("phone")}>
            <Input {...register("phone")} {...inputProps("phone")} type="tel" autoComplete="off" />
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
          {isSubmitting ? "Saving..." : tenant ? "Save changes" : "Create tenant"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/tenants")}>
          Cancel
        </Button>
      </FormActions>
    </form>
  );
}
