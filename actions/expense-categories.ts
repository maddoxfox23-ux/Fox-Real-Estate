"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import {
  categoryFormSchema,
  type CategoryFormInput,
  type ExpenseCategory,
  type ExpenseCategoryItem,
} from "@/lib/validations/expense";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

type DbError = { code?: string; message?: string };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Category not found";
const DUPLICATE = "A category with this name already exists";

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/expense-categories:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function revalidateCategories(): void {
  revalidatePath("/expenses");
  revalidatePath("/expenses/categories");
}

function toItem(row: ExpenseCategory): ExpenseCategoryItem {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.account_id === null,
    archived: row.archived_at !== null,
    sortOrder: row.sort_order,
  };
}

export async function listExpenseCategories(opts?: {
  includeArchived?: boolean;
}): Promise<ActionResult<ExpenseCategoryItem[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    let query = supabase
      .from("expense_categories")
      .select()
      .or(`account_id.is.null,account_id.eq.${current.data.id}`);
    if (!opts?.includeArchived) query = query.is("archived_at", null);
    const { data, error } = await query;
    if (error) return { ok: false, error: friendlyError("listExpenseCategories", error) };

    const standard = data
      .filter((row) => row.account_id === null)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    const custom = data
      .filter((row) => row.account_id !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, data: [...standard, ...custom].map(toItem) };
  } catch (error) {
    console.error("[actions/expense-categories:listExpenseCategories]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createExpenseCategory(
  input: CategoryFormInput,
): Promise<ActionResult<ExpenseCategoryItem>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = categoryFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const name = parsed.data.name;
  const duplicate: ActionResult<never> = {
    ok: false,
    error: DUPLICATE,
    fieldErrors: { name: [DUPLICATE] },
  };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("expense_categories")
      .select("name")
      .or(`account_id.is.null,account_id.eq.${current.data.id}`);
    if (existingError) {
      return { ok: false, error: friendlyError("createExpenseCategory", existingError) };
    }
    const lowered = name.toLowerCase();
    if (existing.some((row) => row.name.trim().toLowerCase() === lowered)) return duplicate;

    const { data, error } = await supabase
      .from("expense_categories")
      .insert({ account_id: current.data.id, created_by: userId, name })
      .select()
      .single();
    if (error) {
      if (error.code === "23505") {
        console.error("[actions/expense-categories:createExpenseCategory]", error);
        return duplicate;
      }
      return { ok: false, error: friendlyError("createExpenseCategory", error) };
    }

    revalidateCategories();
    return { ok: true, data: toItem(data) };
  } catch (error) {
    console.error("[actions/expense-categories:createExpenseCategory]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function setExpenseCategoryArchived(
  id: string,
  archived: boolean,
): Promise<ActionResult<ExpenseCategoryItem>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") {
      return { ok: false, error: "Only an account owner can change categories" };
    }
    if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data: category, error: lookupError } = await supabase
      .from("expense_categories")
      .select("id, account_id")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return { ok: false, error: friendlyError("setExpenseCategoryArchived", lookupError) };
    }
    if (!category) return { ok: false, error: NOT_FOUND };
    if (category.account_id === null) {
      return { ok: false, error: "Standard categories can't be changed" };
    }
    if (category.account_id !== current.data.id) return { ok: false, error: NOT_FOUND };

    const { data, error } = await supabase
      .from("expense_categories")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("setExpenseCategoryArchived", error) };
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateCategories();
    return { ok: true, data: toItem(data) };
  } catch (error) {
    console.error("[actions/expense-categories:setExpenseCategoryArchived]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteExpenseCategory(
  id: string,
): Promise<ActionResult<ExpenseCategoryItem>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") {
      return { ok: false, error: "Only an account owner can delete categories" };
    }
    if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data: category, error: lookupError } = await supabase
      .from("expense_categories")
      .select("id, account_id")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return { ok: false, error: friendlyError("deleteExpenseCategory", lookupError) };
    }
    if (!category) return { ok: false, error: NOT_FOUND };
    if (category.account_id === null) {
      return { ok: false, error: "Standard categories can't be deleted" };
    }
    if (category.account_id !== current.data.id) return { ok: false, error: NOT_FOUND };

    const { data, error } = await supabase
      .from("expense_categories")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      if (error.code === "23503") {
        console.error("[actions/expense-categories:deleteExpenseCategory]", error);
        return { ok: false, error: "This category is used by expenses. Archive it instead." };
      }
      return { ok: false, error: friendlyError("deleteExpenseCategory", error) };
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateCategories();
    return { ok: true, data: toItem(data) };
  } catch (error) {
    console.error("[actions/expense-categories:deleteExpenseCategory]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
