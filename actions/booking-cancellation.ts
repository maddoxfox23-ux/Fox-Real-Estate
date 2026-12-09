"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe/client";
import { getCurrentAccount } from "@/actions/accounts";
import {
  cancellationChoiceSchema,
  type BookingEmailLogEntry,
  type CancelBookingResult,
  type CancellationChoice,
  type CancellationPreview,
} from "@/lib/validations/booking-cancellation";
import type { ActionResult } from "@/lib/validations/result";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Booking not found";
const DEFAULT_POLICY = { fullRefundDays: 7, partialRefundDays: 2, partialRefundPercent: 50 };

type DbError = { code?: string; message?: string };

function friendly(context: string, error: DbError): string {
  console.error(`[actions/booking-cancellation:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

/** Today's date ("YYYY-MM-DD") in the given IANA time zone. */
function todayIn(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

type VisibleBooking = {
  id: string;
  property_id: string;
  status: string;
  check_in: string;
  source: string;
};

/** Reads the booking through the signed-in user's RLS client; null when they cannot see it. */
async function loadVisibleBooking(
  accountId: string,
  bookingId: string,
): Promise<ActionResult<VisibleBooking | null>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bookings")
    .select("id, property_id, status, check_in, source")
    .eq("id", bookingId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) return { ok: false, error: friendly("loadVisibleBooking", error) };
  return { ok: true, data };
}

async function loadPolicy(
  propertyId: string,
  accountId: string,
): Promise<ActionResult<CancellationPreview["policy"]>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("property_booking_settings")
    .select("full_refund_days, partial_refund_days, partial_refund_percent")
    .eq("property_id", propertyId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) return { ok: false, error: friendly("loadPolicy", error) };
  if (!data) return { ok: true, data: DEFAULT_POLICY };
  return {
    ok: true,
    data: {
      fullRefundDays: data.full_refund_days,
      partialRefundDays: data.partial_refund_days,
      partialRefundPercent: data.partial_refund_percent,
    },
  };
}

type RefundFacts = {
  paymentIntentId: string | null;
  paidCents: number;
  refundedCents: number;
  refundableCents: number;
  policyRefundCents: number;
  daysUntilCheckIn: number;
};

/** Admin client use is confined to these two RPCs, and only after the booking was verified via RLS. */
async function loadRefundFacts(bookingId: string): Promise<ActionResult<RefundFacts | null>> {
  const admin = createSupabaseAdminClient();
  const { data: ctx, error: ctxError } = await admin.rpc("get_booking_refund_context", {
    p_booking_id: bookingId,
  });
  if (ctxError) return { ok: false, error: friendly("get_booking_refund_context", ctxError) };
  const row = ctx?.[0];
  if (!row) return { ok: true, data: null };

  const today = todayIn(row.property_timezone);
  const { data: policyCents, error: policyError } = await admin.rpc("compute_refund_cents", {
    p_booking_id: bookingId,
    p_as_of: today,
  });
  if (policyError) return { ok: false, error: friendly("compute_refund_cents", policyError) };

  return {
    ok: true,
    data: {
      paymentIntentId: row.stripe_payment_intent_id,
      paidCents: Number(row.paid_cents),
      refundedCents: Number(row.refunded_cents),
      refundableCents: Number(row.refundable_cents),
      policyRefundCents: Number(policyCents ?? 0),
      daysUntilCheckIn: daysBetween(today, row.check_in),
    },
  };
}

export async function getCancellationPreview(
  bookingId: string,
): Promise<ActionResult<CancellationPreview>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const booking = await loadVisibleBooking(current.data.id, bookingId);
    if (!booking.ok) return booking;
    if (!booking.data) return { ok: false, error: NOT_FOUND };

    const policy = await loadPolicy(booking.data.property_id, current.data.id);
    if (!policy.ok) return policy;

    const isOnline = booking.data.source === "public";
    const base: CancellationPreview = {
      isOnline,
      status: booking.data.status,
      checkIn: booking.data.check_in,
      paidCents: 0,
      refundedCents: 0,
      refundableCents: 0,
      policyRefundCents: 0,
      daysUntilCheckIn: daysBetween(todayIn("UTC"), booking.data.check_in),
      policy: policy.data,
    };
    if (!isOnline) return { ok: true, data: base };

    const facts = await loadRefundFacts(bookingId);
    if (!facts.ok) return facts;
    if (!facts.data) return { ok: true, data: base };

    return {
      ok: true,
      data: {
        ...base,
        paidCents: facts.data.paidCents,
        refundedCents: facts.data.refundedCents,
        refundableCents: facts.data.refundableCents,
        policyRefundCents: facts.data.policyRefundCents,
        daysUntilCheckIn: facts.data.daysUntilCheckIn,
      },
    };
  } catch (error) {
    console.error("[actions/booking-cancellation:getCancellationPreview]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

const STRIPE_DASHBOARD_WARNING =
  "The booking was cancelled, but the refund could not be completed. Please refund this payment in the Stripe dashboard.";

export async function cancelBookingWithRefund(
  bookingId: string,
  choice: CancellationChoice,
): Promise<ActionResult<CancelBookingResult>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, error: NOT_FOUND };
  const parsedChoice = cancellationChoiceSchema.safeParse(choice);
  if (!parsedChoice.success) return { ok: false, error: "Choose a refund option" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const booking = await loadVisibleBooking(current.data.id, bookingId);
    if (!booking.ok) return booking;
    if (!booking.data) return { ok: false, error: NOT_FOUND };
    const { status, source } = booking.data;
    const isOnline = source === "public";

    if (status !== "confirmed" && status !== "cancelled") {
      return { ok: false, error: "Only confirmed bookings can be cancelled." };
    }

    // Work out the refund first so a lookup failure leaves the booking untouched.
    let amountCents = 0;
    let paymentIntentId: string | null = null;
    if (isOnline) {
      const facts = await loadRefundFacts(bookingId);
      if (!facts.ok) return facts;
      if (facts.data) {
        paymentIntentId = facts.data.paymentIntentId;
        amountCents =
          parsedChoice.data === "policy"
            ? facts.data.policyRefundCents
            : parsedChoice.data === "full"
              ? facts.data.refundableCents
              : 0;
      }
    }

    const supabase = await createSupabaseServerClient();
    if (status !== "cancelled") {
      const { data: updated, error: updateError } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", bookingId)
        .eq("account_id", current.data.id)
        .select("id")
        .maybeSingle();
      if (updateError) return { ok: false, error: friendly("cancel update", updateError) };
      if (!updated) return { ok: false, error: NOT_FOUND };
    }

    revalidatePath("/bookings");
    revalidatePath(`/bookings/${bookingId}`);
    revalidatePath("/dashboard");
    revalidatePath(`/properties/${booking.data.property_id}/calendar`);

    if (amountCents <= 0) return { ok: true, data: { refundedCents: 0 } };
    if (!paymentIntentId) {
      console.error("[actions/booking-cancellation:cancel] no payment intent to refund", { bookingId });
      return { ok: true, data: { refundedCents: 0, warning: STRIPE_DASHBOARD_WARNING } };
    }

    let stripeRefundId: string;
    try {
      const refund = await getStripe().refunds.create(
        {
          payment_intent: paymentIntentId,
          amount: amountCents,
          metadata: { booking_id: bookingId },
        },
        { idempotencyKey: `cancel-${bookingId}-${amountCents}` },
      );
      stripeRefundId = refund.id;
    } catch (stripeError) {
      console.error("[actions/booking-cancellation:cancel] STRIPE REFUND FAILED, refund manually", {
        bookingId,
        paymentIntentId,
        amountCents,
        error: stripeError instanceof Error ? stripeError.message : "unknown",
      });
      return { ok: true, data: { refundedCents: 0, warning: STRIPE_DASHBOARD_WARNING } };
    }

    const admin = createSupabaseAdminClient();
    const { data: recorded, error: recordError } = await admin.rpc("record_booking_refund", {
      p_booking_id: bookingId,
      p_amount_cents: amountCents,
      p_stripe_refund_id: stripeRefundId,
      p_reason: `Cancelled by staff (${parsedChoice.data})`,
    });
    const result = recorded?.[0]?.result;
    if (recordError || (result !== "recorded" && result !== "duplicate")) {
      console.error("[actions/booking-cancellation:cancel] refund issued but not recorded", {
        bookingId,
        stripeRefundId,
        result: result ?? null,
        error: recordError?.message ?? null,
      });
      return {
        ok: true,
        data: {
          refundedCents: amountCents,
          warning:
            "The refund was sent to the guest, but it could not be recorded in the app. Check the Stripe dashboard.",
        },
      };
    }

    return { ok: true, data: { refundedCents: amountCents } };
  } catch (error) {
    console.error("[actions/booking-cancellation:cancelBookingWithRefund]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getBookingEmailLog(
  bookingId: string,
): Promise<ActionResult<BookingEmailLogEntry[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("booking_emails")
      .select("email_type, status, sent_at, attempts")
      .eq("booking_id", bookingId)
      .eq("account_id", current.data.id)
      .order("created_at", { ascending: true });
    if (error) return { ok: false, error: friendly("getBookingEmailLog", error) };

    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        emailType: row.email_type,
        status: row.status,
        sentAt: row.sent_at,
        attempts: row.attempts,
      })),
    };
  } catch (error) {
    console.error("[actions/booking-cancellation:getBookingEmailLog]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
