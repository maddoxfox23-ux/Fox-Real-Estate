"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { assertAdmin } from "@/lib/auth/require-admin";
import { requireRecentAuth } from "@/lib/auth/reverification";
import { getCurrentAccountCached } from "@/lib/supabase/current-account";
import { loadCustomFieldDefs } from "@/lib/supabase/custom-fields";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { planLimitMessage } from "@/lib/validations/billing";
import { customEntitySchema } from "@/lib/validations/custom-fields";
import type { CustomEntity } from "@/lib/validations/custom-fields-types";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";
import type {
  FormLayout,
  ListEntity,
  ListViews,
  NavItemSetting,
  SavedView,
  SavedViewInput,
} from "@/lib/validations/view-types";
import {
  formLayoutSchema,
  listEntitySchema,
  navItemsSchema,
  roleIdSchema,
  savedViewSchema,
  toFormLayout,
  toNavSettings,
  toSavedView,
  viewIdSchema,
} from "@/lib/validations/views";

/**
 * Saved list views, form layouts and menu settings. Presentation only, never security.
 * Always the caller's USER-JWT client. Member-facing reads never fail: any problem means "use the standard screen".
 */

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type DbError = { code?: string; message?: string; details?: string | null };
type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";
const VIEW_NOT_FOUND = "View not found";
const NO_VIEWS: ListViews = { views: [], defaultViewId: null };

/** Database code -> form field (if any) and friendly text. Raw messages are only logged. */
const DB_ERRORS: Record<string, [string | null, string]> = {
  VW001: ["name", "A view name needs 1 to 60 characters."],
  VW002: ["columns", "Choose between 1 and 20 different columns."],
  VW003: ["sort", "That sort order isn't valid."],
  VW004: [null, "That filter isn't valid."],
  VW005: ["roleId", "That role no longer exists in this account."],
  VW006: ["name", "Another view of this list already has that name."],
  VW007: ["isDefault", "There is already a default view here. Reload and try again."],
  VW008: [null, "At most 20 views are allowed per list. Delete one first."],
  VW009: [null, "A saved item can't be moved to another account or record type."],
  VW010: ["layout", "That form layout isn't valid."],
  VW011: ["items", "Those menu settings aren't valid."],
  VW012: ["items", "Dashboard and Account can't be hidden."],
  VW013: [null, "That is too much to save. Use fewer or shorter entries."],
  "23503": ["roleId", "That role no longer exists in this account."],
  "23505": [null, "Someone else saved this at the same time. Reload and try again."],
  "23514": [null, "Some values are not valid. Please check them and try again."],
  "42501": [null, "You don't have permission to do that"],
};

function dbFailure(context: string, error: DbError): Failure {
  console.error(`[actions/views:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return { ok: false, error: limit };
  const known = error.code ? DB_ERRORS[error.code] : undefined;
  if (!known) return { ok: false, error: GENERIC_ERROR };
  const [field, message] = known;
  return { ok: false, error: message, ...(field ? { fieldErrors: { [field]: [message] } } : {}) };
}

function caught(context: string, error: unknown): Failure {
  unstable_rethrow(error);
  console.error(`[actions/views:${context}]`, error);
  return { ok: false, error: GENERIC_ERROR };
}

function validationFailure(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): Failure {
  return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsFromIssues(issues) };
}

/** Same fallback as the database: a member without a role_id counts as the system Member role. */
async function ownRoleId(
  supabase: SupabaseClient,
  accountId: string,
  userId: string,
): Promise<string | null> {
  const membership = await supabase
    .from("accounts_memberships")
    .select("role_id")
    .eq("account_id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (membership.error) throw membership.error;
  if (membership.data?.role_id) return membership.data.role_id;

  const fallback = await supabase
    .from("account_roles")
    .select("id")
    .eq("account_id", accountId)
    .eq("is_system", true)
    .eq("name", "Member")
    .maybeSingle();
  if (fallback.error) throw fallback.error;
  return fallback.data?.id ?? null;
}

// Member-facing reads -------------------------------------------------------------------------------------------------

export async function getListViews(entity: ListEntity): Promise<ActionResult<ListViews>> {
  try {
    const { userId } = await auth();
    const parsed = listEntitySchema.safeParse(entity);
    if (!userId || !parsed.success) return { ok: true, data: NO_VIEWS };
    const account = await getCurrentAccountCached();
    if (!account.ok) return { ok: true, data: NO_VIEWS };
    const accountId = account.data.id;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("saved_views")
      .select("*")
      .eq("account_id", accountId)
      .eq("entity", parsed.data)
      .order("name");
    if (error) throw error;
    if (data.length === 0) return { ok: true, data: NO_VIEWS };

    // Admins can read every role's rows, so narrow to what applies to this user.
    const roleId = await ownRoleId(supabase, accountId, userId);
    const rows = data.filter((row) => row.role_id === null || row.role_id === roleId);
    const defs = await loadCustomFieldDefs(supabase, accountId, parsed.data);
    if (!defs) return { ok: true, data: NO_VIEWS };

    const views = rows.map((row) => toSavedView(row, parsed.data, defs));
    const fallback =
      views.find((v) => v.isDefault && v.roleId !== null) ?? views.find((v) => v.isDefault);
    return { ok: true, data: { views, defaultViewId: fallback?.id ?? null } };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[actions/views:getListViews]", error);
    return { ok: true, data: NO_VIEWS };
  }
}

export async function getEffectiveFormLayout(
  entity: CustomEntity,
): Promise<ActionResult<FormLayout | null>> {
  try {
    const { userId } = await auth();
    const parsed = customEntitySchema.safeParse(entity);
    if (!userId || !parsed.success) return { ok: true, data: null };
    const account = await getCurrentAccountCached();
    if (!account.ok) return { ok: true, data: null };
    const accountId = account.data.id;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("form_layouts")
      .select("role_id, layout")
      .eq("account_id", accountId)
      .eq("entity", parsed.data);
    if (error) throw error;
    if (data.length === 0) return { ok: true, data: null };

    const roleId = await ownRoleId(supabase, accountId, userId);
    const row =
      data.find((r) => r.role_id !== null && r.role_id === roleId) ??
      data.find((r) => r.role_id === null);
    if (!row) return { ok: true, data: null };
    const defs = await loadCustomFieldDefs(supabase, accountId, parsed.data);
    if (!defs) return { ok: true, data: null };

    return { ok: true, data: toFormLayout(row.layout, parsed.data, defs) };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[actions/views:getEffectiveFormLayout]", error);
    return { ok: true, data: null };
  }
}

export async function getNavSettings(): Promise<ActionResult<NavItemSetting[] | null>> {
  try {
    const { userId } = await auth();
    if (!userId) return { ok: true, data: null };
    const account = await getCurrentAccountCached();
    if (!account.ok) return { ok: true, data: null };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("nav_settings")
      .select("items")
      .eq("account_id", account.data.id)
      .maybeSingle();
    if (error) throw error;
    return { ok: true, data: data ? toNavSettings(data.items) : null };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[actions/views:getNavSettings]", error);
    return { ok: true, data: null };
  }
}

// Admin reads ----------------------------------------------------------------------------------------------------------

export async function listAllViews(entity: ListEntity): Promise<ActionResult<SavedView[]>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;
  const parsed = listEntitySchema.safeParse(entity);
  if (!parsed.success) return { ok: false, error: "Unknown record type" };

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("saved_views")
      .select("*")
      .eq("account_id", access.data.accountId)
      .eq("entity", parsed.data)
      .order("name");
    if (error) return dbFailure("listAllViews", error);
    const defs = await loadCustomFieldDefs(supabase, access.data.accountId, parsed.data);
    if (!defs) return { ok: false, error: GENERIC_ERROR };
    return { ok: true, data: data.map((row) => toSavedView(row, parsed.data, defs)) };
  } catch (error) {
    return caught("listAllViews", error);
  }
}

/** The layout stored for exactly this role (null = everyone), with no fallback. */
export async function getFormLayoutFor(
  entity: CustomEntity,
  roleId: string | null,
): Promise<ActionResult<FormLayout | null>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;
  const parsedEntity = customEntitySchema.safeParse(entity);
  if (!parsedEntity.success) return { ok: false, error: "Unknown record type" };
  const parsedRole = roleIdSchema.safeParse(roleId);
  if (!parsedRole.success) return { ok: false, error: "Unknown role" };

  try {
    const supabase = await createSupabaseServerClient();
    const query = supabase
      .from("form_layouts")
      .select("layout")
      .eq("account_id", access.data.accountId)
      .eq("entity", parsedEntity.data);
    const { data, error } = await (parsedRole.data === null
      ? query.is("role_id", null)
      : query.eq("role_id", parsedRole.data)
    ).maybeSingle();
    if (error) return dbFailure("getFormLayoutFor", error);
    if (!data) return { ok: true, data: null };
    const defs = await loadCustomFieldDefs(supabase, access.data.accountId, parsedEntity.data);
    if (!defs) return { ok: false, error: GENERIC_ERROR };
    return { ok: true, data: toFormLayout(data.layout, parsedEntity.data, defs) };
  } catch (error) {
    return caught("getFormLayoutFor", error);
  }
}

// Admin writes ---------------------------------------------------------------------------------------------------------

function revalidateEntity(entity: CustomEntity): void {
  revalidatePath("/admin", "layout");
  revalidatePath(`/${entity}`, "layout");
}

export async function saveView(input: SavedViewInput): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const accountId = access.data.accountId;
  const entity = listEntitySchema.safeParse(input?.entity);
  if (!entity.success) return { ok: false, error: "Unknown record type" };

  try {
    const supabase = await createSupabaseServerClient();
    const defs = await loadCustomFieldDefs(supabase, accountId, entity.data);
    if (!defs) return { ok: false, error: GENERIC_ERROR };
    const parsed = savedViewSchema(entity.data, defs).safeParse(input);
    if (!parsed.success) return validationFailure(parsed.error.issues);
    const recent = await requireRecentAuth();
    if (!recent.ok) return recent;
    const v = parsed.data;

    // Check first, so a bad id never costs the current default.
    if (v.id) {
      const { data, error } = await supabase
        .from("saved_views")
        .select("id")
        .eq("id", v.id)
        .eq("account_id", accountId)
        .eq("entity", v.entity)
        .maybeSingle();
      if (error) return dbFailure("saveView", error);
      if (!data) return { ok: false, error: VIEW_NOT_FOUND };
    }

    // Only one default per list and audience, so the old one is cleared first.
    let previousDefaults: string[] = [];
    if (v.isDefault) {
      let clear = supabase
        .from("saved_views")
        .update({ is_default: false })
        .eq("account_id", accountId)
        .eq("entity", v.entity)
        .eq("is_default", true);
      clear = v.roleId === null ? clear.is("role_id", null) : clear.eq("role_id", v.roleId);
      if (v.id) clear = clear.neq("id", v.id);
      const { data, error } = await clear.select("id");
      if (error) return dbFailure("saveView", error);
      previousDefaults = data.map((row) => row.id);
    }

    const values = {
      name: v.name,
      columns: v.columns,
      sort: v.sort,
      role_id: v.roleId,
      is_default: v.isDefault,
    };
    const { data, error } = v.id
      ? await supabase
          .from("saved_views")
          .update(values)
          .eq("id", v.id)
          .eq("account_id", accountId)
          .select("id")
          .maybeSingle()
      : await supabase
          .from("saved_views")
          .insert({ ...values, account_id: accountId, entity: v.entity })
          .select("id")
          .single();

    if (error || !data) {
      if (previousDefaults.length > 0) {
        const restore = await supabase
          .from("saved_views")
          .update({ is_default: true })
          .eq("account_id", accountId)
          .in("id", previousDefaults);
        if (restore.error) console.error("[actions/views:saveView:restore]", restore.error);
        revalidateEntity(v.entity);
      }
      return error ? dbFailure("saveView", error) : { ok: false, error: VIEW_NOT_FOUND };
    }

    revalidateEntity(v.entity);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return caught("saveView", error);
  }
}

export async function deleteView(id: string): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!viewIdSchema.safeParse(id).success) return { ok: false, error: VIEW_NOT_FOUND };
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("saved_views")
      .delete()
      .eq("id", id)
      .eq("account_id", access.data.accountId)
      .select("id, entity")
      .maybeSingle();
    if (error) return dbFailure("deleteView", error);
    if (!data) return { ok: false, error: VIEW_NOT_FOUND };
    revalidateEntity(data.entity);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return caught("deleteView", error);
  }
}

export async function saveFormLayout(
  entity: CustomEntity,
  roleId: string | null,
  layout: FormLayout,
): Promise<ActionResult<{ entity: CustomEntity; roleId: string | null }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const accountId = access.data.accountId;
  const parsedEntity = customEntitySchema.safeParse(entity);
  if (!parsedEntity.success) return { ok: false, error: "Unknown record type" };
  const parsedRole = roleIdSchema.safeParse(roleId);
  if (!parsedRole.success) return { ok: false, error: "Unknown role" };

  try {
    const supabase = await createSupabaseServerClient();
    const defs = await loadCustomFieldDefs(supabase, accountId, parsedEntity.data);
    if (!defs) return { ok: false, error: GENERIC_ERROR };
    const parsed = formLayoutSchema(parsedEntity.data, defs).safeParse(layout);
    if (!parsed.success) return validationFailure(parsed.error.issues);
    const recent = await requireRecentAuth();
    if (!recent.ok) return recent;

    const { error } = await supabase.from("form_layouts").upsert(
      {
        account_id: accountId,
        entity: parsedEntity.data,
        role_id: parsedRole.data,
        layout: parsed.data,
      },
      { onConflict: "account_id,entity,role_id" },
    );
    if (error) return dbFailure("saveFormLayout", error);
    revalidateEntity(parsedEntity.data);
    return { ok: true, data: { entity: parsedEntity.data, roleId: parsedRole.data } };
  } catch (error) {
    return caught("saveFormLayout", error);
  }
}

export async function resetFormLayout(
  entity: CustomEntity,
  roleId: string | null,
): Promise<ActionResult<{ entity: CustomEntity; roleId: string | null }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const parsedEntity = customEntitySchema.safeParse(entity);
  if (!parsedEntity.success) return { ok: false, error: "Unknown record type" };
  const parsedRole = roleIdSchema.safeParse(roleId);
  if (!parsedRole.success) return { ok: false, error: "Unknown role" };
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const query = supabase
      .from("form_layouts")
      .delete()
      .eq("account_id", access.data.accountId)
      .eq("entity", parsedEntity.data);
    const { error } = await (parsedRole.data === null
      ? query.is("role_id", null)
      : query.eq("role_id", parsedRole.data));
    if (error) return dbFailure("resetFormLayout", error);
    revalidateEntity(parsedEntity.data);
    return { ok: true, data: { entity: parsedEntity.data, roleId: parsedRole.data } };
  } catch (error) {
    return caught("resetFormLayout", error);
  }
}

export async function saveNavSettings(
  items: NavItemSetting[],
): Promise<ActionResult<NavItemSetting[]>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const parsed = navItemsSchema.safeParse(items);
  if (!parsed.success) {
    // The first message is shown on its own: a menu editor has no per-field inputs to hang it on.
    const message = parsed.error.issues[0]?.message ?? FIX_FIELDS;
    return { ok: false, error: message, fieldErrors: { items: [message] } };
  }
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("nav_settings")
      .upsert({ account_id: access.data.accountId, items: parsed.data }, { onConflict: "account_id" });
    if (error) return dbFailure("saveNavSettings", error);
    revalidatePath("/", "layout");
    return { ok: true, data: parsed.data };
  } catch (error) {
    return caught("saveNavSettings", error);
  }
}

export async function resetNavSettings(): Promise<ActionResult<null>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("nav_settings")
      .delete()
      .eq("account_id", access.data.accountId);
    if (error) return dbFailure("resetNavSettings", error);
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (error) {
    return caught("resetNavSettings", error);
  }
}
