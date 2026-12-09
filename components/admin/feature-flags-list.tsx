"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { FeatureFlagRow } from "@/lib/validations/admin-settings-types";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  flags: FeatureFlagRow[];
  canUpdate: boolean;
  action: (key: string, enabled: boolean) => Promise<ActionResult<unknown>>;
};

export function FeatureFlagsList({ flags, canUpdate, action: rawAction }: Props) {
  const action = useReverifiedAction(rawAction);
  const router = useRouter();
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(flags.map((f) => [f.key, f.enabled])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toggle = async (flag: FeatureFlagRow, next: boolean) => {
    const previous = enabled[flag.key] ?? flag.enabled;
    setErrors((e) => ({ ...e, [flag.key]: "" }));
    setEnabled((s) => ({ ...s, [flag.key]: next }));
    setBusy(flag.key);
    try {
      const result = await action(flag.key, next);
      if (!result.ok) {
        setEnabled((s) => ({ ...s, [flag.key]: previous }));
        setErrors((e) => ({ ...e, [flag.key]: adminErrorMessage(result.error) }));
        return;
      }
      toast.success(`${flag.label} turned ${next ? "on" : "off"}`);
      router.refresh();
    } catch {
      setEnabled((s) => ({ ...s, [flag.key]: previous }));
      setErrors((e) => ({ ...e, [flag.key]: "Something went wrong. Please try again." }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="max-w-2xl gap-0 px-0 py-0">
      <ul className="divide-y">
        {flags.map((flag) => {
          const id = `flag-${flag.key}`;
          const on = enabled[flag.key] ?? flag.enabled;
          return (
            <li key={flag.key} className="grid gap-1 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={id}
                  checked={on}
                  disabled={!canUpdate || busy === flag.key}
                  aria-describedby={`${id}-desc`}
                  onChange={(event) => void toggle(flag, event.target.checked)}
                  className="size-4 shrink-0 rounded border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <Label htmlFor={id}>{flag.label}</Label>
                <span className="text-xs text-muted-foreground">
                  {on ? "On" : "Off"} (standard: {flag.default ? "on" : "off"})
                </span>
              </div>
              <p id={`${id}-desc`} className="pl-6 text-sm text-muted-foreground">
                {flag.description}
              </p>
              {errors[flag.key] ? (
                <p role="alert" className="pl-6 text-sm text-destructive">
                  {errors[flag.key]}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
