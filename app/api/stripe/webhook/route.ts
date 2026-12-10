import { NextResponse } from "next/server";
import { z } from "zod";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe/client";
import { sendDueEmails } from "@/lib/email/dispatch";
import { recordJobRun } from "@/lib/auth/job-runs";
import { syncSubscription } from "@/lib/stripe/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuid = z.uuid();

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export async function POST(req: Request): Promise<NextResponse> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET is not set");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  // The signature covers the exact raw bytes, so read the body as text (never req.json()).
  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch (error) {
    console.error("[stripe webhook] signature verification failed", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Record every verified event for the admin health page. Recording can never change the response.
  const startedAt = new Date();
  const response = await processEvent(event);
  await recordJobRun("stripe-webhook", startedAt, {
    ok: response.status < 400,
    summary: { events: 1, http_status: response.status },
    error: response.status < 400 ? null : `Processing failed (HTTP ${response.status})`,
  });
  return response;
}

async function processEvent(event: Stripe.Event): Promise<NextResponse> {
  try {
    const admin = createSupabaseAdminClient();

    // Plan subscriptions. These never touch bookings.
    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await syncSubscription(event.data.object.id);
      return NextResponse.json({ received: true });
    }
    if (
      (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") &&
      event.data.object.mode === "subscription"
    ) {
      const subscriptionId = idOf(event.data.object.subscription);
      if (event.type === "checkout.session.completed" && subscriptionId) {
        await syncSubscription(subscriptionId);
      }
      return NextResponse.json({ received: true });
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      if (session.payment_status !== "paid") {
        return NextResponse.json({ received: true });
      }

      const paymentIntentId = idOf(session.payment_intent);
      if (!paymentIntentId || typeof session.amount_total !== "number") {
        // A retry cannot fix this, so do not ask Stripe to resend.
        console.error("[stripe webhook] paid session without payment intent or amount", {
          eventId: event.id,
        });
        return NextResponse.json({ received: true });
      }

      const metaBooking = uuid.safeParse(session.metadata?.booking_id);
      const { data, error } = await admin.rpc("confirm_booking_payment", {
        p_event_id: event.id,
        p_session_id: session.id,
        p_payment_intent_id: paymentIntentId,
        p_amount_cents: session.amount_total,
        p_event_type: event.type,
        p_booking_id: metaBooking.success ? metaBooking.data : null,
      });
      if (error) {
        console.error("[stripe webhook] confirm_booking_payment", error);
        return NextResponse.json({ error: "Processing failed" }, { status: 500 });
      }
      const row = data?.[0];
      if (!row) {
        console.error("[stripe webhook] confirm_booking_payment returned no row", {
          eventId: event.id,
        });
        return NextResponse.json({ error: "Processing failed" }, { status: 500 });
      }

      switch (row.result) {
        case "confirmed":
          // Best effort: a mail problem must never change the 200 or lose the confirmation.
          // Anything not sent here is picked up by the send-emails cron.
          try {
            await sendDueEmails(5);
          } catch (mailError) {
            console.error("[stripe webhook] sending confirmation emails failed", mailError);
          }
          return NextResponse.json({ received: true });

        case "already_confirmed":
        case "duplicate_event":
          return NextResponse.json({ received: true });

        case "needs_refund": {
          console.error("[stripe webhook] booking needs refund; refunding in full", {
            eventId: event.id,
            bookingId: row.booking_id,
            reason: row.reason,
          });
          try {
            await getStripe().refunds.create(
              { payment_intent: paymentIntentId },
              { idempotencyKey: `refund-${event.id}` },
            );
          } catch (refundError) {
            // The ledger already marks the event processed, so a Stripe retry would be a
            // no-op. Log loudly so the owner can refund this payment intent in the dashboard.
            console.error("[stripe webhook] REFUND FAILED, refund manually in Stripe", {
              eventId: event.id,
              bookingId: row.booking_id,
              paymentIntentId,
              error: refundError,
            });
          }
          return NextResponse.json({ received: true });
        }

        case "not_found":
          // Webhook may have beaten attach_checkout_session. Nothing was recorded; let Stripe retry.
          console.error("[stripe webhook] booking not found yet, asking Stripe to retry", {
            eventId: event.id,
          });
          return NextResponse.json({ error: "Booking not found yet" }, { status: 500 });

        default:
          console.error("[stripe webhook] unexpected confirm result", {
            eventId: event.id,
            result: row.result,
            reason: row.reason,
          });
          return NextResponse.json({ received: true });
      }
    }

    if (event.type === "checkout.session.expired") {
      const session = event.data.object;
      const { error } = await admin.rpc("release_booking_hold", { p_session_id: session.id });
      if (error) {
        console.error("[stripe webhook] release_booking_hold", error);
        return NextResponse.json({ error: "Processing failed" }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[stripe webhook]", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
