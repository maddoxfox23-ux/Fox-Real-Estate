import { unstable_rethrow } from "next/navigation";
import { listCustomFieldDefs } from "@/actions/custom-fields";
import { getListViews } from "@/actions/views";
import type { CustomFieldDef } from "@/lib/validations/custom-fields-types";
import type { ListEntity, SavedView } from "@/lib/validations/view-types";

/** Server-only helper for list pages. */
export type ListViewSetup = {
  views: SavedView[];
  /** null = the standard list. */
  active: SavedView | null;
  /** Only loaded when the active view uses a custom field. */
  defs: CustomFieldDef[];
};

const STANDARD: ListViewSetup = { views: [], active: null, defs: [] };

/** `param` is the URL choice: a view id, "standard", or nothing (the default view). Never fails. */
export async function loadListView(
  entity: ListEntity,
  param: string | string[] | undefined,
): Promise<ListViewSetup> {
  try {
    const result = await getListViews(entity);
    if (!result.ok || result.data.views.length === 0) return STANDARD;
    const { views, defaultViewId } = result.data;
    const active =
      param === "standard"
        ? null
        : (views.find((v) => v.id === param) ?? views.find((v) => v.id === defaultViewId) ?? null);

    const usesCustom = [...(active?.columns ?? []), active?.sort?.key ?? ""].some((key) =>
      key.startsWith("custom."),
    );
    const defs = usesCustom ? await listCustomFieldDefs(entity) : null;
    return {
      views,
      active,
      defs: defs?.ok ? defs.data.filter((d) => d.visible && !d.archived) : [],
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[components/views/load-list-view]", error);
    return STANDARD;
  }
}
