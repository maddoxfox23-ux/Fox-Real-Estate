"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import {
  bookingPaymentFormSchema,
  type BookingPayment,
  type BookingPaymentFormInput,
} from "@/lib/validations/booking-payment";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const BOOKING_NOT_FOUND = "Booking not found";
const PAYMENT_NOT_FOUND = "Payment not found";
const OWNERS_ONLY = "Only an account owner can delete payments";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/booking-payments:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function revalidatePayments(bookingId: string): void {
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/bookings");
  revalidatePath("/dashboard");
}

export async function listBookingPayments(
  bookingId: string,
): Promise<ActionResult<BookingPayment[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, error: BOOKING_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_payments")
      .select()
      .eq("account_id", current.data.id)
      .eq("booking_id", bookingId)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: friendlyError("listBookingPayments", error) };
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/booking-payments:listBookingPayments]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createBookingPayment(
  bookingId: string,
  input: BookingPaymentFormInput,
): Promise<ActionResult<BookingPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, error: BOOKING_NOT_FOUND };

  const parsed = bookingPaymentFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("id")
      .eq("id", bookingId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (bookingError) {
      return { ok: false, error: friendlyError("createBookingPayment", bookingError) };
    }
    if (!booking) return { ok: false, error: BOOKING_NOT_FOUND };

    const { data, error } = await supabase
      .from("booking_payments")
      .insert({
        account_id: current.data.id,
        created_by: userId,
        booking_id: bookingId,
        amount_cents: v.amount,
        paid_on: v.paid_on,
        kind: v.kind,
        method: v.method,
        note: v.note,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "23503") {
        console.error("[actions/booking-payments:createBookingPayment]", error);
        return { ok: false, error: BOOKING_NOT_FOUND };
      }
      return { ok: false, error: friendlyError("createBookingPayment", error) };
    }

    revalidatePayments(bookingId);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/booking-payments:createBookingPayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateBookingPayment(
  id: string,
  input: BookingPaymentFormInput,
): Promise<ActionResult<BookingPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: PAYMENT_NOT_FOUND };

  const parsed = bookingPaymentFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_payments")
      .update({
        amount_cents: v.amount,
        paid_on: v.paid_on,
        kind: v.kind,
        method: v.method,
        note: v.note,
      })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("updateBookingPayment", error) };
    if (!data) return { ok: false, error: PAYMENT_NOT_FOUND };

    revalidatePayments(data.booking_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/booking-payments:updateBookingPayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteBookingPayment(id: string): Promise<ActionResult<BookingPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNERS_ONLY };
    if (!z.uuid().safeParse(id).success) return { ok: false, error: PAYMENT_NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_payments")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("deleteBookingPayment", error) };
    // RLS silently filters non-owner deletes, so 0 rows means missing or not permitted.
    if (!data) return { ok: false, error: OWNERS_ONLY };

    revalidatePayments(data.booking_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/booking-payments:deleteBookingPayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
