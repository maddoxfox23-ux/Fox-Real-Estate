import * as z from "zod";

/** Client-safe plan catalogue, feature access and billing types. No server imports. */

export const PLAN_IDS = ["starter", "pro", "portfolio"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** null = unlimited. `users` counts members plus pending, unexpired invites. */
export type PlanLimits = { properties: number | null; users: number | null };

export type Plan = {
  id: PlanId;
  name: string;
  /** USD per month when billed monthly. */
  monthlyPrice: number;
  /** USD per month when billed yearly. */
  yearlyMonthlyPrice: number;
  popular: boolean;
  limits: PlanLimits;
  features: readonly string[];
};

export const PLANS: Record<PlanId, Plan> = {
  starter: {
    id: "starter",
    name: "Starter",
    monthlyPrice: 0,
    yearlyMonthlyPrice: 0,
    popular: false,
    limits: { properties: 2, users: 1 },
    features: [
      "2 properties, 1 user",
      "Tenants, leases and rent",
      "Booking calendar",
      "Expenses and receipts",
      "Dashboard",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPrice: 29,
    yearlyMonthlyPrice: 24,
    popular: true,
    limits: { properties: 15, users: 3 },
    features: [
      "15 properties, 3 users",
      "Everything in Starter",
      "Profit reports and CSV export",
      "Listings and direct booking",
      "Automated guest emails",
    ],
  },
  portfolio: {
    id: "portfolio",
    name: "Portfolio",
    monthlyPrice: 79,
    yearlyMonthlyPrice: 66,
    popular: false,
    limits: { properties: null, users: null },
    features: [
      "Unlimited properties and users",
      "Everything in Pro",
      "Custom roles and permissions",
      "Audit log",
      "Custom fields and form layouts",
    ],
  },
};

export type PlanFeature =
  | "reports"
  | "listings"
  | "scheduledEmails"
  | "customRoles"
  | "auditLog"
  | "customFields"
  | "formLayouts";

export const FEATURE_MIN_PLAN: Record<PlanFeature, PlanId> = {
  reports: "pro",
  listings: "pro",
  scheduledEmails: "pro",
  customRoles: "portfolio",
  auditLog: "portfolio",
  customFields: "portfolio",
  formLayouts: "portfolio",
};

export function planHasFeature(plan: PlanId, feature: PlanFeature): boolean {
  return PLAN_IDS.indexOf(plan) >= PLAN_IDS.indexOf(FEATURE_MIN_PLAN[feature]);
}

/** Returned as `error` (HTTP 403 from the CSV routes) when reports or exports need a paid plan. */
export const REPORTS_UPGRADE = "Profit reports and CSV export need the Pro or Portfolio plan.";

/** Returned as `error` by listAuditLog below the Portfolio plan. */
export const AUDIT_UPGRADE = "The audit log needs the Portfolio plan.";

/** Same rule as private.effective_plan in the database. No row = starter. */
export function effectivePlan(
  row: { plan: PlanId; status: string; comped: boolean } | null,
): PlanId {
  if (!row) return "starter";
  const entitled = row.comped || ["active", "trialing", "past_due"].includes(row.status);
  return entitled ? row.plan : "starter";
}

/** The user-facing text of a database 'PLAN_LIMIT: ...' refusal, or null for any other error. */
export function planLimitMessage(error: { message?: string }): string | null {
  const prefix = "PLAN_LIMIT: ";
  return error.message?.startsWith(prefix) ? error.message.slice(prefix.length) : null;
}

/** Stripe price lookup_keys. */
export const PRICE_LOOKUP_KEYS = {
  pro: { month: "pro_monthly", year: "pro_yearly" },
  portfolio: { month: "portfolio_monthly", year: "portfolio_yearly" },
} as const;

export const subscriptionCheckoutSchema = z.object({
  plan: z.enum(["pro", "portfolio"]),
  interval: z.enum(BILLING_INTERVALS),
});
export type SubscriptionCheckoutInput = z.infer<typeof subscriptionCheckoutSchema>;

export type BillingOverview = {
  /** Effective plan: what the account can use right now. */
  plan: PlanId;
  comped: boolean;
  /** Stripe subscription status; null if the account never subscribed. */
  status: string | null;
  interval: BillingInterval | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Account owner only. */
  canManage: boolean;
  /** A Stripe customer exists, so openBillingPortal will work. */
  hasBillingAccount: boolean;
  usage: { properties: number; users: number };
  limits: PlanLimits;
};
