import { hasPermission } from "@/lib/auth/permissions";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { customValueSchema, customValuesShapeSchema } from "@/lib/validations/custom-fields";
import type {
  CustomEntity,
  CustomFieldDef,
  CustomFieldOption,
  CustomValues,
} from "@/lib/validations/custom-fields-types";
import type { Json, Tables } from "@/src/types/supabase";

/**
 * Server-only (never import from "use client" files). NOT a "use server" file.
 * Custom field definitions and record values, always through the caller's USER-JWT client.
 * Staff-only data: never use this for public pages or emails.
 */

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type DbError = { code?: string; message?: string; details?: string | null };
type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";

function toOptions(value: Json | null): CustomFieldOption[] {
  if (!Array.isArray(value)) return [];
  const out: CustomFieldOption[] = [];
  for (const item of value) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const { value: optionValue, label, archived } = item;
    if (typeof optionValue !== "string" || typeof label !== "string") continue;
    out.push({ value: optionValue, label, archived: archived === true });
  }
  return out;
}

export function toCustomFieldDef(row: Tables<"custom_field_defs">): CustomFieldDef {
  return {
    id: row.id,
    entity: row.entity,
    key: row.key,
    label: row.label,
    fieldType: row.field_type,
    required: row.required,
    visible: row.visible,
    readOnly: row.read_only,
    helpText: row.help_text ?? "",
    options: toOptions(row.options),
    sortOrder: row.sort_order,
    archived: row.archived_at !== null,
  };
}

/** Narrows the stored jsonb to CustomValues (anything unexpected is dropped). */
export function toCustomValues(value: Json | undefined): CustomValues {
  if (value === undefined || value === null || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const out: CustomValues = {};
  for (const [key, item] of Object.entries(value)) {
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "number" ||
      typeof item === "boolean"
    ) {
      out[key] = item;
    }
  }
  return out;
}

/** All definitions of one record type, archived ones included, in display order. null = lookup failed. */
export async function loadCustomFieldDefs(
  supabase: SupabaseClient,
  accountId: string,
  entity: CustomEntity,
): Promise<CustomFieldDef[] | null> {
  const { data, error } = await supabase.rpc("list_custom_field_defs", {
    p_account_id: accountId,
    p_entity: entity,
    p_include_archived: true,
  });
  if (error) {
    console.error("[lib/supabase/custom-fields:loadCustomFieldDefs]", error);
    return null;
  }
  return data.map(toCustomFieldDef);
}

function valuesFailure(errors: Record<string, string>): Failure {
  const fieldErrors: Record<string, string[]> = {};
  for (const [key, message] of Object.entries(errors)) {
    fieldErrors[`customValues.${key}`] = [message];
  }
  return { ok: false, error: FIX_FIELDS, fieldErrors };
}

/**
 * Validates the incoming customValues against the account's definitions and merges them with what is stored.
 * `existing` is the row being updated, or null when creating.
 * `values` undefined means: do not send custom_values at all.
 * Keys that are not sent keep their stored value; unchanged values are always accepted.
 */
export async function prepareCustomValues(
  supabase: SupabaseClient,
  accountId: string,
  entity: CustomEntity,
  input: unknown,
  existing: { custom_values: Json } | null,
): Promise<{ ok: true; values: CustomValues | undefined } | Failure> {
  if (input === undefined) return { ok: true, values: undefined };

  const shape = customValuesShapeSchema.safeParse(input);
  if (!shape.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of shape.error.issues) {
      const key = issue.path[0];
      const name = key === undefined ? "customValues" : `customValues.${String(key)}`;
      fieldErrors[name] = [issue.message];
    }
    return { ok: false, error: FIX_FIELDS, fieldErrors };
  }

  const defs = await loadCustomFieldDefs(supabase, accountId, entity);
  if (!defs) return { ok: false, error: GENERIC_ERROR };

  const byKey = new Map(defs.map((def) => [def.key, def]));
  const canAdmin = defs.some((def) => def.readOnly)
    ? await hasPermission(accountId, "admin", "update")
    : false;
  const stored = toCustomValues(existing?.custom_values);
  const next: CustomValues = { ...stored };
  const errors: Record<string, string> = {};
  let changed = false;

  for (const [key, raw] of Object.entries(shape.data)) {
    const previous = Object.hasOwn(stored, key) ? stored[key] : null;
    if (Object.hasOwn(stored, key) && raw === previous) continue;

    const def = byKey.get(key);
    if (!def) {
      errors[key] = "This custom field does not exist";
      continue;
    }
    const trimmed = typeof raw === "string" ? raw.trim() : raw;
    const value = trimmed === "" ? null : trimmed;
    if (value === previous) continue;

    if (def.readOnly && !canAdmin) {
      errors[key] = `${def.label} is read-only`;
    } else if (value === null) {
      // An archived field only accepts removal of its key; a null value would be refused.
      if (def.archived) delete next[key];
      else if (def.required) errors[key] = `${def.label} is required`;
      else next[key] = null;
      changed = true;
    } else if (def.archived) {
      errors[key] = `${def.label} is archived and cannot be changed`;
    } else {
      const parsed = customValueSchema(def).safeParse(value);
      if (!parsed.success) errors[key] = parsed.error.issues[0]?.message ?? "Enter a valid value";
      else {
        next[key] = value;
        changed = true;
      }
    }
  }

  if (existing === null) {
    for (const def of defs) {
      if (!def.required || def.archived || !def.visible) continue;
      if (def.readOnly && !canAdmin) continue;
      if (Object.hasOwn(next, def.key) && next[def.key] !== null) continue;
      errors[def.key] ??= `${def.label} is required`;
    }
  }

  if (Object.keys(errors).length > 0) return valuesFailure(errors);
  return { ok: true, values: changed ? next : undefined };
}

const VALUE_ERROR_CODES = ["CF001", "CF002", "CF003", "CF004", "CF005", "CF006", "CF007", "CF008"];

/**
 * Maps the database's CF001-CF008 to a form message plus fieldErrors["customValues.<key>"].
 * Returns null for any other error. The DETAIL text is written by the database to be shown to users.
 */
export async function customValuesDbError(
  supabase: SupabaseClient,
  accountId: string,
  entity: CustomEntity,
  error: DbError,
): Promise<Failure | null> {
  if (!error.code || !VALUE_ERROR_CODES.includes(error.code)) return null;
  console.error(`[lib/supabase/custom-fields:${entity}]`, error);

  const message = error.details || "Some custom field values are not valid.";
  const defs = (await loadCustomFieldDefs(supabase, accountId, entity)) ?? [];
  // CF002 names the key; every other value error names the field label.
  const def =
    defs.find((d) => !d.archived && message.includes(`field "${d.label}"`)) ??
    defs.find((d) => message.includes(`field "${d.label}"`));
  const key =
    error.code === "CF002" ? message.match(/custom field "([^"]+)"/)?.[1] : def?.key;
  return {
    ok: false,
    error: message,
    fieldErrors: { [key ? `customValues.${key}` : "customValues"]: [message] },
  };
}
