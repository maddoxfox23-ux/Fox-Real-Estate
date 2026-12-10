import { unstable_rethrow } from "next/navigation";
import { listCustomFieldDefs } from "@/actions/custom-fields";
import { assertAdmin } from "@/lib/auth/require-admin";
import type { CustomEntity, CustomFieldDef } from "@/lib/validations/custom-fields-types";

/** Server-only helper for pages. Never import from a "use client" file (types are fine). */
export type CustomFieldSetup = {
  defs: CustomFieldDef[];
  /** Admins may change read-only fields; everyone else sees them locked. */
  canEditReadOnly: boolean;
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
