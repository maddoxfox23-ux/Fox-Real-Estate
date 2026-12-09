import { auth } from "@clerk/nextjs/server";
import { cache } from "react";
import { cookies } from "next/headers";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/validations/result";

/**
 * Not a "use server" file on purpose: React cache() cannot be exported from one.
 * actions/accounts.ts wraps these in plain async functions.
 */

export const ACTIVE_ACCOUNT_COOKIE = "active_account_id";

type Role = "owner" | "member";
type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type DbError = { code?: string; message?: string };

export type CurrentAccount = { id: string; name: string; role: Role };

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/accounts:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return "Something went wrong. Please try again.";
}

async function resolveActiveMembership(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ membership: { account_id: string; role: Role } | null; error: DbError | null }> {
  const cookieValue = (await cookies()).get(ACTIVE_ACCOUNT_COOKIE)?.value;
  if (cookieValue && z.uuid().safeParse(cookieValue).success) {
    const { data, error } = await supabase
      .from("accounts_memberships")
      .select("account_id, role")
      .eq("user_id", userId)
      .eq("account_id", cookieValue)
      .maybeSingle();
    if (error) return { membership: null, error };
    if (data) return { membership: data, error: null };
  }
  const { data, error } = await supabase
    .from("accounts_memberships")
    .select("account_id, role")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) return { membership: null, error };
  return { membership: data, error: null };
}

/** Uncached. Use when the caller must see fresh data (e.g. right after a mutation). */
export async function getCurrentAccountUncached(): Promise<ActionResult<CurrentAccount>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const supabase = await createSupabaseServerClient();
    const resolved = await resolveActiveMembership(supabase, userId);
    if (resolved.error) {
      return { ok: false, error: friendlyError("getCurrentAccount", resolved.error) };
    }
    const membership = resolved.membership;
    if (!membership) return { ok: false, error: "No account found" };

    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .select("id, name")
      .eq("id", membership.account_id)
      .maybeSingle();
    if (accountError) {
      return { ok: false, error: friendlyError("getCurrentAccount", accountError) };
    }
    if (!account) return { ok: false, error: "No account found" };

    return { ok: true, data: { id: account.id, name: account.name, role: membership.role } };
  } catch (error) {
    console.error("[actions/accounts:getCurrentAccount]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Per-request memoized variant (React cache). */
export const getCurrentAccountCached = cache(getCurrentAccountUncached);
