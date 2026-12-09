"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth/require-admin";
import { requireRecentAuth } from "@/lib/auth/reverification";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAccountBookingSettings, saveAccountBookingSettings } from "@/actions/booking-settings";
import { listProperties } from "@/actions/properties";
import {
  CONFIG_KEYS,
  setFeatureFlagSchema,
  type AccountSettingsSummary,
  type FeatureFlagRow,
  type PropertyGuestSettingsStatus,
  type SettingsOverview,
  type SystemHealth,
} from "@/lib/validations/admin-settings";
import {
  accountBookingSettingsSchema,
  settingsFieldErrors,
  type AccountBookingSettingsInput,
} from "@/lib/validations/booking-settings";
import { FEATURE_FLAGS, findFeatureFlag } from "@/lib/validations/feature-flags";
import type { ActionResult } from "@/lib/validations/result";
import type { AdminSystemHealth } from "@/src/types/supabase";

type DbError = { code?: string; message?: string };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";
const UNKNOWN_FLAG = "Unknown feature flag";

/** Maps database error codes to friendly text. Raw database messages are logged, never returned. */
function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/admin-settings:${context}]`, error);
  switch (error.code) {
    case "42501":
      return "You don't have permission to do that";
    case "28000":
      return "Not signed in";
    case "23514":
      return "Some values are out of range. Please check them and try again.";
    default:
      return GENERIC_ERROR;
  }
}

function revalidateSettings(): void {
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/audit");
}

function isHealthShape(value: unknown): value is AdminSystemHealth {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    v.db === "ok" &&
    typeof v.emails === "object" &&
    v.emails !== null &&
    typeof v.holds === "object" &&
    v.holds !== null &&
    "lastStripeEvent" in v &&
    "jobs" in v
  );
}

/** Presence only (true = set and non-empty). Values are never read into the result. */
function configPresence(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const key of CONFIG_KEYS) {
    const value = process.env[key];
    out[key] = typeof value === "string" && value.trim() !== "";
  }
  return out;
}

export async function getSystemHealth(): Promise<ActionResult<SystemHealth>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_system_health", {
      p_account_id: access.data.accountId,
    });
    if (error) return { ok: false, error: friendlyError("getSystemHealth", error) };
    if (!isHealthShape(data)) {
      console.error("[actions/admin-settings:getSystemHealth] unexpected health shape");
      return { ok: false, error: GENERIC_ERROR };
    }
    return {
      ok: true,
      data: { ...data, config: access.data.isPlatformAdmin ? configPresence() : null },
    };
  } catch (error) {
    console.error("[actions/admin-settings:getSystemHealth]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getSettingsOverview(): Promise<ActionResult<SettingsOverview>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  try {
    // Account settings and the property list come from the existing actions (no duplicated logic).
    const [accountResult, propertiesResult] = await Promise.all([
      getAccountBookingSettings(),
      listProperties(),
    ]);
    if (!accountResult.ok) return accountResult;
    if (!propertiesResult.ok) return propertiesResult;

    const supabase = await createSupabaseServerClient();
    const { data: rows, error } = await supabase
      .from("property_booking_settings")
      .select(
        "property_id, timezone, pre_arrival_enabled, checkin_instructions_enabled, thank_you_enabled, checkin_instructions, full_refund_days, partial_refund_days, partial_refund_percent",
      )
      .eq("account_id", access.data.accountId);
    if (error) return { ok: false, error: friendlyError("getSettingsOverview", error) };

    const byProperty = new Map(rows.map((row) => [row.property_id, row]));
    const properties: PropertyGuestSettingsStatus[] = propertiesResult.data.map((property) => {
      const row = byProperty.get(property.id);
      return {
        propertyId: property.id,
        name: property.title ?? property.name,
        propertyType: property.property_type,
        status: property.status,
        isPublished: property.is_published,
        hasSettings: row !== undefined,
        timezone: row?.timezone ?? null,
        preArrivalEnabled: row?.pre_arrival_enabled ?? null,
        checkinInstructionsEnabled: row?.checkin_instructions_enabled ?? null,
        thankYouEnabled: row?.thank_you_enabled ?? null,
        hasCheckinInstructions: !!row?.checkin_instructions && row.checkin_instructions.trim() !== "",
        fullRefundDays: row?.full_refund_days ?? null,
        partialRefundDays: row?.partial_refund_days ?? null,
        partialRefundPercent: row?.partial_refund_percent ?? null,
      };
    });

    const account: AccountSettingsSummary = {
      notifyOwnerOnBooking: accountResult.data.notifyOwnerOnBooking,
      ownerNotificationEmail: accountResult.data.ownerNotificationEmail,
      guestDataRetentionMonths: accountResult.data.guestDataRetentionMonths,
    };
    return { ok: true, data: { canUpdate: access.data.canUpdate, account, properties } };
  } catch (error) {
    console.error("[actions/admin-settings:getSettingsOverview]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Thin wrapper over saveAccountBookingSettings for the hub: admin.update + recent password re-entry first,
 * then the SAME existing action (same validation, same table, same RLS: settings.update).
 */
export async function saveAdminAccountSettings(
  input: AccountBookingSettingsInput,
): Promise<ActionResult<AccountSettingsSummary>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;

  const parsed = accountBookingSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: FIX_FIELDS, fieldErrors: settingsFieldErrors(parsed.error.issues) };
  }

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const result = await saveAccountBookingSettings(parsed.data);
  if (!result.ok) return result;
  revalidateSettings();
  revalidatePath("/account");
  return {
    ok: true,
    data: {
      notifyOwnerOnBooking: result.data.notifyOwnerOnBooking,
      ownerNotificationEmail: result.data.ownerNotificationEmail,
      guestDataRetentionMonths: result.data.guestDataRetentionMonths,
    },
  };
}

export async function listFeatureFlags(): Promise<ActionResult<FeatureFlagRow[]>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  // Nothing registered: no database call, and the UI hides the section.
  if (FEATURE_FLAGS.length === 0) return { ok: true, data: [] };

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("feature_flags")
      .select("key, enabled, updated_at")
      .eq("account_id", access.data.accountId);
    if (error) return { ok: false, error: friendlyError("listFeatureFlags", error) };

    const stored = new Map(data.map((row) => [row.key, row]));
    return {
      ok: true,
      data: FEATURE_FLAGS.map((flag) => {
        const row = stored.get(flag.key);
        return {
          ...flag,
          enabled: row ? row.enabled : flag.default,
          isSet: row !== undefined,
          updatedAt: row?.updated_at ?? null,
        };
      }),
    };
  } catch (error) {
    console.error("[actions/admin-settings:listFeatureFlags]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function setFeatureFlag(
  key: string,
  enabled: boolean,
): Promise<ActionResult<FeatureFlagRow>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;

  const parsed = setFeatureFlagSchema.safeParse({ key, enabled });
  if (!parsed.success) return { ok: false, error: UNKNOWN_FLAG };
  const definition = findFeatureFlag(parsed.data.key);
  if (!definition) return { ok: false, error: UNKNOWN_FLAG };

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("feature_flags")
      .upsert(
        { account_id: access.data.accountId, key: definition.key, enabled: parsed.data.enabled },
        { onConflict: "account_id,key" },
      )
      .select("key, enabled, updated_at")
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("setFeatureFlag", error) };
    if (!data) return { ok: false, error: GENERIC_ERROR };

    revalidateSettings();
    return {
      ok: true,
      data: { ...definition, enabled: data.enabled, isSet: true, updatedAt: data.updated_at },
    };
  } catch (error) {
    console.error("[actions/admin-settings:setFeatureFlag]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
