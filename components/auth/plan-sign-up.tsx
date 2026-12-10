"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SignUp } from "@clerk/nextjs";
import { clerkAppearance } from "@/components/auth/auth-shell";
import { subscriptionCheckoutSchema, type SubscriptionCheckoutInput } from "@/lib/validations/billing";

export const SIGN_UP_PLAN_KEY = "signup_plan";

function storedChoice(): SubscriptionCheckoutInput | null {
  try {
    const parsed = subscriptionCheckoutSchema.safeParse(
      JSON.parse(window.sessionStorage.getItem(SIGN_UP_PLAN_KEY) ?? "null"),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Sign-up that lands on /billing when a paid plan was chosen. Clerk drops our query parameters on its
 * later steps (such as the email code), so the validated choice is also kept for this browser tab.
 * The destination is always built here from the plan and interval, never taken from the address bar.
 */
export function PlanSignUp({ choice }: { choice: SubscriptionCheckoutInput | null }) {
  // An invite or protected page sent the visitor here; let Clerk return them there.
  const returning = useSearchParams().has("redirect_url");
  const plan = choice?.plan;
  const interval = choice?.interval;
  // undefined = not read yet.
  const [target, setTarget] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (plan && interval) {
      window.sessionStorage.setItem(SIGN_UP_PLAN_KEY, JSON.stringify({ plan, interval }));
    }
    const chosen = plan && interval ? { plan, interval } : returning ? null : storedChoice();
    setTarget(chosen ? `/billing?plan=${chosen.plan}&interval=${chosen.interval}` : null);
  }, [plan, interval, returning]);

  if (target === undefined) return null;
  return (
    <SignUp
      appearance={clerkAppearance}
      {...(target ? { forceRedirectUrl: target, signInForceRedirectUrl: target } : {})}
    />
  );
}
