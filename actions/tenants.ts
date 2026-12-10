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
import { tenantFormSchema, type TenantFormInput } from "@/lib/validations/tenant";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { Tables } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type Tenant = Tables<"tenants">;

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Tenant not found";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/tenants:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function revalidateTenants(): void {
  revalidatePath("/tenants");
  revalidatePath("/leases");
}

export async function listTenants(): Promise<ActionResult<Tenant[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("tenants")
      .select()
      .eq("account_id", current.data.id)
      .order("full_name", { ascending: true });
    if (error) return { ok: false, error: friendlyError("listTenants", error) };
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/tenants:listTenants]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getTenant(
  id: string,
): Promise<ActionResult<Tenant & { customValues: CustomValues }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("tenants")
      .select()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("getTenant", error) };
    if (!data) return { ok: false, error: NOT_FOUND };
    return { ok: true, data: { ...data, customValues: toCustomValues(data.custom_values) } };
  } catch (error) {
    console.error("[actions/tenants:getTenant]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createTenant(
  input: WithCustomValues<TenantFormInput>,
): Promise<ActionResult<Tenant>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = tenantFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "tenants",
      input.customValues,
      null,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("tenants")
      .insert({
        ...parsed.data,
        account_id: current.data.id,
        created_by: userId,
        ...(custom.values && { custom_values: custom.values }),
      })
      .select()
      .single();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "tenants", error);
      return failure ?? { ok: false, error: friendlyError("createTenant", error) };
    }

    revalidateTenants();
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/tenants:createTenant]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateTenant(
  id: string,
  input: WithCustomValues<TenantFormInput>,
): Promise<ActionResult<Tenant>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  const parsed = tenantFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    let customValues: CustomValues | undefined;
    if (input.customValues !== undefined) {
      const { data: existing, error: existingError } = await supabase
        .from("tenants")
        .select("custom_values")
        .eq("id", id)
        .eq("account_id", current.data.id)
        .maybeSingle();
      if (existingError) return { ok: false, error: friendlyError("updateTenant", existingError) };
      if (!existing) return { ok: false, error: NOT_FOUND };
      const custom = await prepareCustomValues(
        supabase,
        current.data.id,
        "tenants",
        input.customValues,
        existing,
      );
      if (!custom.ok) return custom;
      customValues = custom.values;
    }

    const { data, error } = await supabase
      .from("tenants")
      .update({ ...parsed.data, ...(customValues && { custom_values: customValues }) })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "tenants", error);
      return failure ?? { ok: false, error: friendlyError("updateTenant", error) };
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateTenants();
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/tenants:updateTenant]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteTenant(id: string): Promise<ActionResult<Tenant>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("tenants")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      if (error.code === "23503") {
        console.error("[actions/tenants:deleteTenant]", error);
        return {
          ok: false,
          error: "This tenant is on a lease. Delete or reassign the lease first.",
        };
      }
      return { ok: false, error: friendlyError("deleteTenant", error) };
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateTenants();
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/tenants:deleteTenant]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
