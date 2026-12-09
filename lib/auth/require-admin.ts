import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { fetchMyPermissions } from "@/lib/auth/permissions";
import { getCurrentAccountCached } from "@/lib/supabase/current-account";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RolePermission } from "@/lib/validations/admin-types";
import type { ActionResult } from "@/lib/validations/result";

/**
 * Server-only (never import from "use client" files). NOT a "use server" file.
 * Everything is decided by the database through the USER-JWT client (RPCs my_permissions and am_platform_admin).
 * Nothing the browser sends (cookies, Clerk metadata, form fields) is trusted as proof of a role.
 */

export type AdminAccess = {
  userId: string;
  accountId: string;
  isPlatformAdmin: boolean;
  /** admin.read in the active account, or platform admin. */
  canRead: boolean;
  /** admin.update in the active account. A platform admin who is not also an owner/admin of this account stays read-only. */
  canUpdate: boolean;
  permissions: RolePermission[];
};

export type AdminAction = "read" | "update";

type LoadResult =
  | { status: "ok"; access: AdminAccess }
  | { status: "signed_out" }
  | { status: "no_account" }
  | { status: "error" };

async function loadAdminAccess(): Promise<LoadResult> {
  const { userId } = await auth();
  if (!userId) return { status: "signed_out" };

  try {
    const account = await getCurrentAccountCached();
    if (!account.ok) {
      if (account.error === "Not signed in") return { status: "signed_out" };
      return { status: account.error === "No account found" ? "no_account" : "error" };
    }

    const supabase = await createSupabaseServerClient();
    const [permissions, platform] = await Promise.all([
      fetchMyPermissions(account.data.id),
      supabase.rpc("am_platform_admin"),
    ]);
    if (platform.error) {
      console.error("[lib/auth/require-admin:am_platform_admin]", platform.error);
      return { status: "error" };
    }
    if (permissions === null) return { status: "error" };

    const isPlatformAdmin = platform.data === true;
    const adminRow = permissions.find((row) => row.entity === "admin");
    return {
      status: "ok",
      access: {
        userId,
        accountId: account.data.id,
        isPlatformAdmin,
        canRead: isPlatformAdmin || adminRow?.canRead === true,
        canUpdate: adminRow?.canUpdate === true,
        permissions,
      },
    };
  } catch (error) {
    console.error("[lib/auth/require-admin]", error);
    return { status: "error" };
  }
}

/** Per-request memoized, so an /admin layout and its page share one lookup. */
const loadAdminAccessCached = cache(loadAdminAccess);

/**
 * For layouts and pages. Redirects to /sign-in when signed out and to /dashboard when the user lacks
 * admin.read (or admin.update when opts.action is "update"). A platform admin passes the read check.
 */
export async function requireAdmin(opts?: { action?: AdminAction }): Promise<AdminAccess> {
  const result = await loadAdminAccessCached();
  if (result.status === "signed_out") redirect("/sign-in");
  if (result.status !== "ok") redirect("/dashboard");

  const allowed = opts?.action === "update" ? result.access.canUpdate : result.access.canRead;
  if (!allowed) redirect("/dashboard");
  return result.access;
}

/**
 * For Server Actions: never redirects. Calls Clerk auth() first (inside loadAdminAccess).
 * Returns "Not signed in", "No account found", "Forbidden" or a generic error as an ActionResult failure.
 */
export async function assertAdmin(action: AdminAction): Promise<ActionResult<AdminAccess>> {
  const result = await loadAdminAccess();
  switch (result.status) {
    case "signed_out":
      return { ok: false, error: "Not signed in" };
    case "no_account":
      return { ok: false, error: "No account found" };
    case "error":
      return { ok: false, error: "Something went wrong. Please try again." };
    case "ok": {
      const allowed = action === "update" ? result.access.canUpdate : result.access.canRead;
      if (!allowed) return { ok: false, error: "Forbidden" };
      return { ok: true, data: result.access };
    }
  }
}

/** Cheap check for showing the gear icon. Never throws; false when signed out or on any error. */
export async function getMyAdminAccess(): Promise<{ canAccessAdmin: boolean }> {
  const result = await loadAdminAccessCached();
  return { canAccessAdmin: result.status === "ok" && result.access.canRead };
}
