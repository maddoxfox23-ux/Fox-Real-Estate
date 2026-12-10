"use client";

import { useEffect, useRef, useState } from "react";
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
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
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
  PORTFOLIO_WIDE,
  PORTFOLIO_WIDE_LABEL,
  RECEIPT_ACCEPT,
  checkReceiptFile,
  expenseFormSchema,
  type CategoryFormInput,
  type Expense,
  type ExpenseCategoryItem,
  type ExpenseFormInput,
  type ExpenseFormValues,
} from "@/lib/validations/expense";
import { CustomFieldsSection, useCustomFields } from "@/components/custom-fields/custom-fields-section";
import type { CustomFieldSetup } from "@/components/custom-fields/load-custom-fields";
import { useHiddenFields } from "@/components/views/use-hidden-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  action: (input: WithCustomValues<ExpenseFormInput>) => Promise<ActionResult<Expense>>;
  createCategoryAction: (input: CategoryFormInput) => Promise<ActionResult<ExpenseCategoryItem>>;
  /** Create mode only: uploads the chosen receipt after the expense is saved. */
  uploadAction?: (expenseId: string, formData: FormData) => Promise<ActionResult<Expense>>;
  /** Present in edit mode. */
  expense?: Expense & { customValues?: CustomValues };
  properties: Array<{ id: string; name: string }>;
  /** Non-archived categories (plus the expense's current one in edit mode, even if archived). */
  categories: ExpenseCategoryItem[];
  defaultPropertyId?: string;
  customFields?: CustomFieldSetup;
};

const FIELD_NAMES: ReadonlyArray<FieldPath<ExpenseFormInput>> = [
  "property_id",
  "category_id",
  "amount",
  "expense_date",
  "vendor",
  "notes",
];

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function ExpenseForm({
  action,
  createCategoryAction,
  uploadAction,
  expense,
  properties,
  categories: initialCategories,
  defaultPropertyId,
  customFields,
}: Props) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>(initialCategories);
  const [newCategory, setNewCategory] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const idPrefix = expense ? `expense-${expense.id}` : "expense-new";

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormInput, unknown, ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: {
      property_id: expense
        ? (expense.property_id ?? PORTFOLIO_WIDE)
        : (defaultPropertyId ?? PORTFOLIO_WIDE),
      category_id: expense?.category_id ?? "",
      amount: expense ? (expense.amount_cents / 100).toFixed(2) : "",
      expense_date: expense?.expense_date ?? "",
      vendor: expense?.vendor ?? "",
      notes: expense?.notes ?? "",
    },
  });

  // Default the date to today on the client only (never during server render).
  useEffect(() => {
    if (!expense && getValues("expense_date") === "") {
      setValue("expense_date", todayLocal());
    }
  }, [expense, getValues, setValue]);

  const propertyItems = [
    { value: PORTFOLIO_WIDE, label: PORTFOLIO_WIDE_LABEL },
    ...properties.map((p) => ({ value: p.id, label: p.name })),
  ];
  const categoryItems = categories.map((c) => ({
    value: c.id,
    label: c.archived ? `${c.name} (archived)` : c.name,
  }));

  const custom = useCustomFields(customFields, expense?.customValues, Boolean(expense));
  const show = useHiddenFields(customFields?.layout);

  const fieldError = (name: FieldPath<ExpenseFormInput>): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === "string" ? message : undefined;
  };

  const inputProps = (name: FieldPath<ExpenseFormInput>) => ({
    id: `${idPrefix}-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${idPrefix}-${name}-error` : undefined,
  });

  const addCategory = async () => {
    setCategoryError(null);
    setAddingCategory(true);
    try {
      const result = await createCategoryAction({ name: newCategory });
      if (!result.ok) {
        setCategoryError(result.fieldErrors?.name?.[0] ?? result.error);
        return;
      }
      const created = result.data;
      setCategories((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created],
      );
      setValue("category_id", created.id, { shouldValidate: true });
      setNewCategory("");
      toast.success(`Category "${created.name}" added`);
    } finally {
      setAddingCategory(false);
    }
  };

  const onFileChange = () => {
    const file = fileRef.current?.files?.[0];
    setReceiptError(file ? checkReceiptFile(file) : null);
  };

  // handleSubmit validates client-side; the action re-parses RAW dollar input itself,
  // so send getValues() (dollars), not the parsed cents output.
  const onSubmit = async () => {
    setFormError(null);
    const file = fileRef.current?.files?.[0];
    if (file) {
      const problem = checkReceiptFile(file);
      if (problem) {
        setReceiptError(problem);
        return;
      }
    }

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

    const saved = result.data;
    if (file && uploadAction) {
      const fd = new FormData();
      fd.append("file", file);
      const upload = await uploadAction(saved.id, fd);
      if (!upload.ok) {
        toast.error(`Expense saved, but the receipt was not uploaded: ${upload.error}`);
        router.push(`/expenses/${saved.id}/edit`);
        router.refresh();
        return;
      }
    }

    toast.success(expense ? "Expense updated" : "Expense added");
    router.push("/expenses");
    router.refresh();
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label={expense ? "Edit expense" : "Add expense"}
      className={FORM_CLASS}
    >
      {formError ? <FormErrorBanner message={formError} /> : null}
      <RequiredNote />

      <FormSection legend="Expense details">
        <FormField
          id={`${idPrefix}-property_id`}
          label="Property"
          required
          helper="Choose Portfolio-wide for costs that are not tied to one property."
          error={fieldError("property_id")}
        >
          <Controller
            control={control}
            name="property_id"
            render={({ field }) => (
              <Select
                items={propertyItems}
                value={field.value ?? null}
                onValueChange={(value) => field.onChange(value ?? undefined)}
              >
                <SelectTrigger
                  {...inputProps("property_id")}
                  aria-describedby={
                    errors.property_id
                      ? `${idPrefix}-property_id-hint ${idPrefix}-property_id-error`
                      : `${idPrefix}-property_id-hint`
                  }
                  className="w-full"
                  onBlur={field.onBlur}
                >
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
        </FormField>

        <FormField
          id={`${idPrefix}-category_id`}
          label="Category"
          required
          error={fieldError("category_id")}
        >
          <Controller
            control={control}
            name="category_id"
            render={({ field }) => (
              <Select
                items={categoryItems}
                value={field.value || null}
                onValueChange={(value) => field.onChange(value ?? "")}
              >
                <SelectTrigger
                  {...inputProps("category_id")}
                  className="w-full"
                  onBlur={field.onBlur}
                >
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-new-category`}>Add new category (optional)</Label>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              id={`${idPrefix}-new-category`}
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              maxLength={80}
              placeholder="e.g. Landscaping"
              aria-invalid={categoryError ? true : undefined}
              aria-describedby={categoryError ? `${idPrefix}-new-category-error` : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (newCategory.trim() && !addingCategory) void addCategory();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void addCategory()}
              disabled={addingCategory || newCategory.trim() === ""}
            >
              {addingCategory ? "Adding..." : "Add category"}
            </Button>
          </div>
          {categoryError ? (
            <p
              id={`${idPrefix}-new-category-error`}
              role="alert"
              className={cn("text-sm", TONE_TEXT.danger)}
            >
              {categoryError}
            </p>
          ) : null}
        </div>

        <FormField id={`${idPrefix}-amount`} label="Amount (USD)" required error={fieldError("amount")}>
          <Input
            {...register("amount")}
            {...inputProps("amount")}
            inputMode="decimal"
            placeholder="0.00"
          />
        </FormField>
        <FormField
          id={`${idPrefix}-expense_date`}
          label="Expense date"
          required
          error={fieldError("expense_date")}
        >
          <Input {...register("expense_date")} {...inputProps("expense_date")} type="date" />
        </FormField>
        {show("vendor", errors.vendor) ? (
          <FormField
            id={`${idPrefix}-vendor`}
            label="Vendor (optional)"
            error={fieldError("vendor")}
          >
            <Input
              {...register("vendor", { setValueAs: (v: string | null) => v ?? "" })}
              {...inputProps("vendor")}
            />
          </FormField>
        ) : null}
        {show("notes", errors.notes) ? (
          <FormField id={`${idPrefix}-notes`} label="Notes (optional)" error={fieldError("notes")}>
            <Textarea
              {...register("notes", { setValueAs: (v: string | null) => v ?? "" })}
              {...inputProps("notes")}
              rows={3}
            />
          </FormField>
        ) : null}
      </FormSection>

      <CustomFieldsSection fields={custom} />

      {!expense && uploadAction ? (
        <FormSection legend="Receipt">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-receipt`}>Receipt (optional)</Label>
          <Input
            id={`${idPrefix}-receipt`}
            ref={fileRef}
            type="file"
            accept={RECEIPT_ACCEPT}
            onChange={onFileChange}
            aria-invalid={receiptError ? true : undefined}
            aria-describedby={`${idPrefix}-receipt-hint${receiptError ? ` ${idPrefix}-receipt-error` : ""}`}
          />
          <p id={`${idPrefix}-receipt-hint`} className="text-sm text-muted-foreground">
            PDF, JPG, PNG or WEBP, up to 5 MB.
          </p>
          {receiptError ? (
            <p
              id={`${idPrefix}-receipt-error`}
              role="alert"
              className={cn("text-sm", TONE_TEXT.danger)}
            >
              {receiptError}
            </p>
          ) : null}
        </div>
        </FormSection>
      ) : null}

      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : expense ? "Save changes" : "Add expense"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/expenses")}>
          Cancel
        </Button>
      </FormActions>
    </form>
  );
}
