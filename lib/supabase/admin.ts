import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/src/types/supabase";

/**
 * Service-role Supabase client. Bypasses RLS, so it is deliberately confined:
 * it is used ONLY by
 *   - actions/public-checkout.ts (createCheckout / getBookingConfirmation),
 *   - app/api/stripe/webhook/route.ts,
 *   - app/api/cron/expire-holds/route.ts,
 * and ONLY to call the six service-role-only RPCs: create_public_booking_hold,
 * attach_checkout_session, confirm_booking_payment, release_booking_hold,
 * expire_stale_holds, get_booking_for_confirmation.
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
