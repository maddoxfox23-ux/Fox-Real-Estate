import { PLANS, type BillingInterval, type PlanId } from "@/lib/validations/billing";

/** 29 -> "$29", 7.99 -> "$7.99". */
export function formatPlanPrice(amount: number, currency = "$"): string {
  return `${currency}${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

/** What is actually charged each period: "$29 per month" or "$288 per year". */
export function planCharge(plan: PlanId, interval: BillingInterval): string {
  const { monthlyPrice, yearlyMonthlyPrice } = PLANS[plan];
  return interval === "year"
    ? `${formatPlanPrice(yearlyMonthlyPrice * 12)} per year`
    : `${formatPlanPrice(monthlyPrice)} per month`;
}
