"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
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

const ACTIVE_ACCOUNT_COOKIE = "active_account_id";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type DbError = { code?: string; message?: string };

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

    const resolved = await resolveActiveMembership(supabase, userId);
    if (resolved.error) {
      return { ok: false, error: friendlyError("listMyAccounts", resolved.error) };
    }
    const activeId = resolved.membership?.account_id;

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
    const user = await currentUser();
    const email =
      user?.primaryEmailAddress?.emailAddress ?? user?.emailAddresses[0]?.emailAddress ?? "";
    const fullName = user?.fullName ?? "";
    const firstName = user?.firstName?.trim();
    const accountName = firstName ? `${firstName}'s Portfolio` : "My Portfolio";

    const supabase = await createSupabaseServerClient();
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
    const current = await getCurrentAccount();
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
