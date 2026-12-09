import { auth } from "@clerk/nextjs/server";
import { REVERIFICATION_REQUIRED } from "@/lib/validations/admin-types";
import type { ActionResult } from "@/lib/validations/result";

/**
 * Server-only. Step-up for role/permission writes (owner decision 7).
 *
 * Uses Clerk's built-in reverification (@clerk/nextjs 7.x): `has({ reverification })` reads the session's
 * factor-verification age claim. If the user's first factor (password) was not verified in the last
 * REVERIFICATION_MAX_AGE_MINUTES, the action returns { ok: false, error: "reverification_required" }.
 * Fails closed: a missing claim counts as "not recently verified".
 */

export const REVERIFICATION_MAX_AGE_MINUTES = 10;

export async function requireRecentAuth(): Promise<ActionResult<null>> {
  const session = await auth();
  if (!session.userId) return { ok: false, error: "Not signed in" };

  const recent = session.has({
    reverification: { level: "first_factor", afterMinutes: REVERIFICATION_MAX_AGE_MINUTES },
  });
  if (!recent) return { ok: false, error: REVERIFICATION_REQUIRED };
  return { ok: true, data: null };
}
