import { unstable_rethrow } from "next/navigation";
import { listCustomFieldDefs } from "@/actions/custom-fields";
import { getEffectiveFormLayout } from "@/actions/views";
import { assertAdmin } from "@/lib/auth/require-admin";
import type { CustomEntity, CustomFieldDef } from "@/lib/validations/custom-fields-types";
import type { FormLayout } from "@/lib/validations/view-types";

/** Server-only helper for pages. Never import from a "use client" file (types are fine). */
export type CustomFieldSetup = {
  defs: CustomFieldDef[];
  /** Admins may change read-only fields; everyone else sees them locked. */
  canEditReadOnly: boolean;
  /** Only set for add/edit forms. null or absent = the standard form. */
  layout?: FormLayout | null;
};

/**
 * Active field definitions for one record type. Any failure returns no fields,
 * so the page behaves as it did before custom fields existed.
 */
export async function loadCustomFields(entity: CustomEntity): Promise<CustomFieldSetup> {
  try {
    const result = await listCustomFieldDefs(entity);
    if (!result.ok) return { defs: [], canEditReadOnly: false };
    const defs = result.data;
    // Only ask about permissions when there is a read-only field to unlock.
    const canEditReadOnly = defs.some((d) => d.visible && d.readOnly)
      ? (await assertAdmin("update")).ok
      : false;
    return { defs, canEditReadOnly };
  } catch (error) {
    unstable_rethrow(error); // let Next.js's own signals (dynamic rendering, redirects) through
    console.error("[components/custom-fields/load]", error);
    return { defs: [], canEditReadOnly: false };
  }
}

async function loadLayout(entity: CustomEntity): Promise<FormLayout | null> {
  try {
    const result = await getEffectiveFormLayout(entity);
    return result.ok ? result.data : null;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[components/custom-fields/load:layout]", error);
    return null;
  }
}

/** For add/edit forms: the custom fields plus the form layout that applies to this user. */
export async function loadFormSetup(entity: CustomEntity): Promise<CustomFieldSetup> {
  const [setup, layout] = await Promise.all([loadCustomFields(entity), loadLayout(entity)]);
  return { ...setup, layout };
}
