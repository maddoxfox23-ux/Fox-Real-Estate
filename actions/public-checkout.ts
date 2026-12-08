"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe/client";
import {
  checkoutSchema,
  type BookingConfirmation,
  type BookingConfirmationStatus,
  type CheckoutInput,
} from "@/lib/validations/checkout";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

// Public (signed-out) checkout. No auth(). Uses the confined service-role client
// ONLY to call the service-role RPCs; prices always come from the database hold.

const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIX_FIELDS = "Please fix the highlighted fields";

/**
 * Hold/expiry choice: Stripe requires a Checkout Session to live at least 30 minutes.
 * The DB hold is 32 minutes and the Stripe session expires 31 minutes after creation,
 * so Stripe's expiry always falls inside the hold (a late "expired" event releases a
 * hold that is about to lapse anyway) and the session is never shorter than Stripe's minimum.
 */
const HOLD_MINUTES = 32;
const STRIPE_SESSION_MINUTES = 31;

const ERROR_MESSAGES: Record<string, string> = {
  dates_unavailable: "Those dates were just taken. Please pick different dates.",
  rate_limited: "Too many attempts. Please try again later.",
  dates_in_past: "Check-in can't be in the past. Please pick later dates.",
  too_many_nights: "That's more nights than we can book online (60 at most). Please choose a shorter stay.",
  too_many_guests: "That's more guests than this stay allows. Please reduce the number of guests.",
  not_found: "This stay isn't available for booking.",
  invalid_dates: "Check-out must be after check-in.",
  invalid_input: "Please check your details and try again.",
};

const CONFIRMATION_STATUSES: readonly BookingConfirmationStatus[] = [
  "confirmed",
  "pending_payment",
  "expired",
  "cancelled",
];

function isConfirmationStatus(value: string): value is BookingConfirmationStatus {
  return (CONFIRMATION_STATUSES as readonly string[]).includes(value);
}

async function hashedClientIp(): Promise<string | null> {
  const h = await headers();
  const first = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!first) return null;
  return createHash("sha256").update(first).digest("hex");
}

function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) throw new Error("Missing configuration: NEXT_PUBLIC_SITE_URL must be set.");
  return raw.replace(/\/+$/, "");
}

export async function createCheckout(input: CheckoutInput): Promise<ActionResult<{ url: string }>> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  // Honeypot: bots fill the hidden field. Fail generically without touching the database.
  if (v.website && v.website.trim() !== "") {
    return { ok: false, error: GENERIC_ERROR };
  }

  let bookingId: string | null = null;
  const admin = (() => {
    try {
      return createSupabaseAdminClient();
    } catch (error) {
      console.error("[actions/public-checkout:createCheckout] admin client", error);
      return null;
    }
  })();
  if (!admin) return { ok: false, error: GENERIC_ERROR };

  try {
    // Fail on missing configuration before a hold is created.
    const stripe = getStripe();
    const baseUrl = siteUrl();

    const ipHash = await hashedClientIp();
    const { data, error } = await admin.rpc("create_public_booking_hold", {
      p_slug: v.slug,
      p_check_in: v.checkIn,
      p_check_out: v.checkOut,
      p_guests: v.guests,
      p_name: v.name,
      p_email: v.email,
      p_phone: v.phone && v.phone !== "" ? v.phone : null,
      p_hold_minutes: HOLD_MINUTES,
      p_ip_hash: ipHash,
    });
    if (error) {
      console.error("[actions/public-checkout:createCheckout] hold", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    const hold = data?.[0];
    if (!hold) {
      console.error("[actions/public-checkout:createCheckout] hold returned no row");
      return { ok: false, error: GENERIC_ERROR };
    }
    if (hold.error_code) {
      return { ok: false, error: ERROR_MESSAGES[hold.error_code] ?? GENERIC_ERROR };
    }
    if (
      !hold.booking_id ||
      hold.nights === null ||
      hold.nightly_rate_cents === null ||
      hold.cleaning_fee_cents === null ||
      hold.tax_cents === null ||
      hold.total_cents === null
    ) {
      console.error("[actions/public-checkout:createCheckout] incomplete hold row");
      return { ok: false, error: GENERIC_ERROR };
    }
    bookingId = hold.booking_id;

    const nights = Number(hold.nights);
    const nightlyRateCents = Number(hold.nightly_rate_cents);
    const cleaningFeeCents = Number(hold.cleaning_fee_cents);
    const taxCents = Number(hold.tax_cents);
    const totalCents = Number(hold.total_cents);
    const title = hold.property_title ?? "Stay";

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      {
        quantity: nights,
        price_data: {
          currency: "usd",
          unit_amount: nightlyRateCents,
          product_data: { name: `${title}: ${nights} ${nights === 1 ? "night" : "nights"}` },
        },
      },
    ];
    if (cleaningFeeCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: cleaningFeeCents,
          product_data: { name: "Cleaning fee" },
        },
      });
    }
    if (taxCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: taxCents,
          product_data: { name: "Taxes" },
        },
      });
    }

    const lineTotal = nights * nightlyRateCents + cleaningFeeCents + taxCents;
    if (lineTotal !== totalCents) {
      console.error("[actions/public-checkout:createCheckout] line items do not sum to total", {
        bookingId,
      });
      await releaseQuietly(admin, bookingId);
      return { ok: false, error: GENERIC_ERROR };
    }

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          currency: "usd",
          line_items: lineItems,
          customer_email: v.email,
          client_reference_id: bookingId,
          metadata: { booking_id: bookingId },
          payment_intent_data: { metadata: { booking_id: bookingId } },
          expires_at: Math.floor(Date.now() / 1000) + STRIPE_SESSION_MINUTES * 60,
          success_url: `${baseUrl}/stays/confirmation?booking=${bookingId}&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${baseUrl}/stays/${v.slug}`,
        },
        { idempotencyKey: `checkout-${bookingId}` },
      );
    } catch (stripeError) {
      console.error("[actions/public-checkout:createCheckout] stripe", stripeError);
      await releaseQuietly(admin, bookingId);
      return { ok: false, error: "We couldn't start the payment. Please try again." };
    }

    if (!session.url) {
      console.error("[actions/public-checkout:createCheckout] session has no url");
      await releaseQuietly(admin, bookingId);
      return { ok: false, error: "We couldn't start the payment. Please try again." };
    }

    const { data: attached, error: attachError } = await admin.rpc("attach_checkout_session", {
      p_booking_id: bookingId,
      p_session_id: session.id,
    });
    if (attachError || attached !== true) {
      console.error("[actions/public-checkout:createCheckout] attach", attachError ?? "not attached");
      await expireSessionQuietly(stripe, session.id);
      await releaseQuietly(admin, bookingId);
      return { ok: false, error: GENERIC_ERROR };
    }

    return { ok: true, data: { url: session.url } };
  } catch (error) {
    console.error("[actions/public-checkout:createCheckout]", error);
    if (bookingId) await releaseQuietly(admin, bookingId);
    return { ok: false, error: GENERIC_ERROR };
  }
}

async function releaseQuietly(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  bookingId: string,
): Promise<void> {
  try {
    const { error } = await admin.rpc("release_booking_hold", { p_booking_id: bookingId });
    if (error) console.error("[actions/public-checkout:release]", error);
  } catch (error) {
    console.error("[actions/public-checkout:release]", error);
  }
}

async function expireSessionQuietly(stripe: Stripe, sessionId: string): Promise<void> {
  try {
    await stripe.checkout.sessions.expire(sessionId);
  } catch (error) {
    console.error("[actions/public-checkout:expireSession]", error);
  }
}

const bookingIdSchema = z.uuid();
const sessionIdSchema = z.string().trim().min(1).max(255).regex(/^cs_[A-Za-z0-9_]+$/);

/**
 * Display-only confirmation lookup. The Stripe session must carry the same
 * booking id in its metadata, so a booking id alone is not enough to read it.
 * Returns null (ok) when nothing matches.
 */
export async function getBookingConfirmation(
  bookingId: string,
  sessionId: string,
): Promise<ActionResult<BookingConfirmation | null>> {
  const parsedBooking = bookingIdSchema.safeParse(bookingId);
  const parsedSession = sessionIdSchema.safeParse(sessionId);
  if (!parsedBooking.success || !parsedSession.success) return { ok: true, data: null };

  try {
    const stripe = getStripe();
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(parsedSession.data);
    } catch (stripeError) {
      console.error("[actions/public-checkout:getBookingConfirmation] stripe", stripeError);
      return { ok: true, data: null };
    }
    if (session.metadata?.booking_id !== parsedBooking.data) return { ok: true, data: null };

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("get_booking_for_confirmation", {
      p_booking_id: parsedBooking.data,
    });
    if (error) {
      console.error("[actions/public-checkout:getBookingConfirmation]", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    const row = data?.[0];
    if (!row || !isConfirmationStatus(row.status)) return { ok: true, data: null };

    return {
      ok: true,
      data: {
        status: row.status,
        propertyTitle: row.property_title,
        city: row.city,
        state: row.state,
        checkIn: row.check_in,
        checkOut: row.check_out,
        nights: Number(row.nights),
        guests: Number(row.guests),
        nightlyRateCents: Number(row.nightly_rate_cents),
        cleaningFeeCents: Number(row.cleaning_fee_cents),
        taxCents: Number(row.tax_cents),
        totalCents: Number(row.total_cents),
        checkInTime: row.check_in_time.slice(0, 5),
        checkOutTime: row.check_out_time.slice(0, 5),
        guestFirstName: row.guest_name.trim().split(/\s+/)[0] ?? "",
      },
    };
  } catch (error) {
    console.error("[actions/public-checkout:getBookingConfirmation]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
