import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AUDIT_UPGRADE,
  REPORTS_UPGRADE,
  effectivePlan,
  planHasFeature,
} from "@/lib/validations/billing";

/**
 * Server-only (never import from "use client" files). NOT a "use server" file.
 * App-level plan gates, read with the caller's USER-JWT client.
 */

const MESSAGES = { reports: REPORTS_UPGRADE, auditLog: AUDIT_UPGRADE } as const;

/** null when the account's plan includes the feature, otherwise the error to return. Fails closed. */
export async function planGateError(
  accountId: string,
  feature: keyof typeof MESSAGES,
): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("account_subscriptions")
    .select("plan, status, comped")
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) {
    console.error("[lib/auth/plan]", error);
    return "Something went wrong. Please try again.";
  }
  return planHasFeature(effectivePlan(data), feature) ? null : MESSAGES[feature];
}
