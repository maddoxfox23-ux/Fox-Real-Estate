import "server-only";
import Stripe from "stripe";
import { z } from "zod";
import { getStripe } from "@/lib/stripe/client";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PRICE_LOOKUP_KEYS } from "@/lib/validations/billing";
import type { Database } from "@/src/types/supabase";

type SubscriptionInsert = Database["public"]["Tables"]["account_subscriptions"]["Insert"];
type Fields = Omit<SubscriptionInsert, "account_id" | "comped">;
type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Statuses that grant the paid plan (same list as private.effective_plan). */
const ENTITLED: readonly Stripe.Subscription.Status[] = ["active", "trialing", "past_due"];

/** Upsert on account_id that never touches a comped row. Throws on database errors. */
export async function writeSubscription(
  admin: Admin,
  accountId: string,
  fields: Fields,
): Promise<void> {
  const inserted = await admin
    .from("account_subscriptions")
    .upsert(
      { ...fields, account_id: accountId },
      { onConflict: "account_id", ignoreDuplicates: true },
    );
  if (inserted.error) throw inserted.error;
  const updated = await admin
    .from("account_subscriptions")
    .update(fields)
    .eq("account_id", accountId)
    .eq("comped", false);
  if (updated.error) throw updated.error;
}

function planOf(lookupKey: string | null): "pro" | "portfolio" | null {
  if (lookupKey === null) return null;
  for (const plan of ["pro", "portfolio"] as const) {
    const keys: readonly string[] = Object.values(PRICE_LOOKUP_KEYS[plan]);
    if (keys.includes(lookupKey)) return plan;
  }
  return null;
}

/** True when the stored (different) subscription should be kept over the incoming one. */
async function storedWins(storedId: string, incoming: Stripe.Subscription): Promise<boolean> {
  let stored: Stripe.Subscription;
  try {
    stored = await getStripe().subscriptions.retrieve(storedId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError && error.code === "resource_missing") return false;
    throw error;
  }
  const storedEntitled = ENTITLED.includes(stored.status);
  if (storedEntitled !== ENTITLED.includes(incoming.status)) return storedEntitled;
  return stored.created > incoming.created;
}

/**
 * Copies a subscription's CURRENT state from Stripe into account_subscriptions, so the order in which
 * webhook events arrive does not matter. Throws on failures worth a Stripe retry.
 */
export async function syncSubscription(subscriptionId: string): Promise<void> {
  const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
  const customerId =
    typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const admin = createSupabaseAdminClient();

  const meta = z.uuid().safeParse(subscription.metadata.account_id);
  const { data: row, error } = await admin
    .from("account_subscriptions")
    .select("account_id, comped, stripe_subscription_id")
    .eq(meta.success ? "account_id" : "stripe_customer_id", meta.success ? meta.data : customerId)
    .maybeSingle();
  if (error) throw error;

  const accountId = meta.success ? meta.data : row?.account_id;
  if (!accountId) {
    console.error("[lib/stripe/subscriptions] no account for subscription", { subscriptionId });
    return;
  }
  if (row?.comped) return;
  if (
    row?.stripe_subscription_id &&
    row.stripe_subscription_id !== subscription.id &&
    (await storedWins(row.stripe_subscription_id, subscription))
  ) {
    return;
  }

  const item = subscription.items.data[0];
  const plan = planOf(item?.price.lookup_key ?? null);
  if (!plan) {
    // Keep whatever plan is stored, but still record status changes such as a cancellation.
    console.error("[lib/stripe/subscriptions] unknown price lookup_key", { subscriptionId });
  }
  const interval = item?.price.recurring?.interval;

  await writeSubscription(admin, accountId, {
    ...(plan && { plan }),
    billing_interval: interval === "month" ? "month" : interval === "year" ? "year" : null,
    status: subscription.status,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    current_period_end: item ? new Date(item.current_period_end * 1000).toISOString() : null,
    // The billing portal may schedule a cancellation with cancel_at instead of the boolean.
    cancel_at_period_end: subscription.cancel_at_period_end || subscription.cancel_at !== null,
  });
}
