"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount, setActiveAccount } from "@/actions/accounts";
import {
  acceptInviteSchema,
  inviteSchema,
  type AcceptInviteInput,
  type InviteInput,
} from "@/lib/validations/account";
import { planLimitMessage } from "@/lib/validations/billing";
import type { Tables } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type Invite = Tables<"account_invites">;

const GENERIC_ERROR = "Something went wrong. Please try again.";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/invites:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return limit;
  if (error.code === "42501") return "Only an account owner can manage invites";
  if (error.code === "23505") return "A pending invite for this email already exists";
  if (error.code === "P0002") return "Invite not found or no longer valid";
  return GENERIC_ERROR;
}

function acceptError(error: { code?: string; message?: string }): string {
  console.error("[actions/invites:acceptInvite]", error);
  const limit = planLimitMessage(error);
  if (limit) return limit;
  switch (error.code) {
    case "IV001":
      return "This invite was sent to a different email address";
    case "IV002":
      return "This invite has expired";
    case "IV003":
    case "P0002":
      return "This invite is no longer valid";
    case "IV004":
      return "We could not confirm your email address. Please sign out and back in, then try again.";
    default:
      return GENERIC_ERROR;
  }
}

function fieldErrorsFrom(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export async function createInvite(input: InviteInput): Promise<ActionResult<Invite>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid invite",
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") {
      return { ok: false, error: "Only an account owner can manage invites" };
    }

    const supabase = await createSupabaseServerClient();

    // Free the unique pending slot held by an expired invite for this email.
    const { error: expireError } = await supabase
      .from("account_invites")
      .update({ status: "revoked" })
      .eq("account_id", current.data.id)
      .eq("email", parsed.data.email)
      .eq("status", "pending")
      .lte("expires_at", new Date().toISOString());
    if (expireError) console.error("[actions/invites:createInvite:expire]", expireError);

    const { data, error } = await supabase
      .from("account_invites")
      .insert({
        account_id: current.data.id,
        email: parsed.data.email,
        role: parsed.data.role,
        invited_by: userId,
      })
      .select()
      .single();
    if (error) return { ok: false, error: friendlyError("createInvite", error) };

    revalidatePath("/account");
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/invites:createInvite]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function listInvites(): Promise<ActionResult<Invite[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("account_invites")
      .select()
      .eq("account_id", current.data.id)
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: friendlyError("listInvites", error) };

    return { ok: true, data };
  } catch (error) {
    console.error("[actions/invites:listInvites]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function revokeInvite(inviteId: string): Promise<ActionResult<Invite>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("account_invites")
      .update({ status: "revoked" })
      .eq("id", inviteId)
      .eq("account_id", current.data.id)
      .eq("status", "pending")
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("revokeInvite", error) };
    if (!data) return { ok: false, error: "Invite not found or already used" };

    revalidatePath("/account");
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/invites:revokeInvite]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function acceptInvite(
  input: AcceptInviteInput,
): Promise<ActionResult<{ accountId: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = acceptInviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid invite link" };

  try {
    const user = await currentUser();
    const email =
      user?.primaryEmailAddress?.emailAddress ?? user?.emailAddresses[0]?.emailAddress ?? "";
    const fullName = user?.fullName ?? "";

    const supabase = await createSupabaseServerClient();
    const { error: syncError } = await supabase.rpc("sync_user_profile", {
      p_email: email,
      p_full_name: fullName,
    });
    if (syncError) {
      console.error("[actions/invites:acceptInvite:sync_user_profile]", syncError);
      return { ok: false, error: GENERIC_ERROR };
    }

    const { data, error } = await supabase.rpc("accept_invite", { p_token: parsed.data.token });
    if (error || !data) return { ok: false, error: acceptError(error ?? {}) };

    const switched = await setActiveAccount({ accountId: data });
    if (!switched.ok) console.error("[actions/invites:acceptInvite:setActiveAccount]", switched.error);

    revalidatePath("/", "layout");
    return { ok: true, data: { accountId: data } };
  } catch (error) {
    console.error("[actions/invites:acceptInvite]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
