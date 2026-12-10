import type { CancellationPolicy } from "@/lib/validations/listing";

/** Zod-free. Safe to import from client components. Used by the booking page and guest emails. */
export function describeCancellationPolicy(policy: CancellationPolicy): string {
  const { fullRefundDays: full, partialRefundDays: partial, partialRefundPercent: percent } = policy;
  const parts = [`Full refund if cancelled ${full} or more days before check-in`];
  if (percent > 0 && partial < full) {
    parts.push(`${percent}% refund if cancelled ${partial} to ${full - 1} days before check-in`);
  }
  parts.push("no refund after that");
  return `${parts.join("; ")}.`;
}
