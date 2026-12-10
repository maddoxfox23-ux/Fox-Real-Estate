"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  customValuesDbError,
  prepareCustomValues,
  toCustomValues,
} from "@/lib/supabase/custom-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import { getCurrentAccount } from "@/actions/accounts";
import {
  RECEIPT_ALLOWED_TYPES,
  RECEIPT_MAX_BYTES,
  expenseFormSchema,
  parseExpenseFilters,
  type Expense,
  type ExpenseFilterInput,
  type ExpenseFormInput,
  type ExpenseListItem,
} from "@/lib/validations/expense";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

type DbError = { code?: string; message?: string };
type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type ReceiptType = (typeof RECEIPT_ALLOWED_TYPES)[number];

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Expense not found";
const OWNERS_ONLY = "Only an account owner can delete expenses";
const FIX_FIELDS = "Please fix the highlighted fields";
const BAD_CATEGORY = "Choose a category from this account.";
const ARCHIVED_CATEGORY = "This category is archived. Choose another one.";
const BAD_REFERENCE = "Choose a property and category from this account.";
const UPLOAD_FAILED = "We couldn't upload the receipt. Please try again.";
const BUCKET = "receipts";
const PAGE_SIZE = 1000;
const MAX_ROWS = 20000;

const EXTENSIONS: Record<ReceiptType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/expenses:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function mutationError(context: string, error: DbError): ActionResult<never> {
  if (error.code === "EX001") {
    console.error(`[actions/expenses:${context}]`, error);
    return { ok: false, error: FIX_FIELDS, fieldErrors: { category_id: [BAD_CATEGORY] } };
  }
  if (error.code === "23503") {
    console.error(`[actions/expenses:${context}]`, error);
    return { ok: false, error: BAD_REFERENCE };
  }
  if (error.code === "23514") {
    console.error(`[actions/expenses:${context}]`, error);
    return { ok: false, error: FIX_FIELDS };
  }
  return { ok: false, error: friendlyError(context, error) };
}

function revalidateExpenses(id: string): void {
  revalidatePath("/expenses");
  revalidatePath(`/expenses/${id}/edit`);
  revalidatePath("/reports");
  revalidatePath("/dashboard");
}

function isPathInScope(path: string, accountId: string, expenseId: string): boolean {
  return path.startsWith(`${accountId}/${expenseId}/`);
}

async function removeObject(context: string, supabase: SupabaseClient, path: string): Promise<void> {
  try {
    const { error } = await supabase.storage.from(BUCKET).remove([path]);
    if (error) console.error(`[actions/expenses:${context}] receipt cleanup failed`, error);
  } catch (error) {
    console.error(`[actions/expenses:${context}] receipt cleanup failed`, error);
  }
}

/** Attaches property + category names (follow-up queries, no embeds). */
async function hydrateExpenses(
  supabase: SupabaseClient,
  accountId: string,
  rows: Expense[],
): Promise<ActionResult<ExpenseListItem[]>> {
  if (rows.length === 0) return { ok: true, data: [] };

  const [propertiesResult, categoriesResult] = await Promise.all([
    supabase.from("properties").select("id, name").eq("account_id", accountId),
    supabase
      .from("expense_categories")
      .select("id, name")
      .or(`account_id.is.null,account_id.eq.${accountId}`),
  ]);
  const { data: properties, error: propertyError } = propertiesResult;
  if (propertyError) return { ok: false, error: friendlyError("hydrate", propertyError) };

  const { data: categories, error: categoryError } = categoriesResult;
  if (categoryError) return { ok: false, error: friendlyError("hydrate", categoryError) };

  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  return {
    ok: true,
    data: rows.map((row) => ({
      ...row,
      property:
        row.property_id === null
          ? null
          : (propertyById.get(row.property_id) ?? {
              id: row.property_id,
              name: "Unknown property",
            }),
      category: categoryById.get(row.category_id) ?? {
        id: row.category_id,
        name: "Unknown category",
      },
      receiptFileName: row.receipt_path ? (row.receipt_path.split("/").pop() ?? null) : null,
    })),
  };
}

/** Category must be standard or this account's; optionally must not be archived. */
async function checkCategory(
  supabase: SupabaseClient,
  accountId: string,
  categoryId: string,
  rejectArchived: boolean,
): Promise<{ ok: true } | { ok: false; result: ActionResult<never> }> {
  const { data, error } = await supabase
    .from("expense_categories")
    .select("id, account_id, archived_at")
    .eq("id", categoryId)
    .maybeSingle();
  if (error) return { ok: false, result: { ok: false, error: friendlyError("checkCategory", error) } };
  if (!data || (data.account_id !== null && data.account_id !== accountId)) {
    return {
      ok: false,
      result: { ok: false, error: FIX_FIELDS, fieldErrors: { category_id: [BAD_CATEGORY] } },
    };
  }
  if (rejectArchived && data.archived_at !== null) {
    return {
      ok: false,
      result: { ok: false, error: FIX_FIELDS, fieldErrors: { category_id: [ARCHIVED_CATEGORY] } },
    };
  }
  return { ok: true };
}

export async function listExpenses(
  filters?: ExpenseFilterInput,
): Promise<ActionResult<ExpenseListItem[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const f = parseExpenseFilters(filters);

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const rows: Expense[] = [];
    for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
      let query = supabase.from("expenses").select().eq("account_id", current.data.id);
      if (f.property === "portfolio") query = query.is("property_id", null);
      else if (f.property !== "all") query = query.eq("property_id", f.property);
      if (f.category !== "all") query = query.eq("category_id", f.category);
      if (f.from) query = query.gte("expense_date", f.from);
      if (f.to) query = query.lte("expense_date", f.to);
      const { data, error } = await query
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + PAGE_SIZE - 1);
      if (error) return { ok: false, error: friendlyError("listExpenses", error) };
      rows.push(...data);
      if (data.length < PAGE_SIZE) break;
    }

    return await hydrateExpenses(supabase, current.data.id, rows);
  } catch (error) {
    console.error("[actions/expenses:listExpenses]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getExpense(
  id: string,
): Promise<ActionResult<ExpenseListItem & { customValues: CustomValues }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("expenses")
      .select()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("getExpense", error) };
    if (!data) return { ok: false, error: NOT_FOUND };

    const hydrated = await hydrateExpenses(supabase, current.data.id, [data]);
    if (!hydrated.ok) return hydrated;
    const item = hydrated.data[0];
    if (!item) return { ok: false, error: NOT_FOUND };
    return { ok: true, data: { ...item, customValues: toCustomValues(item.custom_values) } };
  } catch (error) {
    console.error("[actions/expenses:getExpense]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createExpense(
  input: WithCustomValues<ExpenseFormInput>,
): Promise<ActionResult<Expense>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = expenseFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const category = await checkCategory(supabase, current.data.id, v.category_id, true);
    if (!category.ok) return category.result;

    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "expenses",
      input.customValues,
      null,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("expenses")
      .insert({
        ...(custom.values && { custom_values: custom.values }),
        account_id: current.data.id,
        created_by: userId,
        property_id: v.property_id,
        category_id: v.category_id,
        amount_cents: v.amount,
        expense_date: v.expense_date,
        vendor: v.vendor,
        notes: v.notes,
      })
      .select()
      .single();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "expenses", error);
      return failure ?? mutationError("createExpense", error);
    }

    revalidateExpenses(data.id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/expenses:createExpense]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateExpense(
  id: string,
  input: WithCustomValues<ExpenseFormInput>,
): Promise<ActionResult<Expense>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  const parsed = expenseFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("expenses")
      .select()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (existingError) return { ok: false, error: friendlyError("updateExpense", existingError) };
    if (!existing) return { ok: false, error: NOT_FOUND };

    const category = await checkCategory(
      supabase,
      current.data.id,
      v.category_id,
      existing.category_id !== v.category_id,
    );
    if (!category.ok) return category.result;

    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "expenses",
      input.customValues,
      existing,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("expenses")
      .update({
        ...(custom.values && { custom_values: custom.values }),
        property_id: v.property_id,
        category_id: v.category_id,
        amount_cents: v.amount,
        expense_date: v.expense_date,
        vendor: v.vendor,
        notes: v.notes,
      })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "expenses", error);
      return failure ?? mutationError("updateExpense", error);
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateExpenses(id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/expenses:updateExpense]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteExpense(id: string): Promise<ActionResult<Expense>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNERS_ONLY };
    if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("expenses")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("deleteExpense", error) };
    // RLS silently filters non-owner deletes, so 0 rows means missing or not permitted.
    if (!data) return { ok: false, error: OWNERS_ONLY };

    if (data.receipt_path && isPathInScope(data.receipt_path, current.data.id, id)) {
      await removeObject("deleteExpense", supabase, data.receipt_path);
    }

    revalidateExpenses(id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/expenses:deleteExpense]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

function matchesType(bytes: Uint8Array, type: ReceiptType): boolean {
  switch (type) {
    case "application/pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && // RIFF
        startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8) // WEBP
      );
  }
}

function safeReceiptName(originalName: string, extension: string): string {
  const base = (originalName.split(/[\\/]/).pop() ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 100 - extension.length - 1)
    .replace(/[._-]+$/g, "");
  return `${base || "receipt"}.${extension}`;
}

export async function uploadReceipt(
  expenseId: string,
  formData: FormData,
): Promise<ActionResult<Expense>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(expenseId).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("expenses")
      .select("id, receipt_path")
      .eq("id", expenseId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (existingError) return { ok: false, error: friendlyError("uploadReceipt", existingError) };
    if (!existing) return { ok: false, error: NOT_FOUND };

    const file = formData?.get("file");
    if (!(file instanceof File) || file.size <= 0) return { ok: false, error: "Choose a file" };
    const contentType = RECEIPT_ALLOWED_TYPES.find((type) => type === file.type);
    if (!contentType) {
      return { ok: false, error: "Receipts must be a PDF, JPG, PNG or WEBP file" };
    }
    if (file.size > RECEIPT_MAX_BYTES) {
      return { ok: false, error: "Receipts must be 5 MB or smaller" };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength <= 0) return { ok: false, error: "Choose a file" };
    if (bytes.byteLength > RECEIPT_MAX_BYTES) {
      return { ok: false, error: "Receipts must be 5 MB or smaller" };
    }
    if (!matchesType(bytes, contentType)) {
      return { ok: false, error: "The file does not look like a valid PDF or image" };
    }

    const safeName = safeReceiptName(file.name, EXTENSIONS[contentType]);
    const path = `${current.data.id}/${expenseId}/${safeName}`;
    const oldPath = existing.receipt_path;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType, upsert: true });
    if (uploadError) {
      console.error("[actions/expenses:uploadReceipt] upload failed", uploadError);
      return { ok: false, error: UPLOAD_FAILED };
    }

    const { data, error } = await supabase
      .from("expenses")
      .update({ receipt_path: path })
      .eq("id", expenseId)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error || !data) {
      if (error) console.error("[actions/expenses:uploadReceipt] update failed", error);
      if (oldPath !== path) await removeObject("uploadReceipt", supabase, path);
      return { ok: false, error: UPLOAD_FAILED };
    }

    if (oldPath && oldPath !== path && isPathInScope(oldPath, current.data.id, expenseId)) {
      await removeObject("uploadReceipt", supabase, oldPath);
    }

    revalidateExpenses(expenseId);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/expenses:uploadReceipt]", error);
    return { ok: false, error: UPLOAD_FAILED };
  }
}

export async function removeReceipt(expenseId: string): Promise<ActionResult<Expense>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(expenseId).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("expenses")
      .select("id, receipt_path")
      .eq("id", expenseId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (existingError) return { ok: false, error: friendlyError("removeReceipt", existingError) };
    if (!existing) return { ok: false, error: NOT_FOUND };
    if (!existing.receipt_path) return { ok: false, error: "This expense has no receipt" };

    const { data, error } = await supabase
      .from("expenses")
      .update({ receipt_path: null })
      .eq("id", expenseId)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("removeReceipt", error) };
    if (!data) return { ok: false, error: NOT_FOUND };

    if (isPathInScope(existing.receipt_path, current.data.id, expenseId)) {
      await removeObject("removeReceipt", supabase, existing.receipt_path);
    }

    revalidateExpenses(expenseId);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/expenses:removeReceipt]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
