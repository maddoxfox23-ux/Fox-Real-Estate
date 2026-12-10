import * as z from "zod";
import type { CustomEntity, CustomFieldDef } from "@/lib/validations/custom-fields-types";
import { FORM_FIELDS, LIST_COLUMNS, LIST_ENTITIES, NAV_ITEMS } from "@/lib/validations/view-catalog";
import {
  NAV_LABEL_MAX,
  SECTION_TITLE_MAX,
  VIEW_COLUMNS_MAX,
  VIEW_NAME_MAX,
  type FormLayout,
  type ListEntity,
  type NavItemSetting,
  type SavedView,
  type ViewSort,
} from "@/lib/validations/view-types";
import type { Json, Tables } from "@/src/types/supabase";

/**
 * Zod schemas for writes and tolerant parsers for reads. Used by actions/views.ts.
 * Every stored key is checked against the catalog or the account's active custom fields.
 */

const CUSTOM_PREFIX = "custom.";

export const listEntitySchema = z.enum(LIST_ENTITIES, { error: "Unknown record type" });
export const viewIdSchema = z.uuid();
export const roleIdSchema = z.uuid({ error: "Unknown role" }).nullable();

/** Fields hidden by their definition never become list columns (same rule as the CSV export). */
function columnKeys(entity: ListEntity, defs: CustomFieldDef[]) {
  const custom = defs.filter((d) => !d.archived && d.visible).map((d) => CUSTOM_PREFIX + d.key);
  const catalog = LIST_COLUMNS[entity];
  return {
    all: new Set([...catalog.map((c) => c.key), ...custom]),
    sortable: new Set([...catalog.filter((c) => c.sortable).map((c) => c.key), ...custom]),
    always: catalog.filter((c) => c.alwaysVisible).map((c) => c.key),
  };
}

function layoutKeys(entity: CustomEntity, defs: CustomFieldDef[]) {
  const active = defs.filter((d) => !d.archived);
  return {
    sectionable: new Set(active.map((d) => CUSTOM_PREFIX + d.key)),
    hideable: new Set([
      ...FORM_FIELDS[entity].filter((f) => !f.required).map((f) => f.key),
      ...active.filter((d) => !d.required).map((d) => CUSTOM_PREFIX + d.key),
    ]),
  };
}

const unique = (values: string[]): boolean => new Set(values).size === values.length;

export function savedViewSchema(entity: ListEntity, defs: CustomFieldDef[]) {
  const keys = columnKeys(entity, defs);
  return z.object({
    id: viewIdSchema.optional(),
    entity: z.literal(entity),
    name: z
      .string({ error: "Name is required" })
      .trim()
      .min(1, { error: "Name is required" })
      .max(VIEW_NAME_MAX, { error: `Name must be ${VIEW_NAME_MAX} characters or fewer` }),
    columns: z
      .array(z.string().refine((key) => keys.all.has(key), { error: "Unknown column" }))
      .min(1, { error: "Choose at least one column" })
      .max(VIEW_COLUMNS_MAX, { error: `Choose ${VIEW_COLUMNS_MAX} columns or fewer` })
      .refine(unique, { error: "A column can appear only once" })
      .refine((columns) => keys.always.every((key) => columns.includes(key)), {
        error: "The main column can't be removed",
      }),
    sort: z
      .object({
        key: z.string().refine((key) => keys.sortable.has(key), { error: "That column can't be sorted" }),
        dir: z.enum(["asc", "desc"]),
      })
      .nullable(),
    roleId: roleIdSchema,
    isDefault: z.boolean(),
  });
}

export function formLayoutSchema(entity: CustomEntity, defs: CustomFieldDef[]) {
  const keys = layoutKeys(entity, defs);
  return z.object({
    sections: z
      .array(
        z.object({
          title: z
            .string()
            .trim()
            .max(SECTION_TITLE_MAX, { error: `Titles must be ${SECTION_TITLE_MAX} characters or fewer` }),
          fields: z.array(
            z.string().refine((key) => keys.sectionable.has(key), {
              error: "Only active custom fields can be arranged in sections",
            }),
          ),
        }),
      )
      .max(20, { error: "Use 20 sections or fewer" })
      .refine((sections) => unique(sections.flatMap((s) => s.fields)), {
        error: "A field can appear in only one section",
      }),
    hidden: z
      .array(
        z.string().refine((key) => keys.hideable.has(key), {
          error: "Required and unknown fields can't be hidden",
        }),
      )
      .refine(unique, { error: "A field can be hidden only once" }),
  });
}

const navKeySchema = z.enum(
  ["dashboard", "tenants", "leases", "bookings", "expenses", "reports", "account"],
  { error: "Unknown menu item" },
);

export const navItemsSchema = z
  .array(
    z
      .object({
        key: navKeySchema,
        label: z
          .string()
          .trim()
          .max(NAV_LABEL_MAX, { error: `Menu names must be ${NAV_LABEL_MAX} characters or fewer` })
          .optional(),
        hidden: z.boolean(),
      })
      .refine((item) => !item.hidden || NAV_ITEMS.some((n) => n.key === item.key && n.canHide), {
        error: "Dashboard and Account can't be hidden",
      })
      // A blank or standard name is stored as "no label".
      .transform(({ key, label, hidden }): NavItemSetting => {
        const standard = NAV_ITEMS.find((n) => n.key === key)?.label;
        return label && label !== standard ? { key, label, hidden } : { key, hidden };
      }),
  )
  .refine((items) => unique(items.map((item) => item.key)), {
    error: "Each menu item can appear only once",
  });

// Reads --------------------------------------------------------------------------------------------------------------
// Stored values may be stale (archived fields, removed columns). Anything unknown is dropped, never an error.

function asObject(value: Json | undefined): { [key: string]: Json | undefined } | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function knownStrings(value: Json | undefined, allowed: Set<string>): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const item of value) {
    if (typeof item === "string" && allowed.has(item)) out.add(item);
  }
  return [...out];
}

export function toSavedView(
  row: Tables<"saved_views">,
  entity: ListEntity,
  defs: CustomFieldDef[],
): SavedView {
  const keys = columnKeys(entity, defs);
  const stored = knownStrings(row.columns, keys.all);
  const columns = [...keys.always.filter((key) => !stored.includes(key)), ...stored];

  const raw = asObject(row.sort);
  const sort: ViewSort | null =
    raw && typeof raw.key === "string" && keys.sortable.has(raw.key)
      ? { key: raw.key, dir: raw.dir === "desc" ? "desc" : "asc" }
      : null;

  return {
    id: row.id,
    entity,
    name: row.name,
    columns,
    sort,
    roleId: row.role_id,
    isDefault: row.is_default,
  };
}

export function toFormLayout(value: Json, entity: CustomEntity, defs: CustomFieldDef[]): FormLayout {
  const keys = layoutKeys(entity, defs);
  const layout = asObject(value);
  const sections = Array.isArray(layout?.sections) ? layout.sections : [];
  return {
    sections: sections.flatMap((item) => {
      const section = asObject(item);
      if (!section) return [];
      return [
        {
          title: typeof section.title === "string" ? section.title : "",
          fields: knownStrings(section.fields, keys.sectionable),
        },
      ];
    }),
    hidden: knownStrings(layout?.hidden, keys.hideable),
  };
}

/** null when nothing usable is stored. */
export function toNavSettings(value: Json): NavItemSetting[] | null {
  if (!Array.isArray(value)) return null;
  const out: NavItemSetting[] = [];
  for (const item of value) {
    const raw = asObject(item);
    const known = NAV_ITEMS.find((n) => n.key === raw?.key);
    if (!raw || !known || out.some((o) => o.key === known.key)) continue;
    const label = typeof raw.label === "string" ? raw.label.trim().slice(0, NAV_LABEL_MAX) : "";
    out.push({
      key: known.key,
      hidden: known.canHide && raw.hidden === true,
      ...(label ? { label } : {}),
    });
  }
  return out.length > 0 ? out : null;
}
