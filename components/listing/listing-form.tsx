"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, type FieldPath } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { FORM_CLASS, FormActions, FormErrorBanner, FormSection, RequiredNote } from "@/components/layout/form-kit";
import type { ActionResult } from "@/lib/validations/result";

export type ListingDetails = {
  slug: string;
  title: string;
  description: string;
  nightlyRate: number;
  cleaningFee: number;
  maxGuests: number;
  checkInTime: string;
  checkOutTime: string;
  taxPercent: number;
};

type FormValues = {
  slug: string;
  title: string;
  description: string;
  nightlyRate: string;
  cleaningFee: string;
  taxPercent: string;
  maxGuests: string;
  checkInTime: string;
  checkOutTime: string;
};

const KEYS: (keyof FormValues)[] = [
  "slug",
  "title",
  "description",
  "nightlyRate",
  "cleaningFee",
  "taxPercent",
  "maxGuests",
  "checkInTime",
  "checkOutTime",
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

const time = (value: string) => value.slice(0, 5);

export function ListingForm({
  propertyName,
  details,
  save,
}: {
  propertyName: string;
  details: ListingDetails;
  save: (input: ListingDetails) => Promise<ActionResult<{ slug: string }>>;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      slug: details.slug,
      title: details.title,
      description: details.description,
      nightlyRate: details.nightlyRate ? String(details.nightlyRate) : "",
      cleaningFee: String(details.cleaningFee ?? 0),
      taxPercent: String(details.taxPercent ?? 0),
      maxGuests: details.maxGuests ? String(details.maxGuests) : "",
      checkInTime: time(details.checkInTime || "15:00"),
      checkOutTime: time(details.checkOutTime || "11:00"),
    },
  });

  const fieldError = (name: FieldPath<FormValues>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };
  const inputProps = (name: FieldPath<FormValues>) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const onSubmit = async (v: FormValues) => {
    setFormError(null);
    const problems: Partial<Record<keyof FormValues, string>> = {};
    const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
    const nightlyRate = num(v.nightlyRate);
    const cleaningFee = v.cleaningFee.trim() === "" ? 0 : Number(v.cleaningFee);
    const taxPercent = v.taxPercent.trim() === "" ? 0 : Number(v.taxPercent);
    const maxGuests = num(v.maxGuests);

    if (!v.title.trim()) problems.title = "Enter a title";
    if (!v.slug.trim()) problems.slug = "Enter a web address ending";
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v.slug.trim())) {
      problems.slug = "Use lowercase letters, numbers and single dashes only";
    }
    if (!v.description.trim()) problems.description = "Enter a description";
    if (!Number.isFinite(nightlyRate) || nightlyRate <= 0) problems.nightlyRate = "Enter a nightly rate above $0";
    if (!Number.isFinite(cleaningFee) || cleaningFee < 0) problems.cleaningFee = "Enter $0 or more";
    if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) problems.taxPercent = "Enter a number from 0 to 100";
    if (!Number.isInteger(maxGuests) || maxGuests < 1) problems.maxGuests = "Enter a whole number, 1 or more";
    if (!v.checkInTime) problems.checkInTime = "Choose a check-in time";
    if (!v.checkOutTime) problems.checkOutTime = "Choose a check-out time";

    const keys = Object.keys(problems) as (keyof FormValues)[];
    if (keys.length > 0) {
      for (const key of keys) setError(key, { type: "validate", message: problems[key] });
      setFormError("Please fix the highlighted fields");
      return;
    }

    const result = await save({
      slug: v.slug.trim(),
      title: v.title.trim(),
      description: v.description.trim(),
      nightlyRate,
      cleaningFee,
      maxGuests,
      checkInTime: v.checkInTime,
      checkOutTime: v.checkOutTime,
      taxPercent,
    });
    if (!result.ok) {
      let mapped = false;
      if (result.fieldErrors) {
        for (const [key, messages] of Object.entries(result.fieldErrors)) {
          if ((KEYS as string[]).includes(key) && messages[0]) {
            setError(key as keyof FormValues, { type: "server", message: messages[0] });
            mapped = true;
          }
        }
      }
      setFormError(result.error);
      if (!mapped) toast.error(result.error);
      return;
    }
    toast.success("Listing saved");
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={FORM_CLASS}>
      {formError ? <FormErrorBanner message={formError} /> : null}
      <RequiredNote />

      <FormSection legend="Public details" description="This is what guests see on the public page.">
        <FormField id="title" label="Title" required error={fieldError("title")}>
          <Input {...register("title")} {...inputProps("title")} autoComplete="off" maxLength={120} />
        </FormField>
        <FormField
          id="slug"
          label="Web address ending"
          required
          error={fieldError("slug")}
          helper="Used in the link, for example /stays/sunny-cottage. Changing it breaks old links."
        >
          <div className="flex flex-wrap gap-2">
            <Input
              {...register("slug")}
              {...inputProps("slug")}
              aria-describedby={[errors.slug ? "slug-error" : null, "slug-hint"].filter(Boolean).join(" ")}
              autoComplete="off"
              className="min-w-0 flex-1 basis-48"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setValue("slug", slugify(propertyName), { shouldDirty: true, shouldValidate: true })}
            >
              Suggest from name
            </Button>
          </div>
        </FormField>
        <FormField id="description" label="Description" required error={fieldError("description")}>
          <Textarea {...register("description")} {...inputProps("description")} rows={6} />
        </FormField>
      </FormSection>

      <FormSection legend="Pricing">
        <FormField id="nightlyRate" label="Nightly rate (USD)" required error={fieldError("nightlyRate")}>
          <Input {...register("nightlyRate")} {...inputProps("nightlyRate")} inputMode="decimal" placeholder="0" />
        </FormField>
        <FormField id="cleaningFee" label="Cleaning fee (USD, charged once per stay)" error={fieldError("cleaningFee")}>
          <Input {...register("cleaningFee")} {...inputProps("cleaningFee")} inputMode="decimal" placeholder="0" />
        </FormField>
        <FormField
          id="taxPercent"
          label="Tax (%)"
          error={fieldError("taxPercent")}
          helper="A flat percentage added to the total. You are responsible for local tax rules."
        >
          <Input
            {...register("taxPercent")}
            {...inputProps("taxPercent")}
            aria-describedby={[errors.taxPercent ? "taxPercent-error" : null, "taxPercent-hint"].filter(Boolean).join(" ")}
            inputMode="decimal"
            placeholder="0"
          />
        </FormField>
      </FormSection>

      <FormSection legend="Guests and times">
        <FormField id="maxGuests" label="Maximum guests" required error={fieldError("maxGuests")}>
          <Input {...register("maxGuests")} {...inputProps("maxGuests")} inputMode="numeric" placeholder="2" />
        </FormField>
        <FormField id="checkInTime" label="Check-in time" required error={fieldError("checkInTime")}>
          <Input type="time" {...register("checkInTime")} {...inputProps("checkInTime")} />
        </FormField>
        <FormField id="checkOutTime" label="Check-out time" required error={fieldError("checkOutTime")}>
          <Input type="time" {...register("checkOutTime")} {...inputProps("checkOutTime")} />
        </FormField>
      </FormSection>

      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save listing"}
        </Button>
      </FormActions>
    </form>
  );
}
