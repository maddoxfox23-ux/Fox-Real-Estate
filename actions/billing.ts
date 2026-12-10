"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { getCurrentAccount } from "@/actions/accounts";
import { getStripe } from "@/lib/stripe/client";
import { writeSubscription } from "@/lib/stripe/subscriptions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  PLANS,
  PRICE_LOOKUP_KEYS,
  effectivePlan,
  subscriptionCheckoutSchema,
  type BillingOverview,
  type SubscriptionCheckoutInput,
} from "@/lib/validations/billing";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const OWNER_ONLY = "Only an account owner can manage billing";
const COMPED = "This account has complimentary access, so there is nothing to buy.";

function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) throw new Error("Missing configuration: NEXT_PUBLIC_SITE_URL must be set.");
  return raw.replace(/\/+$/, "");
}

async function loadSubscription(accountId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("account_subscriptions")
    .select()
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function portalUrl(customerId: string): Promise<string> {
  const session = await getStripe().billingPortal.sessions.create({
    customer: customerId,
    return_url: `${siteUrl()}/billing`,
  });
  return session.url;
}

export async function getBillingOverview(): Promise<ActionResult<BillingOverview>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    const accountId = current.data.id;

    const supabase = await createSupabaseServerClient();
    // Non-owners cannot see invites (RLS), so their user count covers members only.
    const [row, properties, members, invites] = await Promise.all([
      loadSubscription(accountId),
      supabase
        .from("properties")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId),
      supabase
        .from("accounts_memberships")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId),
      supabase
        .from("account_invites")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId)
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString()),
    ]);
    const countError = properties.error ?? members.error ?? invites.error;
    if (countError) throw countError;

    const plan = effectivePlan(row);
    const subscribed = Boolean(row?.comped || row?.stripe_subscription_id);
    return {
      ok: true,
      data: {
        plan,
        comped: row?.comped ?? false,
        status: row && subscribed ? row.status : null,
        interval: row?.billing_interval ?? null,
        currentPeriodEnd: row?.current_period_end ?? null,
        cancelAtPeriodEnd: row?.cancel_at_period_end ?? false,
        canManage: current.data.role === "owner",
        hasBillingAccount: Boolean(row?.stripe_customer_id),
        usage: {
          properties: properties.count ?? 0,
          users: (members.count ?? 0) + (invites.count ?? 0),
        },
        limits: PLANS[plan].limits,
      },
    };
  } catch (error) {
    console.error("[actions/billing:getBillingOverview]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Returns a Stripe Checkout URL, or a billing portal URL when the account already has a subscription. */
export async function startSubscriptionCheckout(
  input: SubscriptionCheckoutInput,
): Promise<ActionResult<{ url: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = subscriptionCheckoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Choose a plan",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNER_ONLY };
    const accountId = current.data.id;

    const row = await loadSubscription(accountId);
    if (row?.comped) return { ok: false, error: COMPED };

    const stripe = getStripe();
    const baseUrl = siteUrl();
    let customerId = row?.stripe_customer_id ?? null;

    if (customerId) {
      // Ask Stripe, not our table: the webhook for a just-finished checkout may not have arrived yet.
      const existing = await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 100,
      });
      const live = existing.data.some(
        (s) => !["canceled", "incomplete", "incomplete_expired"].includes(s.status),
      );
      if (live) return { ok: true, data: { url: await portalUrl(customerId) } };

      // Close older unfinished checkouts so two tabs cannot buy two subscriptions.
      const open = await stripe.checkout.sessions.list({ customer: customerId, status: "open" });
      for (const session of open.data) {
        if (session.mode === "subscription") await stripe.checkout.sessions.expire(session.id);
      }
    } else {
      const user = await currentUser();
      const customer = await stripe.customers.create(
        {
          email: user?.primaryEmailAddress?.emailAddress,
          metadata: { account_id: accountId },
        },
        { idempotencyKey: `billing-customer-${accountId}` },
      );
      customerId = customer.id;
      await writeSubscription(createSupabaseAdminClient(), accountId, {
        stripe_customer_id: customerId,
      });
    }

    const lookupKey = PRICE_LOOKUP_KEYS[parsed.data.plan][parsed.data.interval];
    const prices = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
    const price = prices.data[0];
    if (!price) {
      console.error("[actions/billing:startSubscriptionCheckout] no price for", lookupKey);
      return { ok: false, error: GENERIC_ERROR };
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: price.id, quantity: 1 }],
      client_reference_id: accountId,
      metadata: { account_id: accountId },
      subscription_data: { metadata: { account_id: accountId } },
      success_url: `${baseUrl}/billing?checkout=success`,
      cancel_url: `${baseUrl}/billing?checkout=cancelled`,
    });
    if (!session.url) {
      console.error("[actions/billing:startSubscriptionCheckout] session has no url");
      return { ok: false, error: GENERIC_ERROR };
    }
    return { ok: true, data: { url: session.url } };
  } catch (error) {
    console.error("[actions/billing:startSubscriptionCheckout]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function openBillingPortal(): Promise<ActionResult<{ url: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNER_ONLY };

    const row = await loadSubscription(current.data.id);
    if (!row?.stripe_customer_id) {
      return { ok: false, error: "There is no billing history for this account yet." };
    }
    return { ok: true, data: { url: await portalUrl(row.stripe_customer_id) } };
  } catch (error) {
    console.error("[actions/billing:openBillingPortal]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
