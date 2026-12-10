"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  customValuesDbError,
  prepareCustomValues,
  toCustomValues,
} from "@/lib/supabase/custom-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import { getCurrentAccount } from "@/actions/accounts";
import { propertyFormSchema, type PropertyFormInput } from "@/lib/validations/property";
import { planLimitMessage } from "@/lib/validations/billing";
import type { Enums, Tables } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type Property = Tables<"properties">;
type PropertyType = Enums<"property_type">;

const GENERIC_ERROR = "Something went wrong. Please try again.";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/properties:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return limit;
  if (error.code === "42501") return "You don't have permission to do that";
  if (error.code === "22P02") return "Invalid property id";
  return GENERIC_ERROR;
}

function fieldErrorsFrom(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export async function listProperties(): Promise<ActionResult<Property[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("properties")
      .select()
      .eq("account_id", current.data.id)
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: friendlyError("listProperties", error) };
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/properties:listProperties]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getProperty(
  id: string,
): Promise<ActionResult<Property & { customValues: CustomValues }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("properties").select().eq("id", id).maybeSingle();
    if (error) return { ok: false, error: friendlyError("getProperty", error) };
    if (!data) return { ok: false, error: "Property not found" };
    return { ok: true, data: { ...data, customValues: toCustomValues(data.custom_values) } };
  } catch (error) {
    console.error("[actions/properties:getProperty]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Portfolio totals. Properties with status "sold" are EXCLUDED from every
 * figure (totals, propertyCount and countByType).
 */
export async function getPortfolioSummary(): Promise<
  ActionResult<{
    totalCurrentValue: number;
    totalPurchasePrice: number;
    propertyCount: number;
    countByType: Record<PropertyType, number>;
  }>
> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("properties")
      .select("purchase_price, current_value, property_type")
      .eq("account_id", current.data.id)
      .neq("status", "sold");
    if (error) return { ok: false, error: friendlyError("getPortfolioSummary", error) };

    const countByType: Record<PropertyType, number> = {
      long_term_rental: 0,
      short_term_rental: 0,
      personal_holding: 0,
    };
    let totalCurrentValue = 0;
    let totalPurchasePrice = 0;
    for (const row of data) {
      totalCurrentValue += Number(row.current_value ?? 0);
      totalPurchasePrice += Number(row.purchase_price ?? 0);
      countByType[row.property_type] += 1;
    }
    return {
      ok: true,
      data: { totalCurrentValue, totalPurchasePrice, propertyCount: data.length, countByType },
    };
  } catch (error) {
    console.error("[actions/properties:getPortfolioSummary]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createProperty(
  input: WithCustomValues<PropertyFormInput>,
): Promise<ActionResult<Property>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = propertyFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "properties",
      input.customValues,
      null,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("properties")
      .insert({
        ...parsed.data,
        account_id: current.data.id,
        created_by: userId,
        ...(custom.values && { custom_values: custom.values }),
      })
      .select()
      .single();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "properties", error);
      return failure ?? { ok: false, error: friendlyError("createProperty", error) };
    }

    revalidatePath("/dashboard");
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/properties:createProperty]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateProperty(
  id: string,
  input: WithCustomValues<PropertyFormInput>,
): Promise<ActionResult<Property>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = propertyFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    let customValues: CustomValues | undefined;
    let accountId = "";
    if (input.customValues !== undefined) {
      const { data: existing, error: existingError } = await supabase
        .from("properties")
        .select("account_id, custom_values")
        .eq("id", id)
        .maybeSingle();
      if (existingError) return { ok: false, error: friendlyError("updateProperty", existingError) };
      if (!existing) return { ok: false, error: "Property not found" };
      accountId = existing.account_id;
      const custom = await prepareCustomValues(
        supabase,
        accountId,
        "properties",
        input.customValues,
        existing,
      );
      if (!custom.ok) return custom;
      customValues = custom.values;
    }

    const { data, error } = await supabase
      .from("properties")
      .update({ ...parsed.data, ...(customValues && { custom_values: customValues }) })
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) {
      // Value errors only come from a write that included custom_values, so accountId is set.
      const failure = await customValuesDbError(supabase, accountId, "properties", error);
      return failure ?? { ok: false, error: friendlyError("updateProperty", error) };
    }
    if (!data) return { ok: false, error: "Property not found" };

    revalidatePath("/dashboard");
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/properties:updateProperty]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteProperty(id: string): Promise<ActionResult<Property>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("properties")
      .delete()
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) {
      if (error.code === "23503") {
        console.error("[actions/properties:deleteProperty]", error);
        return { ok: false, error: "This property has leases, bookings or expenses. Delete them first." };
      }
      return { ok: false, error: friendlyError("deleteProperty", error) };
    }
    if (!data) return { ok: false, error: "Property not found" };

    revalidatePath("/dashboard");
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/properties:deleteProperty]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
