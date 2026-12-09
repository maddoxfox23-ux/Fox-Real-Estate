"use server";

import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import {
  accountBookingSettingsSchema,
  propertyBookingSettingsSchema,
  settingsFieldErrors,
  type AccountBookingSettings,
  type AccountBookingSettingsInput,
  type PropertyBookingSettings,
  type PropertyBookingSettingsInput,
} from "@/lib/validations/booking-settings";
import type { Tables } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";
const PROPERTY_NOT_FOUND = "Property not found";
const PARTIAL_EXCEEDS_FULL = "Partial refund days cannot exceed full refund days";

type DbError = { code?: string; message?: string };
type PropertySettingsRow = Tables<"property_booking_settings">;
type AccountSettingsRow = Tables<"booking_settings">;

function dbError(context: string, error: DbError): ActionResult<never> {
  console.error(`[actions/booking-settings:${context}]`, error);
  if (error.code === "42501") return { ok: false, error: "You don't have permission to do that" };
  if (error.code === "23514") {
    if (error.message?.includes("partial_le_full")) {
      return {
        ok: false,
        error: PARTIAL_EXCEEDS_FULL,
        fieldErrors: { partialRefundDays: [PARTIAL_EXCEEDS_FULL] },
      };
    }
    return { ok: false, error: "Some values are out of range. Please check them and try again." };
  }
  return { ok: false, error: GENERIC_ERROR };
}

function toPropertySettings(row: PropertySettingsRow): PropertyBookingSettings {
  return {
    timezone: row.timezone,
    checkinInstructions: row.checkin_instructions,
    preArrivalEnabled: row.pre_arrival_enabled,
    checkinInstructionsEnabled: row.checkin_instructions_enabled,
    thankYouEnabled: row.thank_you_enabled,
    preArrivalDaysBefore: row.pre_arrival_days_before,
    preArrivalSendHour: row.pre_arrival_send_hour,
    checkinInstructionsDaysBefore: row.checkin_instructions_days_before,
    checkinInstructionsSendHour: row.checkin_instructions_send_hour,
    thankYouDaysAfter: row.thank_you_days_after,
    thankYouSendHour: row.thank_you_send_hour,
    templates: {
      confirmation: row.confirmation_template,
      preArrival: row.pre_arrival_template,
      checkinInstructions: row.checkin_instructions_template,
      thankYou: row.thank_you_template,
      cancellation: row.cancellation_template,
    },
    fullRefundDays: row.full_refund_days,
    partialRefundDays: row.partial_refund_days,
    partialRefundPercent: row.partial_refund_percent,
  };
}

function toAccountSettings(row: AccountSettingsRow): AccountBookingSettings {
  return {
    notifyOwnerOnBooking: row.notify_owner_on_booking,
    ownerNotificationEmail: row.owner_notification_email,
    guestDataRetentionMonths: row.guest_data_retention_months,
  };
}

export async function getPropertyBookingSettings(
  propertyId: string,
): Promise<ActionResult<PropertyBookingSettings>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(propertyId).success) return { ok: false, error: PROPERTY_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("property_booking_settings")
      .select("*")
      .eq("property_id", propertyId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (error) return dbError("getPropertyBookingSettings", error);
    if (!data) return { ok: false, error: PROPERTY_NOT_FOUND };
    return { ok: true, data: toPropertySettings(data) };
  } catch (error) {
    console.error("[actions/booking-settings:getPropertyBookingSettings]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function savePropertyBookingSettings(
  propertyId: string,
  input: PropertyBookingSettingsInput,
): Promise<ActionResult<PropertyBookingSettings>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(propertyId).success) return { ok: false, error: PROPERTY_NOT_FOUND };

  const parsed = propertyBookingSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: FIX_FIELDS, fieldErrors: settingsFieldErrors(parsed.error.issues) };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("property_booking_settings")
      .update({
        timezone: v.timezone,
        checkin_instructions: v.checkinInstructions,
        pre_arrival_enabled: v.preArrivalEnabled,
        checkin_instructions_enabled: v.checkinInstructionsEnabled,
        thank_you_enabled: v.thankYouEnabled,
        pre_arrival_days_before: v.preArrivalDaysBefore,
        pre_arrival_send_hour: v.preArrivalSendHour,
        checkin_instructions_days_before: v.checkinInstructionsDaysBefore,
        checkin_instructions_send_hour: v.checkinInstructionsSendHour,
        thank_you_days_after: v.thankYouDaysAfter,
        thank_you_send_hour: v.thankYouSendHour,
        confirmation_template: v.templates.confirmation,
        pre_arrival_template: v.templates.preArrival,
        checkin_instructions_template: v.templates.checkinInstructions,
        thank_you_template: v.templates.thankYou,
        cancellation_template: v.templates.cancellation,
        full_refund_days: v.fullRefundDays,
        partial_refund_days: v.partialRefundDays,
        partial_refund_percent: v.partialRefundPercent,
      })
      .eq("property_id", propertyId)
      .eq("account_id", current.data.id)
      .select("*")
      .maybeSingle();
    if (error) return dbError("savePropertyBookingSettings", error);
    if (!data) return { ok: false, error: PROPERTY_NOT_FOUND };
    return { ok: true, data: toPropertySettings(data) };
  } catch (error) {
    console.error("[actions/booking-settings:savePropertyBookingSettings]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getAccountBookingSettings(): Promise<ActionResult<AccountBookingSettings>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_settings")
      .select("*")
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (error) return dbError("getAccountBookingSettings", error);
    // Defaults match the database when no row exists yet.
    if (!data) {
      return {
        ok: true,
        data: { notifyOwnerOnBooking: true, ownerNotificationEmail: null, guestDataRetentionMonths: 24 },
      };
    }
    return { ok: true, data: toAccountSettings(data) };
  } catch (error) {
    console.error("[actions/booking-settings:getAccountBookingSettings]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function saveAccountBookingSettings(
  input: AccountBookingSettingsInput,
): Promise<ActionResult<AccountBookingSettings>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = accountBookingSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: FIX_FIELDS, fieldErrors: settingsFieldErrors(parsed.error.issues) };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_settings")
      .upsert(
        {
          account_id: current.data.id,
          notify_owner_on_booking: v.notifyOwnerOnBooking,
          owner_notification_email: v.ownerNotificationEmail,
          guest_data_retention_months: v.guestDataRetentionMonths,
        },
        { onConflict: "account_id" },
      )
      .select("*")
      .maybeSingle();
    if (error) return dbError("saveAccountBookingSettings", error);
    if (!data) return { ok: false, error: GENERIC_ERROR };
    return { ok: true, data: toAccountSettings(data) };
  } catch (error) {
    console.error("[actions/booking-settings:saveAccountBookingSettings]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
