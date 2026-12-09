"use client";

import { useReverification } from "@clerk/nextjs";
import { REVERIFICATION_REQUIRED } from "@/lib/validations/admin-types";
import type { ActionResult } from "@/lib/validations/result";

/**
 * Clerk's "confirm it's you" hint. When a server action answers `reverification_required`,
 * we hand Clerk this object; useReverification then opens its password prompt and retries once.
 */
const REVERIFICATION_HINT = {
  clerk_error: {
    type: "forbidden",
    reason: "reverification-error",
    metadata: { reverification: { level: "first_factor", afterMinutes: 10 } },
  },
} as const;

export function useReverifiedAction<Args extends unknown[], Data>(
  action: (...args: Args) => Promise<ActionResult<Data>>,
) {
  return useReverification(async (...args: Args) => {
    const result = await action(...args);
    if (!result.ok && result.error === REVERIFICATION_REQUIRED) return REVERIFICATION_HINT;
    return result;
  });
}
