"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { getCurrentAccount } from "@/actions/accounts";
import { assertAdmin } from "@/lib/auth/require-admin";
import { requireRecentAuth } from "@/lib/auth/reverification";
import { toCustomFieldDef } from "@/lib/supabase/custom-fields";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { planLimitMessage } from "@/lib/validations/billing";
import {
  createCustomFieldSchema,
  customEntitySchema,
  customFieldIdSchema,
  reorderCustomFieldsSchema,
  updateCustomFieldSchema,
} from "@/lib/validations/custom-fields";
import type {
  CustomEntity,
  CustomFieldDef,
  CustomFieldInput,
} from "@/lib/validations/custom-fields-types";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

type DbError = { code?: string; message?: string };
type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";
const NOT_FOUND = "Custom field not found";

/** Maps database error codes to friendly text and the form field they belong to. Raw messages are only logged. */
function dbFailure(context: string, error: DbError): Failure {
  console.error(`[actions/custom-fields:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return { ok: false, error: limit };
  const on = (field: string, message: string): Failure => ({
    ok: false,
    error: message,
    fieldErrors: { [field]: [message] },
  });
  switch (error.code) {
    case "CF010":
      return {
        ok: false,
        error: "At most 40 active custom fields are allowed per record type. Archive one first.",
      };
    case "CF011":
    case "23505":
      return on("key", "This key is already used. Archived fields keep their key.");
    case "CF012":
      return on("key", "The key and record type can't be changed after a field is created.");
    case "CF013":
      return on("fieldType", "The type can't change because records already hold a value for this field.");
    case "CF014":
      return on("options", "Options can't be removed or renamed. Archive an option instead.");
    case "CF015":
      return on("options", "Check the options: each needs a unique value and a label (1 to 50 options).");
    case "CF016":
      return { ok: false, error: "Custom fields can't be deleted. Archive the field instead." };
    case "23514": {
      const detail = error.message ?? "";
      if (detail.includes("key_format")) return on("key", "That key isn't valid.");
      if (detail.includes("label_length")) return on("label", "Use a label of 1 to 80 characters.");
      if (detail.includes("help_length")) return on("helpText", "Use 200 characters or fewer.");
      if (detail.includes("options_shape")) return on("options", "A choice field needs 1 to 50 options.");
      return { ok: false, error: "Some values are out of range. Please check them and try again." };
    }
    case "42501":
      return { ok: false, error: "You don't have permission to do that" };
    case "28000":
      return { ok: false, error: "Not signed in" };
    default:
      return { ok: false, error: GENERIC_ERROR };
  }
}

function validationFailure(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): Failure {
  return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsFromIssues(issues) };
}

function revalidateFields(entity: CustomEntity): void {
  revalidatePath("/admin", "layout");
  revalidatePath(`/${entity}`, "layout");
}

/** Any account member: record forms and detail pages need the definitions. RLS limits the rows. */
export async function listCustomFieldDefs(
  entity?: CustomEntity,
  includeArchived?: boolean,
): Promise<ActionResult<CustomFieldDef[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  const parsed = customEntitySchema.optional().safeParse(entity);
  if (!parsed.success) return { ok: false, error: "Unknown record type" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("list_custom_field_defs", {
      p_account_id: current.data.id,
      p_entity: parsed.data ?? null,
      p_include_archived: includeArchived === true,
    });
    if (error) return dbFailure("listCustomFieldDefs", error);
    return { ok: true, data: data.map(toCustomFieldDef) };
  } catch (error) {
    console.error("[actions/custom-fields:listCustomFieldDefs]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createCustomField(
  input: CustomFieldInput,
): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const parsed = createCustomFieldSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error.issues);
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;
  const v = parsed.data;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: last, error: lastError } = await supabase
      .from("custom_field_defs")
      .select("sort_order")
      .eq("account_id", access.data.accountId)
      .eq("entity", v.entity)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) return dbFailure("createCustomField", lastError);

    const { data, error } = await supabase
      .from("custom_field_defs")
      .insert({
        account_id: access.data.accountId,
        entity: v.entity,
        key: v.key,
        label: v.label,
        field_type: v.fieldType,
        required: v.required,
        visible: v.visible,
        read_only: v.readOnly,
        help_text: v.helpText || null,
        options: v.fieldType === "choice" ? v.options : null,
        sort_order: last ? last.sort_order + 1 : 0,
      })
      .select("id")
      .single();
    if (error) return dbFailure("createCustomField", error);

    revalidateFields(v.entity);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    console.error("[actions/custom-fields:createCustomField]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateCustomField(
  id: string,
  input: Omit<CustomFieldInput, "entity" | "key">,
): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!customFieldIdSchema.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const parsed = updateCustomFieldSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error.issues);
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;
  const v = parsed.data;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("custom_field_defs")
      .update({
        label: v.label,
        field_type: v.fieldType,
        required: v.required,
        visible: v.visible,
        read_only: v.readOnly,
        help_text: v.helpText || null,
        options: v.fieldType === "choice" ? v.options : null,
      })
      .eq("id", id)
      .eq("account_id", access.data.accountId)
      .select("id, entity")
      .maybeSingle();
    if (error) return dbFailure("updateCustomField", error);
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateFields(data.entity);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    console.error("[actions/custom-fields:updateCustomField]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

async function setArchived(id: string, archived: boolean): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!customFieldIdSchema.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const context = archived ? "archiveCustomField" : "restoreCustomField";
  try {
    const supabase = await createSupabaseServerClient();
    // The database stamps the real archive time.
    const { data, error } = await supabase
      .from("custom_field_defs")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("account_id", access.data.accountId)
      .select("id, entity")
      .maybeSingle();
    if (error) return dbFailure(context, error);
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateFields(data.entity);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    console.error(`[actions/custom-fields:${context}]`, error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function archiveCustomField(id: string): Promise<ActionResult<{ id: string }>> {
  return setArchived(id, true);
}

export async function restoreCustomField(id: string): Promise<ActionResult<{ id: string }>> {
  return setArchived(id, false);
}

/** Listed ids come first in the given order; active fields left out keep their relative order after them. */
export async function reorderCustomFields(
  entity: CustomEntity,
  orderedIds: string[],
): Promise<ActionResult<{ entity: CustomEntity }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const parsed = reorderCustomFieldsSchema.safeParse({ entity, orderedIds });
  if (!parsed.success) return validationFailure(parsed.error.issues);
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;
  const v = parsed.data;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: rows, error } = await supabase.rpc("list_custom_field_defs", {
      p_account_id: access.data.accountId,
      p_entity: v.entity,
      p_include_archived: true,
    });
    if (error) return dbFailure("reorderCustomFields", error);

    const byId = new Map(rows.map((row) => [row.id, row]));
    if (v.orderedIds.some((id) => !byId.has(id))) return { ok: false, error: NOT_FOUND };

    const listed = new Set(v.orderedIds);
    const finalOrder = [
      ...v.orderedIds,
      ...rows.filter((row) => row.archived_at === null && !listed.has(row.id)).map((row) => row.id),
    ];

    let saved = 0;
    for (const [index, id] of finalOrder.entries()) {
      if (byId.get(id)?.sort_order === index) continue;
      const { error: updateError } = await supabase
        .from("custom_field_defs")
        .update({ sort_order: index })
        .eq("id", id)
        .eq("account_id", access.data.accountId);
      if (updateError) {
        const failure = dbFailure("reorderCustomFields", updateError);
        if (saved === 0) return failure;
        revalidateFields(v.entity);
        return {
          ok: false,
          error: `${failure.error} Some changes may have been saved. Reload to see the current order.`,
        };
      }
      saved += 1;
    }

    revalidateFields(v.entity);
    return { ok: true, data: { entity: v.entity } };
  } catch (error) {
    console.error("[actions/custom-fields:reorderCustomFields]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
