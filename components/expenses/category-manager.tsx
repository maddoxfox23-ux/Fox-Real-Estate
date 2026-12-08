"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormErrorBanner } from "@/components/layout/form-kit";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  categoryFormSchema,
  type CategoryFormInput,
  type ExpenseCategoryItem,
} from "@/lib/validations/expense";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  categories: ExpenseCategoryItem[];
  isOwner: boolean;
  createAction: (input: CategoryFormInput) => Promise<ActionResult<ExpenseCategoryItem>>;
  archiveAction: (id: string, archived: boolean) => Promise<ActionResult<ExpenseCategoryItem>>;
  deleteAction: (id: string) => Promise<ActionResult<ExpenseCategoryItem>>;
};

function AddCategoryForm({ createAction }: Pick<Props, "createAction">) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    getValues,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormInput>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { name: "" },
  });

  const onSubmit = async () => {
    setFormError(null);
    const result = await createAction(getValues());
    if (!result.ok) {
      const message = result.fieldErrors?.name?.[0];
      if (message) setError("name", { type: "server", message });
      setFormError(result.error);
      if (!message) toast.error(result.error);
      return;
    }
    toast.success("Category added");
    reset({ name: "" });
    router.refresh();
  };

  const nameError = typeof errors.name?.message === "string" ? errors.name.message : undefined;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Add category"
      className="grid max-w-2xl gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      {formError ? <FormErrorBanner message={formError} /> : null}
      <FormField id="category-name" label="Category name" required error={nameError}>
        <Input
          {...register("name")}
          id="category-name"
          maxLength={80}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "category-name-error" : undefined}
        />
      </FormField>
      <FormActions>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Adding..." : "Add category"}
        </Button>
      </FormActions>
    </form>
  );
}

function ArchiveToggle({
  category,
  archiveAction,
}: {
  category: ExpenseCategoryItem;
  archiveAction: Props["archiveAction"];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    startTransition(async () => {
      const result = await archiveAction(category.id, !category.archived);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(category.archived ? "Category restored" : "Category archived");
      router.refresh();
    });
  };
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={toggle}
      disabled={pending}
      aria-label={`${category.archived ? "Unarchive" : "Archive"} category ${category.name}`}
    >
      {category.archived ? "Unarchive" : "Archive"}
    </Button>
  );
}

function DeleteCategoryButton({
  category,
  deleteAction,
}: {
  category: ExpenseCategoryItem;
  deleteAction: Props["deleteAction"];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteAction(category.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Category deleted");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="destructive" size="sm" aria-label={`Delete category ${category.name}`} />
        }
      >
        Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this category?</DialogTitle>
          <DialogDescription>
            The category {category.name} will be removed. Categories used by expenses can&apos;t be
            deleted; archive them instead.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "Deleting..." : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CategoryManager({
  categories,
  isOwner,
  createAction,
  archiveAction,
  deleteAction,
}: Props) {
  const standard = categories.filter((c) => c.isDefault);
  const custom = categories.filter((c) => !c.isDefault);

  return (
    <div className="grid max-w-2xl gap-8">
      <section aria-label="Standard categories" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Standard categories</h2>
        <ul className="grid overflow-hidden rounded-xl border bg-card shadow-sm">
          {standard.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-sm first:border-t-0 even:bg-muted/30"
            >
              <span>{c.name}</span>
              <Badge variant="secondary">Standard</Badge>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Custom categories" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Your categories</h2>
        {custom.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">
            You haven&apos;t added any custom categories yet. Use the form below to add one.
          </p>
        ) : (
          <ul className="grid overflow-hidden rounded-xl border bg-card shadow-sm">
            {custom.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-sm first:border-t-0 even:bg-muted/30"
              >
                <span className="flex items-center gap-2">
                  {c.name}
                  {c.archived ? <Badge variant="outline">Archived</Badge> : null}
                </span>
                {isOwner ? (
                  <span className="flex gap-2">
                    <ArchiveToggle category={c} archiveAction={archiveAction} />
                    <DeleteCategoryButton category={c} deleteAction={deleteAction} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {!isOwner && custom.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            Only an account owner can archive or delete categories.
          </p>
        ) : null}
      </section>

      <section aria-label="Add category" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Add a category</h2>
        <AddCategoryForm createAction={createAction} />
      </section>
    </div>
  );
}
