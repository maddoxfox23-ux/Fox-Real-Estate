"use client";

import { useCallback, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SIGN_UP_PLAN_KEY } from "@/components/auth/plan-sign-up";
import VitraPricing, { type VitraBilling, type VitraPlan } from "@/components/ui/vitra-glass-pricing";

/** The public pricing cards: choosing a plan goes to sign-up, remembering the choice for after. */
export function PricingCards({ heading }: { heading: ReactNode }) {
  const router = useRouter();
  const select = useCallback(
    (plan: VitraPlan, billing: VitraBilling) => {
      if (plan.id === "starter") {
        window.sessionStorage.removeItem(SIGN_UP_PLAN_KEY);
        router.push("/sign-up");
        return;
      }
      router.push(`/sign-up?plan=${plan.id}&interval=${billing === "yearly" ? "year" : "month"}`);
    },
    [router],
  );
  return <VitraPricing heading={heading} onSelect={select} />;
}
