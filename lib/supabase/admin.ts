import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/src/types/supabase";

/**
 * Service-role Supabase client. Bypasses RLS, so it is deliberately confined:
 * it is used ONLY by
 *   - actions/public-checkout.ts (createCheckout / getBookingConfirmation),
 *   - app/api/stripe/webhook/route.ts,
 *   - app/api/cron/expire-holds/route.ts,
 *   - app/api/cron/maintenance/route.ts,
 *   - lib/email/dispatch.ts (called by app/api/cron/send-emails/route.ts and the Stripe webhook),
 *   - actions/booking-cancellation.ts (only after the signed-in staff member's access to the
 *     booking was verified through the RLS client),
 *   - lib/auth/job-runs.ts (recordJobRun, called by the three cron routes and the Stripe webhook),
 *   - lib/stripe/subscriptions.ts (Stripe webhook) and actions/billing.ts (only after the owner
 *     check): the one exception to the "no table access" rule, for account_subscriptions only,
 * and ONLY to call the service-role-only RPCs: create_public_booking_hold,
 * attach_checkout_session, confirm_booking_payment, release_booking_hold,
 * expire_stale_holds, get_booking_for_confirmation, claim_due_emails, mark_email_result,
 * anonymize_old_guest_data, get_booking_refund_context, compute_refund_cents,
 * record_booking_refund, record_job_run.
 * Never import it anywhere else and never use it for table reads or writes.
 */
export function createSupabaseAdminClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error("Missing Supabase configuration: NEXT_PUBLIC_SUPABASE_URL must be set.");
  }
  if (!serviceKey) {
    throw new Error("Missing Supabase configuration: SUPABASE_SERVICE_ROLE_KEY must be set.");
  }

  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
