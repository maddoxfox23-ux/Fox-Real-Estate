"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { PROFILE_SYNC_DUE_HEADER } from "@/lib/auth/profile-sync";
import {
  ACTIVE_ACCOUNT_COOKIE,
  getCurrentAccountCached,
  getCurrentAccountUncached,
} from "@/lib/supabase/current-account";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  accountNameSchema,
  setActiveAccountSchema,
  type SetActiveAccountInput,
} from "@/lib/validations/account";
import type { ActionResult } from "@/lib/validations/result";

type Role = "owner" | "member";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/accounts:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return "Something went wrong. Please try again.";
}


async function writeActiveAccountCookie(accountId: string): Promise<void> {
  (await cookies()).set(ACTIVE_ACCOUNT_COOKIE, accountId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function listMyAccounts(): Promise<
  ActionResult<Array<{ id: string; name: string; role: Role; isActive: boolean }>>
> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const supabase = await createSupabaseServerClient();
    const { data: memberships, error } = await supabase
      .from("accounts_memberships")
      .select("account_id, role")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) return { ok: false, error: friendlyError("listMyAccounts", error) };
    if (memberships.length === 0) return { ok: true, data: [] };

    // Active account from the rows already fetched: cookie id if it is a membership, else the first
    // (memberships are ordered by created_at, id).
    const cookieValue = (await cookies()).get(ACTIVE_ACCOUNT_COOKIE)?.value;
    const cookieMatch =
      cookieValue && z.uuid().safeParse(cookieValue).success
        ? memberships.find((m) => m.account_id === cookieValue)
        : undefined;
    const activeId = (cookieMatch ?? memberships[0]).account_id;

    const { data: accounts, error: accountsError } = await supabase
      .from("accounts")
      .select("id, name")
      .in(
        "id",
        memberships.map((m) => m.account_id),
      );
    if (accountsError) return { ok: false, error: friendlyError("listMyAccounts", accountsError) };

    const byId = new Map(accounts.map((a) => [a.id, a.name]));
    return {
      ok: true,
      data: memberships.map((m) => ({
        id: m.account_id,
        name: byId.get(m.account_id) ?? "Account",
        role: m.role,
        isActive: m.account_id === activeId,
      })),
    };
  } catch (error) {
    console.error("[actions/accounts:listMyAccounts]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setActiveAccount(
  input: SetActiveAccountInput,
): Promise<ActionResult<{ accountId: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = setActiveAccountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid account" };

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("accounts_memberships")
      .select("account_id")
      .eq("user_id", userId)
      .eq("account_id", parsed.data.accountId)
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("setActiveAccount", error) };
    if (!data) return { ok: false, error: "You are not a member of that account" };

    await writeActiveAccountCookie(data.account_id);
    revalidatePath("/", "layout");
    return { ok: true, data: { accountId: data.account_id } };
  } catch (error) {
    console.error("[actions/accounts:setActiveAccount]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function ensureAccount(): Promise<ActionResult<{ accountId: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const supabase = await createSupabaseServerClient();

    // Throttled profile sync (see lib/auth/profile-sync.ts). Skip the Clerk call + bootstrap RPC only
    // when middleware did not flag a sync AND the user already has a membership. Same row
    // bootstrap_account would return (oldest membership). Membership is checked via RLS, never the cookie.
    const syncDue = (await headers()).get(PROFILE_SYNC_DUE_HEADER) === "1";
    if (!syncDue) {
      const { data: existing, error: existingError } = await supabase
        .from("accounts_memberships")
        .select("account_id")
        .eq("user_id", userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existingError) return { ok: false, error: friendlyError("ensureAccount", existingError) };
      if (existing) return { ok: true, data: { accountId: existing.account_id } };
    }

    const user = await currentUser();
    const email =
      user?.primaryEmailAddress?.emailAddress ?? user?.emailAddresses[0]?.emailAddress ?? "";
    const fullName = user?.fullName ?? "";
    const firstName = user?.firstName?.trim();
    const accountName = firstName ? `${firstName}'s Portfolio` : "My Portfolio";

    const { data, error } = await supabase.rpc("bootstrap_account", {
      p_account_name: accountName,
      p_email: email,
      p_full_name: fullName,
    });
    if (error || !data) {
      return { ok: false, error: friendlyError("ensureAccount", error ?? {}) };
    }
    return { ok: true, data: { accountId: data } };
  } catch (error) {
    console.error("[actions/accounts:ensureAccount]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function getCurrentAccount(): Promise<
  ActionResult<{ id: string; name: string; role: Role }>
> {
  return getCurrentAccountCached();
}

export async function renameAccount(input: {
  name: string;
}): Promise<ActionResult<{ id: string; name: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = accountNameSchema.safeParse(input?.name);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid account name",
      fieldErrors: { name: parsed.error.issues.map((issue) => issue.message) },
    };
  }

  try {
    const current = await getCurrentAccountUncached();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("accounts")
      .update({ name: parsed.data })
      .eq("id", current.data.id)
      .select("id, name")
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("renameAccount", error) };
    if (!data) return { ok: false, error: "Only an owner can rename the account" };

    revalidatePath("/dashboard");
    return { ok: true, data: { id: data.id, name: data.name } };
  } catch (error) {
    console.error("[actions/accounts:renameAccount]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function listMembers(): Promise<
  ActionResult<
    Array<{ userId: string; role: Role; email: string | null; fullName: string | null }>
  >
> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: memberships, error } = await supabase
      .from("accounts_memberships")
      .select("user_id, role")
      .eq("account_id", current.data.id)
      .order("created_at", { ascending: true });
    if (error) return { ok: false, error: friendlyError("listMembers", error) };

    const ids = memberships.map((m) => m.user_id);
    const { data: users, error: usersError } = await supabase
      .from("users")
      .select("id, email, full_name")
      .in("id", ids);
    if (usersError) return { ok: false, error: friendlyError("listMembers", usersError) };

    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      ok: true,
      data: memberships.map((m) => ({
        userId: m.user_id,
        role: m.role,
        email: byId.get(m.user_id)?.email ?? null,
        fullName: byId.get(m.user_id)?.full_name ?? null,
      })),
    };
  } catch (error) {
    console.error("[actions/accounts:listMembers]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
