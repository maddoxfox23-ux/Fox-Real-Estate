"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { accountNameSchema } from "@/lib/validations/account";
import type { ActionResult } from "@/lib/validations/result";

type Role = "owner" | "member";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/accounts:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return "Something went wrong. Please try again.";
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
    const { data: membership, error: membershipError } = await supabase
      .from("accounts_memberships")
      .select("account_id, role")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (membershipError) {
      return { ok: false, error: friendlyError("getCurrentAccount", membershipError) };
    }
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
