"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  token: string;
  action: (input: { token: string }) => Promise<ActionResult<{ accountId: string }>>;
};

export function AcceptInviteButton({ token, action }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const accept = () => {
    setError(null);
    startTransition(async () => {
      const result = await action({ token });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("You have joined the portfolio");
      router.push("/dashboard");
      router.refresh();
    });
  };

  return (
    <div className="grid gap-3">
      {error ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button onClick={accept} disabled={pending}>
        {pending ? "Joining..." : "Join this portfolio"}
      </Button>
    </div>
  );
}
