"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

type Props = {
  inviteId: string;
  email: string;
  action: (inviteId: string) => Promise<ActionResult<Tables<"account_invites">>>;
};

export function RevokeInviteButton({ inviteId, email, action }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const revoke = () => {
    setError(null);
    startTransition(async () => {
      const result = await action(inviteId);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Invite revoked");
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={revoke}
        disabled={pending}
        aria-label={`Revoke invite for ${email}`}
      >
        {pending ? "Revoking..." : "Revoke"}
      </Button>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}
