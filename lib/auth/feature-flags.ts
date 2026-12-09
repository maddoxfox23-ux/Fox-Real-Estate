import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { findFeatureFlag } from "@/lib/validations/feature-flags";

/**
 * Server-only. Whether a registered feature flag is on for an account, read with the signed-in user's
 * client (RLS applies: a non-member always gets the registry default). Unknown keys are always false.
 * Fails to the registry default on any error.
 *
 * The database function feature_flag() returns false for a missing row, so it cannot express a default of
 * true. Flags whose default is true are therefore read from the table instead (same RLS).
 */
export async function isFeatureEnabled(accountId: string, key: string): Promise<boolean> {
  const flag = findFeatureFlag(key);
  if (!flag) return false;

  try {
    const supabase = await createSupabaseServerClient();
    if (!flag.default) {
      const { data, error } = await supabase.rpc("feature_flag", { p_account_id: accountId, p_key: key });
      if (error) {
        console.error("[lib/auth/feature-flags:feature_flag]", error);
        return flag.default;
      }
      return data === true;
    }
    const { data, error } = await supabase
      .from("feature_flags")
      .select("enabled")
      .eq("account_id", accountId)
      .eq("key", key)
      .maybeSingle();
    if (error) {
      console.error("[lib/auth/feature-flags:select]", error);
      return flag.default;
    }
    return data ? data.enabled : flag.default;
  } catch (error) {
    console.error("[lib/auth/feature-flags]", error);
    return flag.default;
  }
}
