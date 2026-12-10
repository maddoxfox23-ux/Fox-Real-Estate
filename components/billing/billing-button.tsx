"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormErrorBanner } from "@/components/layout/form-kit";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  label: string;
  /** A server action returning the Stripe page to open. */
  action: () => Promise<ActionResult<{ url: string }>>;
  variant?: "default" | "outline";
};

export function BillingButton({ label, action, variant = "default" }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coming back from Stripe with the Back button can restore this page mid-redirect.
  useEffect(() => {
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const open = async () => {
    setError(null);
    setPending(true);
    try {
      const result = await action();
      if (result.ok) {
        window.location.assign(result.data.url);
        return;
      }
      setError(result.error);
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setPending(false);
  };

  return (
    <div className="grid justify-items-start gap-2">
      {error ? <FormErrorBanner message={error} /> : null}
      <Button type="button" variant={variant} onClick={() => void open()} disabled={pending}>
        {pending ? "Opening..." : label}
      </Button>
    </div>
  );
}
