/** Client-safe types for saved views, form layouts and menu settings (Phase 6B-4). No zod, no server imports. */

import type { CustomEntity } from "@/lib/validations/custom-fields-types";

/** Properties are dashboard cards, so they have form layouts but no list views. */
export type ListEntity = Exclude<CustomEntity, "properties">;

export type ViewSort = { key: string; dir: "asc" | "desc" };

export type SavedView = {
  id: string;
  entity: ListEntity;
  name: string;
  /** Column keys in display order. Custom fields are "custom.<key>". */
  columns: string[];
  sort: ViewSort | null;
  /** null = everyone. */
  roleId: string | null;
  isDefault: boolean;
};

/** Omit id to create a view. */
export type SavedViewInput = Omit<SavedView, "id"> & { id?: string };

export type ListViews = { views: SavedView[]; defaultViewId: string | null };

export type FormSectionLayout = { title: string; fields: string[] };

export type FormLayout = {
  /** Custom fields only ("custom.<key>"). Standard fields are not reordered. */
  sections: FormSectionLayout[];
  /** Standard field keys and "custom.<key>". Hidden wins over a position in a section. */
  hidden: string[];
};

export type NavItemKey =
  | "dashboard"
  | "tenants"
  | "leases"
  | "bookings"
  | "expenses"
  | "reports"
  | "account";

/** label omitted = the standard name. */
export type NavItemSetting = { key: NavItemKey; label?: string; hidden: boolean };

export const VIEW_NAME_MAX = 60;
export const VIEW_COLUMNS_MAX = 20;
export const SECTION_TITLE_MAX = 60;
export const NAV_LABEL_MAX = 30;
