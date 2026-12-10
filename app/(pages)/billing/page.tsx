import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { ensureAccount, listMyAccounts } from "@/actions/accounts";
import { getBillingOverview, openBillingPortal, startSubscriptionCheckout } from "@/actions/billing";
import { RefreshButton } from "@/components/admin/refresh-button";
import { BillingButton } from "@/components/billing/billing-button";
import { planCharge } from "@/components/billing/plan-format";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { formatDate } from "@/lib/format";
import {
  BILLING_INTERVALS,
  PLANS,
  subscriptionCheckoutSchema,
  type BillingOverview,
} from "@/lib/validations/billing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Billing" };

const PAID_PLANS = ["pro", "portfolio"] as const;
/** Statuses with no subscription left to manage, so a new checkout is the right path. */
const ENDED = ["canceled", "incomplete", "incomplete_expired"];

type SearchParams = Record<string, string | string[] | undefined>;

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const full = limit !== null && used >= limit;
  return (
    <div className="grid gap-1.5">
      <p className="flex justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">
          {limit === null ? `${used} (unlimited)` : `${used} of ${limit}${full ? " - limit reached" : ""}`}
        </span>
      </p>
      {limit === null ? null : (
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div
            className={cn("h-full rounded-full", full ? "bg-warning" : "bg-primary")}
            style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

function statusLine(overview: BillingOverview): string {
  if (overview.comped) return "Complimentary access. There is nothing to pay.";
  const { status, currentPeriodEnd, cancelAtPeriodEnd } = overview;
  if (status === null) return "Free. No payment details needed.";
  if (ENDED.includes(status)) return "You have no active subscription.";
  if (status === "past_due")
    return "Your last payment did not go through. Please update your payment method.";
  if (status !== "active" && status !== "trialing")
    return "Your subscription is not active. Check it under Manage billing.";
  if (!currentPeriodEnd) return "Renews automatically until cancelled.";
  return cancelAtPeriodEnd
    ? `Cancels on ${formatDate(currentPeriodEnd)}. You keep your plan until then.`
    : `Renews automatically on ${formatDate(currentPeriodEnd)}, until cancelled.`;
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const raw = await searchParams;
  const parsed = subscriptionCheckoutSchema.safeParse(raw);
  const choice = parsed.success ? parsed.data : null;

  // A brand-new user can arrive straight from sign-up. Create their portfolio, then load the page
  // again so nothing in this request still thinks there is no account.
  const mine = await listMyAccounts();
  if (mine.ok && mine.data.length === 0) {
    const ensured = await ensureAccount();
    if (!ensured.ok) return <ErrorCard title="We couldn't set up your account" message={ensured.error} />;
    redirect(choice ? `/billing?plan=${choice.plan}&interval=${choice.interval}` : "/billing");
  }

  const result = await getBillingOverview();
  if (!result.ok) return <ErrorCard title="We couldn't load billing" message={result.error} />;
  const overview = result.data;

  const interval = BILLING_INTERVALS.find((i) => i === raw.interval) ?? "month";
  const subscribed = overview.status !== null && !ENDED.includes(overview.status);
  const canBuy = overview.canManage && !overview.comped && !subscribed;
  const showPortal = overview.canManage && !overview.comped && overview.hasBillingAccount;
  const plan = PLANS[overview.plan];

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader title="Billing" description="Your plan, usage and payments." />

      {raw.checkout === "success" ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <p className="text-sm">
            Thanks. Checkout is complete, and your plan updates here within a few moments.
          </p>
          <RefreshButton />
        </div>
      ) : raw.checkout === "cancelled" ? (
        <p role="status" className="rounded-lg border bg-card p-4 text-sm">
          Checkout was cancelled. Your plan has not changed.
        </p>
      ) : null}

      {canBuy && choice ? (
        <Card className="gap-3 border-2 border-primary px-4 sm:px-5">
          <h2 className="text-lg font-semibold tracking-tight">
            Confirm the {PLANS[choice.plan].name} plan
          </h2>
          <p className="text-2xl font-semibold">{planCharge(choice.plan, choice.interval)}</p>
          <p className="text-sm">
            Billed {choice.interval === "year" ? "yearly, up front" : "monthly"}.{" "}
            <strong>Renews automatically until cancelled.</strong> Cancel any time from this page.
          </p>
          <p className="text-sm text-muted-foreground">
            By continuing you agree to the{" "}
            <Link href="/terms" target="_blank" className="underline underline-offset-4">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/refunds" target="_blank" className="underline underline-offset-4">
              Refund Policy
            </Link>
            .
          </p>
          <BillingButton label="Continue to Stripe" action={startSubscriptionCheckout.bind(null, choice)} />
        </Card>
      ) : null}

      <Card className="gap-4 px-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Current plan: {plan.name}</h2>
          {overview.comped ? <Badge variant="secondary">Complimentary</Badge> : null}
          {overview.status === "past_due" ? <Badge variant="destructive">Payment due</Badge> : null}
        </div>
        <div className="grid gap-1 text-sm">
          {subscribed && !overview.comped && overview.interval && overview.plan !== "starter" ? (
            <p className="font-medium">{planCharge(overview.plan, overview.interval)}</p>
          ) : null}
          <p className="text-muted-foreground">{statusLine(overview)}</p>
        </div>
        <Usage label="Properties" used={overview.usage.properties} limit={overview.limits.properties} />
        <Usage
          label={overview.canManage ? "Users (including pending invites)" : "Users"}
          used={overview.usage.users}
          limit={overview.limits.users}
        />
        {showPortal ? (
          <div className="grid gap-2">
            <BillingButton label="Manage billing" variant="outline" action={openBillingPortal} />
            <p className="text-xs text-muted-foreground">
              Opens Stripe, where you can change or cancel your plan, update your card and see invoices.
            </p>
          </div>
        ) : null}
        {!overview.canManage ? (
          <p className="text-sm text-muted-foreground">Only an account owner can change the plan.</p>
        ) : null}
      </Card>

      {canBuy ? (
        <section aria-labelledby="plans-heading" className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="plans-heading" className="text-lg font-semibold tracking-tight">
              Upgrade
            </h2>
            <nav aria-label="Billing interval" className="flex gap-2">
              {BILLING_INTERVALS.map((value) => (
                <Link
                  key={value}
                  href={
                    choice ? `/billing?plan=${choice.plan}&interval=${value}` : `/billing?interval=${value}`
                  }
                  aria-current={value === interval ? "true" : undefined}
                  className={buttonVariants({ variant: value === interval ? "default" : "outline", size: "sm" })}
                >
                  {value === "month" ? "Monthly" : "Yearly"}
                </Link>
              ))}
            </nav>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {PAID_PLANS.map((id) => (
              <li key={id} className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">{PLANS[id].name}</h3>
                <p className="text-xl font-semibold">{planCharge(id, interval)}</p>
                <p className="text-xs text-muted-foreground">Renews automatically until cancelled.</p>
                <ul className="grid gap-1.5 text-sm">
                  {PLANS[id].features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/billing?plan=${id}&interval=${interval}`}
                  className={buttonVariants({ variant: "outline", className: "mt-auto" })}
                >
                  Choose {PLANS[id].name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
